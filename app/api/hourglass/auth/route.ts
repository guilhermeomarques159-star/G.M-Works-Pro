import { NextResponse } from 'next/server';
import {
  assertSafeHourglassUrl,
  buildSessionSetCookieHeader,
  encryptHourglassSession,
  extractSetCookieHeaderValues,
  maskEmailHint,
  validateMutationOriginOrHeader,
} from '@/lib/server/hourglass-crypto';

interface AuthRequestBody {
  email?: unknown;
  password?: unknown;
  webviewToken?: unknown;
}

export async function POST(request: Request) {
  if (!validateMutationOriginOrHeader(request)) {
    return NextResponse.json(
      { code: 'FORBIDDEN', error: 'Origem da requisição não autorizada.' },
      { status: 403 }
    );
  }

  let body: AuthRequestBody;
  try {
    body = (await request.json()) as AuthRequestBody;
  } catch {
    return NextResponse.json(
      { code: 'BAD_REQUEST', error: 'Corpo da requisição inválido.' },
      { status: 400 }
    );
  }

  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const webviewToken =
    typeof body.webviewToken === 'string' ? body.webviewToken.trim() : '';

  if (webviewToken) {
    try {
      const probeUrl = assertSafeHourglassUrl('/');
      const probeRes = await fetch(probeUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          Authorization: webviewToken.startsWith('Bearer ')
            ? webviewToken
            : `Bearer ${webviewToken}`,
          Accept: 'application/json, text/html',
        },
        signal: AbortSignal.timeout(10000),
      });

      if (probeRes.status === 401 || probeRes.status === 403) {
        return NextResponse.json(
          {
            code: 'SESSION_EXPIRED',
            error: 'Token da WebView inválido ou expirado.',
          },
          { status: 401 }
        );
      }

      const { token, session } = encryptHourglassSession({
        emailHint: email ? maskEmailHint(email) : 'Sessão WebView',
        upstreamBearer: webviewToken.replace(/^Bearer\s+/i, ''),
        authSource: 'webview_token',
      });

      return NextResponse.json(
        {
          connected: true,
          emailHint: session.emailHint,
          expiresAt: session.expiresAt,
          sessionToken: token,
        },
        {
          status: 200,
          headers: {
            'Set-Cookie': buildSessionSetCookieHeader(token),
            'Cache-Control': 'no-store',
          },
        }
      );
    } catch {
      return NextResponse.json(
        { code: 'NETWORK_ERROR', error: 'Sem conexão com a internet' },
        { status: 503 }
      );
    }
  }

  if (!email || !password) {
    return NextResponse.json(
      {
        code: 'BAD_REQUEST',
        error: 'Informe seu e-mail/usuário e senha do Hourglass.',
      },
      { status: 400 }
    );
  }

  const loginEndpoints = ['/auth/login', '/api/auth/login', '/api/login'];
  let hadNetworkFailure = false;
  let lastStatus = 0;

  for (const endpoint of loginEndpoints) {
    try {
      const targetUrl = assertSafeHourglassUrl(endpoint);
      const upstreamRes = await fetch(targetUrl, {
        method: 'POST',
        redirect: 'manual',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'GMWorksPro-Sync/1.0',
        },
        body: JSON.stringify({ email, username: email, password }),
        signal: AbortSignal.timeout(10000),
      });

      lastStatus = upstreamRes.status;

      if (upstreamRes.status === 401 || upstreamRes.status === 403) {
        return NextResponse.json(
          {
            code: 'INVALID_CREDENTIALS',
            error: 'E-mail ou senha incorretos no Hourglass.',
          },
          { status: 401 }
        );
      }

      const upstreamCookies = extractSetCookieHeaderValues(upstreamRes);
      const contentType = upstreamRes.headers.get('content-type') || '';
      let upstreamBearer: string | undefined;

      if (contentType.includes('application/json')) {
        try {
          const json = (await upstreamRes.json()) as Record<string, unknown>;
          const candidate =
            json.token ?? json.accessToken ?? json.jwt ?? json.idToken;
          if (typeof candidate === 'string' && candidate.trim().length > 0) {
            upstreamBearer = candidate.trim();
          }
        } catch {
          // Ignorar erro de parsing JSON
        }
      }

      const isRedirectToApp =
        upstreamRes.status >= 300 &&
        upstreamRes.status < 400 &&
        !(upstreamRes.headers.get('location') || '')
          .toLowerCase()
          .includes('login');

      if (
        (upstreamRes.ok || isRedirectToApp) &&
        (upstreamCookies || upstreamBearer)
      ) {
        const { token, session } = encryptHourglassSession({
          emailHint: maskEmailHint(email),
          upstreamCookie: upstreamCookies || undefined,
          upstreamBearer,
          authSource: 'credentials',
        });

        return NextResponse.json(
          {
            connected: true,
            emailHint: session.emailHint,
            expiresAt: session.expiresAt,
            sessionToken: token,
          },
          {
            status: 200,
            headers: {
              'Set-Cookie': buildSessionSetCookieHeader(token),
              'Cache-Control': 'no-store',
            },
          }
        );
      }
    } catch {
      hadNetworkFailure = true;
    }
  }

  if (hadNetworkFailure && lastStatus === 0) {
    return NextResponse.json(
      { code: 'NETWORK_ERROR', error: 'Sem conexão com a internet' },
      { status: 503 }
    );
  }

  return NextResponse.json(
    {
      code: 'INTERACTIVE_LOGIN_REQUIRED',
      error:
        'O Hourglass exigiu autenticação interativa no navegador/WebView (Google/Apple SSO ou proteção SPA). Utilize a aba "Captura / JSON (E2E)" para sincronizar com segurança.',
    },
    { status: 422 }
  );
}
