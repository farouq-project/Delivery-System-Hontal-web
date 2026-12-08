'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Route as RouteIcon, Undo2 } from 'lucide-react';
import { routesApi } from '@/lib/api';
import { getErrorMessage } from '@/lib/utils';

/** What "Optimise again" would do for one driver (distances of the whole list, each klotter from the depot) */
interface OptimisePlan {
  before_m: number;
  after_m: number;
  before_min: number;
  after_min: number;
  /** Stops that keep their place: done, under way, locked, or moved by hand */
  kept: number;
  movable: number;
  moved: number;
  /** road = along the streets; straight = the routing service was not available */
  source: 'road' | 'straight';
}

const km = (m: number) => `${(m / 1000).toLocaleString('id-ID', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} km`;

/**
 * "Optimise again" for one driver: first shows the distance before and after (nothing changes
 * yet), then applies it on request; the change can be undone while nothing else changed.
 */
export default function OptimiseAgain({ routeId, assignmentId }: { routeId: number; assignmentId: number }) {
  const qc = useQueryClient();
  const [plan, setPlan] = useState<OptimisePlan | null>(null);
  const [applied, setApplied] = useState<{ id: number; saved: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['routes'] });

  const preview = useMutation({
    mutationFn: () => routesApi.optimise(routeId, assignmentId, false),
    onSuccess: (res) => { setPlan(res.data.data.plan as OptimisePlan); setApplied(null); setError(null); },
    onError: (err) => setError(getErrorMessage(err) ?? 'Could not work out a better order.'),
  });
  const apply = useMutation({
    mutationFn: () => routesApi.optimise(routeId, assignmentId, true),
    onSuccess: (res) => {
      const { plan: p, change } = res.data.data as { plan: OptimisePlan; change: { id: number } | null };
      setPlan(null);
      setApplied(change ? { id: change.id, saved: p.before_m - p.after_m } : null);
      refresh();
    },
    onError: (err) => { setPlan(null); setError(getErrorMessage(err) ?? 'Could not save the new order.'); refresh(); },
  });
  const undo = useMutation({
    mutationFn: (changeId: number) => routesApi.undoSequenceChange(routeId, changeId),
    onSuccess: () => { setApplied(null); refresh(); },
    onError: (err) => { setApplied(null); setError(getErrorMessage(err) ?? 'Could not undo.'); },
  });

  const shorter = plan ? plan.before_m - plan.after_m : 0;

  return (
    <div className="px-3 py-1.5 border-b bg-white text-xs">
      {!plan && !applied && (
        <button type="button" onClick={() => preview.mutate()} disabled={preview.isPending}
          className="inline-flex items-center gap-1 text-blue-600 hover:underline disabled:text-gray-400"
          title="Shortest order by road for the stops not done yet. Done, locked and hand-placed stops keep their place.">
          <RouteIcon className="h-3.5 w-3.5" />{preview.isPending ? 'Checking the roads…' : 'Optimise again'}
        </button>
      )}

      {plan && (
        <div className="space-y-1">
          {plan.moved === 0 || shorter <= 0 ? (
            <p className="text-gray-600">Already the shortest order we can find ({km(plan.before_m)}{plan.source === 'road' ? ' by road' : ''}).</p>
          ) : (
            <p className="text-gray-700">
              {plan.source === 'road' ? 'By road' : 'Straight-line estimate'}: <span className="line-through text-gray-400">{km(plan.before_m)}</span>{' '}
              → <b>{km(plan.after_m)}</b> ({km(shorter)} shorter, about {Math.max(0, plan.before_min - plan.after_min)} min less riding).
              {' '}{plan.moved} stops change place{plan.kept > 0 ? `; ${plan.kept} keep theirs (done, under way, locked or moved by hand)` : ''}.
            </p>
          )}
          {plan.source === 'straight' && <p className="text-amber-700">The road service was not available: this uses straight lines.</p>}
          <div className="flex gap-3">
            {plan.moved > 0 && shorter > 0 && (
              <button type="button" onClick={() => apply.mutate()} disabled={apply.isPending}
                className="font-medium text-blue-600 hover:underline disabled:text-gray-400">
                {apply.isPending ? 'Saving…' : 'Apply — the driver app follows'}
              </button>
            )}
            <button type="button" onClick={() => setPlan(null)} className="text-gray-500 hover:underline">Close</button>
          </div>
        </div>
      )}

      {applied && (
        <p className="flex items-center gap-2 text-green-700">
          <span className="flex-1">New order saved ({km(applied.saved)} shorter).</span>
          <button type="button" onClick={() => undo.mutate(applied.id)} disabled={undo.isPending}
            className="inline-flex items-center gap-1 text-blue-600 hover:underline disabled:text-gray-400">
            <Undo2 className="h-3.5 w-3.5" />Undo
          </button>
          <button type="button" onClick={() => setApplied(null)} className="text-gray-400 hover:underline">OK</button>
        </p>
      )}

      {error && <p className="text-red-600">{error}</p>}
    </div>
  );
}
