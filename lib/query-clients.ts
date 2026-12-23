import { QueryClient, type QueryClientConfig } from '@tanstack/react-query';

/** Every data cache the app made; emptied whenever someone logs in or out */
const clients = new Set<QueryClient>();

/** A query cache for one area of the app (dashboard, platform, driver …) */
export function makeQueryClient(config?: QueryClientConfig): QueryClient {
  const client = new QueryClient(config);
  clients.add(client);
  return client;
}

/**
 * Forgets every cached answer, so the next account never sees the previous account's data
 * (logging out and into another merchant in the same tab).
 */
export function clearQueryClients(): void {
  clients.forEach((client) => client.clear());
}
