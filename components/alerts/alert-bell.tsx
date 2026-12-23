'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { alertsApi } from '@/lib/api';
import { formatInZone } from '@/lib/utils';
import { useAuthStore } from '@/store/auth';
import type { AdminAlertRow } from '@/types';

const KEY = ['admin-alerts'];

/** Unread count already announced, shared by every mounted bell (desktop and mobile) */
let announcedUnread: number | null = null;

/** A short two-tone chime (Web Audio, no file). Browsers allow it once the page has been clicked. */
function chime() {
  try {
    const ctx = new AudioContext();
    [880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.15, ctx.currentTime + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.18 + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.18);
      osc.stop(ctx.currentTime + i * 0.18 + 0.3);
    });
    setTimeout(() => ctx.close(), 1000);
  } catch {
    // no audio available
  }
}

/** Admin alerts in the dashboard: unread count, the latest alerts, and a sound for new ones. */
export function AlertBell({ tone = 'dark' }: { tone?: 'dark' | 'light' }) {
  const router = useRouter();
  const qc = useQueryClient();
  const timezone = useAuthStore((s) => s.user?.merchant?.timezone) ?? 'Asia/Jakarta';
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const [place, setPlace] = useState<{ top: number; left: number; width: number } | null>(null);

  const { data } = useQuery({
    queryKey: KEY,
    queryFn: async () => (await alertsApi.list()).data as { data: AdminAlertRow[]; unread: number },
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
  const unread = data?.unread ?? 0;
  const alerts = data?.data ?? [];

  useEffect(() => {
    if (data === undefined) return; // not loaded yet: alerts already waiting are not "new"
    if (announcedUnread !== null && unread > announcedUnread) chime();
    announcedUnread = unread;
  }, [data, unread]);

  const markRead = useMutation({
    mutationFn: () => alertsApi.markRead(),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });

  const toggle = () => {
    if (!open && button.current) {
      // Under the bell, as wide as fits: starts at the bell, or ends at it when the bell is near the right edge
      const r = button.current.getBoundingClientRect();
      const width = Math.min(384, window.innerWidth - 24);
      const left = r.left + width <= window.innerWidth - 12 ? r.left : Math.max(12, r.right - width);
      setPlace({ top: r.bottom + 8, left, width });
    }
    setOpen((o) => !o);
    if (!open && unread > 0) markRead.mutate();
  };

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false); // the bell moves when the window turns or resizes
    window.addEventListener('resize', close);
    return () => window.removeEventListener('resize', close);
  }, [open]);

  const go = (alert: AdminAlertRow) => {
    setOpen(false);
    if (!alert.url) return;
    try {
      const url = new URL(alert.url);
      router.push(url.pathname + url.search); // stay in the app
    } catch {
      router.push(alert.url);
    }
  };

  return (
    <div className="relative">
      <button ref={button} type="button" onClick={toggle} aria-label={`Alerts${unread ? ` (${unread} unread)` : ''}`}
        className={`relative p-1 rounded ${tone === 'dark' ? 'hover:bg-gray-700 text-gray-200' : 'hover:bg-gray-100 text-gray-600'}`}>
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[1.1rem] h-[1.1rem] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div style={place ? { top: place.top, left: place.left, width: place.width, maxHeight: `calc(100vh - ${place.top + 12}px)` } : undefined}
            className="fixed z-50 max-h-[70vh] overflow-y-auto rounded-lg border border-gray-200 bg-white text-gray-900 shadow-xl">
            <div className="px-4 py-2.5 border-b border-gray-100 text-sm font-semibold">Alerts</div>
            {alerts.length === 0 && <p className="px-4 py-6 text-center text-sm text-gray-400">No alerts yet.</p>}
            {alerts.map((a) => (
              <button key={a.id} type="button" onClick={() => go(a)}
                className={`block w-full text-left px-4 py-2.5 border-b border-gray-50 hover:bg-gray-50 ${a.read_at ? '' : 'bg-blue-50/60'}`}>
                <p className="text-sm font-medium">{a.title}</p>
                <p className="text-xs text-gray-600 mt-0.5 break-words">{a.body}</p>
                <p className="text-[11px] text-gray-400 mt-0.5">{formatInZone(a.created_at, timezone)}</p>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
