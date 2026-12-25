'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Store, Truck } from 'lucide-react';
import { featuresApi, ordersApi } from '@/lib/api';
import { getErrorMessage } from '@/lib/utils';
import { useAuthStore } from '@/store/auth';
import type { DeliveryOrder, OrderFulfilment } from '@/types';

const CHANGE_ROLES = ['merchant_owner', 'dispatcher', 'merchant_ops', 'super_admin', 'developer'];
const LABEL: Record<OrderFulfilment['fulfilment'], string> = { delivery: 'Delivered', pickup: 'Picked up at the store' };

/**
 * Delivered or picked up at the store (pricing v2: pickups are not part of the 5% on delivery orders). Shown to
 * merchants on the new rule, or when an order is already marked as picked up. Every change is logged; an order in an
 * issued invoice is locked.
 */
export default function FulfilmentControl({ order }: { order: DeliveryOrder }) {
  const qc = useQueryClient();
  const role = useAuthStore((s) => s.user?.role ?? '');
  const [error, setError] = useState<string | null>(null);
  const { data: featuresRes } = useQuery({ queryKey: ['features'], queryFn: featuresApi.list, staleTime: 5 * 60 * 1000 });
  const onNewRule = !!(featuresRes?.data?.data as Record<string, boolean> | undefined)?.fulfilment_choice;
  const visible = onNewRule || order.fulfilment === 'pickup';
  const { data } = useQuery({
    queryKey: ['order-fulfilment', order.id],
    queryFn: async () => (await ordersApi.fulfilment(order.id)).data.data as OrderFulfilment,
    enabled: visible,
  });
  const change = useMutation({
    mutationFn: (value: OrderFulfilment['fulfilment']) => ordersApi.setFulfilment(order.id, value),
    onSuccess: (res) => {
      setError(null);
      qc.setQueryData(['order-fulfilment', order.id], res.data.data);
      qc.invalidateQueries({ queryKey: ['orders'] });
    },
    onError: (e) => setError(getErrorMessage(e) ?? 'Could not save.'),
  });
  if (!visible || !data) return null;

  const canChange = CHANGE_ROLES.includes(role) && !data.locked_by_invoice && order.delivery_type !== 'hontal_kirim';
  const onRoute = data.has_driver && ['assigned', 'in_progress'].includes(order.status);
  const choose = (v: OrderFulfilment['fulfilment']) => {
    if (v === 'pickup' && onRoute && !window.confirm("This order is on a driver's route. Mark it as picked up at the store? It will be taken off the route and the driver's other stops move up.")) return;
    change.mutate(v);
  };
  const toCheck = data.fulfilment === 'delivery' && !data.has_driver && order.status === 'delivered';

  return (
    <div className="rounded-lg border border-gray-200 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Delivered or picked up</p>
        {data.locked_by_invoice && (
          <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600"><Lock className="h-3 w-3" aria-hidden /> In invoice {data.locked_by_invoice}</span>
        )}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Delivered or picked up">
        {(['delivery', 'pickup'] as const).map((v) => {
          const Icon = v === 'delivery' ? Truck : Store;
          const on = data.fulfilment === v;
          return (
            <button key={v} type="button" role="radio" aria-checked={on} disabled={!canChange || on || change.isPending}
              onClick={() => choose(v)}
              className={`flex items-center justify-center gap-1.5 rounded-md border px-2 py-1.5 text-xs font-medium ${on ? 'border-gray-900 bg-gray-900 text-white' : 'bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:hover:bg-white'}`}>
              <Icon className="h-3.5 w-3.5" aria-hidden /> {LABEL[v]}
            </button>
          );
        })}
      </div>
      {data.fulfilment === 'pickup' && <p className="mt-2 text-xs text-gray-500">Not routed, not in the driver app, and no WhatsApp delivery messages.</p>}
      {toCheck && <p className="mt-2 text-xs text-amber-800">Delivered without a driver: perlu dicek. If the customer picked it up at the store, mark it here.</p>}
      {error && <p className="mt-2 text-xs text-red-600" role="alert">{error}</p>}
      {data.history.length > 0 && (
        <ul className="mt-2 flex flex-col gap-0.5 text-xs text-gray-500">
          {data.history.map((h, i) => (
            <li key={i}>
              {new Date(h.at).toLocaleString('en-GB', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
              {' · '}{h.from ? `${LABEL[h.from]} → ${LABEL[h.to]}` : `${LABEL[h.to]} (chosen in POS)`}{h.user ? ` · ${h.user}` : ''}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
