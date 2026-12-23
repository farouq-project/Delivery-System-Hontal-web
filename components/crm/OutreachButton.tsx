'use client';

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, Send } from 'lucide-react';
import { outreachApi } from '@/lib/api';
import { getErrorMessage } from '@/lib/utils';
import type { OutreachOptions } from '@/types';

const LABEL: Record<string, string> = { follow_up: 'Follow-up', opt_in: 'Ask: boleh kirim info promo?', promo: 'Promo' };
const REASON: Record<string, string> = {
  off: 'Switched off by the owner', no_number: 'No WhatsApp number', outside_hours: 'Only 08:00–20:00',
  opted_out: 'Customer said stop', follow_up_recently: 'Followed up in the last 30 days', already_agreed: 'Already agreed',
  asked_recently: 'Asked in the last 30 days', promo_not_running: 'Promo not running', no_consent: 'Ask first (no yes yet)',
  promo_already_sent: 'Already sent this promo', promo_recently: 'A promo in the last 30 days',
};
const CONSENT: Record<string, { label: string; cls: string }> = {
  yes: { label: 'Promo OK', cls: 'bg-green-100 text-green-700' },
  no: { label: 'No promos', cls: 'bg-red-100 text-red-700' },
};

/**
 * "Send WhatsApp" for one customer in CRM: Hontal prepares the text and opens the chat in WhatsApp;
 * the admin presses send there (from the shop's WhatsApp Business app). Hontal's rules decide which
 * messages are possible now, and the WhatsApp Business app's copy confirms what was really sent.
 */
export function OutreachButton({ customerId }: { customerId: number }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  // Placed on the screen (the list card clips what overflows it): under the button, kept inside the window
  const [place, setPlace] = useState<{ top: number; left: number; width: number } | null>(null);
  const toggle = () => {
    if (!open && button.current) {
      const r = button.current.getBoundingClientRect();
      const width = Math.min(320, window.innerWidth - 24);
      setPlace({ top: r.bottom + 4, left: Math.max(12, Math.min(r.right - width, window.innerWidth - width - 12)), width });
    }
    setOpen(!open);
  };
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => { window.removeEventListener('resize', close); window.removeEventListener('scroll', close, true); };
  }, [open]);
  const [note, setNote] = useState<{ error?: string | null; ok?: string | null }>({});
  const key = ['crm-outreach', customerId];
  const { data, isLoading } = useQuery({
    queryKey: key, enabled: open,
    queryFn: async () => (await outreachApi.options(customerId)).data.data as OutreachOptions,
  });

  const send = async (kind: string, promoId: number | null) => {
    setNote({});
    // Opened before the request so the browser does not block it as a pop-up
    const tab = window.open('about:blank', '_blank');
    try {
      const res = (await outreachApi.open(customerId, kind, promoId)).data.data as { link: string };
      if (tab) tab.location.replace(res.link); else window.location.assign(res.link); // no new tab allowed: open it here
      setNote({ ok: 'WhatsApp opened — press send there. Hontal marks it sent when the message goes out.' });
      qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      tab?.close();
      setNote({ error: getErrorMessage(e) ?? 'Not possible now.' });
    }
  };
  const consent = useMutation({
    mutationFn: async (status: 'yes' | 'no' | null) => (await outreachApi.consent(customerId, status)).data.data as OutreachOptions,
    onSuccess: (d) => qc.setQueryData(key, d),
    onError: (e) => setNote({ error: getErrorMessage(e) }),
  });

  return (
    <div className="relative">
      <button ref={button} type="button" onClick={toggle}
        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-green-700 hover:bg-green-50" aria-expanded={open}>
        <MessageCircle className="h-3.5 w-3.5" /> Send WA
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div style={place ? { top: place.top, left: place.left, width: place.width, maxHeight: `calc(100vh - ${place.top + 12}px)` } : undefined}
            className="fixed z-40 overflow-y-auto rounded-lg border border-gray-200 bg-white p-3 text-sm shadow-xl">
            {isLoading || !data ? <div className="h-16 animate-pulse rounded bg-gray-100" /> : (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs ${data.consent ? CONSENT[data.consent.status].cls : 'bg-gray-100 text-gray-600'}`}>
                    {data.consent ? CONSENT[data.consent.status].label : 'Not asked about promos yet'}
                  </span>
                  <select value="" onChange={(e) => consent.mutate(e.target.value === 'clear' ? null : (e.target.value as 'yes' | 'no'))}
                    className="rounded border border-gray-200 px-1 py-0.5 text-xs text-gray-600" aria-label="Record the customer's answer">
                    <option value="" disabled>Record answer…</option>
                    <option value="yes">Said yes to promos</option>
                    <option value="no">Said no / stop</option>
                    <option value="clear">Clear</option>
                  </select>
                </div>
                {data.options.map((o) => (
                  <div key={`${o.kind}-${o.promo_id ?? ''}`} className="rounded-md border border-gray-100 p-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-gray-800">{o.kind === 'promo' ? `${LABEL.promo}: ${o.name}` : LABEL[o.kind]}</span>
                      <button type="button" disabled={!o.check.allowed} onClick={() => send(o.kind, o.promo_id)}
                        title={o.check.allowed ? 'Open WhatsApp with this text' : REASON[o.check.reason ?? ''] ?? 'Not possible now'}
                        className="inline-flex items-center gap-1 rounded-md bg-green-600 px-2 py-1 text-xs font-medium text-white disabled:bg-gray-200 disabled:text-gray-500">
                        <Send className="h-3 w-3" /> Open WA
                      </button>
                    </div>
                    {!o.check.allowed && <p className="mt-0.5 text-[11px] text-gray-500">{REASON[o.check.reason ?? ''] ?? 'Not possible now'}</p>}
                    <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-xs text-gray-600">{o.text}</p>
                  </div>
                ))}
                {note.error && <p className="text-xs text-red-600">{note.error}</p>}
                {note.ok && <p className="text-xs text-green-700">{note.ok}</p>}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
