import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const baseUrl = process.env.KRUSHIK_API_URL || 'http://127.0.0.1:3001';
    const response = await fetch(
      `${baseUrl}/api/v1/market-intelligence/source-health`,
      {
        method: 'GET',
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      },
    );
    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error
          ? error.message
          : 'Source health API connection failed.',
      },
      { status: 502 },
    );
  }
}
