'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '@/store/auth';
import { featuresApi } from '@/lib/api';
import { ProfileTab } from '@/components/settings/profile-tab';
import { OperationalTab } from '@/components/settings/operational-tab';
import { InvoiceTab } from '@/components/settings/invoice-tab';
import { PaymentMethodsTab } from '@/components/settings/payment-methods-tab';
import { CashiersTab } from '@/components/settings/cashiers-tab';
import { ClustersTab } from '@/components/settings/clusters-tab';
import { TrackingTab } from '@/components/settings/tracking-tab';
import { NotificationsTab } from '@/components/settings/notifications-tab';
import { BranchesTab } from '@/components/settings/branches-tab';
import { WhatsAppTab } from '@/components/settings/whatsapp-tab';
import { ChatDataTab } from '@/components/settings/chat-data-tab';

const OWNER_ROLES = ['merchant_owner', 'developer', 'super_admin'];

const TABS = [
  { id: 'profile',       label: 'Business Profile' },
  { id: 'operational',   label: 'Operational' },
  { id: 'invoice',       label: 'Invoice' },
  { id: 'payments',      label: 'Payment Methods' },
  { id: 'cashiers',      label: 'Cashiers' },
  { id: 'clusters',      label: 'Clusters' },
  { id: 'tracking',      label: 'Tracking' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'whatsapp',      label: 'WhatsApp' },
  { id: 'branches',      label: 'Branches' },
  // The business owner only (the API allows merchant_owner)
  { id: 'chat-data',     label: 'Chat data', ownerOnly: true },
];

export default function SettingsPageWrapper() {
  return <Suspense><SettingsPage /></Suspense>;
}

function SettingsPage() {
  const user = useAuthStore((s) => s.user);
  // The open tab lives in the URL (?tab=whatsapp): it survives a refresh and the back button returns to the previous tab.
  // history.pushState (kept in sync with useSearchParams by Next) rather than router.push, which does nothing when the
  // page was opened with ?tab= already in the URL.
  const requested = useSearchParams().get('tab');
  const isMerchantOwner = user?.role === 'merchant_owner';
  const tabs = TABS.filter((t) => !t.ownerOnly || isMerchantOwner);
  const activeTab = tabs.some((t) => t.id === requested) ? (requested as string) : 'profile';
  const setActiveTab = (id: string) => {
    if (id !== activeTab) window.history.pushState(null, '', `?tab=${id}`);
  };

  const { data: featuresRes, isLoading: featuresLoading } = useQuery({
    queryKey: ['features'],
    queryFn: featuresApi.list,
    staleTime: 5 * 60 * 1000,
  });

  const isOwner = OWNER_ROLES.includes(user?.role ?? '');

  if (!isOwner) {
    return (
      <div className="p-6">
        <p className="text-gray-500 text-sm">You do not have permission to access Settings.</p>
      </div>
    );
  }

  if (featuresLoading) {
    return (
      <div className="p-6">
        <div className="h-8 w-48 bg-gray-100 rounded animate-pulse mb-4" />
        <div className="h-40 bg-gray-100 rounded animate-pulse" />
      </div>
    );
  }

  const platformEnabled = featuresRes?.data?.data?.merchant_platform ?? false;

  if (!platformEnabled) {
    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Settings</h1>
        <p className="text-gray-500 text-sm">Merchant Platform settings are not available for your account.</p>
      </div>
    );
  }

  const renderTab = () => {
    switch (activeTab) {
      case 'profile':       return <ProfileTab />;
      case 'operational':   return <OperationalTab />;
      case 'invoice':       return <InvoiceTab />;
      case 'payments':      return <PaymentMethodsTab />;
      case 'cashiers':      return <CashiersTab />;
      case 'clusters':      return <ClustersTab />;
      case 'tracking':      return <TrackingTab />;
      case 'notifications': return <NotificationsTab />;
      case 'whatsapp':      return <WhatsAppTab />;
      case 'branches':      return <BranchesTab />;
      case 'chat-data':     return <ChatDataTab />;
      default:              return null;
    }
  };

  return (
    <div className="p-4 md:p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
        <p className="text-gray-500 text-sm">Configure your merchant platform</p>
      </div>

      {/* Tab navigation — horizontal scroll on mobile */}
      <div className="border-b border-gray-200 mb-6">
        <nav className="flex gap-0 overflow-x-auto -mb-px" aria-label="Settings tabs">
          {tabs.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`shrink-0 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                activeTab === id
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab content */}
      <div className="max-w-3xl">
        {renderTab()}
      </div>
    </div>
  );
}
