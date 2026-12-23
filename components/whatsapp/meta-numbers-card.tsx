'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ShieldAlert } from 'lucide-react';
import { adminWhatsappApi } from '@/lib/api';
import { getErrorMessage } from '@/lib/utils';
import type { WaNumberRow, WaOnboardingOverview } from '@/types';
import { META_LEVEL, MetaLevelIcon, MetaStatusPanel, metaWhen } from '@/components/whatsapp/meta-status';

const KEY = ['admin-whatsapp-onboarding'];

function NumberRow({ n }: { n: WaNumberRow }) {
  const qc = useQueryClient();
  const level = n.meta?.level ?? null;
  const [open, setOpen] = useState(level === 'critical' || level === 'warning' || !!n.meta?.stale_disconnect);
  const [note, setNote] = useState<{ error?: string | null; ok?: string | null }>({});
  const check = useMutation({
    mutationFn: async () => (await adminWhatsappApi.metaCheck(n.id)).data as { data: WaOnboardingOverview; check: { repaired: boolean } },
    onSuccess: (res) => {
      qc.setQueryData(KEY, res.data);
      setNote({ ok: res.check.repaired ? 'Checked — Meta says it is connected, so Hontal shows it as connected again.' : 'Checked with Meta.' });
    },
    onError: (e) => {
      const data = (e as { response?: { data?: { data?: WaOnboardingOverview } } })?.response?.data?.data;
      if (data) qc.setQueryData(KEY, data);
      setNote({ error: getErrorMessage(e) ?? 'Meta did not answer; try again later.' });
    },
  });
  return (
    <div className="flex flex-col gap-2 border-b border-gray-100 py-3 last:border-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <button type="button" onClick={() => setOpen(!open)} className="font-semibold text-gray-900 hover:underline">{n.merchant.name ?? `Merchant ${n.merchant.id}`}</button>
        <span>{n.display_phone_number ?? '—'}</span>
        <span className="text-gray-500">{n.verified_name ?? ''}</span>
        <span className="text-xs text-gray-400">{n.connection_type === 'embedded_signup' ? 'Embedded Signup' : 'Manual'}</span>
        <span className={`rounded-full px-2 py-0.5 text-xs ${n.status === 'active' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>Hontal: {n.status}</span>
        {level ? (
          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ${META_LEVEL[level].chip}`}>
            <MetaLevelIcon level={level} className="h-3 w-3" /> Meta: {META_LEVEL[level].label}
          </span>
        ) : <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">Meta: not checked</span>}
        <span className="ml-auto text-xs text-gray-400">Last message event {metaWhen(n.last_webhook_at)}</span>
      </div>
      {open && <MetaStatusPanel meta={n.meta} checking={check.isPending} onCheck={() => { setNote({}); check.mutate(); }} />}
      {note.error && <p className="text-xs text-red-600">{note.error}</p>}
      {note.ok && <p className="text-xs text-green-700">{note.ok}</p>}
    </div>
  );
}

/** Every connected number with what Meta says about it, and Meta's recent notices (bans, restrictions, reviews …) */
export function MetaNumbersCard({ data }: { data: WaOnboardingOverview }) {
  const blocked = data.numbers.filter((n) => n.meta?.level === 'critical');
  const open = data.meta_events.filter((e) => !e.resolved_at && (e.level === 'critical' || e.level === 'warning'));
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-5">
      <div>
        <h2 className="text-lg font-semibold">Meta status of connected numbers</h2>
        <p className="text-xs text-gray-500">
          Meta’s notices arrive by webhook; Hontal also asks Meta about each number when this page or a merchant’s WhatsApp settings open (at most every few hours).
          Blocks and recoveries ring the bell for Hontal admins and the merchant’s admins.
        </p>
      </div>
      {blocked.length > 0 && (
        <p className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          {blocked.length === 1 ? `${blocked[0].merchant.name}’s number is blocked by Meta.` : `${blocked.length} numbers are blocked by Meta.`}
          {' '}The business can request a review in Meta Business Support → Account Overview.
        </p>
      )}
      {data.numbers.length === 0 ? <p className="text-sm text-gray-500">No connected numbers.</p> : (
        <div>{data.numbers.map((n) => <NumberRow key={n.id} n={n} />)}</div>
      )}

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-gray-700">Meta notices{open.length ? ` · ${open.length} open` : ''}</h3>
        {data.meta_events.length === 0 ? <p className="text-sm text-gray-500">None yet.</p> : (
          <ul className="flex max-h-72 flex-col gap-2 overflow-auto text-sm">
            {data.meta_events.map((e) => (
              <li key={e.id} className="flex gap-2">
                <MetaLevelIcon level={e.level} className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="flex-1">
                  <span className="font-medium">{e.merchant ?? 'Not attached yet'}: {e.title}</span>
                  {e.resolved_at && <span className="ml-2 rounded bg-gray-100 px-1.5 text-xs text-gray-600">resolved</span>}
                  {e.detail && <span className="block text-xs text-gray-600">{e.detail}</span>}
                </span>
                <span className="shrink-0 text-xs text-gray-400">{metaWhen(e.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="text-xs text-gray-500">
        Optional, for earlier warnings: in the Meta App Dashboard also subscribe the webhook fields {data.meta_fields.map((f) => <code key={f} className="mx-0.5 break-all rounded bg-gray-100 px-1">{f}</code>)}.
      </p>
    </section>
  );
}
