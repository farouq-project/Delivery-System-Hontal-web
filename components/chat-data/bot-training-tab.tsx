'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { adminBotTrainingApi } from '@/lib/api';
import { getErrorMessage } from '@/lib/utils';
import type { BotEvalScores, BotKbEntryRow, BotReport, BotStyleContent, BotTrainingOverview } from '@/types';
import { Section } from '@/components/chat-data/admin-data-tab';

const btn = 'rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium hover:bg-gray-50 disabled:opacity-50';
const primary = 'rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50';
const small = 'rounded border border-gray-300 px-2 py-0.5 text-xs hover:bg-gray-50 disabled:opacity-50';
const pct = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(v * 100)}%`);
const usd = (v: number | null | undefined) => `$${Number(v ?? 0).toFixed(4)}`;
const secs = (v: number | null | undefined) => (v == null ? '—' : v < 90 ? `${Math.round(v)} s` : v < 5400 ? `${Math.round(v / 60)} min` : `${(v / 3600).toFixed(1)} h`);
const STATUS: Record<string, string> = { draft: 'bg-amber-100 text-amber-800', active: 'bg-green-100 text-green-800', archived: 'bg-gray-100 text-gray-600', rejected: 'bg-red-100 text-red-700' };
const Badge = ({ s }: { s: string }) => <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${STATUS[s] ?? 'bg-gray-100'}`}>{s}</span>;
/** Drafts about these are read one by one: money, refunds and changed orders need a human eye */
const SENSITIVE = ['complaint', 'payment', 'order_change'];
type BulkAction = 'approve' | 'reject' | 'archive';
type BulkResult = { done: number; skipped: Record<string, number> };
type Run = (fn: () => Promise<{ data: { data: BotTrainingOverview; result?: BulkResult } }>, onResult?: (r: BulkResult) => void) => void;
const SKIPPED: Record<string, string> = { price: 'mention a price (approve those one by one)', not_draft: 'were not drafts', full: 'did not fit (40 approved is the limit)' };
const describe = (r: BulkResult, verb: string) => [`${r.done} ${verb}.`, ...Object.entries(r.skipped).filter(([, n]) => n > 0).map(([k, n]) => `${n} skipped: ${SKIPPED[k] ?? k}.`)].join(' ');

/** Hontal admin → Chat data → Bot training: everything works on anonymized chats of THIS merchant only */
export function BotTrainingTab({ merchantId }: { merchantId: number }) {
  const qc = useQueryClient();
  const key = ['bot-training', merchantId];
  const { data, isLoading } = useQuery({ queryKey: key, queryFn: async () => (await adminBotTrainingApi.overview(merchantId)).data.data as BotTrainingOverview });
  const [error, setError] = useState<string | null>(null);

  // Every action returns the fresh overview (also on a 422, next to the message)
  const act = useMutation({
    mutationFn: async (fn: () => Promise<{ data: { data: BotTrainingOverview; result?: BulkResult } }>) => (await fn()).data,
    onSuccess: (d) => { qc.setQueryData(key, d.data); setError(null); },
    onError: (e) => {
      const d = (e as { response?: { data?: { data?: BotTrainingOverview } } })?.response?.data?.data;
      if (d) qc.setQueryData(key, d);
      setError(getErrorMessage(e));
    },
  });
  const run: Run = (fn, onResult) => act.mutate(fn, { onSuccess: (d) => { if (d.result) onResult?.(d.result); } });

  if (isLoading || !data) return <div className="h-40 animate-pulse rounded bg-gray-100" />;
  const consent = data.settings.training_consent;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-x-6 gap-y-1 rounded-xl border border-gray-200 bg-white p-4 text-sm">
        <span>Consent: <b className={consent ? 'text-green-700' : 'text-amber-700'}>{consent ? 'yes' : 'no'}</b></span>
        <span>Shadow mode: <b>{data.settings.shadow_mode ? 'on' : 'off'}</b></span>
        <span>Live bot uses KB: <b>{data.settings.kb_live ? 'on' : 'off'}</b></span>
        <span>Exchanges: <b>{data.labels.total}</b> ({data.labels.unlabelled} without intent, {data.labels.by_admin} corrected, {data.labels.held_out} held out for tests)</span>
        <span>AI spend on analysis: <b>{usd(data.analysis_cost_usd)}</b></span>
      </div>
      {!consent && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          The owner has not allowed Hontal to use this business&apos;s chats. Analysis, drafts, evaluation and shadow mode stay closed until they switch it on in WhatsApp → Chat data.
        </p>
      )}
      {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <Section title="1 · Pattern analysis" hint="Collects customer message → business reply pairs (anonymized), the AI labels the intent, then the report is built. Corrections by an admin are never overwritten.">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primary} disabled={!consent || act.isPending} onClick={() => run(() => adminBotTrainingApi.analyze(merchantId))}>
            {act.isPending ? 'Working…' : 'Analyse chats'}
          </button>
          {data.analysis && <span className="self-center text-xs text-gray-500">Last run {new Date(data.analysis.created_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} · {data.analysis.classified} labelled · {usd(data.analysis.cost_usd)}</span>}
        </div>
        {data.analysis?.report && <Report r={data.analysis.report} intents={data.intents} />}
      </Section>

      <Labels merchantId={merchantId} intents={data.intents} />

      <Section title="2 · Knowledge base" hint="Questions and answers the bot may use. Nothing is used before it is approved; approving a new version archives the old one. Prices always come from the catalogue.">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn} disabled={!consent || act.isPending} onClick={() => run(() => adminBotTrainingApi.drafts(merchantId))}>
            Generate drafts from the analysis
          </button>
          <span className="self-center text-xs text-gray-500">Creates draft entries, a draft style guide and draft examples — all inactive until approved.</span>
        </div>
        <EntryForm intents={data.intents} disabled={act.isPending} onSave={(d) => run(() => adminBotTrainingApi.saveEntry(merchantId, d))} />
        {data.entries.length > 0 && <EntryList data={data} merchantId={merchantId} busy={act.isPending} run={run} />}
        {data.entries.length === 0 && <p className="text-sm text-gray-500">No entries yet.</p>}
      </Section>

      <Section title="3 · Style guide and handover rules">
        <Style key={data.style[0]?.id ?? 0} data={data} merchantId={merchantId} busy={act.isPending} run={run} />
      </Section>

      <Section title={`4 · Example conversations (${data.examples_active}/40 approved)`} hint="20–40 approved, anonymized examples show the bot this business's way of answering.">
        <ExampleForm intents={data.intents} disabled={act.isPending} onSave={(d) => run(() => adminBotTrainingApi.saveExample(merchantId, d))} />
        {data.examples.length > 0 && <ExampleList data={data} merchantId={merchantId} busy={act.isPending} run={run} />}
      </Section>

      <Evaluation data={data} merchantId={merchantId} busy={act.isPending} run={run} />

      <Shadow merchantId={merchantId} on={data.settings.shadow_mode} />
    </div>
  );
}

// ── Report ───────────────────────────────────────────────────────────────────────────

function Report({ r, intents }: { r: BotReport; intents: Record<string, string> }) {
  const peak = Math.max(1, ...r.peak_hours);
  return (
    <div className="space-y-4 text-sm">
      <p className="text-gray-700">{r.exchanges} exchanges ({Object.entries(r.sources).map(([k, v]) => `${v} ${k}`).join(', ')}) · {r.labelled} labelled ·
        reply time avg {secs(r.response_time.avg_seconds)}, median {secs(r.response_time.median_seconds)} over {r.response_time.replies} replies</p>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-gray-50 text-left text-gray-600"><tr><th className="px-2 py-1.5">Intent</th><th className="px-2 py-1.5">Count</th><th className="px-2 py-1.5">Share</th><th className="px-2 py-1.5">Avg reply</th><th className="px-2 py-1.5">How customers write it</th></tr></thead>
          <tbody className="divide-y divide-gray-100">
            {r.intents.map((i) => (
              <tr key={i.intent} className="align-top">
                <td className="px-2 py-1.5 font-medium">{intents[i.intent] ?? i.intent}</td>
                <td className="px-2 py-1.5">{i.count}</td>
                <td className="px-2 py-1.5">{pct(i.share)}</td>
                <td className="px-2 py-1.5">{secs(i.avg_reply_seconds)}</td>
                <td className="px-2 py-1.5">
                  {i.examples.slice(0, 3).map((x, n) => <p key={n} className="text-gray-700">“{x}”</p>)}
                  {Object.keys(i.common_words).length > 0 && <p className="text-gray-400">{Object.keys(i.common_words).slice(0, 8).join(', ')}</p>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div>
        <p className="mb-1 font-medium">Customer messages per hour (WIB)</p>
        <div className="flex h-20 items-end gap-0.5" role="img" aria-label="Customer messages per hour of the day">
          {r.peak_hours.map((v, h) => (
            <div key={h} className="flex flex-1 flex-col items-center justify-end" title={`${String(h).padStart(2, '0')}:00 — ${v} messages`}>
              <div className="w-full rounded-t bg-blue-500" style={{ height: `${(v / peak) * 100}%`, minHeight: v ? 2 : 0 }} />
            </div>
          ))}
        </div>
        <div className="flex justify-between text-[10px] text-gray-400"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>
      </div>

      {r.short_forms.length > 0 && (
        <p><span className="font-medium">Short forms and typos: </span>{r.short_forms.map((s) => `${s.form} = ${s.means} (${s.count})`).join(' · ')}</p>
      )}

      {r.needed_human.length > 0 && (
        <div>
          <p className="font-medium">Questions that need a human</p>
          {r.needed_human.map((n) => <p key={n.intent} className="text-gray-700">{intents[n.intent] ?? n.intent} ({n.count}): {n.examples.slice(0, 2).map((x) => `“${x}”`).join(' ')}</p>)}
        </div>
      )}

      <div>
        <p className="font-medium">Best replies per intent</p>
        {r.intents.filter((i) => i.best_replies.length).map((i) => (
          <div key={i.intent} className="mt-1">
            <p className="text-xs font-medium text-gray-500">{intents[i.intent] ?? i.intent}</p>
            {i.best_replies.slice(0, 2).map((b) => (
              <p key={b.label_id} className="text-gray-700">“{b.customer}” → <span className="text-blue-800">“{b.reply}”</span> <span className="text-xs text-gray-400">{secs(b.seconds)}{b.led_to_order ? ' · led to an order' : ''}</span></p>
            ))}
          </div>
        ))}
      </div>

      <div>
        <p className="font-medium">Style of the business&apos;s replies</p>
        <p className="text-gray-700">{r.style.replies} replies · {r.style.avg_words} words on average · emoji in {pct(r.style.emoji_share)}
          {Object.keys(r.style.address_terms).length > 0 && ` · calls customers: ${Object.keys(r.style.address_terms).join(', ')}`}
          {Object.keys(r.style.greetings).length > 0 && ` · greets with: ${Object.keys(r.style.greetings).join(', ')}`}
          {Object.keys(r.style.emojis).length > 0 && ` · ${Object.keys(r.style.emojis).join(' ')}`}</p>
      </div>
    </div>
  );
}

// ── Labels ───────────────────────────────────────────────────────────────────────────

type Label = { id: number; source: string; customer_text: string; reply_text: string | null; intent: string | null; confidence: number | null; labeled_by: string | null; held_out: boolean };

function Labels({ merchantId, intents }: { merchantId: number; intents: Record<string, string> }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const key = ['bot-labels', merchantId, filter, uncertain];
  const { data } = useQuery({ queryKey: key, enabled: open, queryFn: async () => (await adminBotTrainingApi.labels(merchantId, filter || undefined, uncertain)).data.data as Label[] });
  const relabel = useMutation({
    mutationFn: async ({ id, intent }: { id: number; intent: string }) => adminBotTrainingApi.relabel(merchantId, id, intent),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['bot-labels', merchantId] }),
  });
  return (
    <Section title="Intent labels" hint="Labels need no approval. Check only the ones the AI was unsure about and correct where it is wrong — corrected labels are kept on the next analysis.">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" className={btn} onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show labels'}</button>
        {open && (
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className="rounded-md border border-gray-300 px-2 py-1.5">
            <option value="">All intents</option>
            <option value="none">Without intent</option>
            {Object.entries(intents).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        )}
        {open && (
          <label className="flex items-center gap-1.5 text-gray-700">
            <input type="checkbox" checked={uncertain} onChange={(e) => setUncertain(e.target.checked)} /> Only uncertain (AI below 70%)
          </label>
        )}
        {open && data && <span className="text-xs text-gray-500">{data.length}{data.length >= 200 ? '+' : ''} shown</span>}
      </div>
      {open && (
        <div className="max-h-[28rem] space-y-1 overflow-auto text-sm">
          {(data ?? []).map((l) => (
            <div key={l.id} className="grid gap-2 border-b border-gray-100 py-2 md:grid-cols-[1fr_1fr_12rem]">
              <p>“{l.customer_text}”</p>
              <p className="text-blue-800">{l.reply_text ? `“${l.reply_text}”` : <span className="text-gray-400">no reply</span>}</p>
              <div>
                <select value={l.intent ?? ''} disabled={relabel.isPending} onChange={(e) => relabel.mutate({ id: l.id, intent: e.target.value })}
                  className="w-full rounded-md border border-gray-300 px-2 py-1 text-xs">
                  <option value="" disabled>—</option>
                  {Object.entries(intents).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <p className="text-[11px] text-gray-400">{l.labeled_by === 'admin' ? 'corrected by admin' : l.confidence != null ? `AI ${Math.round(l.confidence * 100)}%` : ''}{l.held_out ? ' · held out' : ''} · {l.source}</p>
              </div>
            </div>
          ))}
          {data && data.length === 0 && <p className="text-gray-500">None.</p>}
        </div>
      )}
    </Section>
  );
}

// ── Knowledge base ───────────────────────────────────────────────────────────────────

function EntryForm({ intents, initial, disabled, onSave, onCancel }: {
  intents: Record<string, string>; initial?: BotKbEntryRow; disabled: boolean;
  onSave: (d: { intent: string | null; questions: string[]; answer: string }) => void; onCancel?: () => void;
}) {
  const [open, setOpen] = useState(!!initial);
  const [intent, setIntent] = useState(initial?.intent ?? '');
  const [questions, setQuestions] = useState((initial?.questions ?? []).join('\n'));
  const [answer, setAnswer] = useState(initial?.answer ?? '');
  if (!open) return <button type="button" className={btn} onClick={() => setOpen(true)}>New entry</button>;
  const qs = questions.split('\n').map((q) => q.trim()).filter(Boolean);
  return (
    <div className="space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm">
      <select value={intent} onChange={(e) => setIntent(e.target.value)} className="rounded-md border border-gray-300 px-2 py-1.5">
        <option value="">No intent</option>
        {Object.entries(intents).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <textarea rows={3} value={questions} onChange={(e) => setQuestions(e.target.value)} placeholder="Customer questions, one per line" className="w-full rounded-md border border-gray-300 px-3 py-2" />
      <textarea rows={3} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Answer (no prices: the bot takes prices from the catalogue)" className="w-full rounded-md border border-gray-300 px-3 py-2" />
      <div className="flex gap-2">
        <button type="button" className={primary} disabled={disabled || qs.length === 0 || !answer.trim()}
          onClick={() => { onSave({ intent: intent || null, questions: qs, answer: answer.trim() }); if (!initial) { setQuestions(''); setAnswer(''); setOpen(false); } }}>
          {initial ? 'Save as new draft version' : 'Save draft'}
        </button>
        <button type="button" className={btn} onClick={() => { setOpen(false); onCancel?.(); }}>Cancel</button>
      </div>
    </div>
  );
}

/** Several entries at once: pick them with the boxes, or let "Select safe drafts" pick */
function EntryList({ data, merchantId, busy, run }: { data: BotTrainingOverview; merchantId: number; busy: boolean; run: Run }) {
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [note, setNote] = useState<string | null>(null);
  const ids = new Set(data.entries.map((e) => e.id));
  const chosen = [...picked].filter((id) => ids.has(id)); // entries that are gone stay out
  const safe = data.entries.filter((e) => e.status === 'draft' && !e.price_warning && !(e.intent && SENSITIVE.includes(e.intent)));
  const drafts = data.entries.filter((e) => e.status === 'draft');
  const bulk = (action: BulkAction, verb: string) =>
    run(() => adminBotTrainingApi.bulkEntries(merchantId, chosen, action), (r) => { setNote(describe(r, verb)); setPicked(new Set()); });
  const toggle = (id: number) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <div className="space-y-2">
      <BulkBar count={chosen.length} total={data.entries.length} busy={busy} note={note}
        selectAll={() => setPicked(new Set(ids))} clear={() => setPicked(new Set())}
        extra={<>
          <button type="button" className={small} onClick={() => setPicked(new Set(safe.map((e) => e.id)))} disabled={safe.length === 0}
            title="Drafts without a price and not about complaints, payment or order changes">Select safe drafts ({safe.length})</button>
          <span className="text-xs text-gray-500">{drafts.length} draft{drafts.length === 1 ? '' : 's'} · {drafts.length - safe.length} to read one by one</span>
        </>}
        actions={[['approve', 'Approve selected', 'approved'], ['reject', 'Reject selected', 'rejected'], ['archive', 'Archive selected', 'archived']]} onAction={bulk} />
      {data.entries.map((e) => <Entry key={e.id} e={e} merchantId={merchantId} intents={data.intents} busy={busy} run={run} checked={picked.has(e.id)} onCheck={() => toggle(e.id)} />)}
    </div>
  );
}

/** Several example conversations at once */
function ExampleList({ data, merchantId, busy, run }: { data: BotTrainingOverview; merchantId: number; busy: boolean; run: Run }) {
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [note, setNote] = useState<string | null>(null);
  const ids = new Set(data.examples.map((x) => x.id));
  const chosen = [...picked].filter((id) => ids.has(id));
  const drafts = data.examples.filter((x) => x.status === 'draft');
  const room = Math.max(0, 40 - data.examples_active);
  const bulk = (action: BulkAction, verb: string) =>
    run(() => adminBotTrainingApi.bulkExamples(merchantId, chosen, action), (r) => { setNote(describe(r, verb)); setPicked(new Set()); });
  const toggle = (id: number) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <div className="space-y-2">
      <BulkBar count={chosen.length} total={data.examples.length} busy={busy} note={note}
        selectAll={() => setPicked(new Set(ids))} clear={() => setPicked(new Set())}
        extra={<>
          <button type="button" className={small} onClick={() => setPicked(new Set(drafts.map((x) => x.id)))} disabled={drafts.length === 0}>Select all drafts ({drafts.length})</button>
          <span className="text-xs text-gray-500">room for {room} more approved</span>
        </>}
        actions={[['approve', 'Approve selected', 'approved'], ['reject', 'Reject selected', 'rejected'], ['archive', 'Archive selected', 'archived']]} onAction={bulk} />
      {data.examples.map((x) => (
        <div key={x.id} className={`rounded-lg border p-3 text-sm ${picked.has(x.id) ? 'border-blue-400 bg-blue-50/40' : 'border-gray-200'}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex cursor-pointer items-center gap-2 font-medium">
              <input type="checkbox" checked={picked.has(x.id)} onChange={() => toggle(x.id)} aria-label={`Select ${x.title ?? 'example'}`} />
              {x.title ?? 'Example'} {x.intent && <span className="text-xs text-gray-500">· {data.intents[x.intent] ?? x.intent}</span>} <Badge s={x.status} /> <span className="text-xs text-gray-400">{x.source}</span>
            </label>
            <span className="flex gap-1">
              {x.status === 'draft' && <button type="button" className={small} disabled={busy} onClick={() => run(() => adminBotTrainingApi.exampleAction(merchantId, x.id, 'approve'))}>Approve</button>}
              {x.status === 'draft' && <button type="button" className={small} disabled={busy} onClick={() => run(() => adminBotTrainingApi.exampleAction(merchantId, x.id, 'reject'))}>Reject</button>}
              {x.status === 'active' && <button type="button" className={small} disabled={busy} onClick={() => run(() => adminBotTrainingApi.exampleAction(merchantId, x.id, 'archive'))}>Archive</button>}
            </span>
          </div>
          <div className="mt-2 space-y-1">
            {x.turns.map((t, i) => (
              <p key={i} className={t.role === 'customer' ? 'text-gray-700' : 'pl-6 text-blue-800'}><b>{t.role === 'customer' ? 'Customer' : 'Business'}:</b> {t.text}</p>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function BulkBar({ count, total, busy, note, selectAll, clear, extra, actions, onAction }: {
  count: number; total: number; busy: boolean; note: string | null; selectAll: () => void; clear: () => void;
  extra: React.ReactNode; actions: [BulkAction, string, string][]; onAction: (a: BulkAction, verb: string) => void;
}) {
  return (
    <div className="sticky top-0 z-10 space-y-1 rounded-lg border border-gray-200 bg-white/95 p-2 text-sm backdrop-blur">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={count > 0 && count === total} ref={(el) => { if (el) el.indeterminate = count > 0 && count < total; }}
            onChange={() => (count === total ? clear() : selectAll())} aria-label="Select all" />
          {count === total && total > 0 ? 'Unselect all' : 'Select all'}
        </label>
        {extra}
        {count > 0 && <button type="button" className={small} onClick={clear}>Clear</button>}
      </div>
      {count > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <b>{count} selected</b>
          {actions.map(([a, label, verb]) => (
            <button key={a} type="button" className={a === 'approve' ? 'rounded bg-blue-600 px-2 py-0.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50' : small}
              disabled={busy} onClick={() => onAction(a, verb)}>{label}</button>
          ))}
        </div>
      )}
      {note && <p className="text-xs text-green-800">{note}</p>}
    </div>
  );
}

function Entry({ e, merchantId, intents, busy, run, checked, onCheck }: { e: BotKbEntryRow; merchantId: number; intents: Record<string, string>; busy: boolean; run: Run; checked: boolean; onCheck: () => void }) {
  const [editing, setEditing] = useState(false);
  const [versions, setVersions] = useState<BotKbEntryRow[] | null>(null);
  return (
    <div className={`rounded-lg border p-3 text-sm ${checked ? 'border-blue-400 bg-blue-50/40' : 'border-gray-200'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <input type="checkbox" checked={checked} onChange={onCheck} aria-label={`Select entry ${e.id}`} />
          <b>{e.intent ? intents[e.intent] ?? e.intent : 'General'}</b> <Badge s={e.status} /> <span className="text-xs text-gray-400">v{e.version} · {e.source}</span>
        </span>
        <span className="flex flex-wrap gap-1">
          {e.status === 'draft' && <button type="button" className={small} disabled={busy} onClick={() => run(() => adminBotTrainingApi.entryAction(merchantId, e.id, 'approve'))}>Approve</button>}
          {e.status === 'draft' && <button type="button" className={small} disabled={busy} onClick={() => run(() => adminBotTrainingApi.entryAction(merchantId, e.id, 'reject'))}>Reject</button>}
          {e.status === 'active' && <button type="button" className={small} disabled={busy} onClick={() => run(() => adminBotTrainingApi.entryAction(merchantId, e.id, 'archive'))}>Archive</button>}
          <button type="button" className={small} onClick={() => setEditing(!editing)}>Edit</button>
          <button type="button" className={small} onClick={async () => setVersions(versions ? null : (await adminBotTrainingApi.versions(merchantId, e.entry_key)).data.data)}>Versions</button>
        </span>
      </div>
      {e.price_warning && (
        <p className="mt-2 flex items-start gap-1 rounded bg-amber-50 p-2 text-xs text-amber-800">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> This answer mentions a price. Prices change: the bot must take them from the catalogue — remove the amount before approving.
        </p>
      )}
      <p className="mt-2 text-xs text-gray-600">{e.questions.map((q) => `“${q}”`).join(' · ')}</p>
      <p className="mt-1 whitespace-pre-wrap">{e.answer}</p>
      {editing && <div className="mt-2"><EntryForm intents={intents} initial={e} disabled={busy} onCancel={() => setEditing(false)}
        onSave={(d) => { run(() => adminBotTrainingApi.saveEntry(merchantId, d, e.id)); setEditing(false); }} /></div>}
      {versions && (
        <div className="mt-2 space-y-1 border-t border-gray-100 pt-2 text-xs">
          {versions.map((v) => <p key={v.id}><b>v{v.version}</b> <Badge s={v.status} /> {v.answer}</p>)}
        </div>
      )}
    </div>
  );
}

// ── Style guide ──────────────────────────────────────────────────────────────────────

function Style({ data, merchantId, busy, run }: { data: BotTrainingOverview; merchantId: number; busy: boolean; run: Run }) {
  const current = data.style.find((s) => s.status === 'draft') ?? data.style.find((s) => s.status === 'active');
  const c: Partial<BotStyleContent> = current?.content ?? {};
  const [form, setForm] = useState({
    tone: c.tone ?? '', greetings: (c.greetings ?? []).join(', '), closings: (c.closings ?? []).join(', '), emojis: (c.emojis ?? []).join(' '),
    address_terms: (c.address_terms ?? []).join(', '), max_words: String(c.max_words ?? 60), handover_rules: (c.handover_rules ?? []).join('\n'),
  });
  const list = (v: string, sep: RegExp) => v.split(sep).map((x) => x.trim()).filter(Boolean);
  return (
    <div className="space-y-3 text-sm">
      {data.style.map((s) => (
        <p key={s.id} className="flex flex-wrap items-center gap-2">v{s.version} <Badge s={s.status} /> <span className="text-xs text-gray-400">{s.source}</span>
          {s.status === 'draft' && <button type="button" className={small} disabled={busy} onClick={() => run(() => adminBotTrainingApi.approveStyle(merchantId, s.id))}>Approve</button>}
        </p>
      ))}
      <div className="grid gap-2 md:grid-cols-2">
        <label className="flex flex-col gap-1 md:col-span-2"><span className="text-gray-600">Tone</span>
          <input value={form.tone} onChange={(e) => setForm({ ...form, tone: e.target.value })} className="rounded-md border border-gray-300 px-3 py-2" placeholder="e.g. ramah, singkat, pakai &quot;Kak&quot;" /></label>
        <label className="flex flex-col gap-1"><span className="text-gray-600">Greetings (comma separated)</span>
          <input value={form.greetings} onChange={(e) => setForm({ ...form, greetings: e.target.value })} className="rounded-md border border-gray-300 px-3 py-2" /></label>
        <label className="flex flex-col gap-1"><span className="text-gray-600">Closings</span>
          <input value={form.closings} onChange={(e) => setForm({ ...form, closings: e.target.value })} className="rounded-md border border-gray-300 px-3 py-2" /></label>
        <label className="flex flex-col gap-1"><span className="text-gray-600">Emojis (space separated)</span>
          <input value={form.emojis} onChange={(e) => setForm({ ...form, emojis: e.target.value })} className="rounded-md border border-gray-300 px-3 py-2" /></label>
        <label className="flex flex-col gap-1"><span className="text-gray-600">How to address customers</span>
          <input value={form.address_terms} onChange={(e) => setForm({ ...form, address_terms: e.target.value })} className="rounded-md border border-gray-300 px-3 py-2" /></label>
        <label className="flex flex-col gap-1"><span className="text-gray-600">Max words per reply</span>
          <input type="number" min={10} max={200} value={form.max_words} onChange={(e) => setForm({ ...form, max_words: e.target.value })} className="rounded-md border border-gray-300 px-3 py-2" /></label>
        <label className="flex flex-col gap-1 md:col-span-2"><span className="text-gray-600">Hand over to a human when… (one rule per line)</span>
          <textarea rows={4} value={form.handover_rules} onChange={(e) => setForm({ ...form, handover_rules: e.target.value })} className="rounded-md border border-gray-300 px-3 py-2" /></label>
      </div>
      <button type="button" className={primary} disabled={busy} onClick={() => run(() => adminBotTrainingApi.saveStyle(merchantId, {
        tone: form.tone, greetings: list(form.greetings, /,/), closings: list(form.closings, /,/), emojis: list(form.emojis, /\s+/),
        address_terms: list(form.address_terms, /,/), max_words: Number(form.max_words) || 60, handover_rules: list(form.handover_rules, /\n/),
      }))}>Save as draft version</button>
    </div>
  );
}

// ── Examples ─────────────────────────────────────────────────────────────────────────

function ExampleForm({ intents, disabled, onSave }: { intents: Record<string, string>; disabled: boolean; onSave: (d: Record<string, unknown>) => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [intent, setIntent] = useState('');
  const [text, setText] = useState('');
  if (!open) return <button type="button" className={btn} onClick={() => setOpen(true)}>New example</button>;
  // "C: …" = customer, "B: …" = business
  const turns = text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => ({ role: /^b\s*:/i.test(l) ? 'business' : 'customer', text: l.replace(/^[cb]\s*:\s*/i, '') }));
  return (
    <div className="space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm">
      <div className="flex flex-wrap gap-2">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" className="rounded-md border border-gray-300 px-3 py-2" />
        <select value={intent} onChange={(e) => setIntent(e.target.value)} className="rounded-md border border-gray-300 px-2 py-1.5">
          <option value="">No intent</option>
          {Object.entries(intents).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-md border border-gray-300 px-3 py-2"
        placeholder={'C: Kak telur 2 tray bisa kirim sore?\nB: Bisa Kak, kirim ke alamat biasa ya?'} />
      <p className="text-xs text-gray-500">Use placeholders ([NAMA_1], [ALAMAT_1]) instead of real names and addresses.</p>
      <div className="flex gap-2">
        <button type="button" className={primary} disabled={disabled || turns.length < 2}
          onClick={() => { onSave({ title: title || null, intent: intent || null, turns }); setText(''); setTitle(''); setOpen(false); }}>Save draft</button>
        <button type="button" className={btn} onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </div>
  );
}

// ── Evaluation ───────────────────────────────────────────────────────────────────────

type EvalResult = { id: number; customer_text: string; reference_reply: string; intent: string | null; bot_reply: string | null; handover: boolean; rating: string | null; error: string | null };

function Scores({ s }: { s: BotEvalScores }) {
  return (
    <span className="text-xs text-gray-600">
      {s.rated}/{s.items} rated · good {pct(s.good_share)} · should hand over {pct(s.handover_share)} · needs fix {s.needs_fix}{s.errors ? ` · ${s.errors} errors` : ''} · {usd(s.cost_usd)}
    </span>
  );
}

function Evaluation({ data, merchantId, busy, run }: { data: BotTrainingOverview; merchantId: number; busy: boolean; run: Run }) {
  const [size, setSize] = useState('40');
  const [drafts, setDrafts] = useState(false);
  const [openRun, setOpenRun] = useState<number | null>(null);
  const consent = data.settings.training_consent;
  return (
    <Section title="5 · Evaluation" hint="A held-out set of real (anonymized) questions the analysis never learned from. The bot answers offline — nothing is sent — and you rate each answer.">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <input type="number" min={5} max={100} value={size} onChange={(e) => setSize(e.target.value)} className="w-20 rounded-md border border-gray-300 px-2 py-1.5" />
        <button type="button" className={btn} disabled={!consent || busy} onClick={() => run(() => adminBotTrainingApi.createEvalSet(merchantId, Number(size) || 40))}>Create test set</button>
        <label className="ml-2 flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={drafts} onChange={(e) => setDrafts(e.target.checked)} /> Include draft entries in the run</label>
      </div>
      <div className="space-y-2">
        {data.eval_sets.map((s) => (
          <div key={s.id} className="rounded-lg border border-gray-200 p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <b>{s.name} <span className="font-normal text-gray-500">· {s.items} questions</span></b>
              <button type="button" className={small} disabled={!consent || busy} onClick={() => run(() => adminBotTrainingApi.runEval(merchantId, s.id, drafts))}>{busy ? 'Running…' : 'Run'}</button>
            </div>
            {s.runs.map((r) => (
              <div key={r.id} className="mt-1 flex flex-wrap items-center gap-2">
                <button type="button" className="text-blue-700 underline" onClick={() => setOpenRun(openRun === r.id ? null : r.id)}>
                  Run #{r.id}{r.include_drafts ? ' (with drafts)' : ''}
                </button>
                <Scores s={r.scores} />
              </div>
            ))}
          </div>
        ))}
      </div>
      {openRun && <EvalRun merchantId={merchantId} runId={openRun} />}
    </Section>
  );
}

function EvalRun({ merchantId, runId }: { merchantId: number; runId: number }) {
  const qc = useQueryClient();
  const key = ['bot-eval-run', merchantId, runId];
  const { data } = useQuery({ queryKey: key, queryFn: async () => (await adminBotTrainingApi.evalRun(merchantId, runId)).data.data as { scores: BotEvalScores; results: EvalResult[] } });
  const rate = useMutation({
    mutationFn: async ({ id, rating }: { id: number; rating: string }) => adminBotTrainingApi.rate(merchantId, id, rating),
    onSuccess: () => { qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ['bot-training', merchantId] }); },
  });
  if (!data) return <div className="h-20 animate-pulse rounded bg-gray-100" />;
  return (
    <div className="space-y-2">
      <Scores s={data.scores} />
      {data.results.map((r) => (
        <div key={r.id} className="grid gap-2 rounded-lg border border-gray-200 p-3 text-sm md:grid-cols-3">
          <p><span className="block text-xs text-gray-500">Customer</span>“{r.customer_text}”</p>
          <p><span className="block text-xs text-gray-500">What the business replied</span>{r.reference_reply ? `“${r.reference_reply}”` : '—'}</p>
          <div>
            <span className="block text-xs text-gray-500">Bot (not sent){r.handover ? ' · hands over' : ''}</span>
            {r.error ? <p className="text-red-600">{r.error}</p> : <p className="text-blue-800">{r.bot_reply ? `“${r.bot_reply}”` : '—'}</p>}
            <div className="mt-1 flex flex-wrap gap-1">
              {[['good', 'Good'], ['needs_fix', 'Needs fix'], ['should_handover', 'Should hand over']].map(([v, l]) => (
                <button key={v} type="button" disabled={rate.isPending} onClick={() => rate.mutate({ id: r.id, rating: v })}
                  className={`${small} ${r.rating === v ? 'border-blue-600 bg-blue-50 text-blue-700' : ''}`}>{l}</button>
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Shadow mode ──────────────────────────────────────────────────────────────────────

type ShadowDraft = { id: number; customer_text: string; draft: string | null; handover: boolean; admin_text: string | null; similarity: number | null; rating: string | null; error: string | null; created_at: string };

function Shadow({ merchantId, on }: { merchantId: number; on: boolean }) {
  const qc = useQueryClient();
  const key = ['bot-shadow', merchantId];
  const { data } = useQuery({ queryKey: key, queryFn: async () => (await adminBotTrainingApi.shadow(merchantId)).data.data as { report: BotTrainingOverview['shadow']; drafts: ShadowDraft[] } });
  const rate = useMutation({
    mutationFn: async ({ id, rating }: { id: number; rating: string }) => (await adminBotTrainingApi.rateShadow(merchantId, id, rating)).data.data,
    onSuccess: (d) => qc.setQueryData(key, d),
  });
  const r = data?.report;
  return (
    <Section title="6 · Shadow mode" hint={`The bot drafts a reply to each customer message and NEVER sends it; the admin's real reply appears next to it. Currently ${on ? 'ON' : 'OFF'} (switch in the Data tab).`}>
      {r && (
        <p className="text-sm text-gray-700">{r.drafts} drafts · {r.with_admin_reply} with an admin reply · similar to the admin {pct(r.similar_share)} (avg overlap {r.avg_similarity ?? '—'}) ·
          wanted a human {pct(r.handover_share)} · rated as good {pct(r.as_good_share)} of {r.rated} · {usd(r.cost_usd)}{r.errors ? ` · ${r.errors} errors` : ''}</p>
      )}
      <div className="max-h-[32rem] space-y-2 overflow-auto">
        {(data?.drafts ?? []).map((d) => (
          <div key={d.id} className="grid gap-2 rounded-lg border border-gray-200 p-3 text-sm md:grid-cols-3">
            <p><span className="block text-xs text-gray-500">Customer · {new Date(d.created_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}</span>“{d.customer_text}”</p>
            <div>
              <span className="block text-xs text-gray-500">Bot draft (not sent){d.handover ? ' · hands over' : ''}</span>
              {d.error ? <p className="text-red-600">{d.error}</p> : <p className="text-blue-800">{d.draft ? `“${d.draft}”` : '—'}</p>}
            </div>
            <div>
              <span className="block text-xs text-gray-500">Admin replied{d.similarity != null ? ` · overlap ${d.similarity}` : ''}</span>
              <p>{d.admin_text ? `“${d.admin_text}”` : <span className="text-gray-400">no reply yet</span>}</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {[['better', 'Bot better'], ['as_good', 'As good'], ['worse', 'Bot worse']].map(([v, l]) => (
                  <button key={v} type="button" disabled={rate.isPending} onClick={() => rate.mutate({ id: d.id, rating: v })}
                    className={`${small} ${d.rating === v ? 'border-blue-600 bg-blue-50 text-blue-700' : ''}`}>{l}</button>
                ))}
              </div>
            </div>
          </div>
        ))}
        {data && data.drafts.length === 0 && <p className="text-sm text-gray-500">No drafts yet.</p>}
      </div>
    </Section>
  );
}
