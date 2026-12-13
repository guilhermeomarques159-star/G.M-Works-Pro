import { NextResponse } from 'next/server';
import {
  buildClearSessionCookieHeader,
  validateMutationOriginOrHeader,
} from '@/lib/server/hourglass-crypto';

export async function POST(request: Request) {
  if (!validateMutationOriginOrHeader(request)) {
    return NextResponse.json(
      { code: 'FORBIDDEN', error: 'Origem da requisição não autorizada.' },
      { status: 403 }
    );
  }

  return NextResponse.json(
    { connected: false },
    {
      status: 200,
      headers: {
        'Set-Cookie': buildClearSessionCookieHeader(),
        'Cache-Control': 'no-store',
      },
    }
  );
}
