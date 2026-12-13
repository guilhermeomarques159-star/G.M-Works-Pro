import { ExtractedMeetingBlock } from './types';
import {
  HourglassSyncedPart,
  HourglassSyncWeekTarget,
  parseHourglassSyncPayload,
} from './hourglass-sync-parser';

export interface HourglassSessionStatus {
  connected: boolean;
  emailHint?: string;
  authSource?: 'credentials' | 'webview_token';
  expiresAt?: number;
}

export interface HourglassSyncSuccess {
  ok: true;
  weekTarget: HourglassSyncWeekTarget;
  weekRange?: string;
  sourceFormat: 'json' | 'dom_html' | 'text';
  blocks: ExtractedMeetingBlock[];
  selectedBlock: ExtractedMeetingBlock;
  parts: HourglassSyncedPart[];
  message: string;
}

export interface HourglassSyncFailure {
  ok: false;
  code:
    | 'SESSION_EXPIRED'
    | 'NETWORK_ERROR'
    | 'INVALID_CREDENTIALS'
    | 'INTERACTIVE_LOGIN_REQUIRED'
    | 'E2E_ENCRYPTED'
    | 'UNRECOGNIZED_PAYLOAD'
    | 'SCHEDULE_NOT_FOUND'
    | 'BAD_REQUEST'
    | 'UNKNOWN';
  error: string;
}

export type HourglassSyncResult = HourglassSyncSuccess | HourglassSyncFailure;

// Token opaco criptografado retido apenas em memória RAM (nunca gravado em localStorage)
let inMemorySessionToken: string | null = null;

function buildRequestHeaders(includeJson = true): HeadersInit {
  const headers: Record<string, string> = {
    'X-Requested-With': 'GMWorksPro',
  };
  if (includeJson) {
    headers['Content-Type'] = 'application/json';
  }
  if (inMemorySessionToken) {
    headers.Authorization = `Bearer ${inMemorySessionToken}`;
  }
  return headers;
}

export async function getHourglassSessionStatus(): Promise<HourglassSessionStatus> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { connected: false };
  }

  try {
    const res = await fetch('/api/hourglass/session', {
      method: 'GET',
      credentials: 'include',
      headers: buildRequestHeaders(false),
      cache: 'no-store',
    });
    if (!res.ok) return { connected: false };
    const data = (await res.json()) as HourglassSessionStatus;
    if (!data.connected) {
      inMemorySessionToken = null;
    }
    return data;
  } catch {
    return { connected: false };
  }
}

export async function connectHourglassAccount(params: {
  email?: string;
  password?: string;
  webviewToken?: string;
}): Promise<
  | { ok: true; status: HourglassSessionStatus }
  | { ok: false; code: HourglassSyncFailure['code']; error: string }
> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      error: 'Sem conexão com a internet',
    };
  }

  try {
    const res = await fetch('/api/hourglass/auth', {
      method: 'POST',
      credentials: 'include',
      headers: buildRequestHeaders(true),
      body: JSON.stringify(params),
    });

    const data = (await res.json()) as {
      connected?: boolean;
      emailHint?: string;
      authSource?: 'credentials' | 'webview_token';
      expiresAt?: number;
      sessionToken?: string;
      code?: HourglassSyncFailure['code'];
      error?: string;
    };

    if (!res.ok || !data.connected) {
      return {
        ok: false,
        code: data.code ?? 'UNKNOWN',
        error: data.error || 'Falha ao conectar com o Hourglass.',
      };
    }

    if (data.sessionToken) {
      inMemorySessionToken = data.sessionToken;
    }

    return {
      ok: true,
      status: {
        connected: true,
        emailHint: data.emailHint,
        authSource: data.authSource,
        expiresAt: data.expiresAt,
      },
    };
  } catch {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      error: 'Sem conexão com a internet',
    };
  }
}

export async function disconnectHourglassAccount(): Promise<void> {
  inMemorySessionToken = null;
  try {
    await fetch('/api/hourglass/logout', {
      method: 'POST',
      credentials: 'include',
      headers: buildRequestHeaders(true),
      body: JSON.stringify({}),
    });
  } catch {
    // Sessão local em memória já foi encerrada
  }
}

export async function syncHourglassWeek(params: {
  weekTarget: HourglassSyncWeekTarget;
  capturedPayload?: unknown;
}): Promise<HourglassSyncResult> {
  const { weekTarget, capturedPayload } = params;
  const hasCaptured =
    capturedPayload !== undefined &&
    capturedPayload !== null &&
    (typeof capturedPayload !== 'string' || capturedPayload.trim().length > 0);

  // Se houver payload capturado e o dispositivo estiver offline, processa 100% localmente sem rede
  if (
    hasCaptured &&
    typeof navigator !== 'undefined' &&
    !navigator.onLine
  ) {
    const localParsed = parseHourglassSyncPayload(capturedPayload, weekTarget);
    if (localParsed.isE2EEncrypted) {
      return {
        ok: false,
        code: 'E2E_ENCRYPTED',
        error:
          'Os dados capturados ainda estão criptografados (E2E). Extraia o DOM já descriptografado pela WebView autenticada.',
      };
    }
    if (!localParsed.selectedBlock || localParsed.blocks.length === 0) {
      return {
        ok: false,
        code: 'UNRECOGNIZED_PAYLOAD',
        error:
          'Nenhuma parte cronometrada foi reconhecida nos dados informados.',
      };
    }
    return {
      ok: true,
      weekTarget,
      sourceFormat: localParsed.sourceFormat,
      blocks: localParsed.blocks,
      selectedBlock: localParsed.selectedBlock,
      parts: localParsed.parts,
      message: 'Programação atualizada',
    };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      error: 'Sem conexão com a internet',
    };
  }

  try {
    const res = await fetch('/api/hourglass/sync', {
      method: 'POST',
      credentials: 'include',
      headers: buildRequestHeaders(true),
      body: JSON.stringify({ weekTarget, capturedPayload }),
    });

    const data = (await res.json()) as {
      ok?: boolean;
      weekTarget?: HourglassSyncWeekTarget;
      weekRange?: string;
      sourceFormat?: 'json' | 'dom_html' | 'text';
      blocks?: ExtractedMeetingBlock[];
      selectedBlock?: ExtractedMeetingBlock;
      parts?: HourglassSyncedPart[];
      code?: HourglassSyncFailure['code'];
      error?: string;
    };

    if (res.status === 401) {
      inMemorySessionToken = null;
      return {
        ok: false,
        code: 'SESSION_EXPIRED',
        error: data.error || 'Sessão expirada, faça login novamente',
      };
    }

    if (!res.ok || !data.ok || !data.selectedBlock || !data.blocks) {
      return {
        ok: false,
        code: data.code ?? 'UNKNOWN',
        error: data.error || 'Não foi possível sincronizar com o Hourglass.',
      };
    }

    return {
      ok: true,
      weekTarget: data.weekTarget ?? weekTarget,
      weekRange: data.weekRange,
      sourceFormat: data.sourceFormat ?? 'json',
      blocks: data.blocks,
      selectedBlock: data.selectedBlock,
      parts: data.parts ?? [],
      message: 'Programação atualizada',
    };
  } catch {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      error: 'Sem conexão com a internet',
    };
  }
}
