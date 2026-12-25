'use client';

import { useState } from 'react';
import Link from 'next/link';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Receipt } from 'lucide-react';
import { billingApi, featuresApi } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import type { BillingAccount, MerchantAgreement, SalesSummary } from '@/types';
import { MonthlyRevenueChart } from '@/components/bi/MonthlyRevenueChart';
import { MonthPicker } from '@/components/billing/MonthPicker';
import { SalesSummaryPanel } from '@/components/billing/SalesSummaryPanel';
import { InvoiceList } from '@/components/billing/InvoiceList';
import { AGREEMENT_CHIP, INVOICE_CHIP, MODEL_LABEL, REASON_LABEL, SETUP_PLAN_LABEL, currentMonth, dayLabel, monthLabel, rp, todayJakarta } from '@/components/billing/format';

const BILLING_ROLES = ['merchant_owner', 'developer', 'super_admin'];
const CHART_ROLES = ['merchant_owner', 'developer', 'merchant_ops'];

function AgreementFacts({ a }: { a: MerchantAgreement }) {
  if (a.commission_basis === 'all_delivery') {
    const v2: [string, string][] = [
      ['Usage fee', `${a.commission_rate}% of every delivery order`],
      ['Agreement period', `${dayLabel(a.starts_on)} – ${a.ends_on ? dayLabel(a.ends_on) : 'open-ended'}`],
      ['Setup', `${rp(a.implementation_fee)}${a.setup_plan ? ` · ${SETUP_PLAN_LABEL[a.setup_plan].toLowerCase()}` : ''}`],
      ['Monthly fee to Hontal', 'None'],
    ];
    return <FactList rows={v2} />;
  }
  const rows: [string, string][] = [
    ['Payment model', MODEL_LABEL[a.model]],
    a.model === 'revenue_share' ? ['Commission', `${a.commission_rate}% of eligible orders`] : ['Monthly fee', rp(a.monthly_fee)],
    ['Agreement period', `${dayLabel(a.starts_on)} – ${a.ends_on ? dayLabel(a.ends_on) : 'open-ended'}`],
    ['Implementation fee', rp(a.implementation_fee)],
    ...(a.setup_plan ? [['Setup invoiced', SETUP_PLAN_LABEL[a.setup_plan]]] as [string, string][] : [
      ['First 50%', a.implementation_deposit_paid_on ? `Paid ${dayLabel(a.implementation_deposit_paid_on)}` : 'Not recorded yet'],
      ['Second 50%', a.implementation_final_paid_on ? `Paid ${dayLabel(a.implementation_final_paid_on)}` : 'Not recorded yet'],
    ] as [string, string][]),
    ...(a.model === 'revenue_share' ? [
      ['Onboarding started', a.onboarding_started_on ? dayLabel(a.onboarding_started_on) : '—'],
      ['Customer baseline', a.baseline_locked_at ? `Locked ${dayLabel(a.baseline_locked_at.slice(0, 10))}` : 'Not locked yet'],
      ['Customer acquisition (WA Ads) launch', a.acquisition_launched_on ? dayLabel(a.acquisition_launched_on) : '—'],
    ] as [string, string][] : []),
  ];
  return <FactList rows={rows} />;
}

function FactList({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3 border-b border-gray-100 py-1.5">
          <dt className="text-gray-500">{k}</dt><dd className="text-right font-medium text-gray-900">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function BillingPage() {
  const role = useAuthStore((s) => s.user?.role ?? '');
  const [month, setMonth] = useState(currentMonth());
  const canBill = BILLING_ROLES.includes(role);

  const sales = useQuery({
    queryKey: ['billing-summary', month],
    queryFn: async () => (await billingApi.summary(month)).data.data as SalesSummary,
    placeholderData: keepPreviousData,
  });
  const account = useQuery({
    queryKey: ['billing-account', month],
    queryFn: async () => (await billingApi.account(month)).data.data as BillingAccount,
    enabled: canBill,
    placeholderData: keepPreviousData,
  });
  // The revenue chart reads Business Intelligence data: only where that feature is on (as in the sidebar)
  const { data: featuresRes } = useQuery({ queryKey: ['features'], queryFn: featuresApi.list, staleTime: 5 * 60 * 1000 });
  const biEnabled = !!(featuresRes?.data?.data as Record<string, boolean> | undefined)?.business_intelligence;
  const current = account.data?.agreements.find((a) => a.status === 'active') ?? account.data?.agreements[0];

  return (
    <div className="flex flex-col gap-6 max-w-6xl p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Sales &amp; Billing</h1>
          <p className="text-sm text-gray-500">Your orders and sales by day and month{canBill ? ', your agreement with Hontal and your invoices' : ''}.</p>
        </div>
        <MonthPicker value={month} onChange={setMonth} />
      </div>

      {sales.isLoading ? <div className="h-28 animate-pulse rounded-xl bg-gray-100" />
        : sales.data ? <SalesSummaryPanel sales={sales.data} today={month === currentMonth() ? todayJakarta() : undefined} />
        : <p className="text-sm text-red-600">Could not load the sales summary.</p>}

      {CHART_ROLES.includes(role) && biEnabled && <MonthlyRevenueChart />}

      {canBill && (
        <section className="flex flex-col gap-4" aria-labelledby="billing-heading">
          <h2 id="billing-heading" className="flex items-center gap-2 text-lg font-semibold text-gray-900"><Receipt className="h-5 w-5 text-gray-500" aria-hidden /> Billing with Hontal</h2>
          {account.isLoading ? <div className="h-24 animate-pulse rounded-xl bg-gray-100" />
            : account.isError ? <p className="text-sm text-red-600">Could not load billing.</p>
            : !account.data?.agreements.length ? (
              <p className="rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-600">There is no billing agreement with Hontal for your business. Nothing is charged.</p>
            ) : (
              <>
                {account.data.month.map(({ agreement: a, calculation: c, invoice }) => (
                  <div key={a.id} className="rounded-xl border border-gray-200 bg-white p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-gray-900">{monthLabel(month)} · {MODEL_LABEL[a.model]}</p>
                      {invoice
                        ? <Link href={`/invoice/${invoice.id}`} className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${INVOICE_CHIP[invoice.status].className}`}>{invoice.number} · {INVOICE_CHIP[invoice.status].label}</Link>
                        : <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-700">Estimate · not invoiced yet</span>}
                    </div>
                    {a.commission_basis === 'all_delivery' ? (
                      <>
                        <p className="mt-3 text-sm text-gray-600">
                          {c.eligible_orders.toLocaleString('id-ID')} delivery orders · {rp(c.eligible_amount)} × {c.commission_rate}% =
                          <span className="ml-1 text-xl font-bold text-gray-900">{rp(invoice ? invoice.amount_due : c.amount_due)}</span>
                        </p>
                        <p className="mt-1 text-xs text-gray-500">
                          Counted: every order delivered from {dayLabel(c.period_start)} to {dayLabel(c.period_end)}, old and new customers alike; net products after discount, without delivery fees.
                          {Object.entries(c.excluded_by_reason).length > 0 && ' Not counted: ' + Object.entries(c.excluded_by_reason).map(([r, n]) => `${n} ${REASON_LABEL[r]?.toLowerCase() ?? r}`).join(', ') + '.'}
                          {!!c.needs_check && ` ${c.needs_check} delivered ${c.needs_check === 1 ? 'order has' : 'orders have'} no driver (perlu dicek): if one was picked up at the store, mark it on the order before the month is invoiced.`}
                        </p>
                      </>
                    ) : a.model === 'revenue_share' ? (
                      <>
                        <p className="mt-3 text-sm text-gray-600">
                          {c.eligible_orders.toLocaleString('id-ID')} eligible orders · {rp(c.eligible_amount)} × {c.commission_rate}% =
                          <span className="ml-1 text-xl font-bold text-gray-900">{rp(invoice ? invoice.amount_due : c.amount_due)}</span>
                        </p>
                        <p className="mt-1 text-xs text-gray-500">
                          {c.baseline_locked
                            ? `Counted: orders delivered from ${dayLabel(c.period_start)} to ${dayLabel(c.period_end)}, from customers first recorded after your customer baseline was locked; net products after discount, without delivery fees.`
                            : 'Your customer baseline is not locked yet: commission starts once Hontal locks it at the end of onboarding.'}
                          {Object.entries(c.excluded_by_reason).length > 0 && ' Not counted: ' + Object.entries(c.excluded_by_reason).map(([r, n]) => `${n} ${REASON_LABEL[r]?.toLowerCase() ?? r}`).join(', ') + '.'}
                        </p>
                      </>
                    ) : (
                      <p className="mt-3 text-sm text-gray-600">Monthly subscription, no sales commission: <span className="text-xl font-bold text-gray-900">{rp(invoice ? invoice.amount_due : c.amount_due)}</span>
                        {c.proration && c.proration.days < c.proration.month_days && <span className="ml-1 text-xs text-gray-500">({c.proration.days} of {c.proration.month_days} days)</span>}</p>
                    )}
                    {!invoice && <p className="mt-2 text-xs text-gray-500">Hontal issues the invoice after the month ends; the figure above follows your orders until then.</p>}
                  </div>
                ))}
                {current && (
                  <div className="rounded-xl border border-gray-200 bg-white p-5">
                    <div className="mb-3 flex items-center gap-2">
                      <p className="font-semibold text-gray-900">Your agreement</p>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${AGREEMENT_CHIP[current.effective_status] ?? ''}`}>{current.effective_status}</span>
                    </div>
                    <AgreementFacts a={current} />
                    {current.commission_basis === 'all_delivery' && (
                      <p className="mt-3 text-xs text-gray-500 leading-relaxed">
                        The usage fee is {current.commission_rate}% of net product sales (after discount, without delivery fees) of every delivery order delivered during
                        the agreement, for old and new customers alike. Not counted: delivery fees, orders cancelled before delivery, orders picked up at the store,
                        counter sales and Hontal Kirim orders. A refund or return after delivery does not change the fee. No fee outside the agreement period.
                      </p>
                    )}
                    {current.model === 'revenue_share' && current.commission_basis !== 'all_delivery' && (
                      <p className="mt-3 text-xs text-gray-500 leading-relaxed">
                        Commission is 5% of net product sales (after discount, without delivery fees) of orders delivered during the agreement, from
                        customers first recorded in Hontal after your customer baseline was locked, whatever the channel. Orders cancelled before delivery
                        are not counted; a refund or return after delivery does not change the commission. No commission outside the agreement period.
                      </p>
                    )}
                  </div>
                )}
                <div>
                  <p className="mb-2 text-sm font-semibold text-gray-900">Invoices</p>
                  <InvoiceList invoices={account.data.invoices} />
                </div>
              </>
            )}
        </section>
      )}
    </div>
  );
}
