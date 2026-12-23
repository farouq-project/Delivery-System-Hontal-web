'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileUp, Trash2 } from 'lucide-react';
import { adminChatDataApi } from '@/lib/api';
import { getErrorMessage } from '@/lib/utils';
import type { ChatDataOverview, ChatImportPreview } from '@/types';
import { ExportPanel } from '@/components/chat-data/export-panel';

const PURPOSES = [
  { value: 'training', label: 'Bot training (anonymized, needs consent)' },
  { value: 'merchant_request', label: 'The merchant asked for a copy' },
];
const ACTIONS: Record<string, string> = {
  export: 'Export', import: 'Import', delete_batch: 'Deleted an import', delete_all: 'Owner deleted all chats', settings: 'Settings',
  analysis: 'Analysis', drafts: 'Drafts', evaluation: 'Evaluation',
};
const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) : '—');

export function Section({ title, children, hint }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border border-gray-200 bg-white p-4">
      <div>
        <h2 className="font-semibold text-gray-900">{title}</h2>
        {hint && <p className="text-xs text-gray-500">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

const btn = 'rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium hover:bg-gray-50 disabled:opacity-50';
const primary = 'rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50';

/** Hontal admin → Chat data → Data: Hontal's switches, import, export, import batches, audit log */
export function AdminDataTab({ merchantId }: { merchantId: number }) {
  const qc = useQueryClient();
  const key = ['admin-chat-data', merchantId];
  const { data, isLoading } = useQuery({ queryKey: key, queryFn: async () => (await adminChatDataApi.merchant(merchantId)).data.data as ChatDataOverview });
  const [error, setError] = useState<string | null>(null);
  // null = show the saved value
  const [limit, setLimit] = useState<string | null>(null);

  const settings = useMutation({
    mutationFn: async (patch: Record<string, unknown>) => (await adminChatDataApi.settings(merchantId, patch)).data.data as ChatDataOverview,
    onSuccess: (d) => { qc.setQueryData(key, d); qc.invalidateQueries({ queryKey: ['bot-training', merchantId] }); setError(null); setLimit(null); },
    onError: (e) => setError(getErrorMessage(e)),
  });
  const removeBatch = useMutation({
    mutationFn: async (id: number) => adminChatDataApi.deleteBatch(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
    onError: (e) => setError(getErrorMessage(e)),
  });

  if (isLoading || !data) return <div className="h-40 animate-pulse rounded bg-gray-100" />;
  const s = data.settings;
  const c = data.counts;
  const shownLimit = limit ?? String(s.media_limit_mb);
  const toggle = (field: 'shadow_mode' | 'kb_live', on: boolean, text: string) => {
    if (window.confirm(text)) settings.mutate({ [field]: on });
  };

  return (
    <div className="space-y-4">
      <Section title="Stored chats">
        <div className="grid gap-2 text-sm sm:grid-cols-5">
          <Stat label="Live messages" value={c.live.toLocaleString('id-ID')} />
          <Stat label="Customers" value={c.live_customers.toLocaleString('id-ID')} />
          <Stat label="History sync" value={c.history.toLocaleString('id-ID')} />
          <Stat label="Imported" value={c.imported.toLocaleString('id-ID')} />
          <Stat label="Media" value={`${c.media_files} · ${c.media_mb} MB`} />
        </div>
        <p className="text-xs text-gray-500">First message {when(c.first_at)} · last automatic clean-up {when(s.pruned_at)}</p>
      </Section>

      <Section title="Settings" hint="Consent and retention belong to the owner (WhatsApp → Chat data); Hontal only reads them here.">
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          <p>Owner consent for bot training: <b className={s.training_consent ? 'text-green-700' : 'text-gray-700'}>{s.training_consent ? 'Yes' : 'No'}</b>{s.consent_changed_at ? ` (since ${when(s.consent_changed_at)})` : ''}</p>
          <p>Keeps chats for: <b>{s.retention_months} months</b></p>
        </div>
        <div className="space-y-3 border-t border-gray-100 pt-3 text-sm">
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-0.5 h-4 w-4" checked={s.shadow_mode} disabled={settings.isPending || (!s.training_consent && !s.shadow_mode)}
              onChange={(e) => toggle('shadow_mode', e.target.checked, e.target.checked
                ? 'Switch shadow mode ON? The bot drafts a reply to each new customer message (AI cost per message) but never sends it.'
                : 'Switch shadow mode OFF?')} />
            <span><b>Shadow mode</b> — the bot drafts a reply for every customer message and never sends it; compare it with the admin&apos;s reply in Bot training.
              {!s.training_consent && <span className="block text-xs text-amber-700">Needs the owner&apos;s consent first.</span>}</span>
          </label>
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-0.5 h-4 w-4" checked={s.kb_live} disabled={settings.isPending}
              onChange={(e) => toggle('kb_live', e.target.checked, e.target.checked
                ? 'Let the LIVE bot answer with the approved knowledge base entries of this merchant? (Only when the merchant\'s bot itself is on.)'
                : 'Stop the live bot from using the knowledge base?')} />
            <span><b>Live bot uses the approved knowledge base</b> — only entries with status &quot;active&quot;; drafts never reach customers.</span>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <span>Media storage limit</span>
            <input type="number" min={0} max={51200} value={shownLimit} onChange={(e) => setLimit(e.target.value)} className="w-28 rounded-md border border-gray-300 px-2 py-1.5" />
            <span>MB</span>
            <button type="button" className={btn} disabled={settings.isPending || shownLimit === '' || Number(shownLimit) === s.media_limit_mb}
              onClick={() => settings.mutate({ media_limit_mb: Number(shownLimit) })}>Save</button>
            <span className="text-xs text-gray-500">0 = keep no media files (text is always kept).</span>
          </div>
          {error && <p className="text-red-600">{error}</p>}
        </div>
      </Section>

      <Section title="Import a WhatsApp chat export" hint="WhatsApp → chat → ⋮ → More → Export chat (.txt or .zip, Android or iPhone). Kept apart from live chats; needs the owner's consent.">
        {s.training_consent
          ? <ImportBox merchantId={merchantId} onSaved={() => qc.invalidateQueries({ queryKey: key })} />
          : <p className="text-sm text-amber-700">The owner has not allowed Hontal to use this business&apos;s chats, so imports are closed.</p>}
      </Section>

      <Section title="Export">
        <ExportPanel purposes={PURPOSES} fileHint={`chats-${merchantId}`}
          preview={(d) => adminChatDataApi.exportPreview(merchantId, d)} download={(d) => adminChatDataApi.exportFile(merchantId, d)} />
      </Section>

      <Section title="Imported chat exports">
        {data.batches.length === 0 ? <p className="text-sm text-gray-500">None.</p> : (
          <ul className="divide-y divide-gray-100 text-sm">
            {data.batches.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <b>{b.chat_title ?? b.files.join(', ')}</b> · {Object.entries(b.counts).map(([k, v]) => `${v} ${k}`).join(', ')}
                  <span className="block text-xs text-gray-500">{when(b.first_at)} – {when(b.last_at)} · imported {when(b.created_at)}</span>
                </span>
                <button type="button" className={btn} disabled={removeBatch.isPending}
                  onClick={() => { if (window.confirm('Delete this import and its messages?')) removeBatch.mutate(b.id); }}>
                  <Trash2 className="inline h-4 w-4" /> Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Audit log" hint="Every export, import and setting change for this merchant.">
        {data.audits.length === 0 ? <p className="text-sm text-gray-500">Nothing yet.</p> : (
          <ul className="divide-y divide-gray-100 text-sm">
            {data.audits.map((a) => (
              <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>{ACTIONS[a.action] ?? a.action}{a.purpose ? ` · ${a.purpose}` : ''}
                  {a.details && <span className="ml-1 text-xs text-gray-500">{summary(a.details)}</span>}</span>
                <span className="text-gray-500">{a.by ?? '—'} · {when(a.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-md bg-gray-50 p-3"><p className="text-xs text-gray-500">{label}</p><p className="font-semibold">{value}</p></div>;
}

function summary(d: Record<string, unknown>) {
  const parts: string[] = [];
  if ('rows' in d) parts.push(`${d.rows} rows`);
  if ('anonymized' in d) parts.push(d.anonymized ? 'anonymized' : 'NOT anonymized');
  if ('format' in d) parts.push(String(d.format));
  if ('messages' in d) parts.push(`${d.messages} messages`);
  if ('cost_usd' in d) parts.push(`$${Number(d.cost_usd).toFixed(4)}`);
  return parts.join(' · ');
}

/** Upload → preview with counts → choose the business's own senders → save */
function ImportBox({ merchantId, onSaved }: { merchantId: number; onSaved: () => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [preview, setPreview] = useState<ChatImportPreview | null>(null);
  const [business, setBusiness] = useState<string[]>([]);
  const [order, setOrder] = useState<'dmy' | 'mdy'>('dmy');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});

  const show = (p: ChatImportPreview) => { setPreview(p); setBusiness(p.suggested_business); setOrder(p.date_order); };
  const call = async (fn: () => Promise<void>) => {
    setBusy(true); setMsg({});
    try { await fn(); } catch (e) { setMsg({ error: getErrorMessage(e) ?? 'Failed.' }); }
    setBusy(false);
  };

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <input type="file" multiple accept=".txt,.zip,text/plain,application/zip" onChange={(e) => { setFiles(Array.from(e.target.files ?? [])); setPreview(null); setMsg({}); }} />
        <button type="button" className={primary} disabled={busy || files.length === 0}
          onClick={() => call(async () => show((await adminChatDataApi.importPreview(merchantId, files)).data.data))}>
          <FileUp className="inline h-4 w-4" /> {busy && !preview ? 'Reading…' : 'Read files'}
        </button>
      </div>
      {msg.error && <p className="text-red-600">{msg.error}</p>}
      {msg.ok && <p className="text-green-700">{msg.ok}</p>}
      {preview && (
        <div className="space-y-3 rounded-lg border border-blue-100 bg-blue-50/40 p-3">
          <p><b>{preview.messages.toLocaleString('id-ID')} messages</b> in {preview.threads.length} chat(s) · {when(preview.first_at)} – {when(preview.last_at)}</p>
          <p className="text-gray-700">{Object.entries(preview.types).map(([k, v]) => `${v} ${k}`).join(' · ')}</p>
          {preview.warnings.map((w) => <p key={w} className="text-amber-700">{w}</p>)}
          <div className="flex flex-wrap items-center gap-2">
            <span>Dates are</span>
            <select value={order} disabled={busy} className="rounded-md border border-gray-300 px-2 py-1"
              onChange={(e) => { const v = e.target.value as 'dmy' | 'mdy'; setOrder(v); call(async () => show((await adminChatDataApi.importAgain(merchantId, preview.token, v)).data.data)); }}>
              <option value="dmy">day/month/year (Indonesia)</option>
              <option value="mdy">month/day/year (US)</option>
            </select>
            {preview.ambiguous && <span className="text-xs text-amber-700">Could not tell from the file: check the dates in the sample.</span>}
          </div>
          <div>
            <p className="font-medium">Which senders are the business (admin)? The others count as customers.</p>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
              {preview.senders.map((s) => (
                <label key={s.name} className="flex items-center gap-2">
                  <input type="checkbox" className="h-4 w-4" checked={business.includes(s.name)}
                    onChange={(e) => setBusiness(e.target.checked ? [...business, s.name] : business.filter((x) => x !== s.name))} />
                  {s.name} <span className="text-xs text-gray-500">({s.messages})</span>
                </label>
              ))}
            </div>
          </div>
          <div className="max-h-64 overflow-auto rounded-md border border-gray-200 bg-white">
            <table className="w-full text-xs">
              <tbody className="divide-y divide-gray-100">
                {preview.sample.map((m, i) => (
                  <tr key={i} className="align-top">
                    <td className="whitespace-nowrap px-2 py-1 text-gray-500">{m.sent_at ? when(m.sent_at) : ''}</td>
                    <td className="whitespace-nowrap px-2 py-1">{m.sender ?? 'system'}</td>
                    <td className="px-2 py-1 text-gray-500">{m.type}</td>
                    <td className="whitespace-pre-wrap px-2 py-1">{m.body}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex gap-2">
            <button type="button" className={primary} disabled={busy || business.length === 0}
              onClick={() => call(async () => {
                const res = (await adminChatDataApi.importSave(merchantId, { token: preview.token, business_senders: business, date_order: order })).data.data;
                setPreview(null); setFiles([]);
                setMsg({ ok: `Saved: ${Object.entries(res.counts as Record<string, number>).map(([k, v]) => `${v} ${k}`).join(', ')}.` });
                onSaved();
              })}>{busy ? 'Saving…' : `Save ${preview.messages.toLocaleString('id-ID')} messages`}</button>
            <button type="button" className={btn} onClick={() => setPreview(null)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
