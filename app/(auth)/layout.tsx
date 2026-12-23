import { QueryClientProvider } from '@tanstack/react-query';
import { makeQueryClient } from '@/lib/query-clients';

const queryClient = makeQueryClient();

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return children;
}
