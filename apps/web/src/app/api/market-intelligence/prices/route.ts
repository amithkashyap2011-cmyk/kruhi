export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const incoming = new URL(request.url);
  const page = incoming.searchParams.get('page') ?? '1';
  const limit = incoming.searchParams.get('limit') ?? '100';
  const market = incoming.searchParams.get('market');
  const commodity = incoming.searchParams.get('commodity');

  if (!/^\d+$/.test(page) || Number(page) < 1) {
    return Response.json(
      { success: false, error: 'page must be a positive integer.' },
      { status: 400 },
    );
  }

  if (!/^\d+$/.test(limit) || Number(limit) < 1 || Number(limit) > 100) {
    return Response.json(
      { success: false, error: 'limit must be between 1 and 100.' },
      { status: 400 },
    );
  }

  for (const [name, value] of [['market', market], ['commodity', commodity]] as const) {
    if (value !== null && (value.trim().length < 1 || value.length > 100)) {
      return Response.json(
        { success: false, error: `${name} must contain between 1 and 100 characters.` },
        { status: 400 },
      );
    }
  }

  const baseUrl = process.env.KRUSHIK_API_URL || 'http://127.0.0.1:3001';
  const upstream = new URL(
    '/api/v1/market-intelligence/prices',
    baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`,
  );

  upstream.searchParams.set('page', page);
  upstream.searchParams.set('limit', limit);
  if (market) upstream.searchParams.set('market', market.trim());
  if (commodity) upstream.searchParams.set('commodity', commodity.trim());

  try {
    const response = await fetch(upstream.toString(), {
      method: 'GET',
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
    const payload = await response.json();
    return Response.json(payload, { status: response.status });
  } catch (error) {
    return Response.json(
      {
        success: false,
        error: error instanceof Error
          ? error.message
          : 'Verified market prices API connection failed.',
      },
      { status: 502 },
    );
  }
}
