'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ordersApi } from '@/lib/api';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { STATUS_COLORS, formatCurrency, formatTime, formatDate, VIP_COLORS, localDateString } from '@/lib/utils';
import { useAuthStore } from '@/store/auth';
import Link from 'next/link';
import { Layers, Clock, Fuel, Timer } from 'lucide-react';

type PaymentKey = 'cash' | 'transfer' | 'qris' | 'bayar_di_toko';

interface KlotterOrder {
  id: number;
  order_number: string;
  customer_name: string;
  product_name: string;
  order_value: number;
  payment_method: PaymentKey | null;
  delivery_address: string;
  requested_delivery_start: string | null;
  requested_delivery_end: string | null;
  assigned_at: string | null;
  status: string;
  customer?: { vip_level?: string };
  /** Delivered (or failed) at */
  completed_at: string | null;
  /** Minutes since the delivery before it in the klotter (the first one: since the klotter started) */
  duration_minutes: number | null;
}

function paymentTotals(orders: KlotterOrder[]): Record<PaymentKey, number> {
  return orders.reduce(
    (acc, o) => {
      const m = o.payment_method ?? 'cash';
      acc[m] = (acc[m] ?? 0) + o.order_value;
      return acc;
    },
    { cash: 0, transfer: 0, qris: 0, bayar_di_toko: 0 } as Record<PaymentKey, number>
  );
}

interface KlotterGroup {
  klotter_number: number;
  dispatch_time: string | null;
  /** The first order went "on the way" (else the dispatch time) */
  started_at: string | null;
  /** The last order was done (null while some are still on the way) */
  finished_at: string | null;
  /** From the start to the last delivery so far */
  total_minutes: number | null;
  /** By road: depot → the stops as they were done → back to the depot */
  distance_km: number | null;
  orders: KlotterOrder[];
}

interface DriverDistance {
  km: number | null;
  /** road = along the streets; straight = the routing service was not available (lower than the real ride) */
  source: 'road' | 'straight' | null;
  located_stops: number;
  litres: number | null;
  fuel_cost: number | null;
  km_per_order: number | null;
  fuel_cost_per_order: number | null;
  /** What the driver app recorded while it was open, as a cross-check */
  gps: { km: number; coverage_pct: number; points: number } | null;
}

interface DriverKlotters {
  driver_id: number;
  driver_name: string;
  total_orders: number;
  delivered: number;
  klotters: KlotterGroup[];
  distance: DriverDistance;
}

const km = (n: number) => `${n.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km`;

function minutes(m: number | null): string {
  if (m === null) return '–';
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

/** The driver's ride for the day and what it costs in fuel (estimates) */
function DistanceLine({ d, fuel }: { d: DriverDistance; fuel: { km_per_litre: number; price_per_litre: number } | undefined }) {
  if (d.km === null) {
    return <p className="mt-1.5 text-xs text-gray-400">Distance: set the depot location in Settings to estimate it.</p>;
  }
  return (
    <div className="mt-1.5 space-y-0.5 text-xs text-gray-600">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
        <span className="inline-flex items-center gap-1 font-medium text-gray-800"><Fuel className="h-3.5 w-3.5" />≈ {km(d.km)} {d.source === 'road' ? 'by road' : 'straight-line'}</span>
        {d.litres !== null && <span>≈ {d.litres.toLocaleString('id-ID', { maximumFractionDigits: 2 })} L fuel</span>}
        {d.fuel_cost !== null && <span>≈ {formatCurrency(d.fuel_cost)}</span>}
        {d.km_per_order !== null && <span>{km(d.km_per_order)} / order</span>}
        {d.fuel_cost_per_order !== null && <span>≈ {formatCurrency(d.fuel_cost_per_order)} fuel / order</span>}
      </p>
      <p className="text-[11px] text-gray-400">
        Depot → stops in the order they were done → back to the depot, per klotter
        {fuel ? `; ${fuel.km_per_litre.toLocaleString('id-ID')} km/L at ${formatCurrency(fuel.price_per_litre)}/L (Settings)` : ''}.
        {d.source === 'straight' && ' The road service was not available: straight lines are shorter than the real ride.'}
        {d.gps && d.gps.points > 1 && ` GPS recorded ${km(d.gps.km)} while the driver app was open (about ${d.gps.coverage_pct}% of the time).`}
      </p>
    </div>
  );
}

export default function KlotterPage() {
  const { user } = useAuthStore();
  const [date, setDate] = useState(localDateString());

  const canManageSettings = ['super_admin', 'developer', 'merchant_owner'].includes(user?.role ?? '');

  const { data, isLoading } = useQuery({
    queryKey: ['klotters', date],
    queryFn: () => ordersApi.klotters(date),
  });

  const result = data?.data?.data;
  const drivers: DriverKlotters[] = result?.drivers ?? [];
  const klotterSize: number = result?.klotter_size ?? 7;
  const fuel: { km_per_litre: number; price_per_litre: number } | undefined = result?.fuel;


  return (
    <div className="p-4 md:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Layers className="h-6 w-6" /> Klotter Grouping</h1>
          <p className="text-gray-500 text-sm">Orders grouped per driver, batched in klotters of {klotterSize}</p>
        </div>
        <div className="flex items-center gap-3">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-44" />
          {canManageSettings && (
            <Link href="/settings">
              <Button variant="outline" size="sm">Configure in Settings →</Button>
            </Link>
          )}
        </div>
      </div>

      {isLoading ? (
        <p className="text-center py-8 text-gray-400">Loading...</p>
      ) : drivers.length === 0 ? (
        <p className="text-center py-8 text-gray-400">No assigned orders for this date.</p>
      ) : (
        <div className="space-y-6">
          {drivers.map((driver) => (
            <div key={driver.driver_id} className="bg-white rounded-lg border overflow-hidden">
              <div className="bg-gray-50 border-b px-4 py-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold">{driver.driver_name}</h2>
                  <span className="text-sm text-gray-500">{driver.delivered}/{driver.total_orders} delivered · {driver.klotters.length} klotter(s)</span>
                </div>
                <DistanceLine d={driver.distance} fuel={fuel} />
                {(() => {
                  const allOrders = driver.klotters.flatMap((k) => k.orders);
                  const totals = paymentTotals(allOrders);
                  return (
                    <div className="flex flex-wrap gap-3 mt-1.5 text-xs text-gray-600">
                      {totals.cash           > 0 && <span className="bg-green-100 text-green-800 px-2 py-0.5 rounded">Cash: {formatCurrency(totals.cash)}</span>}
                      {totals.transfer       > 0 && <span className="bg-blue-100 text-blue-800 px-2 py-0.5 rounded">Transfer: {formatCurrency(totals.transfer)}</span>}
                      {totals.qris           > 0 && <span className="bg-purple-100 text-purple-800 px-2 py-0.5 rounded">QRIS: {formatCurrency(totals.qris)}</span>}
                      {totals.bayar_di_toko  > 0 && <span className="bg-orange-100 text-orange-800 px-2 py-0.5 rounded">Bayar di Toko: {formatCurrency(totals.bayar_di_toko)}</span>}
                    </div>
                  );
                })()}
              </div>
              <div className="p-4 space-y-4">
                {driver.klotters.map((klotter) => (
                  <div key={klotter.klotter_number} className="border rounded-md">
                    <div className="bg-blue-50 px-3 py-2 border-b">
                      <div className="flex items-center justify-between text-sm font-medium text-blue-700">
                        <div className="flex items-center gap-2">
                          <span>Klotter {klotter.klotter_number}</span>
                          <span className="flex items-center gap-1 text-xs font-normal text-blue-600">
                            <Clock className="h-3 w-3" />
                            {klotter.dispatch_time ? formatDate(klotter.dispatch_time, 'HH:mm') : '-'}
                          </span>
                          <span className="text-xs font-normal text-gray-500">({klotter.orders.length} order{klotter.orders.length > 1 ? 's' : ''})</span>
                        </div>
                        <span className="font-normal text-xs text-blue-600">{formatCurrency(klotter.orders.reduce((s, o) => s + o.order_value, 0))}</span>
                      </div>
                      {klotter.started_at && (
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-blue-800">
                          <span className="inline-flex items-center gap-1"><Timer className="h-3 w-3" />
                            Start {formatDate(klotter.started_at, 'HH:mm')}{klotter.finished_at ? ` → done ${formatDate(klotter.finished_at, 'HH:mm')}` : ''}
                          </span>
                          {klotter.total_minutes !== null && (
                            <span className="font-medium">{klotter.finished_at ? 'Total' : 'So far'} {minutes(klotter.total_minutes)}</span>
                          )}
                          {klotter.distance_km !== null && <span>≈ {km(klotter.distance_km)}</span>}
                        </div>
                      )}
                      {(() => {
                        const totals = paymentTotals(klotter.orders);
                        return (
                          <div className="flex flex-wrap gap-2 mt-1 text-xs">
                            {totals.cash          > 0 && <span className="bg-green-100 text-green-800 px-1.5 py-0.5 rounded">Cash: {formatCurrency(totals.cash)}</span>}
                            {totals.transfer      > 0 && <span className="bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded">Transfer: {formatCurrency(totals.transfer)}</span>}
                            {totals.qris          > 0 && <span className="bg-purple-100 text-purple-800 px-1.5 py-0.5 rounded">QRIS: {formatCurrency(totals.qris)}</span>}
                            {totals.bayar_di_toko > 0 && <span className="bg-orange-100 text-orange-800 px-1.5 py-0.5 rounded">Bayar di Toko: {formatCurrency(totals.bayar_di_toko)}</span>}
                          </div>
                        );
                      })()}
                    </div>
                    <div className="divide-y">
                      {klotter.orders.map((order) => (
                        <div key={order.id} className="px-3 py-2 flex items-center justify-between text-sm">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-medium">{order.customer_name}</span>
                              <span className={`px-1.5 py-0.5 rounded-full text-xs ${STATUS_COLORS[order.status]}`}>
                                {order.status.replace('_', ' ')}
                              </span>
                              {order.customer?.vip_level && (
                                <span className={`px-1.5 py-0.5 rounded-full text-xs ${VIP_COLORS[order.customer.vip_level]}`}>
                                  {order.customer.vip_level}
                                </span>
                              )}
                            </div>
                            <p className="text-gray-400 truncate text-xs">{order.product_name} · {order.delivery_address}</p>
                            <p className="text-xs">
                              {order.assigned_at && <span className="text-blue-400">Dispatch {formatDate(order.assigned_at, 'HH:mm')}</span>}
                              {order.completed_at && (
                                <span className={order.status === 'failed' ? 'text-red-600' : 'text-green-700'}>
                                  {order.assigned_at ? ' · ' : ''}{order.status === 'failed' ? 'Failed' : 'Delivered'} {formatDate(order.completed_at, 'HH:mm')}
                                  {order.duration_minutes !== null && ` · ${minutes(order.duration_minutes)}`}
                                </span>
                              )}
                            </p>
                          </div>
                          <div className="text-right ml-3 shrink-0">
                            <p className="font-medium">{formatCurrency(order.order_value)}</p>
                            {order.requested_delivery_start && (
                              <p className="text-xs text-gray-400">
                                {formatTime(order.requested_delivery_start)}–{formatTime(order.requested_delivery_end)}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
