import { NextResponse } from 'next/server';
import {
  assertSafeHourglassUrl,
  buildClearSessionCookieHeader,
  decryptHourglassSession,
  extractSessionTokenFromRequest,
  validateMutationOriginOrHeader,
} from '@/lib/server/hourglass-crypto';
import {
  HourglassSyncWeekTarget,
  parseHourglassSyncPayload,
} from '@/lib/hourglass-sync-parser';
import { getWeekBoundsMondayToSunday } from '@/lib/week-utils';

interface SyncRequestBody {
  weekTarget?: unknown;
  capturedPayload?: unknown;
}

export async function POST(request: Request) {
  if (!validateMutationOriginOrHeader(request)) {
    return NextResponse.json(
      { code: 'FORBIDDEN', error: 'Origem da requisição não autorizada.' },
      { status: 403 }
    );
  }

  let body: SyncRequestBody;
  try {
    body = (await request.json()) as SyncRequestBody;
  } catch {
    return NextResponse.json(
      { code: 'BAD_REQUEST', error: 'Dados da requisição inválidos.' },
      { status: 400 }
    );
  }

  const weekTarget: HourglassSyncWeekTarget =
    body.weekTarget === 'next' ? 'next' : 'current';

  const now = new Date();
  const refDate =
    weekTarget === 'next'
      ? new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7, 12, 0, 0)
      : now;
  const weekBounds = getWeekBoundsMondayToSunday(refDate);

  // Caminho 1: Payload capturado via WebView / Network Interception / JSON ou DOM colado pelo usuário
  if (
    body.capturedPayload !== undefined &&
    body.capturedPayload !== null &&
    (typeof body.capturedPayload !== 'string' ||
      body.capturedPayload.trim().length > 0)
  ) {
    const parsed = parseHourglassSyncPayload(body.capturedPayload, weekTarget);

    if (parsed.isE2EEncrypted) {
      return NextResponse.json(
        {
          code: 'E2E_ENCRYPTED',
          error:
            'Os dados capturados ainda estão criptografados (E2E). Extraia o DOM já descriptografado pela WebView autenticada do Hourglass.',
        },
        { status: 422 }
      );
    }

    if (parsed.blocks.length === 0 || !parsed.selectedBlock) {
      return NextResponse.json(
        {
          code: 'UNRECOGNIZED_PAYLOAD',
          error:
            'Nenhuma parte cronometrada foi reconhecida nos dados do Hourglass. Verifique se copiou a programação semanal completa.',
        },
        { status: 422 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        weekTarget,
        weekRange: weekBounds.formattedRange,
        sourceFormat: parsed.sourceFormat,
        blocks: parsed.blocks,
        selectedBlock: parsed.selectedBlock,
        parts: parsed.parts,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      }
    );
  }

  // Caminho 2: Sincronização direta usando a sessão criptografada armazenada
  const token = extractSessionTokenFromRequest(request);
  const session = decryptHourglassSession(token);
  if (!session) {
    return NextResponse.json(
      {
        code: 'SESSION_EXPIRED',
        error: 'Sessão expirada, faça login novamente',
      },
      { status: 401 }
    );
  }

  const upstreamHeaders: Record<string, string> = {
    Accept: 'application/json, text/html;q=0.9',
    'User-Agent': 'GMWorksPro-Sync/1.0',
  };
  if (session.upstreamCookie) {
    upstreamHeaders.Cookie = session.upstreamCookie;
  }
  if (session.upstreamBearer) {
    upstreamHeaders.Authorization = `Bearer ${session.upstreamBearer}`;
  }

  const candidatePaths = [
    `/api/meetings/midweek?start=${encodeURIComponent(weekBounds.mondayISO)}&end=${encodeURIComponent(weekBounds.sundayISO)}`,
    `/api/schedule/midweek?date=${encodeURIComponent(weekBounds.mondayISO)}`,
    `/api/schedule?week=${encodeURIComponent(weekBounds.mondayISO)}`,
    `/meetings/midweek?week=${encodeURIComponent(weekBounds.mondayISO)}`,
  ];

  let hadNetworkError = false;
  let unauthorizedCount = 0;

  for (const path of candidatePaths) {
    try {
      const targetUrl = assertSafeHourglassUrl(path);
      const upstreamRes = await fetch(targetUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: upstreamHeaders,
        signal: AbortSignal.timeout(10000),
      });

      const location = upstreamRes.headers.get('location') || '';
      if (
        upstreamRes.status === 401 ||
        upstreamRes.status === 403 ||
        (upstreamRes.status >= 300 &&
          upstreamRes.status < 400 &&
          location.toLowerCase().includes('login'))
      ) {
        unauthorizedCount += 1;
        continue;
      }

      if (!upstreamRes.ok) {
        continue;
      }

      const rawText = await upstreamRes.text();
      if (!rawText.trim()) continue;

      const parsed = parseHourglassSyncPayload(rawText, weekTarget);
      if (parsed.isE2EEncrypted) {
        return NextResponse.json(
          {
            code: 'E2E_ENCRYPTED',
            error:
              'Sua congregação utiliza criptografia E2E no Hourglass. A descriptografia ocorre apenas no navegador/WebView autenticada; use a opção "Captura / JSON (E2E)".',
          },
          { status: 422 }
        );
      }

      if (parsed.blocks.length > 0 && parsed.selectedBlock) {
        return NextResponse.json(
          {
            ok: true,
            weekTarget,
            weekRange: weekBounds.formattedRange,
            sourceFormat: parsed.sourceFormat,
            blocks: parsed.blocks,
            selectedBlock: parsed.selectedBlock,
            parts: parsed.parts,
          },
          {
            status: 200,
            headers: { 'Cache-Control': 'no-store' },
          }
        );
      }
    } catch {
      hadNetworkError = true;
    }
  }

  if (unauthorizedCount > 0) {
    return NextResponse.json(
      {
        code: 'SESSION_EXPIRED',
        error: 'Sessão expirada, faça login novamente',
      },
      {
        status: 401,
        headers: {
          'Set-Cookie': buildClearSessionCookieHeader(),
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  if (hadNetworkError) {
    return NextResponse.json(
      {
        code: 'NETWORK_ERROR',
        error: 'Sem conexão com a internet',
      },
      { status: 503 }
    );
  }

  return NextResponse.json(
    {
      code: 'SCHEDULE_NOT_FOUND',
      error:
        'Não foi possível obter a programação pela requisição direta. Se sua congregação usa Criptografia E2E ou login SPA, utilize a aba "Captura / JSON (E2E)".',
    },
    { status: 422 }
  );
}
