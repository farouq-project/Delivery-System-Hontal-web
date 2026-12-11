'use client';

import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { growthApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { fmtIdr } from './format';

interface TrendRow {
  year_month: string;   // "2026-11"
  month_label: string;  // "Nov 2026"
  revenue: number;
  orders: number;
  new_customers: number;
  is_current: boolean;  // this month, so far
}

interface TrendData {
  months: number;
  rows: TrendRow[];
  current_month: string;
  day_of_month: number;
  previous_same_period_revenue: number;
}

const BAR = '#3b82f6'; // validated: >= 3:1 on the white card
const full = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;
const monthShort = (ym: string) => new Date(`${ym}-01T00:00:00`).toLocaleString('en-US', { month: 'short' });
const monthLong = (ym: string) => new Date(`${ym}-01T00:00:00`).toLocaleString('en-GB', { month: 'long', year: 'numeric' });

/** A round top for the axis, so the four steps below it are round too (120 → 30 jt steps) */
function niceMax(max: number): number {
  if (max <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 1.2, 1.6, 2, 2.4, 3.2, 4, 6, 8, 10].map((m) => m * p).find((v) => v >= max) ?? 10 * p;
}

/** Axis ticks: "Rp 30 jt", "Rp 1,5 M", "Rp 500 rb" */
function tick(v: number): string {
  const fmt = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 });
  if (v >= 1e9) return `Rp ${fmt(v / 1e9)} M`;
  if (v >= 1e6) return `Rp ${fmt(v / 1e6)} jt`;
  if (v >= 1e3) return `Rp ${fmt(v / 1e3)} rb`;
  return `Rp ${fmt(v)}`;
}

function change(now: number, before: number): number | null {
  return before > 0 ? ((now - before) / before) * 100 : null;
}

/** "▲ 4,2%" in green, "▼ 3,1%" in red, never colour alone */
function Delta({ pct, against }: { pct: number | null; against: string }) {
  if (pct === null) return <span className="text-xs text-gray-400">no {against} to compare</span>;
  const flat = Math.abs(pct) < 0.05;
  const up = pct > 0;
  const Icon = flat ? Minus : up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn('inline-flex items-center gap-0.5 text-xs font-medium', flat ? 'text-gray-500' : up ? 'text-green-700' : 'text-red-700')}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {flat ? 'same as' : `${up ? '+' : ''}${pct.toLocaleString('id-ID', { maximumFractionDigits: 1 })}% vs`} {against}
    </span>
  );
}

/**
 * Revenue per month (delivered orders, by delivery date), to see the business's progress.
 * One series: no legend; the title names it. The current month is month-to-date: hatched and
 * marked "so far", compared with the same days of last month.
 */
export function MonthlyRevenueChart({ title = 'Monthly revenue' }: { title?: string }) {
  const [months, setMonths] = useState<6 | 12>(6);
  const [active, setActive] = useState<string | null>(null);
  const [showTable, setShowTable] = useState(false);
  const { data, isLoading, isError, isFetching } = useQuery({
    queryKey: ['bi-revenue-trend', months],
    queryFn: async () => (await growthApi.revenueTrend(months)).data.data as TrendData,
    placeholderData: keepPreviousData,
    staleTime: 5 * 60 * 1000,
  });

  const rows = data?.rows ?? [];
  const top = niceMax(Math.max(0, ...rows.map((r) => Number(r.revenue))));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => top * f);
  const complete = rows.filter((r) => !r.is_current);
  const last = complete[complete.length - 1];
  const beforeLast = complete[complete.length - 2];
  const current = rows.find((r) => r.is_current);
  const labelled = new Set([last?.year_month, current?.year_month]); // values on the cap: sparingly
  const empty = rows.length > 0 && rows.every((r) => Number(r.revenue) === 0);

  return (
    <div className="rounded-xl border border-gray-100 bg-white p-4 sm:p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-gray-800">{title}</h3>
          <p className="text-xs text-gray-500">Delivered orders, by the month they were delivered</p>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-gray-100 p-0.5" role="group" aria-label="Months shown">
          {([6, 12] as const).map((m) => (
            <button key={m} type="button" onClick={() => setMonths(m)} aria-pressed={months === m}
              className={cn('rounded-md px-2.5 py-1 text-xs font-medium', months === m ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800')}>
              {m} months
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="mt-4 h-56 animate-pulse rounded-lg bg-gray-50" />
      ) : isError ? (
        <p className="mt-6 text-sm text-red-600">Could not load the monthly revenue.</p>
      ) : (
        <div className={cn('transition-opacity', isFetching && 'opacity-60')}>
          {/* Progress at a glance: the last full month, and this month so far like for like */}
          <div className="mt-3 flex flex-wrap gap-x-8 gap-y-2">
            {last && (
              <div>
                <p className="text-xs text-gray-500">{monthLong(last.year_month)}</p>
                <p className="text-xl font-semibold text-gray-900">{full(last.revenue)}</p>
                <Delta pct={beforeLast ? change(last.revenue, beforeLast.revenue) : null} against={beforeLast ? monthShort(beforeLast.year_month) : 'month before'} />
              </div>
            )}
            {current && data && (
              <div>
                <p className="text-xs text-gray-500">{monthLong(current.year_month)}, day 1–{data.day_of_month} (so far)</p>
                <p className="text-xl font-semibold text-gray-900">{full(current.revenue)}</p>
                <Delta pct={change(current.revenue, data.previous_same_period_revenue)} against={`the same days of ${last ? monthShort(last.year_month) : 'last month'}`} />
              </div>
            )}
          </div>

          {empty ? (
            <p className="mt-6 text-sm text-gray-400">No delivered orders in these months yet.</p>
          ) : (
            <div className="mt-6 flex gap-2">
              {/* Y axis: round values, recessive */}
              <div className="relative h-56 w-14 shrink-0 text-right text-[10px] tabular-nums text-gray-400">
                {ticks.map((t) => (
                  <span key={t} className="absolute right-0 translate-y-1/2 whitespace-nowrap" style={{ bottom: `${(t / top) * 100}%` }}>{tick(t)}</span>
                ))}
              </div>
              <div className="relative h-56 min-w-0 flex-1">
                {ticks.map((t) => (
                  <div key={t} className="absolute inset-x-0 border-t border-gray-100" style={{ bottom: `${(t / top) * 100}%` }} />
                ))}
                <div className="absolute inset-0 flex items-end">
                  {rows.map((r, i) => {
                    const h = (Number(r.revenue) / top) * 100;
                    const prev = rows[i - 1];
                    const pct = prev && !r.is_current ? change(Number(r.revenue), Number(prev.revenue)) : null;
                    const on = active === r.year_month;
                    return (
                      <button key={r.year_month} type="button"
                        className="relative flex h-full flex-1 flex-col items-center justify-end focus:outline-none"
                        onPointerEnter={() => setActive(r.year_month)} onPointerLeave={() => setActive(null)}
                        onFocus={() => setActive(r.year_month)} onBlur={() => setActive(null)}
                        aria-label={`${monthLong(r.year_month)}${r.is_current ? ' so far' : ''}: ${full(r.revenue)}, ${r.orders} orders`}>
                        {labelled.has(r.year_month) && Number(r.revenue) > 0 && (
                          <span className="mb-1 whitespace-nowrap text-[10px] font-medium text-gray-700">{fmtIdr(Number(r.revenue))}</span>
                        )}
                        <span aria-hidden
                          className={cn('w-full max-w-6 rounded-t transition-[filter]', on && 'brightness-110', Number(r.revenue) > 0 && 'min-h-[2px]')}
                          style={{
                            height: `${h}%`,
                            background: r.is_current
                              ? `repeating-linear-gradient(45deg, ${BAR} 0 3px, #ffffff 3px 6px)` // month to date
                              : BAR,
                            boxShadow: r.is_current ? `inset 0 0 0 1px ${BAR}` : undefined,
                          }} />
                        {on && (
                          <span role="tooltip"
                            className={cn('pointer-events-none absolute z-10 w-max max-w-[12rem] rounded-md bg-gray-900 px-2.5 py-1.5 text-left text-white shadow-lg',
                              i < 2 ? 'left-0' : i >= rows.length - 2 ? 'right-0' : 'left-1/2 -translate-x-1/2')}
                            style={{ bottom: `calc(${Math.min(h, 85)}% + 0.5rem)` }}>
                            <span className="block text-sm font-semibold">{full(r.revenue)}</span>
                            <span className="block text-[11px] text-gray-300">{monthLong(r.year_month)}{r.is_current ? ', so far' : ''} · {r.orders} orders</span>
                            {pct !== null && (
                              <span className="block text-[11px] text-gray-300">{pct >= 0 ? '+' : ''}{pct.toLocaleString('id-ID', { maximumFractionDigits: 1 })}% vs {monthShort(prev.year_month)}</span>
                            )}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
          {/* X axis */}
          {!empty && (
            <div className="ml-16 flex">
              {rows.map((r, i) => (
                <div key={r.year_month} className="flex-1 text-center text-[10px] leading-tight text-gray-500">
                  {monthShort(r.year_month)}
                  {(i === 0 || r.year_month.endsWith('-01')) && <span className="block text-gray-400">{r.year_month.slice(0, 4)}</span>}
                  {r.is_current && <span className="block text-gray-400">so far</span>}
                </div>
              ))}
            </div>
          )}

          <button type="button" onClick={() => setShowTable((s) => !s)} className="mt-3 text-xs text-blue-600 hover:underline">
            {showTable ? 'Hide the table' : 'Show as a table'}
          </button>
          {showTable && (
            <table className="mt-2 w-full text-xs">
              <thead>
                <tr className="text-left text-gray-500">
                  <th className="py-1 font-medium">Month</th>
                  <th className="py-1 text-right font-medium">Revenue</th>
                  <th className="py-1 text-right font-medium">Orders</th>
                  <th className="py-1 text-right font-medium">vs month before</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 tabular-nums">
                {rows.map((r, i) => {
                  const pct = i > 0 && !r.is_current ? change(Number(r.revenue), Number(rows[i - 1].revenue)) : null;
                  return (
                    <tr key={r.year_month}>
                      <td className="py-1 text-gray-700">{monthLong(r.year_month)}{r.is_current ? ' (so far)' : ''}</td>
                      <td className="py-1 text-right text-gray-900">{full(r.revenue)}</td>
                      <td className="py-1 text-right text-gray-700">{r.orders.toLocaleString('id-ID')}</td>
                      <td className="py-1 text-right text-gray-500">{pct === null ? '—' : `${pct >= 0 ? '+' : ''}${pct.toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
