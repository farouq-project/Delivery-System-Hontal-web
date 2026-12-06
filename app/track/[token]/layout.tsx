import type { Metadata } from 'next';

// Link previews of a tracking link (WhatsApp, etc.): the order number and the shop's name only,
// never customer details. The page itself is a client component; this server layout adds the tags.
const API = process.env.NEXT_PUBLIC_API_URL ?? 'https://api.hontal.id/api/v1';

interface PreviewData {
  order_number: string;
  merchant_name: string | null;
}

async function previewData(token: string): Promise<PreviewData | null> {
  if (!/^[A-Za-z0-9]{10,64}$/.test(token)) return null; // tracking tokens and ULIDs only
  try {
    const res = await fetch(`${API}/track/${token}/meta`, {
      headers: { Accept: 'application/json' },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null; // unknown, expired or tracking switched off: generic preview
    return ((await res.json()) as { data?: PreviewData }).data ?? null;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const data = await previewData(token);
  const shop = data?.merchant_name ?? null;
  const title = data ? `Lacak pesanan ${data.order_number}${shop ? ` – ${shop}` : ''}` : 'Lacak pesanan';
  const description = shop
    ? `Status pengiriman dan perkiraan waktu tiba pesanan Anda dari ${shop}.`
    : 'Status pengiriman dan perkiraan waktu tiba pesanan Anda.';

  return {
    title,
    description,
    openGraph: { title, description, type: 'website', siteName: shop ?? 'Hontal' },
    twitter: { card: 'summary', title, description },
    robots: { index: false, follow: false }, // tracking pages are private links
  };
}

export default function TrackLayout({ children }: { children: React.ReactNode }) {
  return children;
}
