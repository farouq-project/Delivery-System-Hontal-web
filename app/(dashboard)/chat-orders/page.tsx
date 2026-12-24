'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Check, ExternalLink, MapPin, MessageSquareText, Play, RefreshCw, X } from 'lucide-react';
import { chatOrdersApi } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { cn, formatCurrency, formatDateInZone, formatInZone, getErrorMessage, zoneLabel } from '@/lib/utils';
import type { WaChatMessage, WaChatRow, WaIntake, WaIntakeFollowup, WaIntakeStatus } from '@/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import Lightbox from './lightbox';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useT } from '@/hooks/use-t';
import { useLocaleStore } from '@/store/locale';
import { fmt, type Translations } from '@/lib/i18n';

type T = Translations['chatOrders'];

const STATUS_STYLE: Record<WaIntakeStatus, string> = {
  collecting:            'bg-blue-100 text-blue-700',
  awaiting_admin:        'bg-amber-100 text-amber-800',
  awaiting_confirmation: 'bg-blue-100 text-blue-700',
  awaiting_payment:      'bg-violet-100 text-violet-700',
  payment_review:        'bg-amber-100 text-amber-800',
  handed_over:           'bg-orange-100 text-orange-800',
  completed:             'bg-green-100 text-green-700',
  cancelled:             'bg-gray-100 text-gray-600',
  expired:               'bg-gray-100 text-gray-600',
};
/** A label by its value, or the value itself when there is none */
const pick = (map: Record<string, string>, key: string | null | undefined) => (key ? map[key] ?? key : '');
const PAY_ROLES = ['merchant_owner', 'dispatcher'];
/** Order notifications in a chat ("the driver is on the way" answers a waiting status question) */
const NOTIFICATIONS = ['assigned', 'arriving', 'delivered', 'failed'];

/** "Telur Omega (tray)" → "Telur Omega" */
function bareName(label: string): string {
  return label.replace(/\s*\([^)]*\)\s*$/, '') || label;
}

function qty(n: number | null) {
  return n === null ? '?' : new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(n);
}

/** A photo or file the customer sent: a thumbnail that opens full size (fetched with the login token) */
function MediaThumb({ messageId }: { messageId: number }) {
  const t = useT().chatOrders;
  const [open, setOpen] = useState(false);
  const { data: url, isError } = useQuery({
    queryKey: ['wa-media', messageId],
    queryFn: async () => URL.createObjectURL((await chatOrdersApi.media(messageId)).data as Blob),
    staleTime: Infinity,
  });
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  if (isError) return <p className="text-[11px] text-gray-400">{t.fileGone}</p>;
  if (!url) return <div className="h-24 w-24 rounded bg-gray-200 animate-pulse" />;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={t.sentByCustomer} className="h-24 w-24 rounded border border-gray-200 object-cover bg-white" />
      </button>
      {open && <Lightbox src={url} alt={t.sentByCustomer} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Minutes since a time, refreshed every 30 seconds */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function waited(t: T, since: string, now: number): string {
  const min = Math.max(0, Math.floor((now - new Date(since).getTime()) / 60_000));
  return min < 60 ? fmt(t.minutes, { m: min }) : fmt(t.hoursMinutes, { h: Math.floor(min / 60), m: min % 60 });
}

/** WhatsApp's *bold*: shown in bold without the asterisks; the stored message is not changed.
 * As in WhatsApp, the asterisks must touch the text (*Total* is bold, "2 * 3" is not). */
function WaText({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <>
      {text.split(/(\*[^*\n]+\*)/g).map((part, i) =>
        /^\*[^*\s](?:[^*\n]*[^*\s])?\*$/.test(part) ? <strong key={i} className="font-semibold">{part.slice(1, -1)}</strong> : part)}
    </>
  );
}

function MessageBody({ m }: { m: WaChatMessage }) {
  if (m.deleted) {
    return <span className="italic text-gray-400">{m.body}</span>;
  }
  return (
    <>
      {m.has_media && <MediaThumb messageId={m.id} />}
      {m.location
        ? <a className="text-blue-600 hover:underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${m.location.latitude},${m.location.longitude}`}>{m.body}</a>
        : <WaText text={m.body} />}
    </>
  );
}

/** After the order: following up, quiet while the admin replies, or paused */
function FollowupChip({ f }: { f: WaIntakeFollowup }) {
  const t = useT().chatOrders;
  const [label, style] = f.paused ? [t.chipPaused, 'bg-orange-100 text-orange-800']
    : f.quiet_until ? [t.chipAdminReplying, 'bg-gray-100 text-gray-600'] : [t.chipFollowing, 'bg-sky-100 text-sky-700'];
  return <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap', style)}>{label}</span>;
}

/** What the bot does after the order, its limits, and "Resume bot" when it is paused */
function FollowupPanel({ i, tz, busy, onResume, onClose }: { i: WaIntake; tz: string; busy: boolean; onResume: () => void; onClose: () => void }) {
  const f = i.followup!;
  const t = useT().chatOrders;
  const locale = useLocaleStore((s) => s.locale);
  return (
    <div className={cn('rounded-md px-3 py-2', f.paused ? 'bg-orange-50 text-orange-900' : 'bg-sky-50 text-sky-900')}>
      {f.paused
        ? <p>{f.pause_reason === 'admin_closed' ? t.followStopped
            : fmt(t.followPaused, { reason: f.pause_reason === 'auto_pause' ? fmt(t.followAutoPause, { max: f.max_handovers }) : (f.pause_text ?? '') })}</p>
        : f.quiet_until
          ? <p>{fmt(t.followQuiet, { time: formatInZone(f.quiet_until, tz, locale) })}</p>
          : f.mode === 'delivered'
            ? <p>{t.followDelivered}</p>
            : <p>{t.followActive}</p>}
      <p className="mt-1 text-xs opacity-80">
        {fmt(t.followStats, { handovers: f.handovers, max: f.max_handovers, calls: f.ai_calls, cap: f.ai_cap })}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {i.can_resume && i.window_open && (
          <Button size="sm" disabled={busy} onClick={onResume}><Play className="h-3.5 w-3.5 mr-1" />{t.resumeBot}</Button>
        )}
        {i.can_close_followup && <Button size="sm" variant="outline" disabled={busy} onClick={onClose}>{t.stopFollowing}</Button>}
      </div>
      {i.can_resume && !i.window_open && <p className="text-xs mt-1">{t.windowClosed}</p>}
    </div>
  );
}

function Badge({ status, reason }: { status: WaIntakeStatus; reason?: string | null }) {
  const t = useT().chatOrders;
  const extra = status === 'awaiting_admin' && reason ? (reason === 'price' ? t.reasonPrice : t.reasonArea) : '';
  return <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap', STATUS_STYLE[status])}>{pick(t.status, status)}{extra}</span>;
}

export default function ChatOrdersPage() {
  return (
    <Suspense fallback={<div className="p-6"><div className="h-40 bg-gray-100 rounded animate-pulse" /></div>}>
      <ChatOrders />
    </Suspense>
  );
}

function ChatOrders() {
  const params = useSearchParams();
  // A link from an alert (?intake=…) opens that chat order, also when it is closed
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const selected = picked === undefined ? params.get('intake') : picked;
  const [filter, setFilter] = useState<'active' | 'closed'>('active');
  const t = useT().chatOrders;
  const locale = useLocaleStore((s) => s.locale);

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['chat-orders', filter],
    queryFn: async () => (await chatOrdersApi.list(filter)).data.data as {
      intakes: WaIntake[]; enabled: boolean; timezone: string; usage: { spent_usd: number; budget_usd: number };
    },
    refetchInterval: 10_000,
  });

  const tz = data?.timezone ?? 'Asia/Jakarta';
  const select = (id: string) => {
    setPicked(id);
    window.history.replaceState(null, '', `/chat-orders?intake=${id}`);
  };

  return (
    <div className="p-4 md:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><MessageSquareText className="h-6 w-6" /> {t.title}</h1>
          <p className="text-gray-500 text-sm">{fmt(t.subtitle, { zone: zoneLabel(tz) })}</p>
        </div>
        {data && (
          <div className="text-xs text-gray-500">
            {t.aiThisMonth} <span className="font-medium text-gray-800">${data.usage.spent_usd.toFixed(4)}</span> {t.of} ${data.usage.budget_usd.toFixed(2)}
          </div>
        )}
      </div>

      {data && !data.enabled && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {t.off}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card className="min-w-0">
          <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2 space-y-0">
            <div className="flex gap-1">
              {(['active', 'closed'] as const).map((f) => (
                <button key={f} type="button" onClick={() => setFilter(f)}
                  className={cn('rounded-md px-3 py-1 text-sm', filter === f ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100')}>
                  {f === 'active' ? t.active : t.closed}
                </button>
              ))}
            </div>
            <Button size="sm" variant="ghost" onClick={() => refetch()} disabled={isFetching} aria-label={t.refresh}>
              <RefreshCw className={cn('h-4 w-4', isFetching && 'animate-spin')} />
            </Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {isLoading && <div className="h-24 bg-gray-100 rounded animate-pulse" />}
            {data && data.intakes.length === 0 && (
              <p className="text-sm text-gray-400 py-6 text-center">{filter === 'active' ? t.noneActive : t.noneClosed}</p>
            )}
            {data?.intakes.map((i) => (
              <button key={i.id} type="button" onClick={() => select(i.id)}
                className={cn('w-full text-left rounded-md border px-3 py-2 hover:bg-gray-50', selected === i.id ? 'border-blue-400 bg-blue-50/40' : 'border-gray-200')}>
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium text-sm truncate min-w-0">{i.customer.name ?? i.phone}</p>
                  <span className="flex items-center gap-1">
                    <Badge status={i.status} reason={i.admin_reason} />
                    {i.followup?.mode && <FollowupChip f={i.followup} />}
                  </span>
                </div>
                <p className="text-xs text-gray-500 truncate">
                  {i.items.length ? i.items.map((it) => `${it.name} × ${qty(it.quantity)}`).join(', ') : t.noProducts}
                </p>
                <p className="text-[11px] text-gray-400">
                  {i.phone} · {formatInZone(i.updated_at, tz, locale)}{i.total ? ` · ${formatCurrency(i.total)}` : ''}
                </p>
              </button>
            ))}
          </CardContent>
        </Card>

        <div className="min-w-0">
          {selected ? <IntakeDetail id={selected} onClose={() => { setPicked(null); window.history.replaceState(null, '', '/chat-orders'); }} />
            : <Card><CardContent className="py-12 text-center text-sm text-gray-400">{t.choose}</CardContent></Card>}
        </div>
      </div>

      <RecentChats onStarted={select} />
    </div>
  );
}

function IntakeDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const qc = useQueryClient();
  const role = useAuthStore((s) => s.user?.role) ?? '';
  const t = useT().chatOrders;
  const locale = useLocaleStore((s) => s.locale);
  const [error, setError] = useState<string | null>(null);
  const [prices, setPrices] = useState<Record<number, { price?: string; name?: string; unit?: string; save?: boolean }>>({});

  const { data: i, isLoading } = useQuery({
    queryKey: ['chat-order', id],
    queryFn: async () => (await chatOrdersApi.show(id)).data.data as WaIntake,
    refetchInterval: 8_000,
  });

  // The proof photo needs the login token, so it is fetched as a blob and shown from a local URL
  const { data: proof } = useQuery({
    queryKey: ['chat-order-proof', id],
    queryFn: async () => {
      const blob = (await chatOrdersApi.proof(id)).data as Blob;
      return { url: URL.createObjectURL(blob), pdf: blob.type === 'application/pdf' };
    },
    enabled: !!i?.has_proof,
    staleTime: Infinity,
  });
  const proofUrl = proof?.url;
  const [proofOpen, setProofOpen] = useState(false);
  useEffect(() => () => { if (proofUrl) URL.revokeObjectURL(proofUrl); }, [proofUrl]);

  const act = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => {
      setError(null);
      qc.invalidateQueries({ queryKey: ['chat-order', id] });
      qc.invalidateQueries({ queryKey: ['chat-orders'] });
      qc.invalidateQueries({ queryKey: ['chat-orders-chats'] });
    },
    onError: (err) => setError(getErrorMessage(err) ?? t.somethingWrong),
  });

  if (isLoading || !i) return <Card><CardContent className="py-12"><div className="h-24 bg-gray-100 rounded animate-pulse" /></CardContent></Card>;
  const tz = i.timezone ?? 'Asia/Jakarta';
  const closed = ['completed', 'cancelled', 'expired'].includes(i.status);
  const unpriced = i.items.map((it, index) => ({ it, index })).filter(({ it }) => it.unit_price === null);
  const total = i.items.reduce((sum, it) => sum + (it.unit_price ?? 0) * (it.quantity ?? 0), 0);
  const waitingPayment = (i.status === 'payment_review' || i.status === 'awaiting_payment') && i.payment_method !== 'cod';

  return (
    <Card>
      <CardHeader className="pb-3 flex flex-row items-start justify-between gap-2 space-y-0">
        <div className="min-w-0">
          <CardTitle className="text-base flex flex-wrap items-center gap-2">
            {i.customer.name ?? i.phone} <Badge status={i.status} reason={i.admin_reason} />
          </CardTitle>
          <p className="text-xs text-gray-500 mt-0.5">
            {i.phone}{i.customer.is_new && t.newCustomer}{fmt(t.startedVia, { time: formatInZone(i.created_at, tz, locale), how: pick(t.started, i.started_by) })}
            {i.started_by_name ? fmt(t.startedBy, { name: i.started_by_name }) : ''}
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose} aria-label={t.close}><X className="h-4 w-4" /></Button>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {i.followup && i.followup.mode && (
          <FollowupPanel i={i} tz={tz} busy={act.isPending} onResume={() => act.mutate(() => chatOrdersApi.resume(i.id))}
            onClose={() => { if (confirm(t.stopFollowingConfirm)) act.mutate(() => chatOrdersApi.closeFollowUp(i.id)); }} />
        )}

        {i.status === 'handed_over' && (
          <div className="rounded-md bg-orange-50 px-3 py-2 text-orange-900">
            <p>{fmt(t.botPaused, { reason: i.handover_reason === 'admin_replied' ? t.adminReplied : (i.handover_text ?? '') })}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {i.window_open && i.can_resume && (
                <Button size="sm" disabled={act.isPending} onClick={() => act.mutate(() => chatOrdersApi.resume(i.id))}><Play className="h-3.5 w-3.5 mr-1" />{t.resumeBot}</Button>
              )}
              {i.can_cancel && (
                <Button size="sm" variant="outline" disabled={act.isPending}
                  onClick={() => { if (confirm(t.closeChatOrderConfirm)) act.mutate(() => chatOrdersApi.cancel(i.id)); }}>
                  {t.closeChatOrder}
                </Button>
              )}
            </div>
            {!i.window_open && <p className="text-xs mt-1">{t.windowClosed}</p>}
          </div>
        )}

        {i.status === 'awaiting_admin' && i.admin_reason === 'area' && (
          <div className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">
            <p>{fmt(t.outsideArea, { km: i.distance_km?.toLocaleString('id-ID') ?? '?' })}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" disabled={act.isPending} onClick={() => act.mutate(() => chatOrdersApi.approveArea(i.id))}>{t.deliverAnyway}</Button>
              <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate(() => chatOrdersApi.cancel(i.id))}>{t.cancelOrder}</Button>
            </div>
          </div>
        )}

        {unpriced.length > 0 && !closed && (
          <form className="rounded-md bg-amber-50 px-3 py-2 text-amber-900 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              const map: Record<number, { price: number; name?: string; unit?: string; save_as_product?: boolean }> = {};
              unpriced.forEach(({ it, index }) => {
                const p = prices[index] ?? {};
                map[index] = { price: Number(p.price ?? 0), name: p.name ?? bareName(it.name), unit: p.unit ?? it.unit ?? '', save_as_product: !!p.save };
              });
              act.mutate(() => chatOrdersApi.setPrices(i.id, map));
            }}>
            <p>{t.unpriced}</p>
            {unpriced.map(({ it, index }) => {
              const p = prices[index] ?? {};
              const set = (patch: Partial<typeof p>) => setPrices({ ...prices, [index]: { ...p, ...patch } });
              return (
                <div key={index} className="rounded border border-amber-200 bg-white/60 p-2 space-y-1.5">
                  <p className="text-xs text-amber-800">{fmt(t.customerWrote, { text: it.text, qty: qty(it.quantity) })}</p>
                  <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
                    <Input aria-label={t.productName} className="bg-white" value={p.name ?? bareName(it.name)} onChange={(e) => set({ name: e.target.value })} />
                    <Input aria-label={t.unit} placeholder={t.unitPlaceholder} className="bg-white" value={p.unit ?? it.unit ?? ''} onChange={(e) => set({ unit: e.target.value })} />
                    <Input aria-label={t.pricePerUnit} type="number" min={1} required placeholder={t.pricePlaceholder} className="bg-white" value={p.price ?? ''} onChange={(e) => set({ price: e.target.value })} />
                  </div>
                  <label className="flex items-center gap-2 text-xs">
                    <input type="checkbox" checked={!!p.save} onChange={(e) => set({ save: e.target.checked })} />
                    {t.saveAsProduct}
                  </label>
                </div>
              );
            })}
            <Button size="sm" type="submit" disabled={act.isPending}>{t.savePrices}</Button>
          </form>
        )}

        {waitingPayment && (
          <div className="rounded-md bg-violet-50 px-3 py-2 text-violet-900 space-y-2">
            {i.payment_method === 'transfer'
              ? <p>{i.has_proof || i.proof_message_id ? t.proofSent : t.proofWaiting}</p>
              : <p>{t.onlineWaiting}</p>}
            {proof && (
              <button type="button" onClick={() => setProofOpen(true)} className="block" title={t.openProof}>
                {proof.pdf
                  ? <span className="inline-block rounded border border-violet-200 bg-white px-3 py-2 text-violet-700 underline">{t.openProofPdf}</span>
                  // eslint-disable-next-line @next/next/no-img-element
                  : <img src={proof.url} alt={t.proofAlt} className="max-h-72 cursor-zoom-in rounded border border-violet-200 bg-white" />}
              </button>
            )}
            {proof && proofOpen && <Lightbox src={proof.url} pdf={proof.pdf} alt={t.proofAlt} onClose={() => setProofOpen(false)} />}
            {!i.has_proof && i.proof_message_id && <p className="text-xs">{t.proofNotDownloaded}</p>}
            {i.payment_method === 'transfer' && (PAY_ROLES.includes(role)
              ? <Button size="sm" disabled={act.isPending} onClick={() => { if (confirm(fmt(t.markPaidConfirm, { amount: formatCurrency(i.total ?? total) }))) act.mutate(() => chatOrdersApi.markPaid(i.id)); }}>
                  {t.markPaid}
                </Button>
              : <p className="text-xs">{t.payRolesOnly}</p>)}
          </div>
        )}

        {i.order && (
          <div className="rounded-md bg-green-50 px-3 py-2 text-green-900">
            {(() => {
              const [before, after] = fmt(t.orderCreated, { status: pick(t.orderStatus, i.order.status) }).split('{number}');
              return <>{before}<Link className="font-medium underline" href={`/orders?search=${encodeURIComponent(i.order.order_number)}`}>{i.order.order_number}</Link>{after}</>;
            })()}
          </div>
        )}

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead><tr className="text-left text-xs text-gray-500">
              <th className="py-1 pr-2 font-medium">{t.product}</th><th className="py-1 px-2 font-medium text-right">{t.qty}</th>
              <th className="py-1 px-2 font-medium text-right">{t.price}</th><th className="py-1 pl-2 font-medium text-right">{t.value}</th>
            </tr></thead>
            <tbody>
              {i.items.length === 0 && <tr><td colSpan={4} className="py-2 text-gray-400">{t.noProducts}</td></tr>}
              {i.items.map((it, index) => (
                <tr key={index} className="border-t border-gray-100">
                  <td className="py-1 pr-2">{it.name}{it.catalogue_id === null && <span className="ml-1 text-[11px] text-amber-700">{t.notInCatalogue}</span>}
                    {it.text && it.text !== it.name && <span className="block text-[11px] text-gray-400">“{it.text}”</span>}</td>
                  <td className="py-1 px-2 text-right">{qty(it.quantity)}</td>
                  <td className="py-1 px-2 text-right">{it.unit_price === null ? '—' : formatCurrency(it.unit_price)}
                    {it.price_source === 'admin' && <span className="block text-[11px] text-gray-400">{t.setByAdmin}</span>}</td>
                  <td className="py-1 pl-2 text-right">{it.unit_price === null || it.quantity === null ? '—' : formatCurrency(it.unit_price * it.quantity)}</td>
                </tr>
              ))}
            </tbody>
            {i.items.length > 0 && (
              <tfoot><tr className="border-t border-gray-200 font-semibold"><td colSpan={3} className="py-1">{t.total}</td><td className="py-1 text-right">{formatCurrency(i.total ?? total)}</td></tr></tfoot>
            )}
          </table>
        </div>

        <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2 text-sm">
          <div>
            <dt className="text-xs text-gray-500">{t.deliveryLocation}</dt>
            <dd>
              {i.address ?? <span className="text-gray-400">{t.notYet}</span>}
              {i.address_detail && i.address_detail !== i.address && <span className="block text-xs text-gray-700">{t.detail} {i.address_detail}</span>}
              {i.latitude !== null && i.longitude !== null && (
                <a className="ml-1 inline-flex items-center gap-0.5 text-xs text-blue-600 hover:underline" target="_blank" rel="noreferrer"
                  href={`https://www.google.com/maps?q=${i.latitude},${i.longitude}`}><MapPin className="h-3 w-3" />{t.map}</a>
              )}
              <span className="block text-[11px] text-gray-400">
                {i.location_confirmed ? fmt(t.confirmedBy, { source: pick(t.source, i.location_source) }) : i.latitude !== null ? t.proposed : ''}
                {i.distance_km !== null ? fmt(t.kmFromDepot, { km: i.distance_km.toLocaleString('id-ID') }) : ''}
                {i.out_of_area && (i.area_approved ? t.outsideApproved : t.outside)}
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-xs text-gray-500">{t.deliveryDay}</dt>
            <dd>{i.delivery_date ? formatDateInZone(i.delivery_date, tz, locale) : <span className="text-gray-400">{t.nextDeliveryDay}</span>}
              {i.delivery_date_requested && <span className="block text-[11px] text-gray-400">{t.askedByCustomer}</span>}</dd>
          </div>
          <div><dt className="text-xs text-gray-500">{t.paymentLabel}</dt><dd>{i.payment_method ? pick(t.payment, i.payment_method) : <span className="text-gray-400">{t.notChosen}</span>}{i.paid_at && <span className="block text-[11px] text-green-700">{fmt(t.paidAt, { time: formatInZone(i.paid_at, tz, locale) })}</span>}</dd></div>
          <div><dt className="text-xs text-gray-500">{t.notes}</dt><dd>{i.notes ?? <span className="text-gray-400">—</span>}</dd></div>
          <div><dt className="text-xs text-gray-500">{t.botCalls}</dt><dd>{i.salutation === 'kak' ? 'kak' : i.salutation === 'bu' ? 'Bu' : 'Pak'}</dd></div>
          <div><dt className="text-xs text-gray-500">{t.ai}</dt><dd>{fmt(t.aiCalls, { calls: i.ai.calls })} · ${i.ai.cost_usd.toFixed(4)}<span className="block text-[11px] text-gray-400">{fmt(t.aiTokens, { input: i.ai.input_tokens.toLocaleString(), cached: i.ai.cached_tokens.toLocaleString(), output: i.ai.output_tokens.toLocaleString() })}</span></dd></div>
        </dl>

        {i.can_cancel && i.status !== 'handed_over' && (
          <div className="flex justify-end">
            <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => { if (confirm(t.cancelChatOrderConfirm)) act.mutate(() => chatOrdersApi.cancel(i.id)); }}>
              {t.cancelChatOrder}
            </Button>
          </div>
        )}

        <div className="border-t border-gray-100 pt-3">
          <p className="text-xs font-medium text-gray-500 mb-2">{t.chat}</p>
          <div className="space-y-1.5 max-h-96 overflow-y-auto pr-1">
            {(i.messages ?? []).map((m) => {
              const mine = m.direction === 'outbound';
              return (
                <div key={m.id} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
                  <div className={cn('max-w-[85%] rounded-lg px-3 py-1.5 text-sm whitespace-pre-wrap break-words',
                    mine ? (m.event === 'intake_bot' ? 'bg-violet-50 border border-violet-100' : 'bg-green-50 border border-green-100') : 'bg-gray-100')}>
                    {mine && <p className="text-[10px] font-medium text-gray-500 flex items-center gap-1">{m.event === 'intake_bot' ? <><Bot className="h-3 w-3" />{t.bot}</> : t.adminApp}</p>}
                    <MessageBody m={m} />
                    <p className="text-[10px] text-gray-400 text-right">{formatInZone(m.created_at, tz, locale)}{mine && m.status === 'failed' ? t.failedSuffix : ''}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function RecentChats({ onStarted }: { onStarted: (id: string) => void }) {
  const qc = useQueryClient();
  const now = useNow();
  const t = useT().chatOrders;
  const locale = useLocaleStore((s) => s.locale);
  const [error, setError] = useState<Record<number, string>>({});
  const { data } = useQuery({
    queryKey: ['chat-orders-chats'],
    queryFn: async () => (await chatOrdersApi.chats()).data.data as { chats: WaChatRow[]; enabled: boolean; timezone: string },
    refetchInterval: 20_000,
  });
  const start = useMutation({
    mutationFn: (id: number) => chatOrdersApi.start(id),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['chat-orders'] });
      qc.invalidateQueries({ queryKey: ['chat-orders-chats'] });
      onStarted((res.data.data as WaIntake).id);
    },
    onError: (err, id) => setError((e) => ({ ...e, [id]: getErrorMessage(err) ?? t.couldNotStart })),
  });
  // "Mark handled": the admin dealt with the chat; the bot never reads what came before
  const handled = useMutation({
    mutationFn: (id: number) => chatOrdersApi.handled(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['chat-orders-chats'] }),
    onError: (err, id) => setError((e) => ({ ...e, [id]: getErrorMessage(err) ?? t.couldNotMarkHandled })),
  });
  if (!data) return null;
  const tz = data.timezone;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{t.recentChats}</CardTitle>
        <p className="text-xs text-gray-500">{t.recentChatsHint}</p>
      </CardHeader>
      <CardContent>
        {data.chats.length === 0 && <p className="text-sm text-gray-400">{t.noChats}</p>}
        <div className="divide-y divide-gray-100">
          {data.chats.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">
                  {c.name ?? c.phone} {!c.is_customer && <span className="text-[11px] font-normal text-gray-400">{t.notCustomer}</span>}
                  {c.waiting_since && (c.window_open
                    ? <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">{fmt(t.waiting, { time: waited(t, c.waiting_since, now) })}</span>
                    : <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600">{t.notAnswered}</span>)}
                </p>
                <ul className="mt-0.5 space-y-0.5">
                  {c.messages.map((m) => (
                    <li key={m.id} className="text-xs text-gray-600 truncate">
                      <span className="text-gray-400">{m.direction === 'inbound' ? t.customer : m.event === 'intake_bot' ? t.bot : NOTIFICATIONS.includes(m.event ?? '') ? t.notification : t.admin} · {formatInZone(m.created_at, tz, locale)}:</span>{' '}
                      {m.deleted ? <span className="italic text-gray-400">{m.body}</span> : <WaText text={m.body} />}
                    </li>
                  ))}
                  {c.messages.length === 0 && <li className="text-xs text-gray-400">{t.noMessages}</li>}
                </ul>
                {error[c.id] && <p className="text-[11px] text-red-600">{error[c.id]}</p>}
              </div>
              {c.waiting_since && (
                <Button size="sm" variant="ghost" disabled={handled.isPending} title={t.handledTitle}
                  onClick={() => handled.mutate(c.id)}>
                  <Check className="h-3.5 w-3.5 mr-1" />{t.markHandled}
                </Button>
              )}
              {c.intake
                ? <button type="button" className="text-xs text-blue-600 hover:underline inline-flex items-center gap-1" onClick={() => onStarted(c.intake!.id)}>
                    <Badge status={c.intake.status} /> <ExternalLink className="h-3 w-3" />
                  </button>
                : <Button size="sm" variant="outline" disabled={!data.enabled || !c.window_open || start.isPending}
                    title={!c.window_open ? t.windowClosedTitle : undefined}
                    onClick={() => start.mutate(c.id)}>
                    <Bot className="h-3.5 w-3.5 mr-1" />{t.startOrder}
                  </Button>}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
