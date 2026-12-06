import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const COOKIE = 'krushik_admin_session';
const API = process.env.KRUSHIK_API_URL || 'http://127.0.0.1:3001';

export async function GET(request: NextRequest) {
  const token = request.cookies.get(COOKIE)?.value;

  if (!token) {
    return NextResponse.json(
      { success: false, error: 'Administrator login required.' },
      { status: 401 },
    );
  }

  try {
    const upstream = await fetch(`${API}/api/v1/admin-auth/session`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });

    const data = await upstream.json();
    const response = NextResponse.json(data, { status: upstream.status });
    response.headers.set('Cache-Control', 'no-store');

    if (upstream.status === 401) {
      response.cookies.set(COOKIE, '', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        path: '/',
        maxAge: 0,
      });
    }

    return response;
  } catch {
    return NextResponse.json(
      { success: false, error: 'Administrator session service is unavailable.' },
      { status: 502 },
    );
  }
}
