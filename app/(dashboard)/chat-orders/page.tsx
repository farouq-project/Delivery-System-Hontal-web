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

const STATUS: Record<WaIntakeStatus, { label: string; style: string }> = {
  collecting:            { label: 'Bot asking',          style: 'bg-blue-100 text-blue-700' },
  awaiting_admin:        { label: 'Needs admin',         style: 'bg-amber-100 text-amber-800' },
  awaiting_confirmation: { label: 'Waiting for “yes”',   style: 'bg-blue-100 text-blue-700' },
  awaiting_payment:      { label: 'Waiting for payment', style: 'bg-violet-100 text-violet-700' },
  payment_review:        { label: 'Check payment',       style: 'bg-amber-100 text-amber-800' },
  handed_over:           { label: 'With admin',          style: 'bg-orange-100 text-orange-800' },
  completed:             { label: 'Order created',       style: 'bg-green-100 text-green-700' },
  cancelled:             { label: 'Cancelled',           style: 'bg-gray-100 text-gray-600' },
  expired:               { label: 'Expired',             style: 'bg-gray-100 text-gray-600' },
};

const PAYMENT: Record<string, string> = { cod: 'Cash on delivery', transfer: 'Bank transfer', gateway: 'QRIS / e-wallet' };
const SOURCE: Record<string, string> = { sharelock: 'shared location', maps_link: 'Maps link', geocoded: 'typed address', saved: 'saved address' };
const STARTED: Record<string, string> = {
  button: 'Start order button', admin_command: '#order from the WhatsApp app', keyword: 'customer’s own words',
  order_change: 'a message about an order already made',
  followup: 'the customer’s message after an earlier order',
  catalogue: 'the customer’s question about the products',
  question: 'the customer’s question (your own questions)',
  auto: 'no reply from an admin within the set minutes',
};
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
  const [open, setOpen] = useState(false);
  const { data: url, isError } = useQuery({
    queryKey: ['wa-media', messageId],
    queryFn: async () => URL.createObjectURL((await chatOrdersApi.media(messageId)).data as Blob),
    staleTime: Infinity,
  });
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  if (isError) return <p className="text-[11px] text-gray-400">File no longer available</p>;
  if (!url) return <div className="h-24 w-24 rounded bg-gray-200 animate-pulse" />;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="Sent by the customer" className="h-24 w-24 rounded border border-gray-200 object-cover bg-white" />
      </button>
      {open && <Lightbox src={url} alt="Sent by the customer" onClose={() => setOpen(false)} />}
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

function waited(since: string, now: number): string {
  const min = Math.max(0, Math.floor((now - new Date(since).getTime()) / 60_000));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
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
        : m.body}
    </>
  );
}

/** After the order: following up, quiet while the admin replies, or paused */
function FollowupChip({ f }: { f: WaIntakeFollowup }) {
  const [label, style] = f.paused ? ['Bot paused', 'bg-orange-100 text-orange-800']
    : f.quiet_until ? ['Admin replying', 'bg-gray-100 text-gray-600'] : ['Following up', 'bg-sky-100 text-sky-700'];
  return <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap', style)}>{label}</span>;
}

/** What the bot does after the order, its limits, and "Resume bot" when it is paused */
function FollowupPanel({ i, tz, busy, onResume, onClose }: { i: WaIntake; tz: string; busy: boolean; onResume: () => void; onClose: () => void }) {
  const f = i.followup!;
  return (
    <div className={cn('rounded-md px-3 py-2', f.paused ? 'bg-orange-50 text-orange-900' : 'bg-sky-50 text-sky-900')}>
      {f.paused
        ? <p>{f.pause_reason === 'admin_closed' ? 'You stopped the bot following up this order.'
            : `Bot paused after the order: ${f.pause_reason === 'auto_pause' ? `handed to you more than ${f.max_handovers} times for this order` : f.pause_text}. Please check the chat.`}</p>
        : f.quiet_until
          ? <p>You replied from the WhatsApp app: the bot stays quiet in this chat until {formatInZone(f.quiet_until, tz)}.</p>
          : f.mode === 'delivered'
            ? <p>Delivered: for a few hours the bot still answers “sudah sampai?”; anything else waits for you.</p>
            : <p>The bot stays with the customer until the order is delivered, failed or cancelled: it answers status questions, and passes change requests and questions to you (the order is never changed by the bot).</p>}
      <p className="mt-1 text-xs opacity-80">
        Handed to you {f.handovers} of {f.max_handovers} times before it pauses · AI {f.ai_calls} of {f.ai_cap} calls for this order
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {i.can_resume && i.window_open && (
          <Button size="sm" disabled={busy} onClick={onResume}><Play className="h-3.5 w-3.5 mr-1" />Resume bot</Button>
        )}
        {i.can_close_followup && <Button size="sm" variant="outline" disabled={busy} onClick={onClose}>Stop following up</Button>}
      </div>
      {i.can_resume && !i.window_open && <p className="text-xs mt-1">The customer has not written for 24 hours, so the bot cannot message them.</p>}
    </div>
  );
}

function Badge({ status, reason }: { status: WaIntakeStatus; reason?: string | null }) {
  const s = STATUS[status];
  const extra = status === 'awaiting_admin' && reason ? (reason === 'price' ? ': price' : ': area') : '';
  return <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap', s.style)}>{s.label}{extra}</span>;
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
          <h1 className="text-2xl font-bold flex items-center gap-2"><MessageSquareText className="h-6 w-6" /> Chat orders</h1>
          <p className="text-gray-500 text-sm">Orders the bot is taking in WhatsApp chats. Times in {zoneLabel(tz)}.</p>
        </div>
        {data && (
          <div className="text-xs text-gray-500">
            AI this month: <span className="font-medium text-gray-800">${data.usage.spent_usd.toFixed(4)}</span> of ${data.usage.budget_usd.toFixed(2)}
          </div>
        )}
      </div>

      {data && !data.enabled && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Order via chat is off. The owner can switch it on in Settings → WhatsApp → Order via chat.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card className="min-w-0">
          <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2 space-y-0">
            <div className="flex gap-1">
              {(['active', 'closed'] as const).map((f) => (
                <button key={f} type="button" onClick={() => setFilter(f)}
                  className={cn('rounded-md px-3 py-1 text-sm', filter === f ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100')}>
                  {f === 'active' ? 'Active' : 'Closed'}
                </button>
              ))}
            </div>
            <Button size="sm" variant="ghost" onClick={() => refetch()} disabled={isFetching} aria-label="Refresh">
              <RefreshCw className={cn('h-4 w-4', isFetching && 'animate-spin')} />
            </Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {isLoading && <div className="h-24 bg-gray-100 rounded animate-pulse" />}
            {data && data.intakes.length === 0 && (
              <p className="text-sm text-gray-400 py-6 text-center">{filter === 'active' ? 'No chat orders in progress.' : 'No closed chat orders yet.'}</p>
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
                  {i.items.length ? i.items.map((it) => `${it.name} × ${qty(it.quantity)}`).join(', ') : 'No products yet'}
                </p>
                <p className="text-[11px] text-gray-400">
                  {i.phone} · {formatInZone(i.updated_at, tz)}{i.total ? ` · ${formatCurrency(i.total)}` : ''}
                </p>
              </button>
            ))}
          </CardContent>
        </Card>

        <div className="min-w-0">
          {selected ? <IntakeDetail id={selected} onClose={() => { setPicked(null); window.history.replaceState(null, '', '/chat-orders'); }} />
            : <Card><CardContent className="py-12 text-center text-sm text-gray-400">Choose a chat order to see it here.</CardContent></Card>}
        </div>
      </div>

      <RecentChats onStarted={select} />
    </div>
  );
}

function IntakeDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const qc = useQueryClient();
  const role = useAuthStore((s) => s.user?.role) ?? '';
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
    onError: (err) => setError(getErrorMessage(err) ?? 'Something went wrong.'),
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
            {i.phone}{i.customer.is_new && ' · new customer'} · started {formatInZone(i.created_at, tz)} via {STARTED[i.started_by]}
            {i.started_by_name ? ` by ${i.started_by_name}` : ''}
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose} aria-label="Close"><X className="h-4 w-4" /></Button>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {i.followup && i.followup.mode && (
          <FollowupPanel i={i} tz={tz} busy={act.isPending} onResume={() => act.mutate(() => chatOrdersApi.resume(i.id))}
            onClose={() => { if (confirm('Stop following up this order? The bot no longer answers this customer about it; the order itself stays as it is.')) act.mutate(() => chatOrdersApi.closeFollowUp(i.id)); }} />
        )}

        {i.status === 'handed_over' && (
          <div className="rounded-md bg-orange-50 px-3 py-2 text-orange-900">
            <p>Bot paused: {i.handover_reason === 'admin_replied' ? 'you replied from the WhatsApp app' : i.handover_text}.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {i.window_open && i.can_resume && (
                <Button size="sm" disabled={act.isPending} onClick={() => act.mutate(() => chatOrdersApi.resume(i.id))}><Play className="h-3.5 w-3.5 mr-1" />Resume bot</Button>
              )}
              {i.can_cancel && (
                <Button size="sm" variant="outline" disabled={act.isPending}
                  onClick={() => { if (confirm('Close this chat order? The bot stops here; the customer is not messaged, and an order already made stays as it is.')) act.mutate(() => chatOrdersApi.cancel(i.id)); }}>
                  Close chat order
                </Button>
              )}
            </div>
            {!i.window_open && <p className="text-xs mt-1">The customer has not written for 24 hours, so the bot cannot message them.</p>}
          </div>
        )}

        {i.status === 'awaiting_admin' && i.admin_reason === 'area' && (
          <div className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">
            <p>Outside the delivery area: {i.distance_km?.toLocaleString('id-ID')} km from the nearest depot or branch. The customer was told an admin will confirm.</p>
            <div className="mt-2 flex gap-2">
              <Button size="sm" disabled={act.isPending} onClick={() => act.mutate(() => chatOrdersApi.approveArea(i.id))}>Deliver anyway</Button>
              <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate(() => chatOrdersApi.cancel(i.id))}>Cancel the order</Button>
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
            <p>Not in the catalogue (or no price): check the name and unit and set the price per unit. The bot waits for this before the payment and summary.</p>
            {unpriced.map(({ it, index }) => {
              const p = prices[index] ?? {};
              const set = (patch: Partial<typeof p>) => setPrices({ ...prices, [index]: { ...p, ...patch } });
              return (
                <div key={index} className="rounded border border-amber-200 bg-white/60 p-2 space-y-1.5">
                  <p className="text-xs text-amber-800">Customer wrote “{it.text}” × {qty(it.quantity)}</p>
                  <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
                    <Input aria-label="Product name" className="bg-white" value={p.name ?? bareName(it.name)} onChange={(e) => set({ name: e.target.value })} />
                    <Input aria-label="Unit" placeholder="unit (tray, kg…)" className="bg-white" value={p.unit ?? it.unit ?? ''} onChange={(e) => set({ unit: e.target.value })} />
                    <Input aria-label="Price per unit" type="number" min={1} required placeholder="Rp per unit" className="bg-white" value={p.price ?? ''} onChange={(e) => set({ price: e.target.value })} />
                  </div>
                  <label className="flex items-center gap-2 text-xs">
                    <input type="checkbox" checked={!!p.save} onChange={(e) => set({ save: e.target.checked })} />
                    Save as product (the bot knows it next time)
                  </label>
                </div>
              );
            })}
            <Button size="sm" type="submit" disabled={act.isPending}>Save prices</Button>
          </form>
        )}

        {waitingPayment && (
          <div className="rounded-md bg-violet-50 px-3 py-2 text-violet-900 space-y-2">
            {i.payment_method === 'transfer'
              ? <p>{i.has_proof || i.proof_message_id ? 'The customer sent a transfer proof. Check it in your bank, then mark it paid to create the order.' : 'Waiting for the transfer proof photo.'}</p>
              : <p>Waiting for the online payment (Midtrans notifies Hontal when it is paid).</p>}
            {proof && (
              <button type="button" onClick={() => setProofOpen(true)} className="block" title="Open the proof">
                {proof.pdf
                  ? <span className="inline-block rounded border border-violet-200 bg-white px-3 py-2 text-violet-700 underline">📄 Open the transfer proof (PDF)</span>
                  // eslint-disable-next-line @next/next/no-img-element
                  : <img src={proof.url} alt="Transfer proof" className="max-h-72 cursor-zoom-in rounded border border-violet-200 bg-white" />}
              </button>
            )}
            {proof && proofOpen && <Lightbox src={proof.url} pdf={proof.pdf} alt="Transfer proof" onClose={() => setProofOpen(false)} />}
            {!i.has_proof && i.proof_message_id && <p className="text-xs">The photo could not be downloaded; see it in the WhatsApp app.</p>}
            {i.payment_method === 'transfer' && (PAY_ROLES.includes(role)
              ? <Button size="sm" disabled={act.isPending} onClick={() => { if (confirm(`Mark ${formatCurrency(i.total ?? total)} as received and create the order?`)) act.mutate(() => chatOrdersApi.markPaid(i.id)); }}>
                  Mark paid and create the order
                </Button>
              : <p className="text-xs">Only the owner or an admin can mark it paid.</p>)}
          </div>
        )}

        {i.order && (
          <div className="rounded-md bg-green-50 px-3 py-2 text-green-900">
            Order <Link className="font-medium underline" href={`/orders?search=${encodeURIComponent(i.order.order_number)}`}>{i.order.order_number}</Link> created ({i.order.status}).
          </div>
        )}

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead><tr className="text-left text-xs text-gray-500">
              <th className="py-1 pr-2 font-medium">Product</th><th className="py-1 px-2 font-medium text-right">Qty</th>
              <th className="py-1 px-2 font-medium text-right">Price</th><th className="py-1 pl-2 font-medium text-right">Value</th>
            </tr></thead>
            <tbody>
              {i.items.length === 0 && <tr><td colSpan={4} className="py-2 text-gray-400">No products yet</td></tr>}
              {i.items.map((it, index) => (
                <tr key={index} className="border-t border-gray-100">
                  <td className="py-1 pr-2">{it.name}{it.catalogue_id === null && <span className="ml-1 text-[11px] text-amber-700">not in catalogue</span>}
                    {it.text && it.text !== it.name && <span className="block text-[11px] text-gray-400">“{it.text}”</span>}</td>
                  <td className="py-1 px-2 text-right">{qty(it.quantity)}</td>
                  <td className="py-1 px-2 text-right">{it.unit_price === null ? '—' : formatCurrency(it.unit_price)}
                    {it.price_source === 'admin' && <span className="block text-[11px] text-gray-400">set by admin</span>}</td>
                  <td className="py-1 pl-2 text-right">{it.unit_price === null || it.quantity === null ? '—' : formatCurrency(it.unit_price * it.quantity)}</td>
                </tr>
              ))}
            </tbody>
            {i.items.length > 0 && (
              <tfoot><tr className="border-t border-gray-200 font-semibold"><td colSpan={3} className="py-1">Total</td><td className="py-1 text-right">{formatCurrency(i.total ?? total)}</td></tr></tfoot>
            )}
          </table>
        </div>

        <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2 text-sm">
          <div>
            <dt className="text-xs text-gray-500">Delivery location</dt>
            <dd>
              {i.address ?? <span className="text-gray-400">Not yet</span>}
              {i.address_detail && i.address_detail !== i.address && <span className="block text-xs text-gray-700">Detail: {i.address_detail}</span>}
              {i.latitude !== null && i.longitude !== null && (
                <a className="ml-1 inline-flex items-center gap-0.5 text-xs text-blue-600 hover:underline" target="_blank" rel="noreferrer"
                  href={`https://www.google.com/maps?q=${i.latitude},${i.longitude}`}><MapPin className="h-3 w-3" />Map</a>
              )}
              <span className="block text-[11px] text-gray-400">
                {i.location_confirmed ? `Confirmed by the customer (${SOURCE[i.location_source ?? ''] ?? i.location_source})` : i.latitude !== null ? 'Proposed, not confirmed yet' : ''}
                {i.distance_km !== null ? ` · ${i.distance_km.toLocaleString('id-ID')} km from the nearest depot` : ''}
                {i.out_of_area && (i.area_approved ? ' · outside the area, approved' : ' · outside the area')}
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-xs text-gray-500">Delivery day</dt>
            <dd>{i.delivery_date ? formatDateInZone(i.delivery_date, tz) : <span className="text-gray-400">Next delivery day</span>}
              {i.delivery_date_requested && <span className="block text-[11px] text-gray-400">asked by the customer</span>}</dd>
          </div>
          <div><dt className="text-xs text-gray-500">Payment</dt><dd>{i.payment_method ? PAYMENT[i.payment_method] : <span className="text-gray-400">Not chosen</span>}{i.paid_at && <span className="block text-[11px] text-green-700">paid {formatInZone(i.paid_at, tz)}</span>}</dd></div>
          <div><dt className="text-xs text-gray-500">Notes</dt><dd>{i.notes ?? <span className="text-gray-400">—</span>}</dd></div>
          <div><dt className="text-xs text-gray-500">Bot calls the customer</dt><dd>{i.salutation === 'kak' ? 'kak' : i.salutation === 'bu' ? 'Bu' : 'Pak'}</dd></div>
          <div><dt className="text-xs text-gray-500">AI</dt><dd>{i.ai.calls} calls · ${i.ai.cost_usd.toFixed(4)}<span className="block text-[11px] text-gray-400">{i.ai.input_tokens.toLocaleString()} in ({i.ai.cached_tokens.toLocaleString()} cached) · {i.ai.output_tokens.toLocaleString()} out</span></dd></div>
        </dl>

        {i.can_cancel && i.status !== 'handed_over' && (
          <div className="flex justify-end">
            <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => { if (confirm('Cancel this chat order? The bot stops; the customer is not messaged.')) act.mutate(() => chatOrdersApi.cancel(i.id)); }}>
              Cancel chat order
            </Button>
          </div>
        )}

        <div className="border-t border-gray-100 pt-3">
          <p className="text-xs font-medium text-gray-500 mb-2">Chat</p>
          <div className="space-y-1.5 max-h-96 overflow-y-auto pr-1">
            {(i.messages ?? []).map((m) => {
              const mine = m.direction === 'outbound';
              return (
                <div key={m.id} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
                  <div className={cn('max-w-[85%] rounded-lg px-3 py-1.5 text-sm whitespace-pre-wrap break-words',
                    mine ? (m.event === 'intake_bot' ? 'bg-violet-50 border border-violet-100' : 'bg-green-50 border border-green-100') : 'bg-gray-100')}>
                    {mine && <p className="text-[10px] font-medium text-gray-500 flex items-center gap-1">{m.event === 'intake_bot' ? <><Bot className="h-3 w-3" />Bot</> : 'Admin (WhatsApp app)'}</p>}
                    <MessageBody m={m} />
                    <p className="text-[10px] text-gray-400 text-right">{formatInZone(m.created_at, tz)}{mine && m.status === 'failed' ? ' · failed' : ''}</p>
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
    onError: (err, id) => setError((e) => ({ ...e, [id]: getErrorMessage(err) ?? 'Could not start.' })),
  });
  // "Mark handled": the admin dealt with the chat; the bot never reads what came before
  const handled = useMutation({
    mutationFn: (id: number) => chatOrdersApi.handled(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['chat-orders-chats'] }),
    onError: (err, id) => setError((e) => ({ ...e, [id]: getErrorMessage(err) ?? 'Could not mark as handled.' })),
  });
  if (!data) return null;
  const tz = data.timezone;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Recent chats</CardTitle>
        <p className="text-xs text-gray-500">Start the bot in a chat when a customer wants to order. WhatsApp only allows it within 24 hours of the customer’s last message.</p>
      </CardHeader>
      <CardContent>
        {data.chats.length === 0 && <p className="text-sm text-gray-400">No chats yet.</p>}
        <div className="divide-y divide-gray-100">
          {data.chats.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">
                  {c.name ?? c.phone} {!c.is_customer && <span className="text-[11px] font-normal text-gray-400">not a customer yet</span>}
                  {c.waiting_since && (c.window_open
                    ? <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">waiting {waited(c.waiting_since, now)}</span>
                    : <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600">tidak dibalas (lewat 24 jam)</span>)}
                </p>
                <ul className="mt-0.5 space-y-0.5">
                  {c.messages.map((m) => (
                    <li key={m.id} className="text-xs text-gray-600 truncate">
                      <span className="text-gray-400">{m.direction === 'inbound' ? 'Customer' : m.event === 'intake_bot' ? 'Bot' : NOTIFICATIONS.includes(m.event ?? '') ? 'Notification' : 'Admin'} · {formatInZone(m.created_at, tz)}:</span>{' '}
                      {m.deleted ? <span className="italic text-gray-400">{m.body}</span> : m.body}
                    </li>
                  ))}
                  {c.messages.length === 0 && <li className="text-xs text-gray-400">No messages in the last 3 days</li>}
                </ul>
                {error[c.id] && <p className="text-[11px] text-red-600">{error[c.id]}</p>}
              </div>
              {c.waiting_since && (
                <Button size="sm" variant="ghost" disabled={handled.isPending} title="The customer was answered elsewhere, or needs no reply"
                  onClick={() => handled.mutate(c.id)}>
                  <Check className="h-3.5 w-3.5 mr-1" />Mark handled
                </Button>
              )}
              {c.intake
                ? <button type="button" className="text-xs text-blue-600 hover:underline inline-flex items-center gap-1" onClick={() => onStarted(c.intake!.id)}>
                    <Badge status={c.intake.status} /> <ExternalLink className="h-3 w-3" />
                  </button>
                : <Button size="sm" variant="outline" disabled={!data.enabled || !c.window_open || start.isPending}
                    title={!c.window_open ? 'More than 24 hours since the customer wrote' : undefined}
                    onClick={() => start.mutate(c.id)}>
                    <Bot className="h-3.5 w-3.5 mr-1" />Start order
                  </Button>}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
