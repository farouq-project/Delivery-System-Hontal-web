'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Check, Eye, EyeOff, X } from 'lucide-react';
import { adminChatbotApi } from '@/lib/api';
import { getErrorMessage } from '@/lib/utils';
import type { AdminChatbotMerchant, ChatbotChange } from '@/types';

const ACTION: Record<ChatbotChange['action'], string> = {
  save: 'New / changed', reset: 'Back to the default text', delete: 'Delete', enable: 'Switch the text on', disable: 'Switch the text off',
};

function Version({ title, v }: { title: string; v: ChatbotChange['current'] }) {
  return (
    <div className="flex-1 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{title}</p>
      {!v ? <p className="mt-1 text-gray-400">—</p> : (
        <>
          {v.title && <p className="mt-1 font-medium text-gray-900">{v.title}</p>}
          {!!v.phrases?.length && <p className="mt-1 text-xs text-gray-600">{v.phrases.map((p) => `“${p}”`).join(' · ')}</p>}
          <p className="mt-1 whitespace-pre-wrap text-gray-800">{v.reply}</p>
        </>
      )}
    </div>
  );
}

function ChangeCard({ c, selected, onSelect }: { c: ChatbotChange; selected: boolean; onSelect: (on: boolean) => void }) {
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = (data: ChatbotChange[]) => { qc.setQueryData(['admin-chatbot-pending'], data); qc.invalidateQueries({ queryKey: ['admin-chatbot-merchants'] }); };
  const approve = useMutation({ mutationFn: async () => (await adminChatbotApi.approve(c.id)).data.data as ChatbotChange[], onSuccess: done, onError: (e) => setError(getErrorMessage(e)) });
  const reject = useMutation({ mutationFn: async () => (await adminChatbotApi.reject(c.id, note)).data.data as ChatbotChange[], onSuccess: done, onError: (e) => setError(getErrorMessage(e)) });
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex cursor-pointer items-start gap-3">
          <input type="checkbox" className="mt-1 h-4 w-4" checked={selected} onChange={(e) => onSelect(e.target.checked)} aria-label="Select this change" />
          <div>
          <p className="font-semibold text-gray-900">{c.merchant} · {c.kind === 'standard' ? `Text: ${c.label}` : `Question: ${c.label ?? ''}`}</p>
          <p className="text-xs text-gray-500">{ACTION[c.action]} · by {c.submitted_by ?? '—'} · {c.submitted_at ? new Date(c.submitted_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) : ''}</p>
          </div>
        </label>
      </div>
      <div className="flex flex-col gap-3 md:flex-row">
        <Version title="Now" v={c.current} />
        <Version title={c.action === 'delete' ? 'After approval: removed' : 'After approval'} v={c.proposed} />
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {rejecting ? (
        <div className="flex flex-col gap-2">
          <textarea rows={2} maxLength={500} className="rounded-md border border-gray-300 px-3 py-2 text-sm" placeholder="Note for the owner (in Indonesian): what to correct"
            value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex gap-2">
            <button type="button" disabled={note.trim().length < 3 || reject.isPending} onClick={() => reject.mutate()}
              className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">Reject with this note</button>
            <button type="button" onClick={() => setRejecting(false)} className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm">Cancel</button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <button type="button" disabled={approve.isPending} onClick={() => approve.mutate()}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"><Check className="h-4 w-4" /> Approve</button>
          <button type="button" onClick={() => setRejecting(true)} className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-1.5 text-sm"><X className="h-4 w-4" /> Reject…</button>
        </div>
      )}
    </div>
  );
}

function MerchantRow({ m }: { m: AdminChatbotMerchant }) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const toggle = useMutation({
    mutationFn: async (reason: string) => adminChatbotApi.visibility(m.id, !m.visible, reason),
    onSuccess: () => { setError(null); qc.invalidateQueries({ queryKey: ['admin-chatbot-merchants'] }); },
    onError: (e) => setError(getErrorMessage(e)),
  });
  const ask = () => {
    const reason = window.prompt(m.visible ? `Hide the chatbot page for ${m.name}? Approved texts stay in use. Reason:` : `Show the chatbot page to ${m.name}'s owner? Reason (e.g. "owner asked to add questions"):`);
    if (reason !== null) toggle.mutate(reason);
  };
  return (
    <tr className="border-t border-gray-100">
      <td className="px-3 py-2 font-medium text-gray-900">{m.name}</td>
      <td className="px-3 py-2">{m.bot_on ? <span className="text-emerald-700">On</span> : <span className="text-gray-400">Off</span>}</td>
      <td className="px-3 py-2">{m.pending > 0 ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">{m.pending} waiting</span> : <span className="text-gray-400">—</span>}</td>
      <td className="px-3 py-2">
        <button type="button" onClick={ask} disabled={toggle.isPending}
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${m.visible ? 'bg-blue-50 text-blue-800' : 'border border-gray-300 text-gray-600'}`}>
          {m.visible ? <><Eye className="h-3.5 w-3.5" /> Shown · hide</> : <><EyeOff className="h-3.5 w-3.5" /> Hidden · show</>}
        </button>
        {error && <p className="text-xs text-red-600">{error}</p>}
      </td>
    </tr>
  );
}

export default function AdminChatbotPage() {
  const qc = useQueryClient();
  const [onlyBot, setOnlyBot] = useState(true);
  const [picked, setPicked] = useState<number[]>([]);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const pending = useQuery({ queryKey: ['admin-chatbot-pending'], queryFn: async () => (await adminChatbotApi.pending()).data.data as ChatbotChange[] });
  const waiting = pending.data ?? [];
  const chosen = picked.filter((id) => waiting.some((c) => c.id === id)); // only changes still waiting
  const allPicked = waiting.length > 0 && chosen.length === waiting.length;
  const approveMany = useMutation({
    mutationFn: async () => (await adminChatbotApi.approveMany(chosen)).data.data as ChatbotChange[],
    onSuccess: (data) => { setPicked([]); setBulkError(null); qc.setQueryData(['admin-chatbot-pending'], data); qc.invalidateQueries({ queryKey: ['admin-chatbot-merchants'] }); },
    onError: (e) => setBulkError(getErrorMessage(e)),
  });
  const merchants = useQuery({ queryKey: ['admin-chatbot-merchants'], queryFn: async () => (await adminChatbotApi.merchants()).data.data as AdminChatbotMerchant[] });
  const rows = (merchants.data ?? []).filter((m) => !onlyBot || m.bot_on || m.visible || m.pending > 0);

  return (
    <div className="flex max-w-5xl flex-col gap-6 p-4 sm:p-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900"><Bot className="h-6 w-6 text-blue-600" /> Chatbot texts</h1>
        <p className="text-sm text-gray-500">
          Merchant owners reword the chatbot and add their own questions on the “Balasan Chatbot” page, which is hidden until you show it here.
          Every change waits for your approval; the chatbot keeps using the current text until then. Hiding the page again keeps the approved texts in use.
        </p>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-gray-900">Waiting for approval {pending.data?.length ? `(${pending.data.length})` : ''}</h2>
        {waiting.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm">
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" className="h-4 w-4" checked={allPicked} onChange={(e) => setPicked(e.target.checked ? waiting.map((c) => c.id) : [])} />
              Select all
            </label>
            <span className="text-gray-500">{chosen.length} selected</span>
            <button type="button" disabled={!chosen.length || approveMany.isPending}
              onClick={() => { if (window.confirm(`Approve ${chosen.length} change${chosen.length === 1 ? '' : 's'}? The chatbot uses them at once.`)) approveMany.mutate(); }}
              className="ml-auto inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">
              <Check className="h-4 w-4" /> Approve selected{chosen.length ? ` (${chosen.length})` : ''}
            </button>
            {bulkError && <p className="w-full text-sm text-red-600">{bulkError}</p>}
          </div>
        )}
        {pending.isLoading && <div className="h-24 animate-pulse rounded-xl bg-gray-100" />}
        {pending.data && !pending.data.length && <p className="rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-600">Nothing waiting.</p>}
        {waiting.map((c) => (
          <ChangeCard key={c.id} c={c} selected={chosen.includes(c.id)}
            onSelect={(on) => setPicked((p) => on ? [...p.filter((id) => id !== c.id), c.id] : p.filter((id) => id !== c.id))} />
        ))}
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-900">Merchants</h2>
          <label className="flex items-center gap-2 text-sm text-gray-600">
            <input type="checkbox" checked={onlyBot} onChange={(e) => setOnlyBot(e.target.checked)} /> Only with the chatbot on, the page shown or changes waiting
          </label>
        </div>
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
              <tr><th className="px-3 py-2">Merchant</th><th className="px-3 py-2">Chatbot</th><th className="px-3 py-2">Changes</th><th className="px-3 py-2">Owner page</th></tr>
            </thead>
            <tbody>
              {rows.map((m) => <MerchantRow key={m.id} m={m} />)}
              {!rows.length && <tr><td colSpan={4} className="px-3 py-4 text-gray-500">No merchants.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
