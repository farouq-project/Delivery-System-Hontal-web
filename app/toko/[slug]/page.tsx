import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Clock, Mail, MapPin, MessageCircle, Package, Phone } from 'lucide-react';

/**
 * A merchant's public business page (app.hontal.id/toko/{slug}): one template for every client,
 * for businesses without a website — e.g. the website Meta asks for when a WhatsApp number is
 * connected. Rendered on the server so it reads without JavaScript. Only published pages exist,
 * with the details the owner left switched on.
 */
const API = process.env.NEXT_PUBLIC_API_URL ?? 'https://api.hontal.id/api/v1';
const APP_URL = 'https://app.hontal.id';

interface BusinessPageData {
  name: string;
  description: string;
  logo_url: string | null;
  brand_color: string | null;
  region: string | null;
  address: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  hours: string | null;
  products: string[];
}

async function load(slug: string): Promise<BusinessPageData | null> {
  if (!/^[a-z0-9-]{3,60}$/i.test(slug)) return null;
  const res = await fetch(`${API}/public/business-pages/${slug.toLowerCase()}`, {
    headers: { Accept: 'application/json' },
    next: { revalidate: 60 },
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Business page unavailable (${res.status})`); // an outage is not "page not found"
  return ((await res.json()) as { data?: BusinessPageData }).data ?? null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const b = await load(slug).catch(() => null);
  if (!b) return { title: 'Halaman tidak ditemukan', robots: { index: false } };
  const title = b.region ? `${b.name} – ${b.region}` : b.name;
  const url = `${APP_URL}/toko/${slug.toLowerCase()}`;
  return {
    title,
    description: b.description,
    alternates: { canonical: url },
    robots: { index: true, follow: true },
    openGraph: { title, description: b.description, type: 'website', url, siteName: b.name, locale: 'id_ID', ...(b.logo_url ? { images: [b.logo_url] } : {}) },
    twitter: { card: 'summary', title, description: b.description },
  };
}

function Row({ icon: Icon, label, children }: { icon: typeof Phone; label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 py-3">
      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-gray-400" aria-hidden />
      <div className="min-w-0">
        <p className="text-xs uppercase tracking-wide text-gray-500">{label}</p>
        <div className="mt-0.5 break-words text-gray-900">{children}</div>
      </div>
    </div>
  );
}

export default async function BusinessPublicPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const b = await load(slug);
  if (!b) notFound();

  const accent = b.brand_color ?? '#16a34a';
  const initials = b.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('');
  const waLink = b.whatsapp ? `https://wa.me/${b.whatsapp}?text=${encodeURIComponent(`Halo ${b.name}, saya ingin memesan.`)}` : null;
  const hasContact = b.phone || b.email || b.address;

  return (
    <div lang="id" className="min-h-full bg-gray-50 text-gray-900">
      <header className="px-4 pb-16 pt-10 text-white" style={{ backgroundColor: accent }}>
        <div className="mx-auto flex max-w-2xl items-center gap-4">
          {b.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={b.logo_url} alt={`Logo ${b.name}`} width={64} height={64} className="h-16 w-16 shrink-0 rounded-2xl bg-white object-contain p-1" />
          ) : (
            <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-white/20 text-2xl font-semibold" aria-hidden>{initials}</span>
          )}
          <div className="min-w-0">
            <h1 className="text-2xl font-bold leading-tight sm:text-3xl">{b.name}</h1>
            {b.region && <p className="mt-1 text-sm text-white/85">{b.region}</p>}
          </div>
        </div>
      </header>

      <main className="mx-auto -mt-10 flex max-w-2xl flex-col gap-4 px-4 pb-10">
        <section className="rounded-2xl bg-white p-5 shadow-sm">
          <p className="leading-relaxed text-gray-700">{b.description}</p>
          {waLink && (
            <a href={waLink} target="_blank" rel="noreferrer"
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-5 py-3 font-semibold text-white hover:bg-[#1eb457] sm:w-auto">
              <MessageCircle className="h-5 w-5" aria-hidden /> Pesan lewat WhatsApp
            </a>
          )}
        </section>

        {hasContact && (
          <section className="rounded-2xl bg-white px-5 py-2 shadow-sm">
            <h2 className="sr-only">Kontak</h2>
            <div className="divide-y divide-gray-100">
              {b.phone && (
                <Row icon={Phone} label="WhatsApp / Telepon">
                  {b.whatsapp ? <a href={`https://wa.me/${b.whatsapp}`} className="hover:underline">{b.phone}</a> : b.phone}
                </Row>
              )}
              {b.email && <Row icon={Mail} label="Email"><a href={`mailto:${b.email}`} className="hover:underline">{b.email}</a></Row>}
              {b.address && <Row icon={MapPin} label="Alamat">{b.address}</Row>}
            </div>
          </section>
        )}

        {b.hours && (
          <section className="rounded-2xl bg-white px-5 py-2 shadow-sm">
            <Row icon={Clock} label="Jam operasional">{b.hours}</Row>
          </section>
        )}

        {b.products.length > 0 && (
          <section className="rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-xs uppercase tracking-wide text-gray-500">
              <Package className="h-4 w-4" aria-hidden /> Produk
            </h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {b.products.map((p) => (
                <li key={p} className="rounded-full border border-gray-200 px-3 py-1 text-sm text-gray-800">{p}</li>
              ))}
            </ul>
          </section>
        )}
      </main>

      <footer className="border-t border-gray-200 bg-white px-4 py-5 text-center text-xs text-gray-500">
        <p>© {new Date().getFullYear()} {b.name}</p>
        <p className="mt-1">
          Halaman bisnis ini dibuat dengan <a href="https://hontal.id" className="font-medium text-gray-700 hover:underline">Hontal</a>
          {' · '}<a href="https://hontal.id/id/privacy" className="hover:underline">Kebijakan Privasi</a>
        </p>
      </footer>
    </div>
  );
}
