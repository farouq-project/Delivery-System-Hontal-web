'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, TrendingUp } from 'lucide-react';
import { adminBillingApi } from '@/lib/api';
import { getErrorMessage } from '@/lib/utils';
import type { AdminBillingMerchant, BillingCalculation, MerchantAgreement, SetupPlan } from '@/types';
import { MonthPicker } from '@/components/billing/MonthPicker';
import { SalesSummaryPanel } from '@/components/billing/SalesSummaryPanel';
import { InvoiceList } from '@/components/billing/InvoiceList';
import { AGREEMENT_CHIP, BASIS_LABEL, COMMISSION_BASIS_LABEL, INVOICE_CHIP, MODEL_LABEL, REASON_LABEL, SETUP_PLAN_LABEL, currentMonth, dayLabel, invoiceTypeLabel, monthLabel, rp, todayJakarta } from '@/components/billing/format';

const field = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm';
const label = 'flex flex-col gap-1 text-xs font-medium text-gray-600';

/** The month's orders, included or excluded and why (calculated now, nothing stored). */
function OrderPreview({ agreementId, month }: { agreementId: number; month: string }) {
  const [only, setOnly] = useState<'all' | 'included' | 'excluded' | 'check'>('all');
  const { data, isLoading } = useQuery({
    queryKey: ['admin-billing-preview', agreementId, month],
    queryFn: async () => (await adminBillingApi.preview(agreementId, month)).data.data as BillingCalculation,
  });
  if (isLoading || !data) return <div className="h-24 animate-pulse rounded-lg bg-gray-100" />;
  const lines = (data.lines ?? []).filter((l) => only === 'all' || (only === 'check' ? !!l.needs_check : (only === 'included') === l.included));
  return (
    <div className="mt-3 rounded-lg border border-gray-200">
      <div className="flex flex-wrap gap-2 border-b border-gray-100 p-2 text-xs">
        {(['all', 'included', 'excluded', ...(data.needs_check ? ['check' as const] : [])] as const).map((k) => (
          <button key={k} type="button" onClick={() => setOnly(k)} className={`rounded-full px-2.5 py-1 ${only === k ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-700'}`}>{k === 'check' ? `perlu dicek (${data.needs_check})` : k}</button>
        ))}
        <span className="ml-auto self-center text-gray-500">{lines.length} orders</span>
      </div>
      <div className="max-h-80 overflow-auto">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-gray-50 text-left text-gray-500"><tr>
            <th className="px-3 py-1.5 font-medium">Delivered</th><th className="px-3 py-1.5 font-medium">Order</th><th className="px-3 py-1.5 font-medium">Customer ID</th>
            <th className="px-3 py-1.5 font-medium">Status</th><th className="px-3 py-1.5 font-medium text-right">Products</th><th className="px-3 py-1.5 font-medium text-right">Discount</th>
            <th className="px-3 py-1.5 font-medium text-right">Delivery fee</th><th className="px-3 py-1.5 font-medium text-right">Commissionable</th><th className="px-3 py-1.5 font-medium">Counted</th></tr></thead>
          <tbody className="divide-y divide-gray-100">
            {lines.map((l) => (
              <tr key={l.order_id}>
                <td className="px-3 py-1 whitespace-nowrap">{l.delivery_date}</td><td className="px-3 py-1">{l.order_number ?? `#${l.order_id}`}</td>
                <td className="px-3 py-1 tabular-nums">{l.customer_id ?? '—'}</td><td className="px-3 py-1">{l.order_status}</td>
                <td className="px-3 py-1 text-right tabular-nums">{rp(l.product_subtotal)}</td><td className="px-3 py-1 text-right tabular-nums">{l.discount ? rp(l.discount) : '—'}</td>
                <td className="px-3 py-1 text-right tabular-nums text-gray-500">{l.delivery_fee ? rp(l.delivery_fee) : '—'}</td>
                <td className="px-3 py-1 text-right tabular-nums" title={l.basis ? BASIS_LABEL[l.basis] : undefined}>{rp(l.amount)}</td>
                <td className={`px-3 py-1 ${l.included ? 'text-emerald-700' : 'text-gray-500'}`}>
                  {l.included ? 'Yes' : REASON_LABEL[l.reason ?? ''] ?? l.reason}
                  {l.needs_check && <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-amber-800" title="Delivered without a driver: check whether it was picked up at the store (change it on the order)">perlu dicek</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}


type BaselineReview = {
  customers: number; with_phone: number; without_phone: number; invalid_phone: number; duplicate_phones: number;
  customers_in_duplicates: number; added_since_onboarding: number | null; import_visible: boolean; locked: boolean; baseline_customers: number;
};

/** Onboarding of a revenue-share agreement: review the imported customers, then lock the baseline before WA Ads start. */
function BaselinePanel({ a, onChanged }: { a: MerchantAgreement; onChanged: () => void }) {
  const qc = useQueryClient();
  const [launch, setLaunch] = useState(todayJakarta());
  const [confirm, setConfirm] = useState(false);
  const [fix, setFix] = useState({ action: 'add' as 'add' | 'remove', ids: '', reason: '' });
  const [error, setError] = useState<string | null>(null);
  const { data: r } = useQuery({
    queryKey: ['admin-billing-baseline', a.id, a.baseline_locked_at],
    queryFn: async () => (await adminBillingApi.baseline(a.id)).data.data as BaselineReview,
  });
  const run = useMutation({
    mutationFn: async (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => { setError(null); setConfirm(false); setFix({ action: 'add', ids: '', reason: '' }); qc.invalidateQueries({ queryKey: ['admin-billing-baseline', a.id] }); onChanged(); },
    onError: (e) => setError(getErrorMessage(e) ?? 'Could not save.'),
  });
  const steps: [string, string | null][] = [
    ['Contract start (signed, active)', a.activated_at ? dayLabel(a.starts_on) : null],
    ['Onboarding started', a.onboarding_started_on ? dayLabel(a.onboarding_started_on) : null],
    ['Baseline review started', a.baseline_created_at ? dayLabel(a.baseline_created_at.slice(0, 10)) : null],
    ['Baseline locked', a.baseline_locked_at ? dayLabel(a.baseline_locked_at.slice(0, 10)) : null],
    ['Customer acquisition (WA Ads) launch', a.acquisition_launched_on ? dayLabel(a.acquisition_launched_on) : null],
  ];
  return (
    <div className="mt-3 rounded-lg border border-violet-200 bg-violet-50/40 p-3 text-sm">
      <p className="font-semibold text-gray-900">Onboarding and customer baseline</p>
      <ol className="mt-2 grid gap-1 sm:grid-cols-5 text-xs">
        {steps.map(([label, when]) => (
          <li key={label} className={`rounded-md border px-2 py-1.5 ${when ? 'border-emerald-200 bg-white text-gray-800' : 'border-gray-200 bg-white/60 text-gray-400'}`}>
            <span className="block font-medium">{label}</span>{when ?? 'not yet'}
          </li>
        ))}
      </ol>
      {a.baseline_inherited_from && <p className="mt-2 text-xs text-gray-600">Renewal without a gap: keeps the baseline of agreement #{a.baseline_inherited_from}.</p>}
      {r && (
        <p className="mt-2 text-xs text-gray-600">
          {r.locked ? `${r.baseline_customers} customers in the baseline (excluded from commission).` : `${r.customers} customers now`}
          {!r.locked && ` · ${r.with_phone} with a valid phone · ${r.without_phone} without phone · ${r.invalid_phone} invalid phone · ${r.duplicate_phones} phone numbers shared by ${r.customers_in_duplicates} customers`}
          {!r.locked && r.added_since_onboarding !== null && ` · ${r.added_since_onboarding} added since onboarding started`}
          {!r.locked && ` · import button ${r.import_visible ? 'visible to the merchant' : 'hidden'}`}
        </p>
      )}
      {error && <p className="mt-2 text-sm text-red-600" role="alert">{error}</p>}
      {!a.baseline_locked_at ? (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          {!a.baseline_created_at && <button type="button" onClick={() => run.mutate(() => adminBillingApi.startBaseline(a.id))} className="rounded-lg border border-violet-300 bg-white px-3 py-1.5 text-xs font-medium text-violet-800">Start baseline review</button>}
          <label className={label}>WA Ads / acquisition launch<input className={field} type="date" value={launch} onChange={(e) => setLaunch(e.target.value)} /></label>
          <label className="flex items-center gap-2 text-xs text-gray-700"><input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
            The imported customers are reviewed with the client; lock them as existing customers</label>
          <button type="button" disabled={!confirm || run.isPending} onClick={() => run.mutate(() => adminBillingApi.lockBaseline(a.id, launch))}
            className="rounded-lg bg-violet-700 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40">Lock baseline</button>
          <p className="w-full text-xs text-gray-500">Locking keeps every customer the merchant has now as an existing customer (never commissionable under this agreement) and hides the import button. Customers first recorded afterwards count as new, unless their phone matches a baseline customer.</p>
        </div>
      ) : (
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); run.mutate(() => adminBillingApi.correctBaseline(a.id, { action: fix.action, customer_ids: fix.ids.split(/[\s,]+/).filter(Boolean).map(Number), reason: fix.reason })); }}
          className="mt-3 grid gap-2 sm:grid-cols-4 items-end">
          <label className={label}>Exceptional correction<select className={field} value={fix.action} onChange={(e) => setFix({ ...fix, action: e.target.value as 'add' | 'remove' })}><option value="add">Add to baseline</option><option value="remove">Remove from baseline</option></select></label>
          <label className={label}>Customer IDs<input className={field} value={fix.ids} onChange={(e) => setFix({ ...fix, ids: e.target.value })} placeholder="e.g. 120, 121" required /></label>
          <label className={label}>Reason (logged)<input className={field} value={fix.reason} onChange={(e) => setFix({ ...fix, reason: e.target.value })} minLength={5} required /></label>
          <button type="submit" disabled={run.isPending} className="rounded-lg border border-violet-300 bg-white px-3 py-2 text-xs font-medium text-violet-800">Apply correction</button>
        </form>
      )}
    </div>
  );
}

/** The setup fee's invoices: once, or 3 instalments in the agreement's first three months (each issued when due). */
function SetupInvoicesPanel({ a, onChanged }: { a: MerchantAgreement; onChanged: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const issue = useMutation({
    mutationFn: (installment: number | null) => adminBillingApi.issueSetup(a.id, installment),
    onSuccess: () => { setError(null); onChanged(); },
    onError: (e) => setError(getErrorMessage(e) ?? 'Could not issue the setup invoice.'),
  });
  const slots = a.setup_invoices ?? [];
  if (!slots.length) return null;
  return (
    <div className="mt-3 rounded-lg border border-sky-200 bg-sky-50/40 p-3 text-sm">
      <p className="font-semibold text-gray-900">Setup {rp(a.implementation_fee)} · {a.setup_plan ? SETUP_PLAN_LABEL[a.setup_plan] : ''}</p>
      <ul className="mt-2 grid gap-2 sm:grid-cols-3">
        {slots.map((s) => (
          <li key={s.period} className="flex flex-col gap-1 rounded-md border border-gray-200 bg-white px-3 py-2">
            <span className="text-xs text-gray-500">{s.installment ? `Instalment ${s.installment} · ` : ''}{monthLabel(s.period)}</span>
            <span className="font-semibold tabular-nums">{rp(s.amount)}</span>
            {s.invoice ? (
              <Link href={`/invoice/${s.invoice.id}`} className={`self-start rounded-full px-2 py-0.5 text-xs font-medium ${INVOICE_CHIP[s.invoice.status].className}`}>{s.invoice.number} · {INVOICE_CHIP[s.invoice.status].label}</Link>
            ) : (
              <button type="button" disabled={!!s.issuable || issue.isPending} title={s.issuable ?? undefined} onClick={() => issue.mutate(s.installment)}
                className="self-start rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-40">Issue {invoiceTypeLabel({ type: 'setup', commission_rate: null, installment: s.installment }).toLowerCase()}</button>
            )}
            {!s.invoice && s.issuable && <span className="text-xs text-gray-500">{s.issuable}</span>}
          </li>
        ))}
      </ul>
      {error && <p className="mt-2 text-sm text-red-600" role="alert">{error}</p>}
    </div>
  );
}

/** The merchant's customer import button: hidden by default, shown by Hontal during onboarding, every change logged. */
function CustomerImportPanel({ merchantId, state, onChanged }: { merchantId: number; state: AdminBillingMerchant['customer_import']; onChanged: () => void }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const toggle = useMutation({
    mutationFn: () => adminBillingApi.customerImport(merchantId, !state.enabled, reason),
    onSuccess: () => { setReason(''); setError(null); onChanged(); },
    onError: (e) => setError(getErrorMessage(e) ?? 'Could not save.'),
  });
  const turnOn = () => {
    if (state.baseline_locked && !window.confirm('The customer baseline is already locked. Customers imported now will NOT become existing customers: they count as new unless their phone matches a baseline customer. Show the import button anyway?')) return;
    toggle.mutate();
  };
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="font-semibold text-gray-900">Customer import button</p>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${state.enabled ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-600'}`}>{state.enabled ? 'Visible to the merchant' : 'Hidden (default)'}</span>
        <input className="ml-auto w-64 rounded-lg border border-gray-300 px-3 py-1.5 text-sm" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (logged)" />
        <button type="button" disabled={toggle.isPending} onClick={() => (state.enabled ? toggle.mutate() : turnOn())}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium ${state.enabled ? 'border border-gray-300' : 'bg-amber-600 text-white'} disabled:opacity-50`}>{state.enabled ? 'Hide' : 'Show to merchant'}</button>
      </div>
      {state.baseline_locked && <p className="mt-2 text-xs text-amber-700">The baseline is locked: anything imported now counts as new customers unless the phone matches.</p>}
      {error && <p className="mt-2 text-sm text-red-600" role="alert">{error}</p>}
      {state.events.length > 0 && (
        <ul className="mt-2 flex flex-col gap-0.5 text-xs text-gray-500">
          {state.events.map((e, i) => <li key={i}>{new Date(e.created_at).toLocaleString('en-GB', { timeZone: 'Asia/Jakarta' })} · {e.old_value} → {e.new_value}{e.user ? ` · ${e.user}` : ''}{e.reason ? ` · ${e.reason}` : ''}</li>)}
        </ul>
      )}
    </div>
  );
}

function AgreementForm({ merchantId, onDone }: { merchantId: number; onDone: () => void }) {
  const today = todayJakarta();
  const [f, setF] = useState({ model: 'revenue_share', commission_rate: '5', commission_basis: 'all_delivery', monthly_fee: '2000000', implementation_fee: '1000000',
    setup_plan: 'instalments', starts_on: today, ends_on: '', reference: '', notes: '' });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = useMutation({
    mutationFn: () => adminBillingApi.createAgreement(merchantId, {
      model: f.model, starts_on: f.starts_on, ends_on: f.ends_on || null, implementation_fee: Number(f.implementation_fee),
      setup_plan: f.setup_plan || null, reference: f.reference || null, notes: f.notes || null,
      ...(f.model === 'revenue_share' ? { commission_rate: Number(f.commission_rate), commission_basis: f.commission_basis } : { monthly_fee: Number(f.monthly_fee) }),
    }),
    onSuccess: () => onDone(),
    onError: (e) => setError(getErrorMessage(e) ?? 'Could not save.'),
  });
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }} className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 grid gap-3 sm:grid-cols-3">
      <label className={label}>Payment model
        <select className={field} value={f.model} onChange={set('model')}><option value="revenue_share">Revenue sharing</option><option value="subscription">Subscription (special deal)</option></select>
      </label>
      {f.model === 'revenue_share'
        ? <label className={label}>Commission %<input className={field} type="number" step="0.01" min="0.01" value={f.commission_rate} onChange={set('commission_rate')} required /></label>
        : <label className={label}>Monthly fee (Rp)<input className={field} type="number" min="1" value={f.monthly_fee} onChange={set('monthly_fee')} required /></label>}
      {f.model === 'revenue_share' && (
        <label className={label}>Orders counted
          <select className={field} value={f.commission_basis} onChange={set('commission_basis')}>
            <option value="all_delivery">{COMMISSION_BASIS_LABEL.all_delivery}</option><option value="new_customers">{COMMISSION_BASIS_LABEL.new_customers}</option>
          </select>
        </label>
      )}
      <label className={label}>Setup fee (Rp, per location)<input className={field} type="number" min="0" value={f.implementation_fee} onChange={set('implementation_fee')} /></label>
      <label className={label}>Setup invoiced
        <select className={field} value={f.setup_plan} onChange={set('setup_plan')}>
          <option value="instalments">{SETUP_PLAN_LABEL.instalments}</option><option value="single">{SETUP_PLAN_LABEL.single}</option><option value="">Not invoiced in Hontal</option>
        </select>
      </label>
      <label className={label}>Start date<input className={field} type="date" value={f.starts_on} onChange={set('starts_on')} required /></label>
      <label className={label}>End date (optional)<input className={field} type="date" value={f.ends_on} onChange={set('ends_on')} /></label>
      <label className={label}>Agreement reference<input className={field} value={f.reference} onChange={set('reference')} /></label>
      <label className={`${label} sm:col-span-3`}>Notes (internal)<textarea className={field} rows={2} value={f.notes} onChange={set('notes')} /></label>
      {error && <p className="sm:col-span-3 text-sm text-red-600" role="alert">{error}</p>}
      <div className="sm:col-span-3 flex items-center gap-3">
        <button type="submit" disabled={save.isPending} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">Save as draft</button>
        <span className="text-xs text-gray-600">A draft bills nothing. Activate it once the agreement is signed.</span>
      </div>
    </form>
  );
}

function AgreementCard({ a, onChanged }: { a: MerchantAgreement; onChanged: () => void }) {
  const [mode, setMode] = useState<'none' | 'edit' | 'end' | 'history'>('none');
  const [f, setF] = useState({ ends_on: a.ends_on ?? '', reference: a.reference ?? '', notes: a.notes ?? '', implementation_deposit_paid_on: a.implementation_deposit_paid_on ?? '',
    implementation_final_paid_on: a.implementation_final_paid_on ?? '', onboarding_started_on: a.onboarding_started_on ?? '', setup_plan: (a.setup_plan ?? '') as SetupPlan | '' });
  const allDelivery = a.commission_basis === 'all_delivery';
  const setupIssued = (a.setup_invoices ?? []).some((s) => s.invoice && s.invoice.status !== 'void');
  const [end, setEnd] = useState({ last_day: todayJakarta(), reason: '' });
  const [error, setError] = useState<string | null>(null);
  const run = useMutation({
    mutationFn: async (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => { setError(null); setMode('none'); onChanged(); },
    onError: (e) => setError(getErrorMessage(e) ?? 'Could not save.'),
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const editable = a.status === 'draft' || a.status === 'active';
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold text-gray-900">#{a.id} · {MODEL_LABEL[a.model]}</p>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${AGREEMENT_CHIP[a.effective_status] ?? ''}`}>{a.effective_status}</span>
        {a.model === 'revenue_share' && <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-700">{COMMISSION_BASIS_LABEL[a.commission_basis ?? 'new_customers']}</span>}
        {a.model === 'revenue_share' && !allDelivery && a.status !== 'draft' && (
          <span className={`rounded-full px-2 py-0.5 text-xs ${a.baseline_locked_at ? 'bg-violet-50 text-violet-700' : 'bg-amber-50 text-amber-800'}`}>
            {a.baseline_locked_at ? `Baseline locked · ${a.baseline_customers ?? 0} existing customers` : 'Onboarding · baseline not locked (no commission yet)'}
          </span>
        )}
        <div className="ml-auto flex gap-2 text-xs">
          {a.status === 'draft' && <button type="button" onClick={() => run.mutate(() => adminBillingApi.activate(a.id))} className="rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white">Activate</button>}
          {editable && <button type="button" onClick={() => setMode(mode === 'edit' ? 'none' : 'edit')} className="rounded-lg border border-gray-300 px-3 py-1.5">Edit</button>}
          {a.status === 'active' && <button type="button" onClick={() => setMode(mode === 'end' ? 'none' : 'end')} className="rounded-lg border border-red-300 px-3 py-1.5 text-red-700">End</button>}
          <button type="button" onClick={() => setMode(mode === 'history' ? 'none' : 'history')} className="rounded-lg border border-gray-300 px-3 py-1.5">History</button>
        </div>
      </div>
      <p className="mt-2 text-sm text-gray-600">
        {a.model === 'revenue_share' ? (allDelivery ? `${a.commission_rate}% of every delivery order` : `${a.commission_rate}% commission`) : `${rp(a.monthly_fee)} / month`} · {dayLabel(a.starts_on)} – {a.ends_on ? dayLabel(a.ends_on) : 'open-ended'}
        {a.setup_plan
          ? <>{' · '}setup {rp(a.implementation_fee)}, {SETUP_PLAN_LABEL[a.setup_plan].toLowerCase()}</>
          : <>{' · '}implementation {rp(a.implementation_fee)}: 1st 50% {a.implementation_deposit_paid_on ? `paid ${dayLabel(a.implementation_deposit_paid_on)}` : 'unpaid'}, 2nd 50% {a.implementation_final_paid_on ? `paid ${dayLabel(a.implementation_final_paid_on)}` : 'unpaid'}</>}
        {a.reference ? ` · ref ${a.reference}` : ''}
      </p>
      {a.notes && <p className="mt-1 text-xs text-gray-500">{a.notes}</p>}
      {a.model === 'revenue_share' && !allDelivery && a.status === 'active' && <BaselinePanel a={a} onChanged={onChanged} />}
      <SetupInvoicesPanel a={a} onChanged={onChanged} />
      {error && <p className="mt-2 text-sm text-red-600" role="alert">{error}</p>}
      {mode === 'edit' && (
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); run.mutate(() => adminBillingApi.updateAgreement(a.id, { ...f, ends_on: f.ends_on || null, implementation_deposit_paid_on: f.implementation_deposit_paid_on || null, implementation_final_paid_on: f.implementation_final_paid_on || null, onboarding_started_on: f.onboarding_started_on || null, setup_plan: f.setup_plan || null })); }}
          className="mt-3 grid gap-3 sm:grid-cols-3 border-t border-gray-100 pt-3">
          <label className={label}>End date<input className={field} type="date" value={f.ends_on} onChange={set('ends_on')} /></label>
          {a.setup_plan || f.setup_plan ? (
            <label className={label}>Setup invoiced
              <select className={field} value={f.setup_plan} onChange={set('setup_plan')} disabled={setupIssued} title={setupIssued ? 'A setup invoice has been issued: void it first' : undefined}>
                <option value="instalments">{SETUP_PLAN_LABEL.instalments}</option><option value="single">{SETUP_PLAN_LABEL.single}</option><option value="">Not invoiced in Hontal</option>
              </select>
            </label>
          ) : (<>
            <label className={label}>1st 50% paid on<input className={field} type="date" value={f.implementation_deposit_paid_on} onChange={set('implementation_deposit_paid_on')} /></label>
            <label className={label}>2nd 50% paid on<input className={field} type="date" value={f.implementation_final_paid_on} onChange={set('implementation_final_paid_on')} /></label>
          </>)}
          {a.model === 'revenue_share' && !allDelivery && <label className={label}>Onboarding started on<input className={field} type="date" value={f.onboarding_started_on} onChange={set('onboarding_started_on')} /></label>}
          <label className={label}>Reference<input className={field} value={f.reference} onChange={set('reference')} /></label>
          <label className={`${label} sm:col-span-2`}>Notes<input className={field} value={f.notes} onChange={set('notes')} /></label>
          <div className="sm:col-span-3"><button type="submit" disabled={run.isPending} className="rounded-lg bg-gray-900 px-3 py-1.5 text-sm text-white">Save</button>
            {a.status === 'active' && <span className="ml-3 text-xs text-gray-500">Model, rate, fee and start date are fixed once active: end it and create a new agreement to change them.</span>}</div>
        </form>
      )}
      {mode === 'end' && (
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); run.mutate(() => adminBillingApi.end(a.id, { last_day: end.last_day, reason: end.reason || undefined })); }}
          className="mt-3 grid gap-3 sm:grid-cols-3 border-t border-gray-100 pt-3">
          <label className={label}>Last billed day<input className={field} type="date" value={end.last_day} onChange={(e) => setEnd({ ...end, last_day: e.target.value })} required /></label>
          <label className={`${label} sm:col-span-2`}>Reason<input className={field} value={end.reason} onChange={(e) => setEnd({ ...end, reason: e.target.value })} /></label>
          <div className="sm:col-span-3"><button type="submit" disabled={run.isPending} className="rounded-lg bg-red-600 px-3 py-1.5 text-sm text-white">End agreement</button>
            <span className="ml-3 text-xs text-gray-500">No commission or fee accrues after the last day. Issued invoices stay.</span></div>
        </form>
      )}
      {mode === 'history' && (
        <ul className="mt-3 border-t border-gray-100 pt-3 flex flex-col gap-1 text-xs text-gray-600">
          {(a.events ?? []).map((e, i) => <li key={i}>{new Date(e.at).toLocaleString('en-GB', { timeZone: 'Asia/Jakarta' })} · {e.action}{e.user ? ` · ${e.user}` : ''}{e.changes ? ` · ${JSON.stringify(e.changes)}` : ''}</li>)}
        </ul>
      )}
    </div>
  );
}

export default function AdminMerchantBillingPage() {
  const { merchantId } = useParams<{ merchantId: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const month = search.get('month') ?? currentMonth();
  const setMonth = (m: string) => router.replace(`/admin/billing/${merchantId}?month=${m}`);
  const [creating, setCreating] = useState(false);
  const [preview, setPreview] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = ['admin-billing-merchant', merchantId, month];
  const { data, isLoading, isError } = useQuery({
    queryKey: key,
    queryFn: async () => (await adminBillingApi.merchant(Number(merchantId), month)).data.data as AdminBillingMerchant,
    placeholderData: keepPreviousData,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin-billing-merchant', merchantId] });
  const issue = useMutation({
    mutationFn: (agreementId: number) => adminBillingApi.issue(agreementId, month),
    onSuccess: () => { setError(null); refresh(); },
    onError: (e) => setError(getErrorMessage(e) ?? 'Could not issue the invoice.'),
  });

  if (isLoading) return <div className="p-6"><div className="h-96 animate-pulse rounded-xl bg-gray-100" /></div>;
  if (isError || !data) return <p className="p-6 text-sm text-red-600">Could not load this merchant&apos;s billing.</p>;

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6 max-w-7xl">
      <Link href="/admin/billing" className="inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-gray-900"><ArrowLeft className="h-4 w-4" /> All merchants</Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-gray-900">{data.merchant.company_name}</h1><p className="text-sm text-gray-500">Billing · times in {data.merchant.timezone ?? 'Asia/Jakarta'}</p></div>
        <MonthPicker value={month} onChange={setMonth} />
      </div>

      {data.large_account && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="status">
          <TrendingUp className="mt-0.5 h-4 w-4 flex-none" aria-hidden />
          <p>This month&apos;s 5% basis (products after discount, without ongkir): {rp(data.delivery_value)}, over {rp(data.large_account_value)}. Talk with the client about a scheme that fits.</p>
        </div>
      )}

      <SalesSummaryPanel sales={data.sales} today={month === currentMonth() ? todayJakarta() : undefined} />

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-gray-900">{monthLabel(month)} billing</h2>
        {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
        {!data.month.length && <p className="rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-600">No activated agreement covers this month: nothing is billed.</p>}
        {data.month.map(({ agreement_id, model, commission_basis, calculation: c, invoice, issuable }) => (
          <div key={agreement_id} className="rounded-xl border border-gray-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold text-gray-900">{MODEL_LABEL[model]} · agreement #{agreement_id}</p>
              {commission_basis && <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-700">{COMMISSION_BASIS_LABEL[commission_basis]}</span>}
              <span className="text-xs text-gray-500">{dayLabel(c.period_start)} – {dayLabel(c.period_end)}</span>
              <div className="ml-auto flex items-center gap-2">
                {invoice ? (
                  <Link href={`/invoice/${invoice.id}`} className={`rounded-full px-2.5 py-1 text-xs font-medium ${INVOICE_CHIP[invoice.status].className}`}>{invoice.number} · {INVOICE_CHIP[invoice.status].label}</Link>
                ) : (
                  <>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${INVOICE_CHIP.not_generated.className}`}>{INVOICE_CHIP.not_generated.label}</span>
                    <button type="button" disabled={!!issuable || issue.isPending} title={issuable ?? undefined}
                      onClick={() => issue.mutate(agreement_id)} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40">Issue invoice</button>
                  </>
                )}
              </div>
            </div>
            {model === 'revenue_share' ? (
              <div className="mt-3 grid grid-cols-2 sm:grid-cols-5 gap-3 text-sm">
                <div><p className="text-xs text-gray-500">Orders</p><p className="font-semibold tabular-nums">{c.orders}</p></div>
                <div><p className="text-xs text-gray-500">{commission_basis === 'all_delivery' ? 'Counted (delivered)' : 'Eligible (delivered)'}</p><p className="font-semibold tabular-nums">{c.eligible_orders}</p></div>
                <div><p className="text-xs text-gray-500">Cancelled</p><p className="font-semibold tabular-nums">{c.cancelled_orders}</p></div>
                <div><p className="text-xs text-gray-500">Eligible amount</p><p className="font-semibold tabular-nums">{rp(invoice ? invoice.eligible_amount : c.eligible_amount)}</p></div>
                <div><p className="text-xs text-gray-500">{commission_basis === 'all_delivery' ? 'Usage fee' : 'Commission'} {c.commission_rate}%</p><p className="text-lg font-bold tabular-nums">{rp(invoice ? invoice.amount_due : c.amount_due)}</p></div>
              </div>
            ) : (
              <p className="mt-3 text-sm text-gray-700">Subscription fee <span className="font-bold">{rp(invoice ? invoice.amount_due : c.amount_due)}</span> · {c.orders} orders this month · no commission</p>
            )}
            {!!c.needs_check && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-800"><AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                {c.needs_check} delivered {c.needs_check === 1 ? 'order has' : 'orders have'} no driver: perlu dicek. Still counted; if it was picked up, mark it on the order before issuing.</p>
            )}
            {Object.keys(c.excluded_by_reason).length > 0 && (
              <p className="mt-2 text-xs text-gray-500">Not counted: {Object.entries(c.excluded_by_reason).map(([r, n]) => `${n} ${(REASON_LABEL[r] ?? r).toLowerCase()}`).join(' · ')}</p>
            )}
            {invoice && <p className="mt-2 text-xs text-gray-500">Invoiced figures are frozen at issue; the live calculation may differ if orders changed since. Void and re-issue to correct.</p>}
            {!invoice && issuable && <p className="mt-2 text-xs text-gray-500">{issuable}</p>}
            {model === 'revenue_share' && (
              <button type="button" onClick={() => setPreview(preview === agreement_id ? null : agreement_id)} className="mt-2 text-xs font-medium text-blue-600 hover:underline">
                {preview === agreement_id ? 'Hide' : 'Show'} the orders behind this figure
              </button>
            )}
            {preview === agreement_id && <OrderPreview agreementId={agreement_id} month={month} />}
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-900">Agreements</h2>
          <button type="button" onClick={() => setCreating((c) => !c)} className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm">{creating ? 'Cancel' : 'New agreement'}</button>
        </div>
        <CustomerImportPanel merchantId={data.merchant.id} state={data.customer_import} onChanged={refresh} />
        {creating && <AgreementForm merchantId={data.merchant.id} onDone={() => { setCreating(false); refresh(); }} />}
        {!data.agreements.length && !creating && <p className="rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-600">No agreement: this merchant is not billed.</p>}
        {data.agreements.map((a) => <AgreementCard key={`${a.id}-${a.status}-${a.ends_on}`} a={a} onChanged={refresh} />)}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-gray-900">Invoices</h2>
        <InvoiceList invoices={data.invoices} />
      </section>
    </div>
  );
}
