import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const COOKIE = 'krushik_admin_session';
const API = process.env.KRUSHIK_API_URL || 'http://127.0.0.1:3001';

type Context = {
  params: Promise<{ path: string[] }>;
};

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function sameOrigin(request: NextRequest): boolean {
  return request.headers.get('origin') === request.nextUrl.origin;
}

function allowedPath(method: string, path: string[]): boolean {
  if (method === 'GET') {
    return path.length === 1 && path[0] === 'records' ||
      path.length === 2 && UUID.test(path[0]) && path[1] === 'audit';
  }

  if (method === 'POST') {
    return path.length === 2 &&
      UUID.test(path[0]) &&
      (path[1] === 'approve' || path[1] === 'reject');
  }

  return false;
}

async function proxy(
  request: NextRequest,
  context: Context,
  method: 'GET' | 'POST',
) {
  if (method === 'POST' && !sameOrigin(request)) {
    return NextResponse.json(
      { success: false, error: 'Cross-origin request rejected.' },
      { status: 403 },
    );
  }

  const token = request.cookies.get(COOKIE)?.value;
  if (!token) {
    return NextResponse.json(
      { success: false, error: 'Administrator login required.' },
      { status: 401 },
    );
  }

  const { path } = await context.params;
  if (!Array.isArray(path) || !allowedPath(method, path)) {
    return NextResponse.json(
      { success: false, error: 'Unsupported verification operation.' },
      { status: 404 },
    );
  }

  const upstreamUrl = new URL(
    `${API}/api/v1/market-verification/${path.map(encodeURIComponent).join('/')}`,
  );

  if (method === 'GET' && path[0] === 'records') {
    for (const key of ['status', 'limit', 'offset']) {
      const value = request.nextUrl.searchParams.get(key);
      if (value !== null) upstreamUrl.searchParams.set(key, value);
    }
  }

  try {
    const options: RequestInit = {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    };

    if (method === 'POST') {
      options.body = await request.text();
    }

    const upstream = await fetch(upstreamUrl, options);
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
      { success: false, error: 'Market verification API is unavailable.' },
      { status: 502 },
    );
  }
}

export async function GET(request: NextRequest, context: Context) {
  return proxy(request, context, 'GET');
}

export async function POST(request: NextRequest, context: Context) {
  return proxy(request, context, 'POST');
}
