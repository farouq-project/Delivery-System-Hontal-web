'use client';

import { useEffect, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { whatsappApi } from '@/lib/api';
import { launchEmbeddedSignup, loadFacebookSdk } from '@/lib/embedded-signup';
import { getErrorMessage } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { useLocaleStore } from '@/store/locale';

export interface SignupButtonConfig {
  ready: boolean;
  app_id: string | null;
  config_id: string | null;
  version: 'v4' | 'v5';
  graph_version: string;
  prefill?: { name?: string; email?: string; website?: string; country?: string; timezone?: string };
}

interface Received {
  display_phone_number: string | null;
  verified_name: string | null;
  is_on_biz_app: boolean | null;
}

/**
 * "Hubungkan WhatsApp": Meta's Embedded Signup popup. On success the account goes to Hontal,
 * where an admin attaches it to the merchant.
 */
export function WhatsAppSignupButton({ config, label = 'Hubungkan WhatsApp', onDone }: {
  config: SignupButtonConfig;
  label?: string;
  onDone?: (received: Received) => void;
}) {
  const [sdkReady, setSdkReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ error?: string; ok?: string }>({});
  const usable = config.ready && !!config.app_id && !!config.config_id;
  const en = useLocaleStore((s) => s.locale) === 'en';

  useEffect(() => {
    if (!usable) return;
    let alive = true;
    loadFacebookSdk(config.app_id!, config.graph_version)
      .then(() => { if (alive) setSdkReady(true); })
      .catch((e) => { if (alive) setNote({ error: e instanceof Error ? e.message : 'Could not load Facebook.' }); });
    return () => { alive = false; };
  }, [usable, config.app_id, config.graph_version]);

  const start = () => {
    setNote({});
    setBusy(true);
    // FB.login must run straight from the click (popup blockers)
    launchEmbeddedSignup({ appId: config.app_id!, configId: config.config_id!, version: config.version, graphVersion: config.graph_version, prefill: config.prefill })
      .then(async (result) => {
        const res = await whatsappApi.completeSignup(result);
        const received = res.data.data as Received;
        const number = received.display_phone_number ?? received.verified_name ?? (en ? 'WhatsApp account' : 'akun WhatsApp');
        setNote({ ok: en ? `Received: ${number}. Hontal will finish the connection.` : `Diterima: ${number}. Hontal akan menyelesaikan koneksinya.` });
        onDone?.(received);
      })
      .catch((e) => {
        setNote({ error: getErrorMessage(e) ?? (e instanceof Error ? e.message : 'The signup did not finish.') });
      })
      .finally(() => setBusy(false));
  };

  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button type="button" onClick={start} disabled={!usable || !sdkReady || busy} className="bg-[#25D366] text-white hover:bg-[#1eb457]">
          <MessageCircle className="h-4 w-4" /> {busy ? (en ? 'Waiting for Meta…' : 'Menunggu Meta…') : label}
        </Button>
      </div>
      {!usable && <p className="text-xs text-gray-500">{en ? 'Not set up by Hontal yet.' : 'Belum disiapkan oleh Hontal.'}</p>}
      {note.error && <p className="text-xs text-red-600">{note.error}</p>}
      {note.ok && <p className="text-xs text-green-700">{note.ok}</p>}
    </div>
  );
}
