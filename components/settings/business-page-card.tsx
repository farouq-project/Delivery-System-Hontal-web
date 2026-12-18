'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import { businessPageApi } from '@/lib/api';
import { getErrorMessage } from '@/lib/utils';
import type { BusinessPageSettings } from '@/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export const BUSINESS_PAGE_KEY = ['business-page'];

const SWITCHES: { key: keyof Pick<BusinessPageSettings, 'show_phone' | 'show_email' | 'show_address' | 'show_hours' | 'show_products'>; label: string }[] = [
  { key: 'show_phone', label: 'WhatsApp / phone number' },
  { key: 'show_email', label: 'Email' },
  { key: 'show_address', label: 'Address' },
  { key: 'show_hours', label: 'Opening hours' },
  { key: 'show_products', label: 'Products (names only)' },
];

/**
 * The public business page (app.hontal.id/toko/…): a free page for a business without a
 * website, e.g. for Meta when connecting WhatsApp. Off until the owner publishes it.
 */
export function BusinessPageCard() {
  const { data, isLoading } = useQuery({
    queryKey: BUSINESS_PAGE_KEY,
    queryFn: async () => (await businessPageApi.get()).data.data as BusinessPageSettings,
  });
  if (isLoading || !data) return <div className="h-40 animate-pulse rounded bg-gray-100" />;
  return <BusinessPageForm page={data} />;
}

function BusinessPageForm({ page }: { page: BusinessPageSettings }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    enabled: page.enabled, slug: page.slug, description: page.description ?? '',
    show_phone: page.show_phone, show_email: page.show_email, show_address: page.show_address, show_hours: page.show_hours, show_products: page.show_products,
  });
  const [note, setNote] = useState<{ error?: string | null; ok?: string | null }>({});
  const save = useMutation({
    mutationFn: async () => (await businessPageApi.update({ ...form, slug: form.slug.trim().toLowerCase(), description: form.description.trim() || null })).data.data as BusinessPageSettings,
    onSuccess: (saved) => {
      qc.setQueryData(BUSINESS_PAGE_KEY, saved);
      qc.invalidateQueries({ queryKey: ['whatsapp', 'overview'] }); // the WhatsApp signup uses the page as website
      setNote({ ok: saved.enabled ? 'Saved. The page is public.' : 'Saved. The page is not public.' });
    },
    onError: (e) => setNote({ error: getErrorMessage(e) ?? 'Could not save.' }),
  });
  const url = `https://app.hontal.id/toko/${form.slug.trim().toLowerCase()}`;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Public business page</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-gray-500">
          A simple page about your business on Hontal. Use it as your website, for example when you connect WhatsApp (Meta asks for one).
          It shows your business name and only the details you switch on below — never any customer data.
        </p>

        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
          <span><span className="font-medium">Publish the page</span><span className="block text-xs text-gray-500">Anyone with the address can open it.</span></span>
        </label>

        <div className="space-y-1">
          <Label htmlFor="bp-slug">Page address</Label>
          <div className="flex items-center gap-1 text-sm">
            <span className="shrink-0 text-gray-500">app.hontal.id/toko/</span>
            <Input id="bp-slug" value={form.slug} maxLength={60} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
          </div>
          <p className="text-xs text-gray-400">Lowercase letters, numbers and dashes.</p>
        </div>

        <div className="space-y-1">
          <Label htmlFor="bp-desc">Short description (optional)</Label>
          <textarea id="bp-desc" rows={2} maxLength={500} value={form.description} placeholder={page.preview.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full resize-none rounded-md border border-input px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring" />
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">Show on the page</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {SWITCHES.map((s) => (
              <label key={s.key} className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="h-4 w-4" checked={form[s.key]} onChange={(e) => setForm({ ...form, [s.key]: e.target.checked })} />
                {s.label}
              </label>
            ))}
          </div>
          <p className="text-xs text-gray-400">Name, phone, email and address come from Company Information above; hours from Operational; products from Inventory.</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" onClick={() => { setNote({}); save.mutate(); }} disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button>
          {page.enabled && (
            <a href={page.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-blue-600 hover:underline">
              <ExternalLink className="h-3.5 w-3.5" /> {page.url.replace('https://', '')}
            </a>
          )}
        </div>
        {note.error && <p className="text-sm text-red-600">{note.error}</p>}
        {note.ok && <p className="text-sm text-green-700">{note.ok}</p>}
        {!page.enabled && form.enabled && <p className="text-xs text-gray-500">After saving, the page is at {url}</p>}
      </CardContent>
    </Card>
  );
}
