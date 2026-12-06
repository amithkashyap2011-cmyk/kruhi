import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const COOKIE = 'krushik_admin_session';
const API = process.env.KRUSHIK_API_URL || 'http://127.0.0.1:3001';

function sameOrigin(request: NextRequest): boolean {
  return request.headers.get('origin') === request.nextUrl.origin;
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) {
    return NextResponse.json(
      { success: false, error: 'Cross-origin request rejected.' },
      { status: 403 },
    );
  }

  try {
    const body = await request.json();

    if (
      typeof body.email !== 'string' ||
      typeof body.password !== 'string'
    ) {
      return NextResponse.json(
        { success: false, error: 'Email and password are required.' },
        { status: 400 },
      );
    }

    const upstream = await fetch(`${API}/api/v1/admin-auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: body.email,
        password: body.password,
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });

    const data = await upstream.json();

    if (!upstream.ok || typeof data.token !== 'string') {
      return NextResponse.json(
        { success: false, error: data.message || data.error || 'Administrator login failed.' },
        { status: upstream.status },
      );
    }

    const response = NextResponse.json({
      success: true,
      email: data.email,
      expiresIn: data.expiresIn,
    });

    response.cookies.set(COOKIE, data.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      maxAge: data.expiresIn,
      priority: 'high',
    });
    response.headers.set('Cache-Control', 'no-store');

    return response;
  } catch {
    return NextResponse.json(
      { success: false, error: 'Administrator authentication service is unavailable.' },
      { status: 502 },
    );
  }
}
