'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink, MessageCircle } from 'lucide-react';
import { growthApi } from '@/lib/api';
import { SectionHeader } from '@/components/bi/SectionHeader';
import { fmtNum } from '@/components/bi/format';
import type { WhatsAppAdsReport } from '@/types';

const PERIODS = [30, 90, 365];

/**
 * Click-to-WhatsApp ads, counted automatically from the chats: a customer who taps a Facebook or
 * Instagram ad arrives with the ad attached to their first message. Spend is not in WhatsApp's data,
 * so it stays in the campaigns below.
 */
export function WhatsAppAdsSection() {
  const [days, setDays] = useState(30);
  const { data, isLoading, error } = useQuery({
    queryKey: ['growth', 'whatsapp-ads', days],
    queryFn: async () => (await growthApi.whatsappAds(days)).data.data as WhatsAppAdsReport,
    staleTime: 5 * 60 * 1000,
  });
  const t = data?.totals;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <SectionHeader title="WhatsApp ads (automatic)" />
        <div className="flex gap-1 text-xs">
          {PERIODS.map((p) => (
            <button key={p} type="button" onClick={() => setDays(p)}
              className={`rounded-md border px-2.5 py-1 ${days === p ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
              {p === 365 ? '1 year' : `${p} days`}
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-gray-500">
        Chats that started from a Click-to-WhatsApp ad on Facebook or Instagram, counted from your WhatsApp number — no typing needed. Orders count when the
        same customer orders within {data?.attribution_days ?? 7} days of the chat (cancelled orders left out). Ad spend is not part of WhatsApp&apos;s data:
        add it to a campaign below to see the cost per chat.
      </p>
      {isLoading ? <div className="h-24 animate-pulse rounded-lg bg-gray-100" /> : error || !data ? (
        <p className="text-sm text-red-500">Could not load the WhatsApp ads.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              ['Chats from ads', fmtNum(t?.chats ?? 0)],
              ['New customers', fmtNum(t?.new_customers ?? 0)],
              ['Orders', fmtNum(t?.orders ?? 0)],
              ['Revenue', `Rp ${fmtNum(t?.revenue ?? 0)}`],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-gray-200 bg-white p-4">
                <p className="text-xs text-gray-500">{label}</p>
                <p className="mt-1 text-xl font-semibold text-gray-900 tabular-nums">{value}</p>
              </div>
            ))}
          </div>
          {data.ads.length === 0 ? (
            <div className="flex items-center gap-3 rounded-lg border border-dashed border-gray-300 p-6 text-sm text-gray-500">
              <MessageCircle className="h-5 w-5 shrink-0 text-gray-400" />
              No chats from ads in this period. They appear here once a customer messages you from a Click-to-WhatsApp ad.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-left text-xs text-gray-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">Ad</th>
                    <th className="px-3 py-2 text-right font-medium">Chats</th>
                    <th className="px-3 py-2 text-right font-medium">New customers</th>
                    <th className="px-3 py-2 text-right font-medium">Orders</th>
                    <th className="px-3 py-2 text-right font-medium">Revenue</th>
                    <th className="px-3 py-2 text-right font-medium">Chats → order</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {data.ads.map((ad) => (
                    <tr key={ad.key ?? ad.source_id ?? ad.headline}>
                      <td className="px-3 py-2">
                        <p className="font-medium text-gray-900">{ad.headline || 'Ad without a headline'}</p>
                        <p className="text-xs text-gray-400">
                          {ad.source_type === 'post' ? 'Post' : 'Ad'}{ad.source_id ? ` · ${ad.source_id}` : ''}
                          {ad.source_url && (
                            <a href={ad.source_url} target="_blank" rel="noopener noreferrer" className="ml-1 inline-flex items-center gap-0.5 text-indigo-600 hover:underline">
                              open <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </p>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmtNum(ad.chats)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmtNum(ad.new_customers)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmtNum(ad.orders)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">Rp {fmtNum(ad.revenue)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{ad.conversion != null ? `${ad.conversion}%` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
