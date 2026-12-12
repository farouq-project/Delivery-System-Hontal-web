'use client';

import { useState } from 'react';
import Link from 'next/link';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminBillingApi } from '@/lib/api';
import { getErrorMessage } from '@/lib/utils';
import type { AdminBillingRow } from '@/types';
import { MonthPicker } from '@/components/billing/MonthPicker';
import { INVOICE_CHIP, MODEL_LABEL, currentMonth, rp } from '@/components/billing/format';

function InstructionsEditor({ saved, fallback }: { saved: string; fallback: string }) {
  const qc = useQueryClient();
  const [text, setText] = useState(saved);
  const [msg, setMsg] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => adminBillingApi.updateSettings(text),
    onSuccess: () => { setMsg('Saved. New invoices use these instructions; issued invoices keep theirs.'); qc.invalidateQueries({ queryKey: ['admin-billing-settings'] }); },
    onError: (e) => setMsg(getErrorMessage(e) ?? 'Could not save.'),
  });
  return (
    <>
      <p className="mt-2 text-xs text-gray-500">Enter Hontal&apos;s verified bank details. While empty, invoices say: “{fallback}”.</p>
      <textarea className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" rows={4} value={text} onChange={(e) => setText(e.target.value)}
        placeholder={'Bank …, account …\nin the name of …'} />
      <div className="mt-2 flex items-center gap-3">
        <button type="button" onClick={() => save.mutate()} disabled={save.isPending} className="rounded-lg bg-gray-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">Save</button>
        {msg && <span className="text-xs text-gray-600">{msg}</span>}
      </div>
    </>
  );
}

function PaymentInstructions() {
  const { data } = useQuery({ queryKey: ['admin-billing-settings'], queryFn: async () => (await adminBillingApi.settings()).data.data as { payment_instructions: string; fallback: string } });
  return (
    <details className="rounded-xl border border-gray-200 bg-white p-4">
      <summary className="cursor-pointer text-sm font-semibold text-gray-900">Payment instructions on invoices</summary>
      {data && <InstructionsEditor key={data.payment_instructions} saved={data.payment_instructions} fallback={data.fallback} />}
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

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6 max-w-7xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Delivery Billing</h1>
          <p className="text-sm text-gray-500">Each merchant&apos;s orders, eligible sales and commission or subscription for the month. Merchants without an activated agreement are never billed.</p>
        </div>
        <MonthPicker value={month} onChange={setMonth} />
      </div>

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
                    <td className="px-4 py-2.5"><Link href={`/admin/billing/${r.merchant_id}?month=${month}`} className="font-medium text-blue-600 hover:underline">{r.merchant_name}</Link></td>
                    <td className="px-3 py-2.5 text-gray-700 whitespace-nowrap">{r.model ? MODEL_LABEL[r.model] : <span className="text-gray-400">Not configured</span>}</td>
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
