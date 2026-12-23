'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { QueryClientProvider } from '@tanstack/react-query';
import { makeQueryClient } from '@/lib/query-clients';
import { driverApi } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { STATUS_COLORS, formatTime } from '@/lib/utils';
import { CheckCircle, XCircle, MapPin, Package, LogOut, MessageSquare, Navigation } from 'lucide-react';
import DeliverModal from './deliver-modal';
import { InstallButton } from '@/components/layout/install-button';
import dynamic from 'next/dynamic';

// Leaflet needs the browser window — load the map on the client only.
const DriverMap = dynamic(() => import('./driver-map'), {
  ssr: false,
  loading: () => <div className="h-48 sm:h-64 w-full bg-gray-100 border-b" />,
});

const queryClient = makeQueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });

function DriverApp() {
  const router = useRouter();
  const { user, isAuthenticated, clearAuth } = useAuthStore();
  const qc = useQueryClient();
  const [delivering, setDelivering] = useState<number | null>(null);
  const [failing, setFailing] = useState<number | null>(null);
  const [gpsError, setGpsError]   = useState<string | null>(null);
  const [myPosition, setMyPosition] = useState<{ lat: number; lng: number } | null>(null);
  const gpsInterval = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  useEffect(() => {
    if (!isAuthenticated()) { router.replace('/login'); return; }

    if (!navigator.geolocation) {
      setGpsError('GPS not supported on this device.');
      return;
    }

    const onSuccess = (pos: GeolocationPosition) => {
      setGpsError(null);
      setMyPosition({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      driverApi.updateLocation(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy).catch(() => {});
    };

    const onError = (err: GeolocationPositionError) => {
      if (err.code === err.PERMISSION_DENIED) {
        setGpsError('Location permission denied. Enable GPS in browser settings.');
      } else if (err.code === err.POSITION_UNAVAILABLE) {
        setGpsError('GPS signal unavailable. Move to an open area.');
      } else {
        setGpsError('GPS timeout. Retrying...');
      }
    };

    const ping = () => navigator.geolocation.getCurrentPosition(onSuccess, onError, {
      enableHighAccuracy: true,
      timeout: 10_000,
      maximumAge: 0,
    });

    ping();
    gpsInterval.current = setInterval(ping, 15_000);
    return () => clearInterval(gpsInterval.current);
  }, []);

  const { data, isLoading } = useQuery({
    queryKey: ['driver-today'],
    queryFn: () => driverApi.today(),
    refetchInterval: 60_000,
  });

  const failMutation = useMutation({
    mutationFn: ({ stopId, reason }: { stopId: number; reason: string }) =>
      driverApi.fail(stopId, reason),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['driver-today'] });
      setFailing(null);
    },
  });

  const todayData  = data?.data?.data;
  const stops      = todayData?.stops ?? [];
  const driverInfo = todayData?.driver;
  // Use live value from API (refreshed every 60s); fall back to auth store while loading
  const canLogout  = todayData !== undefined ? !!(todayData?.can_logout ?? true) : (user?.can_logout ?? true);
  const hideLogout = !canLogout;
  const pending = stops.filter((s: { order: { status: string } }) => s.order?.status !== 'delivered' && s.order?.status !== 'failed');
  const done    = stops.filter((s: { order: { status: string } }) => s.order?.status === 'delivered' || s.order?.status === 'failed');

  const handleLogout = async () => {
    try { await driverApi.updateStatus('off_duty'); } catch {}
    clearAuth();
    router.push('/login');
  };

  return (
    <div className="min-h-screen bg-gray-50 pb-8">
      {/* GPS warning banner */}
      {gpsError && (
        <div className="bg-red-500 text-white px-4 py-2 text-sm flex items-center gap-2">
          <MapPin className="h-4 w-4 shrink-0" />
          <span>{gpsError}</span>
        </div>
      )}

      {/* Header */}
      <div className="bg-blue-600 text-white px-4 py-4">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="font-bold text-lg">{user?.merchant?.company_name ?? 'Driver'}</h1>
            <p className="text-blue-100 text-sm">{user?.name}</p>
          </div>
          <div className="flex items-center gap-1">
            <InstallButton
              collapsed
              className="p-2 rounded-full hover:bg-blue-700 text-white"
              label="Install"
            />
            {!hideLogout && (
              <button onClick={handleLogout} className="p-2 rounded-full hover:bg-blue-700">
                <LogOut className="h-5 w-5" />
              </button>
            )}
          </div>
        </div>
        {driverInfo && (
          <div className="mt-3 flex gap-4 text-sm">
            <div className="bg-blue-700 rounded-lg px-3 py-2 text-center">
              <div className="text-xl font-bold">{pending.length}</div>
              <div className="text-xs text-blue-200">Remaining</div>
            </div>
            <div className="bg-blue-700 rounded-lg px-3 py-2 text-center">
              <div className="text-xl font-bold">{done.length}</div>
              <div className="text-xs text-blue-200">Done</div>
            </div>
            <div className="bg-blue-700 rounded-lg px-3 py-2 text-center">
              <div className="text-xl font-bold">{stops.length}</div>
              <div className="text-xs text-blue-200">Total</div>
            </div>
          </div>
        )}
      </div>

      {/* Progress bar */}
      {stops.length > 0 && (
        <div className="h-2 bg-gray-200">
          <div
            className="h-2 bg-green-500 transition-all"
            style={{ width: `${(done.length / stops.length) * 100}%` }}
          />
        </div>
      )}

      {/* Compact map of today's stops — the list stays visible and scrollable below */}
      {stops.length > 0 && <DriverMap stops={stops} myPosition={myPosition} />}

      {/* Stops list */}
      <div className="px-4 py-4 space-y-3">
        {isLoading ? (
          <div className="text-center py-8 text-gray-400">Loading your stops...</div>
        ) : stops.length === 0 ? (
          <div className="text-center py-12 text-gray-400">
            <Package className="h-12 w-12 mx-auto mb-3 opacity-30" />
            <p>No stops assigned for today</p>
          </div>
        ) : (
          <>
            {/* Pending stops first */}
            {pending.map((stop: {
              stop_id: number;
              stop_sequence: number;
              order: {
                status: string;
                customer_name: string;
                customer_phone: string;
                delivery_address: string;
                product_name: string;
                order_number: string;
                requested_delivery_start?: string;
                requested_delivery_end?: string;
                delivery_notes?: string | null;
                delivery_latitude?: number | null;
                delivery_longitude?: number | null;
              };
            }) => (
              <div key={stop.stop_id} className="bg-white rounded-xl border shadow-sm p-4">
                <div className="flex justify-between items-start mb-2">
                  <div className="flex items-center gap-2">
                    <span className="bg-blue-600 text-white text-xs font-bold w-7 h-7 rounded-full flex items-center justify-center">
                      {stop.stop_sequence}
                    </span>
                    <div>
                      <p className="font-semibold">{stop.order.customer_name}</p>
                      <p className="text-xs text-gray-400">{stop.order.customer_phone}</p>
                    </div>
                  </div>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_COLORS[stop.order.status]}`}>
                    {stop.order.status.replace('_', ' ')}
                  </span>
                </div>

                <div className="space-y-1 mb-3">
                  <div className="flex items-start gap-2 text-sm">
                    <MapPin className="h-4 w-4 text-gray-400 mt-0.5 shrink-0" />
                    {stop.order.delivery_latitude && stop.order.delivery_longitude ? (
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${stop.order.delivery_latitude},${stop.order.delivery_longitude}&travelmode=driving`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 underline underline-offset-2"
                      >
                        {stop.order.delivery_address}
                      </a>
                    ) : (
                      <p className="text-gray-600">{stop.order.delivery_address}</p>
                    )}
                  </div>
                  <div className="flex items-start gap-2 text-sm">
                    <Package className="h-4 w-4 text-gray-400 mt-0.5 shrink-0" />
                    <p className="text-gray-600">{stop.order.product_name}</p>
                  </div>
                  {stop.order.requested_delivery_start && (
                    <p className="text-xs text-blue-500 ml-6">
                      Window: {formatTime(stop.order.requested_delivery_start)}–{formatTime(stop.order.requested_delivery_end)}
                    </p>
                  )}
                  {stop.order.delivery_notes && (
                    <div className="flex items-start gap-2 text-sm mt-1">
                      <MessageSquare className="h-4 w-4 text-amber-400 mt-0.5 shrink-0" />
                      <p className="text-amber-700 bg-amber-50 rounded px-2 py-1 text-xs leading-snug">{stop.order.delivery_notes}</p>
                    </div>
                  )}
                </div>

                {stop.order.delivery_latitude && stop.order.delivery_longitude && (
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${stop.order.delivery_latitude},${stop.order.delivery_longitude}&travelmode=driving`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-1.5 w-full mb-2 py-2 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 text-sm font-medium hover:bg-blue-100 transition-colors"
                  >
                    <Navigation className="h-4 w-4" /> Navigate
                  </a>
                )}
                {stop.order.status !== 'delivered' && stop.order.status !== 'failed' && (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      className="flex-1 bg-green-500 hover:bg-green-600"
                      onClick={() => setDelivering(stop.stop_id)}
                    >
                      <CheckCircle className="h-4 w-4" /> Delivered
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="flex-1 border-red-300 text-red-500 hover:bg-red-50"
                      onClick={() => setFailing(stop.stop_id)}
                    >
                      <XCircle className="h-4 w-4" /> Failed
                    </Button>
                  </div>
                )}
              </div>
            ))}

            {/* Completed stops */}
            {done.length > 0 && (
              <div>
                <p className="text-xs text-gray-400 font-medium uppercase tracking-wide mb-2">Completed</p>
                {done.map((stop: {
                  stop_id: number;
                  stop_sequence: number;
                  order: {
                    status: string;
                    customer_name: string;
                    delivery_address: string;
                  };
                }) => (
                  <div key={stop.stop_id} className="bg-gray-100 rounded-lg p-3 mb-2 opacity-70 flex justify-between items-center">
                    <div>
                      <p className="font-medium text-sm">#{stop.stop_sequence} {stop.order.customer_name}</p>
                      <p className="text-xs text-gray-400">{stop.order.delivery_address?.substring(0, 40)}...</p>
                    </div>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_COLORS[stop.order.status]}`}>
                      {stop.order.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {delivering !== null && (
        <DeliverModal stopId={delivering} onClose={() => setDelivering(null)} />
      )}

      {failing !== null && (
        <FailModal
          stopId={failing}
          onConfirm={(reason) => failMutation.mutate({ stopId: failing, reason })}
          onClose={() => setFailing(null)}
        />
      )}
    </div>
  );
}

function FailModal({ stopId, onConfirm, onClose }: { stopId: number; onConfirm: (r: string) => void; onClose: () => void }) {
  const [reason, setReason] = useState('');
  return (
    <div className="fixed inset-0 bg-black/50 flex items-end z-50">
      <div className="w-full bg-white rounded-t-2xl p-6">
        <h3 className="font-bold text-lg mb-3">Mark as Failed</h3>
        <p className="text-sm text-gray-500 mb-3">Why couldn't this delivery be completed?</p>
        <div className="space-y-2 mb-4">
          {['Customer not home', 'Address not found', 'Customer refused', 'Item damaged', 'Other'].map((r) => (
            <button
              key={r}
              className={`w-full text-left px-4 py-2.5 rounded-lg border transition-colors ${reason === r ? 'border-red-400 bg-red-50' : 'border-gray-200'}`}
              onClick={() => setReason(r)}
            >
              {r}
            </button>
          ))}
        </div>
        <div className="flex gap-3">
          <Button variant="outline" className="flex-1" onClick={onClose}>Cancel</Button>
          <Button className="flex-1 bg-red-500 hover:bg-red-600" disabled={!reason} onClick={() => onConfirm(reason)}>
            Confirm Failed
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function DriverPage() {
  return (
    <QueryClientProvider client={queryClient}>
      <DriverApp />
    </QueryClientProvider>
  );
}
