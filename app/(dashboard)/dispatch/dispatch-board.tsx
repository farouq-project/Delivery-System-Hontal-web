'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { routesApi } from '@/lib/api';
import { Route, RouteAssignment, RouteStop } from '@/types';
import { STATUS_COLORS, DRIVER_STATUS_COLORS, formatInZone, formatTime, isGpsStale, VIP_COLORS, getErrorMessage } from '@/lib/utils';
import { Lock, Trash2, X } from 'lucide-react';

interface Props { route: Route; }

type DriverAssignment = RouteAssignment & { driver: NonNullable<RouteAssignment['driver']> };

/**
 * One column per driver, stops in stop-number order. Stop numbers are changed on the live map
 * (driver area), not here. The parent decides the height.
 */
export default function DispatchBoard({ route }: Props) {
  const qc = useQueryClient();
  const isLocked = !!route.locked_at;
  const [notice, setNotice] = useState<string | null>(null);

  const removeStop = useMutation({
    mutationFn: ({ stopId }: { stopId: number }) => routesApi.removeStop(route.id, stopId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['routes'] }),
    onError: (err) => setNotice(getErrorMessage(err)),
  });

  const updateStop = useMutation({
    mutationFn: ({ stopId, data }: { stopId: number; data: Record<string, unknown> }) =>
      routesApi.updateStop(route.id, stopId, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['routes'] }),
    onError: (err) => setNotice(getErrorMessage(err)),
  });

  const assignments = route.assignments.filter((a): a is DriverAssignment => !!a.driver);

  return (
    <div className="h-full flex flex-col min-h-0">
      {notice && (
        <div className="mx-3 mt-2 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
          <span className="flex-1">{notice}</span>
          <button onClick={() => setNotice(null)} className="text-amber-500 hover:text-amber-700" aria-label="Dismiss">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      <div className="flex-1 min-h-0 flex overflow-x-auto overscroll-x-contain p-2 sm:p-4">
        {assignments.length === 0 && (
          <p className="m-auto text-sm text-gray-400">No drivers assigned yet.</p>
        )}
        {assignments.map((assignment) => (
          <AssignmentColumn
            key={assignment.id}
            assignment={assignment}
            isLocked={isLocked}
            onRemove={(stopId) => removeStop.mutate({ stopId })}
            onToggleLock={(stopId, locked) => updateStop.mutate({ stopId, data: { is_locked: locked } })}
          />
        ))}
      </div>
    </div>
  );
}

interface ColumnProps {
  assignment: DriverAssignment;
  isLocked: boolean;
  onRemove: (stopId: number) => void;
  onToggleLock: (stopId: number, locked: boolean) => void;
}

function AssignmentColumn({ assignment, isLocked, onRemove, onToggleLock }: ColumnProps) {
  const stops = [...assignment.stops].sort((a, b) => a.stop_sequence - b.stop_sequence);
  const delivered = stops.filter((s) => s.order?.status === 'delivered').length;
  // Stops still to deliver while the driver's app sends no GPS: no "arriving soon" messages
  const [shownAt] = useState(() => Date.now());
  const open = stops.some((s) => s.order && ['assigned', 'in_progress'].includes(s.order.status));
  const gpsOff = open && isGpsStale(assignment.driver.last_seen, shownAt);

  return (
    <div className="w-[82vw] max-w-80 sm:w-80 flex-shrink-0 bg-gray-50 rounded-lg border mx-1.5 sm:mx-2 flex flex-col max-h-full min-h-0">
      {/* Column header */}
      <div className="p-3 border-b bg-white rounded-t-lg">
        <div className="flex justify-between items-start">
          <div>
            <h3 className="font-semibold text-sm">{assignment.driver.driver_name}</h3>
            <p className="text-xs text-gray-400">Driver #{assignment.driver.id}</p>
          </div>
          <span className={`text-xs px-2 py-0.5 rounded-full ${DRIVER_STATUS_COLORS[assignment.driver.status] ?? 'bg-gray-100 text-gray-500'}`}>
            {assignment.driver.status.replace('_', ' ')}
          </span>
        </div>
        {gpsOff && (
          <p className="mt-1.5 rounded bg-amber-50 border border-amber-200 px-2 py-1 text-[11px] text-amber-800">
            GPS off{assignment.driver.last_seen ? ` since ${formatInZone(assignment.driver.last_seen)}` : ''} — “arriving soon” can’t be sent
          </p>
        )}
        <div className="flex gap-3 mt-2 text-xs text-gray-500">
          <span>{stops.length} stops</span>
          <span>{delivered} done</span>
          <span>{((assignment.total_distance_m ?? 0) / 1000).toFixed(1)} km</span>
        </div>
        <div className="mt-1.5 h-1.5 bg-gray-200 rounded-full">
          <div
            className="h-1.5 bg-green-500 rounded-full transition-all"
            style={{ width: `${stops.length ? (delivered / stops.length) * 100 : 0}%` }}
          />
        </div>
      </div>

      {/* Stops */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2 space-y-1.5">
        {stops.map((stop) => (
          <StopCard key={stop.id} stop={stop} isLocked={isLocked} onRemove={onRemove} onToggleLock={onToggleLock} />
        ))}
      </div>
    </div>
  );
}

interface StopCardProps {
  stop: RouteStop;
  isLocked: boolean;
  onRemove: (id: number) => void;
  onToggleLock: (id: number, locked: boolean) => void;
}

function StopCard({ stop, isLocked, onRemove, onToggleLock }: StopCardProps) {
  const order = stop.order;

  return (
    <div className={`bg-white rounded border p-2.5 text-xs ${stop.is_locked ? 'border-orange-300 bg-orange-50' : 'border-gray-200'}`}>
      <div className="flex items-start gap-2">
        {stop.is_locked && <Lock className="h-3 w-3 text-orange-400 mt-0.5 shrink-0" />}

        <div className="flex-1 min-w-0">
          <div className="flex justify-between items-center mb-1">
            <span className="font-bold text-gray-700">#{stop.stop_sequence}</span>
            <span className={`px-1.5 py-0.5 rounded-full ${STATUS_COLORS[order?.status ?? 'pending']}`}>
              {order?.status?.replace('_', ' ')}
            </span>
          </div>
          <p className="font-medium truncate">{order?.customer_name}</p>
          <p className="text-gray-400 truncate">{order?.delivery_address}</p>
          {order?.requested_delivery_start && (
            <p className="text-blue-500 mt-0.5">
              ⏰ {formatTime(order.requested_delivery_start)}–{formatTime(order.requested_delivery_end)}
            </p>
          )}
          <div className="flex justify-between items-center mt-1.5">
            {order?.customer && (
              <span className={`px-1.5 py-0.5 rounded-full ${VIP_COLORS[order.customer.vip_level ?? 'standard']}`}>
                {order.customer.vip_level}
              </span>
            )}
            <span className="text-gray-400 ml-auto">Score: {Math.round(stop.total_score)}</span>
          </div>
        </div>

        {!isLocked && (
          <div className="flex flex-col gap-2">
            <button
              className={stop.is_locked ? 'text-orange-400 hover:text-orange-600' : 'text-gray-300 hover:text-orange-400'}
              onClick={() => onToggleLock(stop.id, !stop.is_locked)}
              title={stop.is_locked ? 'Unlock stop' : 'Lock stop position'}
            >
              <Lock className="h-3.5 w-3.5" />
            </button>
            <button
              className="text-gray-300 hover:text-red-500"
              onClick={() => { if (confirm('Remove this stop?')) onRemove(stop.id); }}
              title="Remove stop"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
