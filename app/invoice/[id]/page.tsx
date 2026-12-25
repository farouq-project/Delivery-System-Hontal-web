'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Printer } from 'lucide-react';
import { adminBillingApi, billingApi } from '@/lib/api';
import { getErrorMessage } from '@/lib/utils';
import { useAuthStore } from '@/store/auth';
import type { BillingInvoice } from '@/types';
import { INVOICE_CHIP, REASON_LABEL, dayLabel, monthLabel, rp, todayJakarta } from '@/components/billing/format';

const HONTAL = { name: 'Hontal', product: 'Hontal Delivery', email: 'dhani@hontal.id', whatsapp: '+62 851-7958-4244' };

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <tr className="border-b border-gray-200 last:border-0">
      <td className={`py-2.5 pr-4 ${strong ? 'font-semibold text-gray-900' : 'text-gray-600'}`}>{label}</td>
      <td className={`py-2.5 text-right tabular-nums ${strong ? 'text-lg font-bold text-gray-900' : 'text-gray-900'}`}>{value}</td>
    </tr>
  );
}

/** The invoice as a printable page (Print → Save as PDF), with Hontal's manual payment actions or the client's report. */
export default function InvoicePage() {
  const { id } = useParams<{ id: string }>();
  const role = useAuthStore((s) => s.user?.role ?? '');
  const admin = role === 'super_admin';
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [paidOn, setPaidOn] = useState(todayJakarta());
  const [paidRef, setPaidRef] = useState('');
  const [voidReason, setVoidReason] = useState('');
  const [clientRef, setClientRef] = useState('');

  const key = ['invoice', id, admin];
  const { data: inv, isLoading, isError } = useQuery({
    queryKey: key,
    queryFn: async () => ((admin ? await adminBillingApi.invoice(Number(id)) : await billingApi.invoice(Number(id))).data.data) as BillingInvoice,
    enabled: !!role,
  });
  const act = useMutation({
    mutationFn: async (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => { setError(null); qc.invalidateQueries({ queryKey: key }); },
    onError: (e) => setError(getErrorMessage(e) ?? 'Could not save.'),
  });
  const submit = (fn: () => Promise<unknown>) => (e: FormEvent) => { e.preventDefault(); act.mutate(fn); };

  if (isLoading || !role) return <div className="p-8"><div className="mx-auto h-96 max-w-3xl animate-pulse rounded-xl bg-gray-100" /></div>;
  if (isError || !inv) return <p className="p-8 text-sm text-red-600">This invoice could not be loaded.</p>;

  const included = (inv.lines ?? []).filter((l) => l.included);
  const toCheck = included.filter((l) => l.needs_check).length;
  const allDelivery = inv.commission_basis === 'all_delivery';
  const excluded = Object.entries((inv.lines ?? []).filter((l) => !l.included).reduce<Record<string, number>>((acc, l) => {
    acc[l.reason ?? '?'] = (acc[l.reason ?? '?'] ?? 0) + 1; return acc;
  }, {}));
  const field = 'rounded-lg border border-gray-300 px-3 py-2 text-sm';

  return (
    <div className="min-h-screen bg-gray-100 py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 print:hidden">
        <Link href={admin ? `/admin/billing/${inv.merchant_id}?month=${inv.period}` : '/billing'} className="inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-gray-900">
          <ArrowLeft className="h-4 w-4" /> Back to billing
        </Link>
        <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800">
          <Printer className="h-4 w-4" /> Print / save as PDF
        </button>
      </div>

      <article className="mx-auto max-w-3xl bg-white p-6 sm:p-10 shadow-sm print:shadow-none print:p-0">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-gray-200 pb-6">
          <div>
            <p className="text-2xl font-bold tracking-tight text-gray-900">{HONTAL.name}</p>
            <p className="text-sm text-gray-500">{HONTAL.product}</p>
            <p className="mt-2 text-xs text-gray-500">{HONTAL.email} · WhatsApp {HONTAL.whatsapp}</p>
          </div>
          <div className="text-right">
            <p className="text-xs font-semibold uppercase tracking-widest text-gray-500">Invoice</p>
            <p className="text-lg font-bold text-gray-900">{inv.number}</p>
            <p className="text-sm text-gray-600">Issued {dayLabel(inv.issued_at)}</p>
            <span className={`mt-2 inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${INVOICE_CHIP[inv.status].className}`}>{INVOICE_CHIP[inv.status].label}</span>
          </div>
        </header>

        <div className="grid gap-4 py-6 sm:grid-cols-2 text-sm">
          <div><p className="text-xs uppercase tracking-wide text-gray-500">Billed to</p><p className="mt-1 font-semibold text-gray-900">{inv.merchant_name}</p></div>
          {inv.type === 'setup' ? (
            <div className="sm:text-right"><p className="text-xs uppercase tracking-wide text-gray-500">Due in</p>
              <p className="mt-1 font-semibold text-gray-900">{monthLabel(inv.period)}</p></div>
          ) : (
            <div className="sm:text-right"><p className="text-xs uppercase tracking-wide text-gray-500">Billing period</p>
              <p className="mt-1 font-semibold text-gray-900">{monthLabel(inv.period)}</p><p className="text-gray-600">{dayLabel(inv.period_start)} – {dayLabel(inv.period_end)}</p></div>
          )}
        </div>

        <table className="w-full text-sm">
          <tbody>
            {inv.type === 'commission' ? (
              <>
                <Row label={allDelivery ? 'Delivery orders counted (delivered)' : 'Eligible orders (delivered)'} value={inv.eligible_orders.toLocaleString('id-ID')} />
                <Row label="Net product sales (after discount, without delivery fees)" value={rp(inv.eligible_amount)} />
                <Row label={allDelivery ? 'Usage fee' : 'Commission rate'} value={`${inv.commission_rate}%`} />
                <Row label={allDelivery ? 'Usage fee due' : 'Commission due'} value={rp(inv.amount_due)} strong />
              </>
            ) : inv.type === 'setup' ? (
              <>
                <Row label={`Hontal Delivery setup${inv.installment ? `, instalment ${inv.installment} of 3` : ''}`} value={rp(inv.amount_due)} />
                <Row label="Amount due" value={rp(inv.amount_due)} strong />
              </>
            ) : (
              <>
                <Row label={`Hontal Delivery subscription, ${monthLabel(inv.period)}`} value={rp(inv.amount_due)} />
                <Row label="Amount due" value={rp(inv.amount_due)} strong />
              </>
            )}
          </tbody>
        </table>

        <div className="mt-6 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm print:bg-white">
          <p className="font-semibold text-gray-900">Payment</p>
          {inv.bank_name && inv.bank_account_number && (
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt className="text-gray-500">Bank</dt><dd className="font-medium text-gray-900">{inv.bank_name}</dd>
              <dt className="text-gray-500">Account holder</dt><dd className="font-medium text-gray-900">{inv.bank_account_holder}</dd>
              <dt className="text-gray-500">Account number</dt><dd className="font-mono text-base font-semibold tracking-wide text-gray-900">{inv.bank_account_number}</dd>
              <dt className="text-gray-500">Amount</dt><dd className="font-semibold text-gray-900">{rp(inv.amount_due)} · reference {inv.number}</dd>
            </dl>
          )}
          <p className="mt-2 whitespace-pre-line text-gray-700">{inv.payment_instructions}</p>
          {inv.status === 'paid' && <p className="mt-2 text-emerald-700">Paid on {dayLabel(inv.paid_on)}{inv.paid_reference ? ` · ${inv.paid_reference}` : ''} · verified by Hontal</p>}
          {inv.status === 'void' && <p className="mt-2 text-red-700">Void{inv.void_reason ? `: ${inv.void_reason}` : ''}. This invoice is not payable.</p>}
        </div>

        {inv.type === 'setup' && (
          <p className="mt-4 text-xs leading-relaxed text-gray-500">
            Setup per location{inv.installment ? ': paid in 3 instalments in the first three months of the agreement (40% / 30% / 30%)' : ''}. Admin, drivers,
            vehicles, delivery boxes, advertising and WhatsApp/API costs are the business&apos;s own.
          </p>
        )}

        {inv.type === 'commission' && allDelivery && (
          <p className="mt-4 text-xs leading-relaxed text-gray-500">
            Usage fee = {inv.commission_rate}% × net product sales (after discount, without delivery fees) of every delivery order delivered during the agreement,
            old and new customers alike. Not counted: orders cancelled before delivery, orders picked up at the store, counter sales, Hontal Kirim orders and
            orders recorded before the agreement started. A refund or return after delivery does not reduce the fee. Figures are as recorded when this invoice was issued.
          </p>
        )}

        {inv.type === 'commission' && !allDelivery && (
          <p className="mt-4 text-xs leading-relaxed text-gray-500">
            Commission = {inv.commission_rate}% × net product sales (after discount, without delivery fees) of orders delivered during the agreement, from
            customers first recorded in Hontal after the customer baseline was locked. Orders cancelled before delivery are not counted; a refund or return after
            delivery does not reduce the commission. Figures are as recorded when this invoice was issued.
          </p>
        )}

        {inv.type === 'commission' && (
          <section className="mt-8 break-before-page">
            <p className="text-sm font-semibold text-gray-900">Orders included ({included.length})</p>
            {excluded.length > 0 && <p className="mt-1 text-xs text-gray-500">Not included: {excluded.map(([r, n]) => `${n} ${(REASON_LABEL[r] ?? r).toLowerCase()}`).join(' · ')}.</p>}
            {toCheck > 0 && <p className="mt-1 text-xs text-amber-800">{toCheck} {toCheck === 1 ? 'order was' : 'orders were'} delivered without a driver (perlu dicek): counted as delivered; tell Hontal if one was picked up at the store.</p>}
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-left text-gray-500"><tr className="border-b border-gray-200"><th className="py-1.5 pr-3 font-medium">Delivered</th><th className="py-1.5 pr-3 font-medium">Order</th><th className="py-1.5 text-right font-medium">Net products</th></tr></thead>
                <tbody>
                  {included.map((l) => (
                    <tr key={l.order_id} className="border-b border-gray-100"><td className="py-1 pr-3 whitespace-nowrap">{dayLabel(l.delivery_date)}</td>
                      <td className="py-1 pr-3">{l.order_number ?? `#${l.order_id}`}{l.needs_check && <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">perlu dicek</span>}</td>
                      <td className="py-1 text-right tabular-nums">{rp(l.amount)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </article>

      <div className="mx-auto mt-4 flex max-w-3xl flex-col gap-4 px-4 print:hidden">
        {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
        {admin && inv.status === 'issued' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <form onSubmit={submit(() => adminBillingApi.markPaid(inv.id, { paid_on: paidOn, reference: paidRef || undefined }))} className="rounded-xl border border-gray-200 bg-white p-4 flex flex-col gap-2">
              <p className="text-sm font-semibold text-gray-900">Payment received</p>
              {inv.client_reference && <p className="text-xs text-gray-600">Client reported: {inv.client_reference}</p>}
              <label className="text-xs text-gray-600">Paid on<input type="date" className={`${field} mt-1 w-full`} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} required /></label>
              <label className="text-xs text-gray-600">Bank / transfer reference<input className={`${field} mt-1 w-full`} value={paidRef} onChange={(e) => setPaidRef(e.target.value)} /></label>
              <button type="submit" disabled={act.isPending} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">Mark paid (verified)</button>
            </form>
            <form onSubmit={submit(() => adminBillingApi.void(inv.id, voidReason))} className="rounded-xl border border-gray-200 bg-white p-4 flex flex-col gap-2">
              <p className="text-sm font-semibold text-gray-900">Void and replace</p>
              <p className="text-xs text-gray-600">Cancels this invoice; issue the month again from the merchant&apos;s billing page. The history is kept.</p>
              <label className="text-xs text-gray-600">Reason<input className={`${field} mt-1 w-full`} value={voidReason} onChange={(e) => setVoidReason(e.target.value)} minLength={5} required /></label>
              <button type="submit" disabled={act.isPending} className="rounded-lg border border-red-300 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50">Void invoice</button>
            </form>
          </div>
        )}
        {!admin && inv.status === 'issued' && (
          <form onSubmit={submit(() => billingApi.reportPayment(inv.id, clientRef))} className="rounded-xl border border-gray-200 bg-white p-4 flex flex-wrap items-end gap-3">
            <label className="flex-1 min-w-56 text-sm text-gray-700">I have paid: transfer reference or note
              <input className={`${field} mt-1 w-full`} value={clientRef} onChange={(e) => setClientRef(e.target.value)} placeholder={inv.client_reference ?? 'e.g. Transfer 3 Feb, ref 12345'} minLength={3} required />
            </label>
            <button type="submit" disabled={act.isPending} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">Send to Hontal</button>
            <p className="w-full text-xs text-gray-500">Hontal checks the payment and then marks the invoice as paid.{inv.client_reported_at ? ` You reported a payment on ${dayLabel(inv.client_reported_at)}.` : ''}</p>
          </form>
        )}
        {(inv.events ?? []).length > 0 && (
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <p className="text-sm font-semibold text-gray-900">History</p>
            <ul className="mt-2 flex flex-col gap-1 text-xs text-gray-600">
              {inv.events!.map((e, i) => <li key={i}>{new Date(e.at).toLocaleString('en-GB', { timeZone: 'Asia/Jakarta' })} · {e.action.replaceAll('_', ' ')}{e.user ? ` · ${e.user}` : ''}</li>)}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
