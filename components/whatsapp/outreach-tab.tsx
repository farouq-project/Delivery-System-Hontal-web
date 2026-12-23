'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { outreachApi } from '@/lib/api';
import { getErrorMessage } from '@/lib/utils';
import type { OutreachOverview, OutreachPromo } from '@/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

const KEY = ['wa-outreach'];

/** WhatsApp → Follow-up & promo (owner): the switch, Hontal's rules, the texts and the promos */
export function OutreachTab() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: KEY, queryFn: async () => (await outreachApi.overview()).data.data as OutreachOverview });
  const [note, setNote] = useState<{ error?: string | null; ok?: string | null }>({});
  const [texts, setTexts] = useState<{ follow_up_text: string; opt_in_text: string } | null>(null);
  const [editing, setEditing] = useState<Partial<OutreachPromo> | null>(null);
  const done = (ok: string) => (res: { data: { data: OutreachOverview } }) => { qc.setQueryData(KEY, res.data.data); qc.invalidateQueries({ queryKey: ['features'] }); setNote({ ok }); };
  const failed = (e: unknown) => setNote({ error: getErrorMessage(e) ?? 'Could not save.' });
  const save = useMutation({ mutationFn: (d: Record<string, unknown>) => outreachApi.update(d), onSuccess: done('Saved.'), onError: failed });
  const savePromo = useMutation({
    mutationFn: (p: Partial<OutreachPromo>) => outreachApi.savePromo({ name: p.name, body: p.body, active: p.active ?? true, starts_on: p.starts_on || null, ends_on: p.ends_on || null }, p.id),
    onSuccess: (res) => { done('Promo saved.')(res); setEditing(null); }, onError: failed,
  });
  const stopPromo = useMutation({ mutationFn: (id: number) => outreachApi.deletePromo(id), onSuccess: done('Promo stopped.'), onError: failed });

  if (isLoading || !data) return <div className="h-40 animate-pulse rounded bg-gray-100" />;
  const t = texts ?? { follow_up_text: data.settings.follow_up_text ?? '', opt_in_text: data.settings.opt_in_text ?? '' };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">Follow-up & promo from your WhatsApp</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-0.5 h-4 w-4" checked={data.settings.enabled} disabled={save.isPending}
              onChange={(e) => save.mutate({ enabled: e.target.checked })} />
            <span>
              <span className="font-medium">Let your admins send follow-ups and promos from CRM</span>
              <span className="block text-xs text-gray-500">
                The “Follow up today” list gets a “Send WA” button: Hontal prepares the text and opens the chat, your admin presses send in your
                WhatsApp Business app. No Meta template and no message cost.
              </span>
            </span>
          </label>
          <ul className="list-disc space-y-0.5 rounded-md bg-gray-50 py-2 pl-8 pr-3 text-xs text-gray-600">
            <li>Only between {data.rules.window.start} and {data.rules.window.end}.</li>
            <li>A follow-up at most once per customer every {data.rules.interval_days} days.</li>
            <li>Promos only to customers who answered yes to “boleh kirim info promo?”; at most one promo per customer every {data.rules.interval_days} days, never the same promo twice.</li>
            <li>A customer who replies STOP (or “jangan kirim lagi”) gets nothing more.</li>
            <li>Hontal marks a message sent when it goes out from your WhatsApp Business app.</li>
          </ul>
          <p className="text-xs text-gray-500">
            Last {data.rules.interval_days} days: {data.last_30_days.follow_up} follow-ups · {data.last_30_days.opt_in} promo questions · {data.last_30_days.promo} promos ·
            {' '}{data.last_30_days.confirmed} confirmed sent · customers who said yes: {data.consents.yes}, said no: {data.consents.no}
          </p>
          {note.error && <p className="text-red-600">{note.error}</p>}
          {note.ok && <p className="text-green-700">{note.ok}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">Texts</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p className="text-xs text-gray-500">Use {'{nama}'} (customer), {'{toko}'} (your shop) and {'{produk}'} (their last order). Leave empty for Hontal’s text.</p>
          {([['follow_up_text', 'Follow-up'], ['opt_in_text', 'Asking “boleh kirim info promo?”']] as const).map(([k, label]) => (
            <label key={k} className="flex flex-col gap-1">
              <span className="font-medium">{label}</span>
              <textarea rows={3} value={t[k]} placeholder={data.defaults[k]} onChange={(e) => setTexts({ ...t, [k]: e.target.value })}
                className="rounded-md border border-gray-300 px-3 py-2" />
            </label>
          ))}
          <Button type="button" disabled={save.isPending || !texts} onClick={() => save.mutate({ follow_up_text: t.follow_up_text || null, opt_in_text: t.opt_in_text || null })}>
            Save texts
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">Promos</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          {editing ? (
            <div className="space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-3">
              <input value={editing.name ?? ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="Name (only you see it), e.g. Promo Natal"
                className="w-full rounded-md border border-gray-300 px-3 py-2" />
              <textarea rows={4} value={editing.body ?? ''} onChange={(e) => setEditing({ ...editing, body: e.target.value })}
                placeholder="Halo kak {nama}, telur diskon 10% sampai 31 Desember di {toko} 🎄 Mau dipesankan?" className="w-full rounded-md border border-gray-300 px-3 py-2" />
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span>From</span><input type="date" value={editing.starts_on ?? ''} onChange={(e) => setEditing({ ...editing, starts_on: e.target.value })} className="rounded border border-gray-300 px-2 py-1" />
                <span>until</span><input type="date" value={editing.ends_on ?? ''} onChange={(e) => setEditing({ ...editing, ends_on: e.target.value })} className="rounded border border-gray-300 px-2 py-1" />
              </div>
              <div className="flex gap-2">
                <Button type="button" disabled={savePromo.isPending || !editing.name?.trim() || !editing.body?.trim()} onClick={() => savePromo.mutate(editing)}>Save promo</Button>
                <Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
              </div>
            </div>
          ) : <Button type="button" variant="outline" onClick={() => setEditing({ active: true })}>New promo</Button>}
          {data.promos.length === 0 ? <p className="text-gray-500">No promos yet.</p> : (
            <ul className="divide-y divide-gray-100">
              {data.promos.map((p) => (
                <li key={p.id} className="py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{p.name} {!p.active && <span className="ml-1 rounded bg-gray-100 px-1.5 text-xs text-gray-500">stopped</span>}</span>
                    <span className="flex gap-1">
                      <button type="button" className="rounded border border-gray-300 px-2 py-0.5 text-xs" onClick={() => setEditing(p)}>Edit</button>
                      {p.active && <button type="button" className="rounded border border-gray-300 px-2 py-0.5 text-xs" disabled={stopPromo.isPending} onClick={() => stopPromo.mutate(p.id)}>Stop</button>}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap text-xs text-gray-600">{p.body}</p>
                  <p className="text-[11px] text-gray-400">{p.starts_on || p.ends_on ? `${p.starts_on ?? '…'} – ${p.ends_on ?? '…'} · ` : ''}{p.sent} sent · {p.confirmed} confirmed</p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
