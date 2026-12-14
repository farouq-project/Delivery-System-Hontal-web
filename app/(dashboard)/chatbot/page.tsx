'use client';

import { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Check, Clock, MessageSquarePlus, Pencil, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { chatbotApi } from '@/lib/api';
import { getErrorMessage } from '@/lib/utils';
import type { ChatbotOverview, ChatbotPending, ChatbotQuestion, ChatbotReview, ChatbotText } from '@/types';

const KEY = ['chatbot'];

/** "Menunggu persetujuan" / "Ditolak" / "Aktif" */
function StateBadge({ live, pending, review }: { live: boolean; pending: ChatbotPending | null; review: ChatbotReview | null }) {
  if (pending) {
    const what = { delete: 'hapus', reset: 'kembali ke teks awal', enable: 'nyalakan', disable: 'matikan' }[pending.action as string] ?? (live ? 'perubahan' : 'baru');
    return <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800"><Clock className="h-3 w-3" /> Menunggu persetujuan ({what})</span>;
  }
  if (review?.decision === 'rejected' && review.proposal) {
    return <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700"><X className="h-3 w-3" /> Belum disetujui</span>;
  }
  return live ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800"><Check className="h-3 w-3" /> Aktif</span> : null;
}

function Rejected({ review, onFix }: { review: ChatbotReview | null; onFix?: () => void }) {
  if (review?.decision !== 'rejected' || !review.proposal) return null;
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm">
      <p className="font-medium text-red-800">Catatan Hontal: {review.note}</p>
      {review.proposal.reply && <p className="mt-1 whitespace-pre-wrap text-red-700/80">Usulan Anda: {review.proposal.reply}</p>}
      {onFix && <button type="button" onClick={onFix} className="mt-2 text-xs font-medium text-red-800 underline">Perbaiki dan kirim lagi</button>}
    </div>
  );
}

function errorsOf(e: unknown): string {
  const data = (e as { response?: { data?: { errors?: Record<string, string[] | string> } } })?.response?.data;
  const list = data?.errors ? Object.values(data.errors).flat() : [];
  return list.length ? list.join(' ') : (getErrorMessage(e) ?? 'Gagal menyimpan.');
}

// ───────────────────────── Custom questions ─────────────────────────

type QuestionForm = { id: number | null; title: string; phrases: string; reply: string };
const EMPTY: QuestionForm = { id: null, title: '', phrases: '', reply: '' };

function QuestionEditor({ initial, onDone }: { initial: QuestionForm; onDone: (data?: ChatbotOverview) => void }) {
  const [form, setForm] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: async () => {
      const data = { title: form.title, phrases: form.phrases.split('\n').map((p) => p.trim()).filter(Boolean), reply: form.reply };
      return (await (form.id ? chatbotApi.updateQuestion(form.id, data) : chatbotApi.addQuestion(data))).data.data as ChatbotOverview;
    },
    onSuccess: (data) => { setError(null); onDone(data); },
    onError: (e) => setError(errorsOf(e)),
  });
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50/40 p-4">
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-gray-800">Nama pertanyaan</span>
        <input className="rounded-md border border-gray-300 bg-white px-3 py-2" maxLength={80} placeholder="Misalnya: Jam buka"
          value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-gray-800">Contoh kalimat pelanggan (satu per baris)</span>
        <textarea rows={4} className="rounded-md border border-gray-300 bg-white px-3 py-2" placeholder={'jam buka\nbuka jam berapa\ntutup jam berapa'}
          value={form.phrases} onChange={(e) => setForm({ ...form, phrases: e.target.value })} />
        <span className="text-xs text-gray-500">
          Tulis kata-kata khas pertanyaannya. Chatbot menjawab bila semua kata di salah satu contoh ada di pesan pelanggan (salah ketik
          kecil dimaafkan) dan pesannya memang sebagian besar pertanyaan itu. Pesan yang berisi pesanan (nama barang dan jumlah) tetap dibaca
          sebagai pesanan.
        </span>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-gray-800">Balasan chatbot</span>
        <textarea rows={3} maxLength={500} className="rounded-md border border-gray-300 bg-white px-3 py-2" placeholder="Kami buka setiap hari pukul 07.00–17.00 kak 😊"
          value={form.reply} onChange={(e) => setForm({ ...form, reply: e.target.value })} />
        <span className="text-xs text-gray-500">Tulis “kak”: otomatis menjadi “Bu”/“Pak” bila pelanggan meminta. {'{toko}'} menjadi nama toko Anda.</span>
      </label>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={save.isPending} onClick={() => save.mutate()}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
          {save.isPending ? 'Mengirim…' : 'Kirim ke Hontal untuk disetujui'}
        </button>
        <button type="button" onClick={() => onDone()} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm">Batal</button>
      </div>
    </div>
  );
}

function QuestionCard({ q, onChanged, onEdit }: { q: ChatbotQuestion; onChanged: (d: ChatbotOverview) => void; onEdit: (f: QuestionForm) => void }) {
  const [error, setError] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: async () => (await chatbotApi.deleteQuestion(q.id)).data.data as ChatbotOverview,
    onSuccess: onChanged, onError: (e) => setError(errorsOf(e)),
  });
  const cancel = useMutation({
    mutationFn: async () => (await chatbotApi.cancel(q.id)).data.data as ChatbotOverview,
    onSuccess: onChanged, onError: (e) => setError(errorsOf(e)),
  });
  const p = q.pending;
  const live = q.is_live;
  const shown = live ? { title: q.title, phrases: q.phrases, reply: q.reply } : { title: p?.title ?? q.review?.proposal?.title, phrases: p?.phrases ?? q.review?.proposal?.phrases ?? [], reply: p?.reply ?? q.review?.proposal?.reply };
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-gray-900">{shown.title}</p>
        <StateBadge live={live} pending={p} review={q.review} />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {(shown.phrases ?? []).map((ph) => <span key={ph} className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-700">“{ph}”</span>)}
      </div>
      <p className="whitespace-pre-wrap rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-800">{shown.reply}</p>
      {live && p?.action === 'save' && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-medium">Usulan perubahan (menunggu Hontal):</p>
          <p className="mt-1 text-xs">{(p.phrases ?? []).map((ph) => `“${ph}”`).join(' · ')}</p>
          <p className="mt-1 whitespace-pre-wrap">{p.reply}</p>
        </div>
      )}
      <Rejected review={q.review} onFix={() => onEdit({ id: q.id, title: q.review?.proposal?.title ?? q.title ?? '', phrases: (q.review?.proposal?.phrases ?? q.phrases).join('\n'), reply: q.review?.proposal?.reply ?? q.reply ?? '' })} />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex flex-wrap gap-3 text-xs">
        {p ? (
          <button type="button" onClick={() => cancel.mutate()} className="inline-flex items-center gap-1 text-gray-600 hover:text-gray-900"><RotateCcw className="h-3.5 w-3.5" /> Batalkan permintaan</button>
        ) : (
          <>
            <button type="button" onClick={() => onEdit({ id: q.id, title: q.title ?? '', phrases: q.phrases.join('\n'), reply: q.reply ?? '' })}
              className="inline-flex items-center gap-1 text-blue-700 hover:underline"><Pencil className="h-3.5 w-3.5" /> Ubah</button>
            <button type="button" onClick={() => { if (window.confirm(live ? 'Hapus pertanyaan ini? Chatbot tetap menjawabnya sampai Hontal menyetujui.' : 'Hapus pertanyaan ini?')) remove.mutate(); }}
              className="inline-flex items-center gap-1 text-red-600 hover:underline"><Trash2 className="h-3.5 w-3.5" /> Hapus</button>
          </>
        )}
      </div>
    </div>
  );
}

function TryBox() {
  const [text, setText] = useState('');
  const test = useMutation({ mutationFn: async () => (await chatbotApi.test(text)).data.data as { now: { title: string; reply: string } | null; after_approval: { title: string; reply: string } | null } });
  const r = test.data;
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <p className="text-sm font-medium text-gray-800">Coba kalimat pelanggan</p>
      <div className="mt-2 flex gap-2">
        <input className="flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm" placeholder="Misalnya: kak tokonya buka sampai jam berapa?"
          value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && text.trim()) test.mutate(); }} />
        <button type="button" disabled={!text.trim() || test.isPending} onClick={() => test.mutate()}
          className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:opacity-50"><Search className="h-4 w-4" /> Coba</button>
      </div>
      {r && (
        <div className="mt-3 flex flex-col gap-1 text-sm">
          <p><span className="text-gray-500">Sekarang:</span> {r.now ? <>dijawab “{r.now.title}”</> : 'tidak dikenali (pesan menunggu admin, tanpa balasan)'}</p>
          {(r.after_approval?.title !== r.now?.title) && (
            <p><span className="text-gray-500">Setelah disetujui Hontal:</span> {r.after_approval ? <>dijawab “{r.after_approval.title}”</> : 'tidak dikenali'}</p>
          )}
        </div>
      )}
    </div>
  );
}

// ───────────────────────── Standard texts ─────────────────────────

function TextCard({ t, onChanged }: { t: ChatbotText; onChanged: (d: ChatbotOverview) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const save = useMutation({
    mutationFn: async (text: string | null) => (await chatbotApi.saveText(t.key, text)).data.data as ChatbotOverview,
    onSuccess: (d) => { setEditing(false); setError(null); onChanged(d); },
    onError: (e) => setError(errorsOf(e)),
  });
  const cancel = useMutation({
    mutationFn: async () => (await chatbotApi.cancel(t.id as number)).data.data as ChatbotOverview,
    onSuccess: onChanged, onError: (e) => setError(errorsOf(e)),
  });
  const insert = (name: string) => {
    const el = area.current;
    const token = `{${name}}`;
    if (!el) { setValue(value + token); return; }
    const [a, b] = [el.selectionStart, el.selectionEnd];
    setValue(value.slice(0, a) + token + value.slice(b));
    requestAnimationFrame(() => { el.focus(); el.selectionStart = el.selectionEnd = a + token.length; });
  };
  const start = (text: string) => { setValue(text); setEditing(true); setError(null); };
  const toggle = useMutation({
    mutationFn: async (on: boolean) => (await chatbotApi.switchText(t.key, on)).data.data as ChatbotOverview,
    onSuccess: (d) => { setError(null); onChanged(d); }, onError: (e) => setError(errorsOf(e)),
  });
  const switching = t.pending?.action === 'enable' || t.pending?.action === 'disable';

  return (
    <div className={`flex flex-col gap-2 rounded-xl border p-4 ${t.enabled ? 'border-gray-200 bg-white' : 'border-dashed border-gray-300 bg-gray-50'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-medium text-gray-900">{t.label}</p>
          <p className="text-xs text-gray-500">{t.hint}</p>
        </div>
        <div className="flex items-center gap-2">
          {!t.enabled && <span className="rounded-full bg-gray-200 px-2 py-0.5 text-xs text-gray-700">Tidak dipakai</span>}
          {t.customised && !t.pending && <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-700">Teks Anda</span>}
          <StateBadge live={false} pending={t.pending} review={t.review} />
        </div>
      </div>
      {t.optional && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4" checked={switching ? t.pending?.action === 'enable' : t.enabled}
            disabled={toggle.isPending || (!!t.pending && !switching)}
            onChange={(e) => toggle.mutate(e.target.checked)} />
          <span>
            <span className="font-medium text-gray-800">Dipakai chatbot</span>
            <span className="block text-xs text-gray-500">
              {t.enabled ? `Bila dimatikan: ${t.off}` : `Sekarang mati: ${t.off}`} Menyalakan atau mematikan juga menunggu persetujuan Hontal.
            </span>
          </span>
        </label>
      )}
      {!editing && <p className="whitespace-pre-wrap rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-800">{t.current}</p>}
      {!editing && t.pending && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-medium">Usulan (menunggu Hontal):</p>
          <p className="mt-1 whitespace-pre-wrap">{t.pending.action === 'reset' ? t.default : t.pending.reply}</p>
        </div>
      )}
      {!editing && <Rejected review={t.review} onFix={() => start(t.review?.proposal?.reply ?? t.current)} />}
      {editing && (
        <div className="flex flex-col gap-2">
          <textarea ref={area} rows={Math.min(8, Math.max(3, value.split('\n').length + 1))} maxLength={1000}
            className="rounded-md border border-gray-300 px-3 py-2 text-sm" value={value} onChange={(e) => setValue(e.target.value)} />
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-gray-500">Sisipkan:</span>
            {Object.entries(t.vars).map(([name, meaning]) => (
              <button key={name} type="button" title={meaning} onClick={() => insert(name)}
                className={`rounded-full border px-2 py-0.5 ${t.required.includes(name) ? 'border-blue-300 bg-blue-50 text-blue-800' : 'border-gray-300 text-gray-700'}`}>
                {`{${name}}`}
              </button>
            ))}
            {t.required.length > 0 && <span className="text-gray-500">(biru: wajib ada)</span>}
          </div>
          <p className="text-xs text-gray-500">Tulis “kak”: otomatis menjadi “Bu”/“Pak” bila pelanggan meminta.</p>
        </div>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex flex-wrap gap-3 text-xs">
        {editing ? (
          <>
            <button type="button" disabled={save.isPending} onClick={() => save.mutate(value)}
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">Kirim ke Hontal untuk disetujui</button>
            <button type="button" onClick={() => setEditing(false)} className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm">Batal</button>
          </>
        ) : t.pending ? (
          <button type="button" onClick={() => cancel.mutate()} className="inline-flex items-center gap-1 text-gray-600 hover:text-gray-900"><RotateCcw className="h-3.5 w-3.5" /> Batalkan permintaan</button>
        ) : (
          <>
            <button type="button" onClick={() => start(t.current)} className="inline-flex items-center gap-1 text-blue-700 hover:underline"><Pencil className="h-3.5 w-3.5" /> Ubah</button>
            {t.customised && (
              <button type="button" onClick={() => { if (window.confirm('Kembalikan ke teks awal? Perubahan ini juga perlu disetujui Hontal.')) save.mutate(null); }}
                className="inline-flex items-center gap-1 text-gray-600 hover:underline"><RotateCcw className="h-3.5 w-3.5" /> Kembalikan ke teks awal</button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ───────────────────────── Page ─────────────────────────

export default function ChatbotPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'questions' | 'texts'>('questions');
  const [editing, setEditing] = useState<QuestionForm | null>(null);
  const { data, isLoading, error } = useQuery({ queryKey: KEY, queryFn: async () => (await chatbotApi.overview()).data.data as ChatbotOverview });
  const changed = (d?: ChatbotOverview) => { if (d) qc.setQueryData(KEY, d); setEditing(null); };
  const groups = useMemo(() => {
    const out: Record<string, ChatbotText[]> = {};
    for (const t of data?.texts ?? []) (out[t.group] ??= []).push(t);
    return Object.entries(out);
  }, [data]);

  if (isLoading) return <div className="p-6"><div className="h-40 animate-pulse rounded-xl bg-gray-100" /></div>;
  if (error || !data) {
    return (
      <div className="max-w-3xl p-6">
        <h1 className="text-2xl font-bold text-gray-900">Balasan Chatbot</h1>
        <p className="mt-3 rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-600">{getErrorMessage(error) ?? 'Halaman ini belum dibuka untuk toko Anda. Hubungi Hontal untuk mengubah teks chatbot.'}</p>
      </div>
    );
  }

  return (
    <div className="flex max-w-4xl flex-col gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900"><Bot className="h-6 w-6 text-blue-600" /> Balasan Chatbot</h1>
          <p className="text-sm text-gray-500">Ubah kata-kata chatbot dan tambahkan pertanyaan toko Anda sendiri. Setiap perubahan dikirim ke Hontal dan baru dipakai chatbot setelah disetujui.</p>
        </div>
        {data.pending > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-800"><Clock className="h-4 w-4" /> {data.pending} menunggu persetujuan</span>}
      </div>

      <div className="flex gap-1 rounded-lg bg-gray-100 p-1 text-sm">
        {([['questions', `Pertanyaan khusus (${data.questions.length})`], ['texts', 'Teks standar chatbot']] as const).map(([k, label]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={`flex-1 rounded-md px-3 py-1.5 ${tab === k ? 'bg-white font-medium shadow-sm' : 'text-gray-600'}`}>{label}</button>
        ))}
      </div>

      {tab === 'questions' ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-gray-600">
            Pertanyaan yang sering ditanyakan pelanggan dan tidak ada di daftar produk, misalnya jam buka, COD, ongkir, atau area antar.
            Pesan yang tidak dikenali chatbot tidak dibalas: pesan menunggu admin dan admin diingatkan setelah 5 dan 30 menit.
          </p>
          <TryBox />
          {editing ? (
            <QuestionEditor key={editing.id ?? 'new'} initial={editing} onDone={changed} />
          ) : data.questions.length < data.max_questions && (
            <button type="button" onClick={() => setEditing(EMPTY)}
              className="inline-flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-300 bg-white px-4 py-3 text-sm font-medium text-gray-700 hover:border-blue-400 hover:text-blue-700">
              <MessageSquarePlus className="h-4 w-4" /> Tambah pertanyaan
            </button>
          )}
          {!data.questions.length && !editing && <p className="text-sm text-gray-500">Belum ada pertanyaan khusus.</p>}
          {data.questions.map((q) => <QuestionCard key={`${q.id}-${q.pending?.action ?? ''}-${q.review?.decision ?? ''}`} q={q} onChanged={changed} onEdit={setEditing} />)}
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <p className="text-sm text-gray-600">
            Kata-kata yang dipakai chatbot di setiap langkah pesanan. Teks dalam kurung kurawal, misalnya {'{produk}'} atau {'{alamat}'}, diisi otomatis oleh chatbot.
            Daftar produk, ringkasan pesanan, dan rincian harga tetap dengan susunan yang sama.
          </p>
          {groups.map(([group, texts]) => (
            <section key={group} className="flex flex-col gap-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">{group}</h2>
              {texts.map((t) => <TextCard key={`${t.key}-${t.pending?.action ?? ''}-${t.review?.decision ?? ''}-${t.current}`} t={t} onChanged={changed} />)}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
