'use client';

import { useState } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { authApi } from '@/lib/api';
import { getErrorMessage } from '@/lib/utils';

/** The signed-in user's own password. Other devices are signed out after a change; this one stays signed in. */
export function ChangePasswordForm() {
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ error?: string | null; ok?: string | null }>({});

  const strongEnough = form.next.length >= 10 && /[A-Za-z]/.test(form.next) && /\d/.test(form.next);
  const matches = form.next !== '' && form.next === form.confirm;
  const canSave = form.current !== '' && strongEnough && matches && !busy;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNote({});
    try {
      const res = (await authApi.changePassword(form.current, form.next, form.confirm)).data as { other_sessions_signed_out?: number };
      setForm({ current: '', next: '', confirm: '' });
      const others = res.other_sessions_signed_out ?? 0;
      setNote({ ok: `Password changed.${others ? ` ${others} other device${others === 1 ? '' : 's'} signed out.` : ''}` });
    } catch (err) {
      const data = (err as { response?: { data?: { errors?: Record<string, string[]> } } })?.response?.data;
      const first = data?.errors ? Object.values(data.errors)[0]?.[0] : null;
      setNote({ error: first ?? getErrorMessage(err) ?? 'Could not change the password.' });
    }
    setBusy(false);
  };

  const field = (key: 'current' | 'next' | 'confirm', label: string, autoComplete: string) => (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-medium text-gray-700">{label}</span>
      <input type={show ? 'text' : 'password'} autoComplete={autoComplete} value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })} className="rounded-md border border-gray-300 px-3 py-2" />
    </label>
  );

  return (
    <form onSubmit={submit} className="flex max-w-md flex-col gap-4 rounded-xl border border-gray-200 bg-white p-5">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><KeyRound className="h-5 w-5" /> Change password</h2>
      {field('current', 'Current password', 'current-password')}
      {field('next', 'New password', 'new-password')}
      <ul className="-mt-2 space-y-0.5 text-xs">
        <li className={form.next.length >= 10 ? 'text-green-700' : 'text-gray-500'}>• At least 10 characters</li>
        <li className={/[A-Za-z]/.test(form.next) && /\d/.test(form.next) ? 'text-green-700' : 'text-gray-500'}>• Letters and numbers</li>
      </ul>
      {field('confirm', 'Repeat the new password', 'new-password')}
      {form.confirm !== '' && !matches && <p className="-mt-2 text-xs text-red-600">The two new passwords are not the same.</p>}
      <label className="flex items-center gap-2 text-xs text-gray-600">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
        {show ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />} Show passwords
      </label>
      <p className="text-xs text-gray-500">After the change, every other device signed in with this account is signed out. This one stays signed in.</p>
      {note.error && <p className="text-sm text-red-600">{note.error}</p>}
      {note.ok && <p className="text-sm text-green-700">{note.ok}</p>}
      <button type="submit" disabled={!canSave} className="self-start rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40">
        {busy ? 'Saving…' : 'Change password'}
      </button>
    </form>
  );
}
