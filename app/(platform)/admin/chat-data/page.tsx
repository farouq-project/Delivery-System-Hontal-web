'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { adminChatDataApi } from '@/lib/api';
import { AdminDataTab } from '@/components/chat-data/admin-data-tab';
import { BotTrainingTab } from '@/components/chat-data/bot-training-tab';

type MerchantRow = { id: number; name: string; whatsapp: boolean; messages: number; consent: boolean };

/** Hontal admin: each merchant's stored WhatsApp chats (import / export) and its bot training */
export default function AdminChatDataPage() {
  const { data: merchants } = useQuery({ queryKey: ['admin-chat-data-merchants'], queryFn: async () => (await adminChatDataApi.merchants()).data.data as MerchantRow[] });
  const [merchantId, setMerchantId] = useState<number | null>(null);
  const [tab, setTab] = useState<'data' | 'training'>('data');
  const list = (merchants ?? []).filter((m) => m.whatsapp || m.messages > 0).concat((merchants ?? []).filter((m) => !m.whatsapp && m.messages === 0));

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Chat data &amp; bot training</h1>
        <p className="text-sm text-gray-500">Per merchant, never across merchants. Training needs the owner&apos;s consent and works on anonymized text only.</p>
      </div>
      <label className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">Merchant</span>
        <select value={merchantId ?? ''} onChange={(e) => setMerchantId(e.target.value ? Number(e.target.value) : null)} className="min-w-[18rem] rounded-md border border-gray-300 px-3 py-2">
          <option value="">Choose…</option>
          {list.map((m) => (
            <option key={m.id} value={m.id}>{m.name} — {m.messages.toLocaleString('id-ID')} messages{m.whatsapp ? '' : ' · no WhatsApp'}{m.consent ? ' · consent' : ''}</option>
          ))}
        </select>
      </label>
      {merchantId && (
        <>
          <div className="border-b border-gray-200">
            <nav className="-mb-px flex gap-0" aria-label="Chat data tabs">
              {([['data', 'Data'], ['training', 'Bot training']] as const).map(([id, label]) => (
                <button key={id} type="button" onClick={() => setTab(id)}
                  className={`px-4 py-2.5 text-sm font-medium border-b-2 ${tab === id ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
                  {label}
                </button>
              ))}
            </nav>
          </div>
          <div className="max-w-5xl">
            {tab === 'data' ? <AdminDataTab key={merchantId} merchantId={merchantId} /> : <BotTrainingTab key={merchantId} merchantId={merchantId} />}
          </div>
        </>
      )}
    </div>
  );
}
