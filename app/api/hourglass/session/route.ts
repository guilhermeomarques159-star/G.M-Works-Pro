import { NextResponse } from 'next/server';
import {
  decryptHourglassSession,
  extractSessionTokenFromRequest,
} from '@/lib/server/hourglass-crypto';

export async function GET(request: Request) {
  const token = extractSessionTokenFromRequest(request);
  const session = decryptHourglassSession(token);

  if (!session) {
    return NextResponse.json(
      {
        connected: false,
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  return NextResponse.json(
    {
      connected: true,
      emailHint: session.emailHint,
      authSource: session.authSource,
      expiresAt: session.expiresAt,
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
