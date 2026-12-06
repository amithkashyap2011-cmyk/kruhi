import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Agricultural Market Blog & Farmer Advisories',
  description:
    'SEO-optimized crop price guides, APMC & MAMCOS mandi tutorials, and agronomy insights from KRUSHIK AI.',
  alternates: {
    canonical: '/blog',
  },
  openGraph: {
    title: 'KRUSHIK AI Blog | Agricultural Market Intelligence',
    description:
      'Crop price guides, APMC & MAMCOS tutorials, and seasonal advisories for Indian farmers and FPOs.',
    type: 'website',
  },
};

const PUBLIC_POSTS = [
  {
    slug: 'read-apmc-mamcos-arecanut-modal-prices',
    title: 'How to Read APMC & MAMCOS Arecanut Modal Prices Before Selling',
    category: 'Market Guide',
    publishedAt: '2026-12-05',
    readTime: '4 min read',
    excerpt:
      'Learn how farmers compare modal, minimum, and maximum arecanut rates across Karnataka mandis before choosing when to sell.',
  },
  {
    slug: 'post-harvest-moisture-management-rashi-grade',
    title: 'Post-Harvest Moisture Management for Better Rashi Grade Realization',
    category: 'Agronomy',
    publishedAt: '2026-12-04',
    readTime: '3 min read',
    excerpt:
      'Practical drying and storage checklist for Karnataka growers to protect kernel quality and avoid price deductions.',
  },
];

export default function BlogPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    name: 'KRUSHIK AI Market & Agronomy Blog',
    description:
      'Verified mandi price literacy, post-harvest best practices, and agritech insights for India.',
    blogPost: PUBLIC_POSTS.map((p) => ({
      '@type': 'BlogPosting',
      headline: p.title,
      datePublished: p.publishedAt,
      articleSection: p.category,
      description: p.excerpt,
      author: {
        '@type': 'Organization',
        name: 'KRUSHIK AI',
      },
    })),
  };

  return (
    <main
      style={{
        minHeight: '100vh',
        backgroundColor: '#f3f6ef',
        color: '#142414',
        padding: '24px 16px 48px',
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <div style={{ maxWidth: 880, margin: '0 auto' }}>
        <header style={{ marginBottom: 24 }}>
          <nav aria-label="Breadcrumb" style={{ fontSize: 12, marginBottom: 10 }}>
            <Link href="/" style={{ color: '#203b24', fontWeight: 700 }}>
              Home
            </Link>
            {' / '}
            <span>Blog &amp; Advisories</span>
          </nav>
          <div style={{ fontSize: 11, fontWeight: 900, color: '#5b9634', letterSpacing: 1 }}>
            KRUSHIK AI · FARMER KNOWLEDGE HUB
          </div>
          <h1 style={{ fontSize: 30, fontWeight: 900, margin: '6px 0' }}>
            Agricultural Market Blog &amp; Advisories
          </h1>
          <p style={{ fontSize: 14, color: '#5e6f5d', margin: 0 }}>
            Mobile-first market guides, mandi literacy, and seasonal crop insights.
          </p>
        </header>

        <section
          aria-label="Published Articles"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: 16,
          }}
        >
          {PUBLIC_POSTS.map((post) => (
            <article
              key={post.slug}
              style={{
                backgroundColor: '#ffffff',
                border: '1px solid #dce7da',
                borderRadius: 18,
                padding: 18,
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 800, color: '#5b9634' }}>
                {post.category.toUpperCase()} · {post.publishedAt} · {post.readTime}
              </div>
              <h2 style={{ fontSize: 18, fontWeight: 900, margin: '8px 0' }}>
                {post.title}
              </h2>
              <p style={{ fontSize: 13, color: '#5e6f5d', lineHeight: 1.6, margin: 0 }}>
                {post.excerpt}
              </p>
            </article>
          ))}
        </section>
      </div>
    </main>
  );
}
