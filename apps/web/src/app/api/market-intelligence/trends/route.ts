import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const incoming = new URL(request.url);
  const allowed = ['market', 'commodity', 'days', 'period'];
  const query = new URLSearchParams();

  for (const key of allowed) {
    const value = incoming.searchParams.get(key);
    if (value) query.set(key, value);
  }

  try {
    const response = await fetch(
      `http://127.0.0.1:3001/api/v1/market-intelligence/trends?${query.toString()}`,
      { cache: 'no-store' },
    );

    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch {
    return NextResponse.json(
      {
        success: false,
        error: 'Market trends API is unavailable. Check that the NestJS API is running on port 3001.',
      },
      { status: 502 },
    );
  }
}
