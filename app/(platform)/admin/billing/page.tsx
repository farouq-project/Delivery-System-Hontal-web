'use client';

import { useState } from 'react';
import Link from 'next/link';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { TrendingUp } from 'lucide-react';
import { adminBillingApi } from '@/lib/api';
import { getErrorMessage } from '@/lib/utils';
import type { AdminBillingRow } from '@/types';
import { MonthPicker } from '@/components/billing/MonthPicker';
import { COMMISSION_BASIS_LABEL, INVOICE_CHIP, MODEL_LABEL, currentMonth, rp } from '@/components/billing/format';

type BankDetails = { bank_name: string; bank_account_holder: string; bank_account_number: string; payment_note: string };

function BankDetailsEditor({ saved, preview }: { saved: BankDetails; preview: string }) {
  const qc = useQueryClient();
  const [f, setF] = useState<BankDetails>(saved);
  const [msg, setMsg] = useState<string | null>(null);
  const set = (k: keyof BankDetails) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = useMutation({
    mutationFn: () => adminBillingApi.updateSettings(f),
    onSuccess: () => { setMsg('Saved. New invoices show these details; issued invoices keep theirs.'); qc.invalidateQueries({ queryKey: ['admin-billing-settings'] }); },
    onError: (e) => setMsg(getErrorMessage(e) ?? 'Could not save.'),
  });
  const field = 'mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm';
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-3">
      <label className="text-xs font-medium text-gray-600">Bank<input className={field} value={f.bank_name} onChange={set('bank_name')} /></label>
      <label className="text-xs font-medium text-gray-600">Account holder<input className={field} value={f.bank_account_holder} onChange={set('bank_account_holder')} /></label>
      <label className="text-xs font-medium text-gray-600">Account number<input className={field} value={f.bank_account_number} onChange={set('bank_account_number')} inputMode="numeric" /></label>
      <label className="sm:col-span-3 text-xs font-medium text-gray-600">Extra note (optional)<textarea className={field} rows={2} value={f.payment_note} onChange={set('payment_note')} /></label>
      <div className="sm:col-span-3 rounded-lg bg-gray-50 p-3 text-xs text-gray-600 whitespace-pre-line"><span className="font-medium text-gray-800">On invoices now: </span>{preview}</div>
      <div className="sm:col-span-3 flex items-center gap-3">
        <button type="button" onClick={() => save.mutate()} disabled={save.isPending} className="rounded-lg bg-gray-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">Save</button>
        {msg && <span className="text-xs text-gray-600">{msg}</span>}
      </div>
    </div>
  );
}

function PaymentInstructions() {
  const { data } = useQuery({ queryKey: ['admin-billing-settings'], queryFn: async () => (await adminBillingApi.settings()).data.data as BankDetails & { preview: string } });
  return (
    <details className="rounded-xl border border-gray-200 bg-white p-4" open={!!data && !data.bank_account_number}>
      <summary className="cursor-pointer text-sm font-semibold text-gray-900">Payment details on invoices{data?.bank_name ? ` · ${data.bank_name} ${data.bank_account_number}` : ''}</summary>
      {data && <BankDetailsEditor key={JSON.stringify([data.bank_name, data.bank_account_holder, data.bank_account_number, data.payment_note])} saved={data} preview={data.preview} />}
    </details>
  );
}

export default function AdminBillingPage() {
  const [month, setMonth] = useState(currentMonth());
  const { data, isLoading, isError } = useQuery({
    queryKey: ['admin-billing', month],
    queryFn: async () => (await adminBillingApi.overview(month)).data.data as { period: string; merchants: AdminBillingRow[] },
    placeholderData: keepPreviousData,
  });
  const rows = data?.merchants ?? [];
  const participating = rows.filter((r) => r.model);
  const due = participating.reduce((s, r) => s + (r.amount_due ?? 0), 0);
  const large = rows.filter((r) => r.large_account);

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6 max-w-7xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Delivery Billing</h1>
          <p className="text-sm text-gray-500">Each merchant&apos;s orders, eligible sales and commission or subscription for the month. Merchants without an activated agreement are never billed.</p>
        </div>
        <MonthPicker value={month} onChange={setMonth} />
      </div>

      {large.length > 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="status">
          <TrendingUp className="mt-0.5 h-4 w-4 flex-none" aria-hidden />
          <p>
            Over Rp 20 juta this month on the 5% basis (products after discount, without ongkir): {large.map((r) => `${r.merchant_name} (${rp(r.delivery_value)})`).join(', ')}.
            Talk with them about a scheme that fits (website: “Omzet delivery sudah besar atau punya banyak cabang?”).
          </p>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-gray-200 bg-white p-4"><p className="text-xs uppercase tracking-wide text-gray-500">With an agreement</p><p className="mt-1 text-2xl font-bold">{participating.length}</p></div>
        <div className="rounded-xl border border-gray-200 bg-white p-4"><p className="text-xs uppercase tracking-wide text-gray-500">Not configured</p><p className="mt-1 text-2xl font-bold">{rows.length - participating.length}</p></div>
        <div className="rounded-xl border border-gray-200 bg-white p-4 col-span-2 sm:col-span-1"><p className="text-xs uppercase tracking-wide text-gray-500">Billed or estimated</p><p className="mt-1 text-2xl font-bold">{rp(due)}</p></div>
      </div>

      {isLoading ? <div className="h-64 animate-pulse rounded-xl bg-gray-100" /> : isError ? <p className="text-sm text-red-600">Could not load billing.</p> : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Client</th><th className="px-3 py-2.5 font-medium">Payment model</th>
                <th className="px-3 py-2.5 font-medium text-right">Orders this month</th><th className="px-3 py-2.5 font-medium text-right">Eligible sales</th>
                <th className="px-3 py-2.5 font-medium text-right">Commission / fee</th><th className="px-4 py-2.5 font-medium">Invoice status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((r) => {
                const chip = r.invoice ? INVOICE_CHIP[r.invoice.status] : r.model ? INVOICE_CHIP.not_generated : null;
                return (
                  <tr key={r.merchant_id} className="hover:bg-gray-50">
                    <td className="px-4 py-2.5">
                      <Link href={`/admin/billing/${r.merchant_id}?month=${month}`} className="font-medium text-blue-600 hover:underline">{r.merchant_name}</Link>
                      {r.large_account && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800" title={`5% basis this month: ${rp(r.delivery_value)}`}>&gt; Rp 20 jt</span>}
                    </td>
                    <td className="px-3 py-2.5 text-gray-700 whitespace-nowrap">
                      {r.model ? MODEL_LABEL[r.model] : <span className="text-gray-400">Not configured</span>}
                      {r.commission_basis && <span className="block text-xs text-gray-500">{COMMISSION_BASIS_LABEL[r.commission_basis]}</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{r.orders.toLocaleString('id-ID')}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{r.eligible_amount !== null ? rp(r.eligible_amount) : <span className="text-gray-400">—</span>}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">
                      {r.amount_due !== null ? <>{rp(r.amount_due)}{r.estimate && <span className="ml-1 text-xs text-sky-700">est.</span>}</> : <span className="text-gray-400">—</span>}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      {chip ? <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${chip.className}`}>{r.invoice ? `${r.invoice.number} · ` : ''}{chip.label}</span> : <span className="text-gray-400">—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-gray-500">“est.”: not invoiced yet, calculated from the current orders. Invoices are issued per merchant and month from the merchant&apos;s page, after the month has ended.</p>
      <PaymentInstructions />
    </div>
  );
}
