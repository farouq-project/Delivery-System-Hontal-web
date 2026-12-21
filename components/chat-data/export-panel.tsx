'use client';

import { useState } from 'react';
import { Download, Eye } from 'lucide-react';
import { saveDownload } from '@/lib/api';
import { getErrorMessage } from '@/lib/utils';
import type { ChatExportPreview } from '@/types';
import { Button } from '@/components/ui/button';

const SOURCES: { key: string; label: string }[] = [
  { key: 'live', label: 'Live chats' },
  { key: 'history', label: 'WhatsApp Business app history' },
  { key: 'imported', label: 'Imported chat exports' },
];

const ROLE: Record<string, string> = { customer: 'Customer', admin_app: 'Admin (WA app)', bot: 'Bot', template: 'Template', hontal: 'Hontal', system: 'System' };

function today(offsetMonths = 0) {
  const d = new Date();
  d.setMonth(d.getMonth() + offsetMonths);
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
}

/**
 * Export a merchant's chats (CSV or JSON, one row per message): choose the range, sources and
 * anonymization, look at a sample, then download. Used by the owner and by Hontal admins.
 */
export function ExportPanel({ preview, download, purposes, fileHint }: {
  preview: (data: Record<string, unknown>) => Promise<{ data: { data: ChatExportPreview } }>;
  download: (data: Record<string, unknown>) => Promise<{ data: Blob; headers: Record<string, unknown> }>;
  /** Hontal admin: the purpose of the export ("training" is always anonymized and needs consent) */
  purposes?: { value: string; label: string }[];
  fileHint: string;
}) {
  const [form, setForm] = useState({ from: today(-12), to: today(), sources: ['live', 'history', 'imported'], anonymize: true, format: 'csv', purpose: purposes?.[0]?.value ?? '' });
  const [sample, setSample] = useState<ChatExportPreview | null>(null);
  const [busy, setBusy] = useState<'preview' | 'download' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const training = form.purpose === 'training';
  const body = () => ({ from: form.from, to: form.to, sources: form.sources, anonymize: training ? true : form.anonymize, format: form.format, ...(purposes ? { purpose: form.purpose } : {}) });

  const run = async (kind: 'preview' | 'download') => {
    setBusy(kind);
    setError(null);
    try {
      if (kind === 'preview') {
        setSample((await preview(body())).data.data);
      } else {
        const res = await download(body());
        saveDownload(res, `${fileHint}.${form.format}`);
      }
    } catch (e) {
      // A blob error response carries JSON
      const data = (e as { response?: { data?: unknown } })?.response?.data;
      if (data instanceof Blob) {
        try { setError(JSON.parse(await data.text()).message ?? 'Export failed.'); } catch { setError('Export failed.'); }
      } else {
        setError(getErrorMessage(e) ?? 'Export failed.');
      }
    }
    setBusy(null);
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {purposes && (
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-gray-700">Purpose</span>
            <select value={form.purpose} onChange={(e) => { setForm({ ...form, purpose: e.target.value }); setSample(null); }} className="rounded-md border border-gray-300 px-3 py-2">
              {purposes.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-gray-700">From</span>
          <input type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} className="rounded-md border border-gray-300 px-3 py-2" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-gray-700">To</span>
          <input type="date" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} className="rounded-md border border-gray-300 px-3 py-2" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-gray-700">Format</span>
          <select value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value })} className="rounded-md border border-gray-300 px-3 py-2">
            <option value="csv">CSV (Excel)</option>
            <option value="json">JSON</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {SOURCES.map((s) => (
          <label key={s.key} className="flex items-center gap-2">
            <input type="checkbox" className="h-4 w-4" checked={form.sources.includes(s.key)}
              onChange={(e) => setForm({ ...form, sources: e.target.checked ? [...form.sources, s.key] : form.sources.filter((x) => x !== s.key) })} />
            {s.label}
          </label>
        ))}
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5 h-4 w-4" checked={training || form.anonymize} disabled={training} onChange={(e) => setForm({ ...form, anonymize: e.target.checked })} />
        <span>
          Anonymize: names, phone numbers, addresses, bank accounts and locations become [NAMA_1], [NO_HP_1], [ALAMAT_1], [REKENING_1], [LOKASI]
          <span className="block text-xs text-gray-500">{training ? 'Always on for training.' : 'Keep it on for anything that leaves Hontal or goes to an AI.'}</span>
        </span>
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={!!busy || form.sources.length === 0} onClick={() => run('preview')}>
          <Eye className="h-4 w-4" /> {busy === 'preview' ? 'Loading…' : 'Preview sample'}
        </Button>
        <Button type="button" disabled={!!busy || !sample} onClick={() => run('download')} title={sample ? '' : 'Look at the sample first'}>
          <Download className="h-4 w-4" /> {busy === 'download' ? 'Preparing…' : `Download ${form.format.toUpperCase()}`}
        </Button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {sample && (
        <div className="space-y-2">
          <p className="text-sm text-gray-600">{sample.total.toLocaleString('id-ID')} messages · {sample.anonymized ? 'anonymized' : 'NOT anonymized'} · first {sample.sample.length} shown</p>
          <div className="max-h-80 overflow-auto rounded-md border border-gray-200">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-gray-50 text-left text-gray-600">
                <tr><th className="px-2 py-1.5">Chat</th><th className="px-2 py-1.5">Time (WIB)</th><th className="px-2 py-1.5">From</th><th className="px-2 py-1.5">Type</th><th className="px-2 py-1.5">Text</th></tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {sample.sample.map((r, i) => (
                  <tr key={i} className="align-top">
                    <td className="whitespace-nowrap px-2 py-1.5 text-gray-400">{r.conversation_id}</td>
                    <td className="whitespace-nowrap px-2 py-1.5">{r.timestamp_wib}</td>
                    <td className="whitespace-nowrap px-2 py-1.5">{ROLE[r.sender_role] ?? r.sender_role}</td>
                    <td className="px-2 py-1.5 text-gray-500">{r.message_type}</td>
                    <td className="whitespace-pre-wrap px-2 py-1.5">{r.text}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
