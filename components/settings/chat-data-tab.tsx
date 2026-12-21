'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { chatDataApi } from '@/lib/api';
import { getErrorMessage } from '@/lib/utils';
import type { ChatDataOverview } from '@/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ExportPanel } from '@/components/chat-data/export-panel';

const KEY = ['chat-data'];
const ACTIONS: Record<string, string> = {
  export: 'Exported', import: 'Imported chats', delete_batch: 'Deleted an import', delete_all: 'Deleted all chats', settings: 'Changed settings',
  analysis: 'Analysed chats', drafts: 'Drafted bot texts', evaluation: 'Tested the bot',
};
const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) : '—');

/** Settings → Chat data (owner): what Hontal keeps, consent, retention, an own copy, delete all */
export function ChatDataTab() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: KEY, queryFn: async () => (await chatDataApi.overview()).data.data as ChatDataOverview });
  const [note, setNote] = useState<{ error?: string | null; ok?: string | null }>({});
  const [confirm, setConfirm] = useState('');
  const save = useMutation({
    mutationFn: async (patch: { training_consent?: boolean; retention_months?: number }) => (await chatDataApi.settings(patch)).data.data as ChatDataOverview,
    onSuccess: (d) => { qc.setQueryData(KEY, d); setNote({ ok: 'Saved.' }); },
    onError: (e) => setNote({ error: getErrorMessage(e) }),
  });
  const wipe = useMutation({
    mutationFn: async () => (await chatDataApi.deleteAll(confirm)).data,
    onSuccess: (res) => { qc.setQueryData(KEY, res.data); setConfirm(''); setNote({ ok: `Deleted ${res.deleted.messages} messages, ${res.deleted.files} files.` }); },
    onError: (e) => setNote({ error: getErrorMessage(e) }),
  });

  if (isLoading || !data) return <div className="h-40 animate-pulse rounded bg-gray-100" />;
  const c = data.counts;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">Your WhatsApp chats in Hontal</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p className="text-gray-600">
            Hontal keeps every message of your connected WhatsApp number — also when the bot and notifications are off — with photos, voice notes and
            files, so you can find and export them.
          </p>
          <div className="grid gap-2 sm:grid-cols-4">
            <div className="rounded-md bg-gray-50 p-3"><p className="text-xs text-gray-500">Messages</p><p className="text-lg font-semibold">{c.live.toLocaleString('id-ID')}</p></div>
            <div className="rounded-md bg-gray-50 p-3"><p className="text-xs text-gray-500">From the WhatsApp Business app history</p><p className="text-lg font-semibold">{c.history.toLocaleString('id-ID')}</p></div>
            <div className="rounded-md bg-gray-50 p-3"><p className="text-xs text-gray-500">Imported</p><p className="text-lg font-semibold">{c.imported.toLocaleString('id-ID')}</p></div>
            <div className="rounded-md bg-gray-50 p-3"><p className="text-xs text-gray-500">Media files</p><p className="text-lg font-semibold">{c.media_files} · {c.media_mb} MB</p></div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">Privacy</CardTitle></CardHeader>
        <CardContent className="space-y-4 text-sm">
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-0.5 h-4 w-4" checked={data.settings.training_consent} disabled={save.isPending}
              onChange={(e) => save.mutate({ training_consent: e.target.checked })} />
            <span>
              <span className="font-medium">Allow Hontal to use this business&apos;s chats to improve its own bot</span>
              <span className="block text-xs text-gray-500">
                Only anonymized text (names, numbers, addresses and accounts replaced), only for your own bot — never for another business. You can switch it off at any time.
                {data.settings.consent_changed_at ? ` Last changed ${when(data.settings.consent_changed_at)}.` : ''}
              </span>
            </span>
          </label>
          <label className="flex flex-wrap items-center gap-2">
            <span>Keep chats for</span>
            <select value={data.settings.retention_months} disabled={save.isPending} onChange={(e) => save.mutate({ retention_months: Number(e.target.value) })}
              className="rounded-md border border-gray-300 px-2 py-1.5">
              {[3, 6, 12, 24, 36].map((m) => <option key={m} value={m}>{m} months</option>)}
            </select>
            <span className="text-xs text-gray-500">Older messages and files are deleted automatically.</span>
          </label>
          {note.error && <p className="text-red-600">{note.error}</p>}
          {note.ok && <p className="text-green-700">{note.ok}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">Export your chats</CardTitle></CardHeader>
        <CardContent>
          <ExportPanel preview={chatDataApi.exportPreview} download={chatDataApi.exportFile} fileHint="chats" />
        </CardContent>
      </Card>

      <Card className="border-red-200">
        <CardHeader className="pb-3"><CardTitle className="text-base text-red-700">Delete all chats</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p className="text-gray-600">Deletes every message, photo, voice note and file Hontal keeps for this business, history and imports included. Chat orders and delivery orders stay. This cannot be undone.</p>
          <div className="flex flex-wrap items-center gap-2">
            <input value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Type your business name to confirm" className="min-w-[16rem] rounded-md border border-gray-300 px-3 py-2" />
            <Button type="button" variant="outline" className="border-red-300 text-red-700" disabled={!confirm.trim() || wipe.isPending}
              onClick={() => { if (window.confirm('Delete ALL chats of this business? This cannot be undone.')) wipe.mutate(); }}>
              {wipe.isPending ? 'Deleting…' : 'Delete all chats'}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">Who used your chat data</CardTitle></CardHeader>
        <CardContent>
          {data.audits.length === 0 ? <p className="text-sm text-gray-500">Nothing yet.</p> : (
            <ul className="divide-y divide-gray-100 text-sm">
              {data.audits.map((a) => (
                <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span>{ACTIONS[a.action] ?? a.action}{a.purpose ? ` (${a.purpose.replace('_', ' ')})` : ''}{a.details && 'anonymized' in a.details ? (a.details.anonymized ? ', anonymized' : ', not anonymized') : ''}</span>
                  <span className="text-gray-500">{a.by ?? '—'} · {when(a.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
