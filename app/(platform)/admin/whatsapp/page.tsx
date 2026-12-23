'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, RefreshCw, Search } from 'lucide-react';
import { adminWhatsappApi } from '@/lib/api';
import { getErrorMessage } from '@/lib/utils';
import { WhatsAppSignupButton } from '@/components/settings/whatsapp-signup-button';
import { MetaNumbersCard } from '@/components/whatsapp/meta-numbers-card';
import type { WaOnboardingOverview, WaOnboardingRow, WaTemplateCopyResult } from '@/types';

const KEY = ['admin-whatsapp-onboarding'];

const STATUS: Record<WaOnboardingRow['status'], string> = {
  detected: 'bg-amber-100 text-amber-800', attached: 'bg-green-100 text-green-700',
  removed: 'bg-red-100 text-red-700', ignored: 'bg-gray-100 text-gray-600',
};
const SOURCE: Record<WaOnboardingRow['source'], string> = { embedded_signup: 'Signup', webhook: 'Webhook', api: 'Shared list' };

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) + ' WIB' : '—');

function Note({ error, ok }: { error?: string | null; ok?: string | null }) {
  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (ok) return <p className="text-sm text-green-700">{ok}</p>;
  return null;
}

/** Hontal's Meta app: IDs, write-only secrets, Embedded Signup version and who may use it */
function MetaCard({ data }: { data: WaOnboardingOverview }) {
  const qc = useQueryClient();
  const m = data.meta;
  const [form, setForm] = useState({ app_id: m.app_id ?? '', config_id: m.config_id ?? '', business_id: m.business_id ?? '', app_secret: '', system_token: '' });
  const [note, setNote] = useState<{ error?: string | null; ok?: string | null }>({});
  const save = useMutation({
    mutationFn: async (extra: Record<string, unknown>) => (await adminWhatsappApi.saveMeta({ ...form, ...extra })).data.data as WaOnboardingOverview,
    onSuccess: (d) => { qc.setQueryData(KEY, d); setForm((f) => ({ ...f, app_secret: '', system_token: '' })); setNote({ ok: 'Saved.' }); },
    onError: (e) => setNote({ error: getErrorMessage(e) }),
  });
  const chip = (ok: boolean, label: string) => (
    <span className={`rounded-full px-2 py-0.5 text-xs ${ok ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>{ok ? '✓' : '•'} {label}</span>
  );
  const field = (key: keyof typeof form, label: string, secret = false, placeholder = '') => (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-gray-700">{label}</span>
      <input type={secret ? 'password' : 'text'} autoComplete="off" inputMode={secret ? undefined : 'numeric'} value={form[key]} placeholder={placeholder}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })} className="rounded-md border border-gray-300 px-3 py-2" />
    </label>
  );
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-2 text-lg font-semibold">Hontal’s Meta app</h2>
        {chip(!!m.app_id, 'App ID')}{chip(!!m.config_id, 'Configuration ID')}{chip(!!m.business_id, 'Business ID')}
        {chip(m.has_app_secret, m.app_secret_from_env ? 'App secret (.env)' : 'App secret')}{chip(m.has_system_token, 'System user token')}
      </div>
      <p className="text-xs text-gray-500">
        Secrets are stored encrypted and never shown again; leave a secret field empty to keep it. They can also be loaded from a file on the
        server with <code>php artisan whatsapp:meta-credentials --stdin --check</code>.
      </p>
      <div className="grid gap-3 md:grid-cols-3">
        {field('app_id', 'App ID')}
        {field('config_id', 'Facebook Login for Business configuration ID')}
        {field('business_id', 'Hontal business portfolio ID')}
        {field('app_secret', 'App secret', true, m.has_app_secret ? 'Saved — empty keeps it' : '')}
        {field('system_token', 'System user token (Hontal)', true, m.has_system_token ? 'Saved — empty keeps it' : '')}
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-gray-700">Embedded Signup version</span>
          <select value={m.version} onChange={(e) => save.mutate({ version: e.target.value })} className="rounded-md border border-gray-300 px-3 py-2">
            <option value="v4">v4 (business app numbers via featureType)</option>
            <option value="v5">v5 (business app numbers by default)</option>
          </select>
        </label>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1 h-4 w-4" checked={m.open_to_merchants} onChange={(e) => save.mutate({ open_to_merchants: e.target.checked })} />
        <span>
          Merchant owners can use “Hubungkan WhatsApp” <span className="text-gray-500">— switch on after Meta approves the app (advanced access); until then the
          button shows a note that only Hontal admins can use it.</span>
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={save.isPending} onClick={() => { setNote({}); save.mutate({}); }}
          className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{save.isPending ? 'Saving…' : 'Save'}</button>
        <Note {...note} />
      </div>
      <div className="rounded-lg bg-gray-50 p-3 text-xs text-gray-600">
        <p>Webhook (App Dashboard → WhatsApp → Configuration): <code>{m.webhook_url}</code></p>
        <p className="mt-1">Subscribe the fields: {m.webhook_fields.map((f) => <code key={f} className="mr-1.5 break-all">{f}</code>)}</p>
      </div>
    </section>
  );
}

function Checklist({ row }: { row: WaOnboardingRow }) {
  return (
    <ul className="flex flex-col gap-1.5 rounded-lg border border-gray-200 px-4 py-3">
      {row.checklist.map((c) => (
        <li key={c.key} className="flex gap-2 text-sm">
          <span className={c.ok === true ? 'text-green-600' : c.ok === false ? 'text-red-600' : 'text-gray-400'}>{c.ok === true ? '✓' : c.ok === false ? '✗' : '•'}</span>
          <div><p className="font-medium">{c.label}</p><p className="text-xs text-gray-500">{c.detail}</p></div>
        </li>
      ))}
    </ul>
  );
}

function OnboardingCard({ row, merchants }: { row: WaOnboardingRow; merchants: WaOnboardingOverview['merchants'] }) {
  const qc = useQueryClient();
  const [merchantId, setMerchantId] = useState<number | ''>(row.merchant?.id ?? row.requested_for?.id ?? '');
  const [picked, setNumberId] = useState(row.phone_number_id ?? '');
  // The numbers load with a refresh: until one is picked, the first one
  const numberId = picked || row.phone_numbers[0]?.id || '';
  const [pin, setPin] = useState('');
  const [replace, setReplace] = useState(false);
  const [note, setNote] = useState<{ error?: string | null; ok?: string | null }>({});
  const [results, setResults] = useState<WaTemplateCopyResult[] | null>(row.template_results?.results ?? null);

  const run = (fn: () => Promise<{ data: { data: WaOnboardingOverview; results?: WaTemplateCopyResult[] } }>, ok: string) => ({
    mutationFn: fn,
    onSuccess: (res: { data: { data: WaOnboardingOverview; results?: WaTemplateCopyResult[] } }) => {
      qc.setQueryData(KEY, res.data.data);
      if (res.data.results) setResults(res.data.results);
      setNote({ ok });
    },
    onError: (e: unknown) => {
      const d = (e as { response?: { data?: { data?: WaOnboardingOverview } } })?.response?.data?.data;
      if (d) qc.setQueryData(KEY, d);
      setNote({ error: getErrorMessage(e) });
    },
  });
  const refresh = useMutation(run(() => adminWhatsappApi.refresh(row.id), 'Refreshed from Meta.'));
  const attach = useMutation(run(() => adminWhatsappApi.attach(row.id, {
    merchant_id: Number(merchantId), phone_number_id: numberId || null, pin: pin || null, replace,
  }), 'Attached. Check the list below.'));
  const sync = useMutation(run(() => adminWhatsappApi.sync(row.id), 'Requested. Contacts and chats arrive by webhook over the next minutes; ask the client to keep the WhatsApp Business app open.'));
  const copy = useMutation(run(() => adminWhatsappApi.copyTemplates(row.id), 'Templates submitted. Meta reviews them, usually within minutes to a day.'));
  const statuses = useMutation(run(() => adminWhatsappApi.templates(row.id), 'Status refreshed.'));
  const ignore = useMutation(run(() => adminWhatsappApi.ignore(row.id), 'Ignored.'));

  const number = row.phone_numbers.find((n) => n.id === numberId);
  const needsPin = !!number && number.is_on_biz_app !== true && number.platform_type !== 'CLOUD_API';
  const target = merchants.find((m) => m.id === merchantId);
  const otherNumber = target?.account && target.account.display_phone_number !== number?.display_phone_number;
  const busy = refresh.isPending || attach.isPending || sync.isPending || copy.isPending || statuses.isPending || ignore.isPending;

  return (
    <article className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[row.status]}`}>{row.status}</span>
            <p className="font-semibold text-gray-900">{row.verified_name ?? row.waba_name ?? 'WhatsApp account'}</p>
            <p className="text-gray-700">{row.display_phone_number ?? ''}</p>
            {row.is_on_biz_app != null && (
              <span className={`rounded-full px-2 py-0.5 text-xs ${row.is_on_biz_app ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-600'}`}>
                {row.is_on_biz_app ? 'WhatsApp Business app (coexistence)' : 'Cloud API only'}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-gray-500">
            WABA {row.waba_id} · portfolio {row.owner_business_id ?? '?'} · {SOURCE[row.source]} · {when(row.onboarded_at ?? row.created_at)}
            {row.requested_for && <> · asked by {row.requested_for.name}</>}
            {row.merchant && <> · attached to <b>{row.merchant.name}</b></>}
            {row.last_event && <> · {row.last_event}</>}{row.removed_reason && <> ({row.removed_reason})</>}
          </p>
          {!row.has_token && <p className="mt-1 text-xs text-amber-700">No business token yet: Refresh fetches it with Hontal’s system user token.</p>}
          {row.last_error && <p className="mt-1 text-xs text-red-600">{row.last_error}</p>}
        </div>
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={() => { setNote({}); refresh.mutate(); }} className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-1.5 text-sm disabled:opacity-50">
            <RefreshCw className={`h-3.5 w-3.5 ${refresh.isPending ? 'animate-spin' : ''}`} /> Refresh
          </button>
          {row.status !== 'attached' && row.status !== 'ignored' && (
            <button type="button" disabled={busy} onClick={() => { if (confirm('Hide this account from the list?')) ignore.mutate(); }} className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-600 disabled:opacity-50">Ignore</button>
          )}
        </div>
      </div>

      {row.status === 'removed' && row.merchant && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          Meta ended this connection{row.removed_reason ? ` (${row.removed_reason})` : ''}{row.last_event === 'ACCOUNT_RECONNECTED' ? ' and later reconnected it' : ''}.
          {' '}Press Refresh: when Meta reports the number as connected, it is attached to {row.merchant.name} again — nothing is sent and no setting changes.
        </p>
      )}

      {(row.status === 'detected' || row.status === 'attached') && (
        <form className="grid gap-3 rounded-lg bg-gray-50 p-4 md:grid-cols-4" onSubmit={(e) => { e.preventDefault(); setNote({}); attach.mutate(); }}>
          <label className="flex flex-col gap-1 text-sm md:col-span-2">
            <span className="text-gray-700">Merchant</span>
            <select required value={merchantId} onChange={(e) => setMerchantId(e.target.value ? Number(e.target.value) : '')} className="rounded-md border border-gray-300 px-3 py-2">
              <option value="">Choose…</option>
              {merchants.map((m) => <option key={m.id} value={m.id}>{m.name}{m.account ? ` — has ${m.account.display_phone_number ?? 'a number'} (${m.account.connection_type})` : ''}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-gray-700">Number</span>
            <select value={numberId} onChange={(e) => setNumberId(e.target.value)} className="rounded-md border border-gray-300 px-3 py-2">
              {row.phone_numbers.length === 0 && <option value="">Refresh to load the numbers</option>}
              {row.phone_numbers.map((n) => <option key={n.id} value={n.id}>{n.display_phone_number ?? n.id} · {n.status ?? '?'}{n.is_on_biz_app ? ' · app' : ''}</option>)}
            </select>
          </label>
          {needsPin ? (
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-gray-700">Two-step PIN (6 digits)</span>
              <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" required className="rounded-md border border-gray-300 px-3 py-2" />
            </label>
          ) : <div className="text-xs text-gray-500 md:self-end">{number?.is_on_biz_app ? 'Already registered (WhatsApp Business app): no PIN.' : number ? 'Already on Cloud API: no PIN.' : ''}</div>}
          {otherNumber && (
            <label className="flex items-center gap-2 text-sm md:col-span-4">
              <input type="checkbox" className="h-4 w-4" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
              Replace the current number of {target?.name} ({target?.account?.display_phone_number}) — it will be disconnected
            </label>
          )}
          <div className="md:col-span-4">
            <button type="submit" disabled={busy || !merchantId || !numberId} className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
              {attach.isPending ? 'Attaching…' : row.status === 'attached' ? 'Attach again (re-run the checks)' : 'Attach to merchant'}
            </button>
            <p className="mt-1 text-xs text-gray-500">Subscribes Hontal to the account’s webhooks, registers the number unless it is in the WhatsApp Business app, and checks the connection.</p>
          </div>
        </form>
      )}

      {row.status === 'attached' && (
        <>
          <Checklist row={row} />
          <div className="flex flex-col gap-2 rounded-lg border border-gray-200 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <p className="mr-2 font-medium">Hontal templates</p>
              <button type="button" disabled={busy} onClick={() => { if (confirm(`Submit Hontal's 6 standard Utility templates to ${row.verified_name ?? 'this account'}?`)) { setNote({}); copy.mutate(); } }}
                className="rounded-lg bg-gray-900 px-3 py-1.5 text-sm text-white disabled:opacity-50">{copy.isPending ? 'Submitting…' : 'Copy Hontal templates'}</button>
              <button type="button" disabled={busy} onClick={() => { setNote({}); statuses.mutate(); }} className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm disabled:opacity-50">Refresh status</button>
            </div>
            <ul className="grid gap-1 text-sm md:grid-cols-2">
              {row.templates.map((t) => {
                const r = results?.find((x) => x.name === t.name);
                return (
                  <li key={t.name} className="flex flex-wrap items-center gap-2">
                    <code className="text-xs">{t.name}</code>
                    <span className={`rounded px-1.5 py-0.5 text-xs ${t.status === 'APPROVED' ? 'bg-green-100 text-green-700' : t.status === 'REJECTED' ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-600'}`}>{t.status ?? 'not at Meta'}</span>
                    {r?.result === 'exists' && <span className="text-xs text-gray-500">already there</span>}
                    {r?.error && <span className="text-xs text-red-600">{r.error}</span>}
                  </li>
                );
              })}
            </ul>
          </div>
          {row.is_on_biz_app && (
            <div className="flex flex-col gap-2 rounded-lg border border-gray-200 p-4 text-sm">
              <p className="font-medium">Contacts and chat history (optional, coexistence)</p>
              <p className="text-xs text-gray-500">
                Meta allows this once, within 24 hours of the signup (until {when(row.sync.deadline)}): contacts from the WhatsApp Business app and up to
                180 days of 1:1 chats, if the client chose to share them. They are kept apart from live chats; the bot never reads them.
              </p>
              {row.sync.history_at ? (
                <p className="text-xs">
                  Requested {when(row.sync.history_at)} · {row.sync.contacts} contacts · {row.sync.messages} messages
                  {row.sync.history_progress != null && <> · {row.sync.history_progress}%</>}{row.sync.history_declined && <> · the client did not share chat history</>}
                </p>
              ) : (
                <div>
                  <button type="button" disabled={busy || !row.sync.possible} onClick={() => { if (confirm('Sync contacts and chat history now? Meta allows it only once.')) { setNote({}); sync.mutate(); } }}
                    className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm disabled:opacity-50">{sync.isPending ? 'Requesting…' : 'Sync contacts and chats'}</button>
                  {!row.sync.possible && <span className="ml-2 text-xs text-gray-500">No longer possible.</span>}
                </div>
              )}
            </div>
          )}
        </>
      )}
      <Note {...note} />
    </article>
  );
}

export default function AdminWhatsAppOnboardingPage() {
  const qc = useQueryClient();
  const [note, setNote] = useState<{ error?: string | null; ok?: string | null }>({});
  const [showAll, setShowAll] = useState(false);
  const { data, isLoading, error } = useQuery({ queryKey: KEY, queryFn: async () => (await adminWhatsappApi.overview()).data.data as WaOnboardingOverview });
  const discover = useMutation({
    mutationFn: async () => (await adminWhatsappApi.discover()).data,
    onSuccess: (res: { data: WaOnboardingOverview; added: number }) => { qc.setQueryData(KEY, res.data); setNote({ ok: `${res.added} new account(s) found.` }); },
    onError: (e) => setNote({ error: getErrorMessage(e) }),
  });

  if (isLoading) return <div className="h-40 animate-pulse rounded-xl bg-gray-100" />;
  if (error || !data) return <p className="text-red-600">{getErrorMessage(error) ?? 'Could not load.'}</p>;
  // Every account a client shared stays listed (also when Meta ended and restored the connection); only ignored ones hide
  const rows = data.onboardings.filter((r) => showAll || r.status !== 'ignored');

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900"><MessageCircle className="h-6 w-6" /> WhatsApp Onboarding</h1>
        <p className="mt-1 text-sm text-gray-500">
          Accounts clients connected through Embedded Signup (“Hubungkan WhatsApp”). Attach each to its merchant; manual connections in a merchant’s
          Settings → WhatsApp keep working as before.
        </p>
      </div>

      <MetaNumbersCard data={data} />

      <MetaCard data={data} />

      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="mr-2 text-lg font-semibold">Shared accounts</h2>
          <WhatsAppSignupButton label="Start Embedded Signup"
            config={{ ready: data.meta.signup_ready, app_id: data.meta.app_id, config_id: data.meta.config_id, version: data.meta.version, graph_version: data.meta.graph_version }}
            onDone={() => qc.invalidateQueries({ queryKey: KEY })} />
          <button type="button" disabled={discover.isPending || !data.meta.has_system_token || !data.meta.business_id} onClick={() => { setNote({}); discover.mutate(); }}
            title={data.meta.has_system_token ? 'Ask Meta which accounts are shared with Hontal' : 'Needs the system user token and business ID'}
            className="inline-flex items-center gap-1 self-start rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:opacity-50">
            <Search className="h-4 w-4" /> {discover.isPending ? 'Looking…' : 'Find shared accounts'}
          </button>
          <label className="ml-auto flex items-center gap-2 text-sm text-gray-600">
            <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Show ignored
          </label>
        </div>
        <Note {...note} />
        {rows.length === 0 && <p className="rounded-xl border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500">No accounts yet.</p>}
        {rows.map((r) => <OnboardingCard key={r.id} row={r} merchants={data.merchants} />)}
      </section>
    </div>
  );
}
