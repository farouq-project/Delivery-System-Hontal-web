'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { QueryClientProvider } from '@tanstack/react-query';
import { makeQueryClient } from '@/lib/query-clients';
import { useAuthStore } from '@/store/auth';

const queryClient = makeQueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } });

/** The printable invoice, outside the dashboard chrome: signed-in users only (the owner, or Hontal's admin). */
export default function InvoiceLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { isAuthenticated } = useAuthStore();

  useEffect(() => {
    if (!isAuthenticated()) router.replace('/login');
  }, [isAuthenticated, router]);

  if (!isAuthenticated()) return null;

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
