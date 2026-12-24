'use client';

import { useState } from 'react';
import Link from 'next/link';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, CheckCheck, ChevronDown, ChevronUp } from 'lucide-react';
import { crmApi } from '@/lib/api';
import { cn, getErrorMessage } from '@/lib/utils';
import type { CrmFollowUpItem, CrmFollowUpList } from '@/types';
import { StatusBadge, WhatsAppLink, formatDay, relativeDays } from './habits';
import { OutreachButton } from './OutreachButton';
import { featuresApi } from '@/lib/api';
import { useT } from '@/hooks/use-t';
import { useLocaleStore } from '@/store/locale';
import { fmt, type Translations } from '@/lib/i18n';

const KEY = ['crm-follow-ups'];
const MORE_STEP = 20;

function lateness(t: Translations['followUp'], i: CrmFollowUpItem): string {
  if (i.status === 'due') return i.days_late > 0 ? t.expectedYesterday : t.expectedToday;
  return i.days_late === 1 ? t.daysLateOne : fmt(t.daysLate, { n: i.days_late });
}

function Row({ item, busy, onToggle }: { item: CrmFollowUpItem; busy: boolean; onToggle: (done: boolean) => void }) {
  // Follow-up & promo switched on by the owner: prepared texts with Hontal's limits instead of a plain chat link
  const { data: featuresRes } = useQuery({ queryKey: ['features'], queryFn: featuresApi.list, staleTime: 5 * 60 * 1000 });
  const outreach = Boolean(featuresRes?.data?.data?.wa_outreach);
  const products = item.top_products.slice(0, 2).map((p) => p.name).join(', ');
  const t = useT().followUp;
  const locale = useLocaleStore((s) => s.locale);
  return (
    <li className={cn('flex items-start gap-3 px-3 py-2.5', item.done && 'bg-gray-50')}>
      <label className="mt-0.5 flex shrink-0 cursor-pointer items-center gap-1.5 text-xs font-medium text-gray-600">
        <input type="checkbox" className="h-4 w-4 accent-green-600" checked={item.done} disabled={busy}
          onChange={(e) => onToggle(e.target.checked)} aria-label={fmt(t.ariaFollowedUp, { name: item.customer_name })} />
        OK
      </label>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/customers/${item.customer_id}`} className={cn('font-medium text-sm hover:underline', item.done ? 'text-gray-400 line-through' : 'text-gray-900')}>
            {item.customer_name}
          </Link>
          {!item.done && <StatusBadge status={item.status} />}
          {!item.done && <span className="text-xs text-gray-500">{lateness(t, item)}</span>}
        </div>
        {item.done ? (
          <p className="text-xs text-green-700">
            {t.followedUp}{item.done_by ? fmt(t.by, { name: item.done_by }) : ''}{item.done_at ? fmt(t.at, { time: new Date(item.done_at).toLocaleTimeString(locale === 'id' ? 'id-ID' : 'en-GB', { hour: '2-digit', minute: '2-digit' }) }) : ''}
          </p>
        ) : (
          <p className="text-xs text-gray-500">
            {fmt(t.lastBought, { date: formatDay(item.last_purchase_date, false, locale) })}
            {item.days_since_last !== null ? ` (${relativeDays(-item.days_since_last, locale)})` : ''}
            {item.avg_gap_days ? fmt(t.usually, { n: Math.round(item.avg_gap_days) }) : ''}
            {products ? ` · ${products}` : ''}
            {item.last_followed_up ? fmt(t.lastFollowedUp, { date: formatDay(item.last_followed_up, false, locale) }) : ''}
          </p>
        )}
      </div>
      {!item.done && <div className="shrink-0">{outreach ? <OutreachButton customerId={item.customer_id} /> : <WhatsAppLink phone={item.phone} />}</div>}
    </li>
  );
}

/**
 * "Follow up today" at the top of the CRM: customers expected to buy about now or later than
 * usual, the day's most urgent up to a cap (the rest wait for the next days; "Show more" adds some).
 * Tick "OK" when someone has followed them up (or "Check all"); a ticked customer comes back
 * only if they still have not ordered after half their usual gap (3–7 days).
 */
export function FollowUpToday({ generatedAt }: { generatedAt?: string }) {
  const qc = useQueryClient();
  const t = useT().followUp;
  const locale = useLocaleStore((s) => s.locale);
  const [open, setOpen] = useState(true);
  const [showDone, setShowDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [limit, setLimit] = useState<number | undefined>(undefined); // undefined: the server's daily cap
  const key = [...KEY, generatedAt, limit ?? 'cap']; // follows the habits' "Refresh"
  const { data, isLoading, isError, isFetching } = useQuery({
    queryKey: key,
    queryFn: async () => (await crmApi.followUps(limit)).data.data as CrmFollowUpList,
    staleTime: 60 * 1000,
    placeholderData: keepPreviousData, // "Show more" keeps the list on screen while it loads
  });

  const mark = useMutation({
    mutationFn: async ({ ids, done }: { ids: number[]; done: boolean }) => (await crmApi.markFollowUps(ids, done, limit)).data.data as CrmFollowUpList,
    onMutate: async ({ ids, done }) => { // ticked at once; the server's answer follows
      setError(null);
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<CrmFollowUpList>(key);
      if (previous) {
        const set = new Set(ids);
        const items = previous.items.map((i) => (set.has(i.customer_id) ? { ...i, done, done_at: done ? new Date().toISOString() : null } : i));
        qc.setQueryData<CrmFollowUpList>(key, { ...previous, items, done: items.filter((i) => i.done).length });
      }
      return { previous };
    },
    onError: (err, _vars, context) => {
      if (context?.previous) qc.setQueryData(key, context.previous);
      setError(getErrorMessage(err) ?? t.saveError);
    },
    onSuccess: (fresh) => qc.setQueryData(key, fresh),
  });

  if (isLoading) return <div className="h-20 animate-pulse rounded-xl bg-gray-100" />;
  if (isError || !data) return <p className="text-sm text-red-600">{t.loadError}</p>;

  const todo = data.items.filter((i) => !i.done);
  const done = data.items.filter((i) => i.done);
  const pct = data.total ? Math.round((done.length / data.total) * 100) : 0;

  return (
    <section className="rounded-xl border border-amber-200 bg-white shadow-sm" aria-label={t.ariaList} data-section="follow-up-today">
      <div className="flex flex-wrap items-center gap-3 border-b border-amber-100 bg-amber-50/60 px-4 py-3 rounded-t-xl">
        <BellRing className="h-5 w-5 text-amber-600" aria-hidden />
        {/* At least 11rem for the title: on a narrow phone the button moves to its own line instead */}
        <div className="min-w-[11rem] flex-1">
          <h2 className="text-sm font-bold text-gray-900">{t.title}</h2>
          <p className="text-xs text-gray-600">
            {data.total === 0 ? t.nobody : fmt(t.progress, { todo: todo.length, done: done.length, date: formatDay(data.date, true, locale) })}
          </p>
          {data.total > 0 && (
            <div className="mt-1.5 h-1.5 w-40 overflow-hidden rounded-full bg-green-100" role="meter" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t.doneToday}>
              <div className="h-full rounded-full bg-green-600 transition-[width]" style={{ width: `${pct}%` }} />
            </div>
          )}
        </div>
        {todo.length > 0 && (
          <button type="button" disabled={mark.isPending}
            onClick={() => mark.mutate({ ids: todo.map((i) => i.customer_id), done: true })}
            className="inline-flex items-center gap-1.5 rounded-md bg-green-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-700 disabled:opacity-50">
            <CheckCheck className="h-4 w-4 shrink-0" aria-hidden /> {fmt(t.markAll, { n: todo.length })}
          </button>
        )}
        {data.total > 0 && (
          <button type="button" onClick={() => setOpen((o) => !o)} className="rounded-md p-1 text-gray-500 hover:bg-amber-100" aria-expanded={open}
            aria-label={open ? t.hideList : t.showList}>
            {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        )}
      </div>

      {error && <p className="px-4 pt-2 text-xs text-red-600">{error}</p>}

      {open && data.total > 0 && (
        <>
          <div className="max-h-[28rem] overflow-y-auto">
            {todo.length > 0 ? (
              <ul className="divide-y divide-gray-100">
                {todo.map((i) => (
                  <Row key={i.customer_id} item={i} busy={mark.isPending} onToggle={(d) => mark.mutate({ ids: [i.customer_id], done: d })} />
                ))}
              </ul>
            ) : (
              <p className="px-4 py-3 text-sm text-green-700">{t.allDone}</p>
            )}
            {done.length > 0 && (
              <div className="border-t border-gray-100">
                <button type="button" onClick={() => setShowDone((s) => !s)} className="w-full px-4 py-2 text-left text-xs font-medium text-gray-500 hover:bg-gray-50">
                  {fmt(showDone ? t.hideDone : t.showDone, { n: done.length })}
                </button>
                {showDone && (
                  <ul className="divide-y divide-gray-100">
                    {done.map((i) => (
                      <Row key={i.customer_id} item={i} busy={mark.isPending} onToggle={(d) => mark.mutate({ ids: [i.customer_id], done: d })} />
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
          {data.waiting > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-b-xl border-t border-gray-100 bg-gray-50/60 px-4 py-2 text-xs text-gray-500">
              <span className="flex-1">
                {data.waiting === 1 ? fmt(t.mostUrgentOne, { total: data.total }) : fmt(t.mostUrgent, { total: data.total, waiting: data.waiting })}
              </span>
              <button type="button" disabled={isFetching}
                onClick={() => setLimit(data.items.length + MORE_STEP)}
                className="rounded-md border border-gray-300 bg-white px-2.5 py-1 font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50">
                {isFetching ? t.loading : fmt(t.showMore, { n: Math.min(MORE_STEP, data.waiting) })}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
