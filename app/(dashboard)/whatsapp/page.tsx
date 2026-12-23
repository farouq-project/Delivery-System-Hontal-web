'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { MessageCircle } from 'lucide-react';
import { useAuthStore } from '@/store/auth';
import { WhatsAppTab, type WhatsAppSection } from '@/components/settings/whatsapp-tab';
import { ChatDataTab } from '@/components/settings/chat-data-tab';
import { OutreachTab } from '@/components/whatsapp/outreach-tab';

const OWNER_ROLES = ['merchant_owner', 'developer', 'super_admin'];

/** Everything WhatsApp, one tab per part (was Settings → WhatsApp and Settings → Chat data) */
const TABS: { id: Exclude<WhatsAppSection, 'all'> | 'chat-data' | 'outreach'; label: string; ownerOnly?: boolean }[] = [
  { id: 'connection',    label: 'Connection' },
  { id: 'notifications', label: 'Notifications & templates' },
  { id: 'alerts',        label: 'Admin alerts' },
  { id: 'chat-orders',   label: 'Chat orders' },
  { id: 'outreach',      label: 'Follow-up & promo' },
  // The business owner only (the API allows merchant_owner)
  { id: 'chat-data',     label: 'Chat data', ownerOnly: true },
];

export default function WhatsAppPageWrapper() {
  return <Suspense><WhatsAppPage /></Suspense>;
}

function WhatsAppPage() {
  const user = useAuthStore((s) => s.user);
  const requested = useSearchParams().get('tab');
  const tabs = TABS.filter((t) => !t.ownerOnly || user?.role === 'merchant_owner');
  const active = tabs.find((t) => t.id === requested)?.id ?? 'connection';
  // The tab lives in the URL: it survives a refresh and the back button returns to the previous tab
  const open = (id: string) => {
    if (id !== active) window.history.pushState(null, '', `?tab=${id}`);
  };

  if (!OWNER_ROLES.includes(user?.role ?? '')) {
    return <div className="p-6"><p className="text-sm text-gray-500">You do not have permission to access the WhatsApp settings.</p></div>;
  }

  return (
    <div className="p-4 md:p-6">
      <div className="mb-6">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900"><MessageCircle className="h-6 w-6" /> WhatsApp</h1>
        <p className="text-sm text-gray-500">Your WhatsApp number, customer notifications, admin alerts, chat orders and chat data</p>
      </div>

      <div className="mb-6 border-b border-gray-200">
        <nav className="-mb-px flex gap-0 overflow-x-auto" aria-label="WhatsApp tabs">
          {tabs.map(({ id, label }) => (
            <button key={id} type="button" onClick={() => open(id)}
              className={`shrink-0 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                active === id ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700'
              }`}>
              {label}
            </button>
          ))}
        </nav>
      </div>

      <div className="max-w-3xl">
        {active === 'chat-data' ? <ChatDataTab /> : active === 'outreach' ? <OutreachTab /> : <WhatsAppTab section={active} />}
      </div>
    </div>
  );
}
