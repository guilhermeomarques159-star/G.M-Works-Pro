import crypto from 'node:crypto';

export const HOURGLASS_SESSION_COOKIE = 'gm_hourglass_sess';
export const HOURGLASS_ALLOWED_HOST = 'app.hourglass-app.com';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 dias

export interface HourglassSessionData {
  emailHint: string;
  upstreamCookie?: string;
  upstreamBearer?: string;
  congregationId?: string;
  authSource: 'credentials' | 'webview_token';
  createdAt: number;
  expiresAt: number;
}

declare global {
  var __gmHourglassAesKey: Buffer | undefined;
}

function getEncryptionKey(): Buffer {
  const envSecret = process.env.HOURGLASS_SESSION_SECRET;
  if (envSecret && envSecret.trim().length > 0) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  if (!globalThis.__gmHourglassAesKey) {
    globalThis.__gmHourglassAesKey = crypto.randomBytes(32);
  }
  return globalThis.__gmHourglassAesKey;
}

export function maskEmailHint(email: string): string {
  const clean = email.trim();
  const atIndex = clean.indexOf('@');
  if (atIndex <= 1) {
    return clean.length <= 2 ? '***' : `${clean[0]}***${clean.slice(atIndex)}`;
  }
  const local = clean.slice(0, atIndex);
  const domain = clean.slice(atIndex);
  return `${local.slice(0, 2)}***${domain}`;
}

export function encryptHourglassSession(
  data: Omit<HourglassSessionData, 'createdAt' | 'expiresAt'>
): { token: string; session: HourglassSessionData } {
  const now = Date.now();
  const session: HourglassSessionData = {
    ...data,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };

  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(session), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const token = [
    'v1',
    iv.toString('base64url'),
    authTag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.');

  return { token, session };
}

export function decryptHourglassSession(
  token: string | undefined | null
): HourglassSessionData | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return null;

  try {
    const iv = Buffer.from(parts[1], 'base64url');
    const authTag = Buffer.from(parts[2], 'base64url');
    const ciphertext = Buffer.from(parts[3], 'base64url');
    if (iv.length !== 12 || authTag.length !== 16 || ciphertext.length === 0) {
      return null;
    }

    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    const parsed = JSON.parse(
      decrypted.toString('utf8')
    ) as HourglassSessionData;

    if (
      !parsed ||
      typeof parsed.expiresAt !== 'number' ||
      parsed.expiresAt <= Date.now()
    ) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

export function assertSafeHourglassUrl(relativePath: string): URL {
  if (!relativePath.startsWith('/')) {
    throw new Error('Caminho Hourglass inválido.');
  }
  const url = new URL(relativePath, `https://${HOURGLASS_ALLOWED_HOST}`);
  if (
    url.protocol !== 'https:' ||
    url.hostname.toLowerCase() !== HOURGLASS_ALLOWED_HOST
  ) {
    throw new Error('Destino fora do domínio permitido do Hourglass.');
  }
  return url;
}

export function extractSessionTokenFromRequest(request: Request): string | null {
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }

  const cookieHeader = request.headers.get('cookie');
  if (!cookieHeader) return null;

  for (const segment of cookieHeader.split(';')) {
    const eqIdx = segment.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = segment.slice(0, eqIdx).trim();
    if (name === HOURGLASS_SESSION_COOKIE) {
      const value = segment.slice(eqIdx + 1).trim();
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }

  return null;
}

export function validateMutationOriginOrHeader(request: Request): boolean {
  const requestedWith = request.headers.get('x-requested-with');
  if (requestedWith === 'GMWorksPro') {
    return true;
  }

  const origin = request.headers.get('origin');
  const host =
    request.headers.get('x-forwarded-host') || request.headers.get('host');
  if (origin && host) {
    try {
      const parsedOrigin = new URL(origin);
      return parsedOrigin.host.toLowerCase() === host.toLowerCase();
    } catch {
      return false;
    }
  }

  return false;
}

export function buildSessionSetCookieHeader(token: string): string {
  const maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1000);
  return `${HOURGLASS_SESSION_COOKIE}=${encodeURIComponent(
    token
  )}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=None; Partitioned`;
}

export function buildClearSessionCookieHeader(): string {
  return `${HOURGLASS_SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`;
}

export function extractSetCookieHeaderValues(response: Response): string {
  const headersWithGetSetCookie = response.headers as unknown as {
    getSetCookie?: () => string[];
  };

  const rawCookies =
    typeof headersWithGetSetCookie.getSetCookie === 'function'
      ? headersWithGetSetCookie.getSetCookie()
      : response.headers.get('set-cookie')
        ? [response.headers.get('set-cookie') as string]
        : [];

  return rawCookies
    .map((entry) => entry.split(';')[0]?.trim())
    .filter(Boolean)
    .join('; ');
}
