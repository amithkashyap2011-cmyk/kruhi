import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    if (typeof body.question !== 'string' || !body.question.trim()) {
      return NextResponse.json(
        { success: false, error: 'Please enter a question.' },
        { status: 400 }
      );
    }

    const baseUrl = process.env.KRUSHIK_API_URL || 'http://127.0.0.1:3001';

    const response = await fetch(
      `${baseUrl}/api/v1/market-intelligence/query`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: body.question.trim(),
          includeAI: body.includeAI === true
        }),
        cache: 'no-store',
        signal: AbortSignal.timeout(body.includeAI === true ? 155000 : 35000)
      }
    );

    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'API connection failed.'
      },
      { status: 502 }
    );
  }
}


// Historical market trends proxy.
export async function GET(request: Request) {
  const incoming = new URL(request.url);
  const days = incoming.searchParams.get('days') ?? '90';
  const period = incoming.searchParams.get('period') ?? 'day';
  const market = incoming.searchParams.get('market') ?? '';
  const commodity = incoming.searchParams.get('commodity') ?? '';

  const parsedDays = Number(days);
  if (!Number.isInteger(parsedDays) || parsedDays < 1 || parsedDays > 3650) {
    return Response.json(
      { success: false, error: 'days must be an integer between 1 and 3650.' },
      { status: 400 }
    );
  }

  if (!['day', 'week', 'month'].includes(period)) {
    return Response.json(
      { success: false, error: 'period must be day, week, or month.' },
      { status: 400 }
    );
  }

  const upstream = new URL(
    'http://127.0.0.1:3001/api/v1/market-intelligence/trends'
  );
  upstream.searchParams.set('days', String(parsedDays));
  upstream.searchParams.set('period', period);
  if (market.trim()) upstream.searchParams.set('market', market.trim());
  if (commodity.trim()) upstream.searchParams.set('commodity', commodity.trim());

  try {
    const response = await fetch(upstream.toString(), {
      method: 'GET',
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
    const data = await response.json();
    return Response.json(data, { status: response.status });
  } catch (error) {
    return Response.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Historical trends API connection failed.',
      },
      { status: 502 }
    );
  }
}
