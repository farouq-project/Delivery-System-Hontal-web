'use client';

import { useState } from 'react';
import type { SalesSummary } from '@/types';
import { dayLabel, rp } from './format';

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-1 text-2xl font-bold text-gray-900 tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-gray-500">{hint}</p>}
    </div>
  );
}

/** A month's orders and sales (the value of delivered orders), with the day-by-day table. */
export function SalesSummaryPanel({ sales, today }: { sales: SalesSummary; today?: string }) {
  const [showDays, setShowDays] = useState(false);
  const t = sales.totals;
  const todayRow = today ? sales.days.find((d) => d.date === today) : undefined;
  const max = Math.max(1, ...sales.days.map((d) => d.sales));
  const days = sales.days.filter((d) => d.orders > 0 || (today !== undefined && d.date <= today));
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Sales" value={rp(t.sales)} hint="Value of delivered orders" />
        <Stat label="Orders" value={t.orders.toLocaleString('id-ID')} hint={todayRow ? `${todayRow.orders} today · ${rp(todayRow.sales)} sold` : undefined} />
        <Stat label="Completed" value={t.completed.toLocaleString('id-ID')} hint="Delivered" />
        <Stat label="Cancelled" value={t.cancelled.toLocaleString('id-ID')} />
      </div>
      <div className="rounded-xl border border-gray-200 bg-white">
        <button type="button" onClick={() => setShowDays((s) => !s)} aria-expanded={showDays}
          className="w-full px-4 py-3 text-left text-sm font-medium text-gray-700 hover:bg-gray-50 rounded-xl">
          {showDays ? 'Hide' : 'Show'} day by day ({days.length} days)
        </button>
        {showDays && (
          <div className="overflow-x-auto border-t border-gray-100">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Day</th><th className="px-3 py-2 font-medium text-right">Orders</th>
                  <th className="px-3 py-2 font-medium text-right">Completed</th><th className="px-3 py-2 font-medium text-right">Cancelled</th>
                  <th className="px-4 py-2 font-medium text-right">Sales</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {days.map((d) => (
                  <tr key={d.date} className={d.date === today ? 'bg-blue-50/50' : ''}>
                    <td className="px-4 py-2 whitespace-nowrap text-gray-700">{dayLabel(d.date)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{d.orders}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{d.completed}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-gray-500">{d.cancelled}</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      <span className="inline-flex items-center justify-end gap-2">
                        <span aria-hidden className="hidden sm:block h-1.5 rounded-full bg-blue-500/70" style={{ width: `${Math.round((d.sales / max) * 80)}px` }} />
                        {rp(d.sales)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
