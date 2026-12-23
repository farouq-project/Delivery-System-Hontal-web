'use client';

import { AlertTriangle, CheckCircle2, ExternalLink, Info, ShieldAlert } from 'lucide-react';
import type { WaMetaLevel, WaMetaProblem, WaMetaSummary } from '@/types';

export const META_LEVEL: Record<WaMetaLevel, { label: string; chip: string; box: string }> = {
  critical: { label: 'Blocked', chip: 'bg-red-100 text-red-700', box: 'border-red-200 bg-red-50 text-red-900' },
  warning: { label: 'Needs attention', chip: 'bg-amber-100 text-amber-800', box: 'border-amber-200 bg-amber-50 text-amber-900' },
  info: { label: 'OK, with notes', chip: 'bg-blue-50 text-blue-700', box: 'border-blue-100 bg-blue-50 text-blue-900' },
  ok: { label: 'OK', chip: 'bg-green-100 text-green-700', box: 'border-green-200 bg-green-50 text-green-900' },
};

export function MetaLevelIcon({ level, className = 'h-4 w-4' }: { level: WaMetaLevel; className?: string }) {
  if (level === 'critical') return <ShieldAlert className={`${className} text-red-600`} />;
  if (level === 'warning') return <AlertTriangle className={`${className} text-amber-600`} />;
  if (level === 'info') return <Info className={`${className} text-blue-600`} />;
  return <CheckCircle2 className={`${className} text-green-600`} />;
}

export const metaWhen = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) + ' WIB' : '—';

function ProblemLine({ p }: { p: WaMetaProblem }) {
  return (
    <li className="flex gap-2">
      <MetaLevelIcon level={p.level} className="mt-0.5 h-4 w-4 shrink-0" />
      <span>
        <span className="font-medium">{p.title}</span>
        {p.detail && <span className="block text-xs opacity-90">{p.detail}</span>}
        {p.action && (
          <a href={p.action} target="_blank" rel="noopener noreferrer" className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium underline">
            Open Meta Business Support <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </span>
    </li>
  );
}

/**
 * What Meta says about a WhatsApp number: the problems Meta reports (banned, restricted, review
 * rejected, display name, quality, payment method …), when it was checked, and a "Check with Meta" button.
 */
export function MetaStatusPanel({ meta, onCheck, checking, compact = false }: {
  meta: WaMetaSummary | null | undefined;
  onCheck?: () => void;
  checking?: boolean;
  compact?: boolean;
}) {
  const level: WaMetaLevel = meta?.level ?? 'ok';
  const style = META_LEVEL[level];
  const button = onCheck && (
    <button type="button" onClick={onCheck} disabled={checking}
      className="rounded-lg border border-gray-300 bg-white/70 px-2.5 py-1 text-xs font-medium text-gray-800 hover:bg-white disabled:opacity-50">
      {checking ? 'Checking…' : 'Check with Meta'}
    </button>
  );
  if (!meta || !meta.checked_at) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm text-gray-600">
        <span>Meta status: not checked yet.</span>{button}
      </div>
    );
  }
  if (compact && level === 'ok' && !meta.stale_disconnect) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
        <span className="inline-flex items-center gap-1"><MetaLevelIcon level="ok" className="h-3.5 w-3.5" /> Meta reports no problem · checked {metaWhen(meta.checked_at)}</span>
        {button}
      </div>
    );
  }
  return (
    <div className={`flex flex-col gap-2 rounded-lg border p-3 text-sm ${style.box}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 font-semibold">
          <MetaLevelIcon level={level} /> Meta status: {style.label}
          <span className="text-xs font-normal opacity-75">checked {metaWhen(meta.checked_at)}</span>
        </span>
        {button}
      </div>
      {meta.stale_disconnect && (
        <p className="rounded bg-white/70 p-2 text-xs text-gray-800">
          Meta says the number is connected again, but Hontal still shows “connection ended”. Press “Check with Meta” to restore it — no need to connect again.
        </p>
      )}
      {meta.problems.length > 0 ? (
        <ul className="flex flex-col gap-1.5">{meta.problems.map((p) => <ProblemLine key={p.key} p={p} />)}</ul>
      ) : (
        <p className="text-xs">Meta reports no problem with this number.</p>
      )}
    </div>
  );
}
