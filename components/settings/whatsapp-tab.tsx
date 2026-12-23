'use client';

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Pencil, RefreshCw, Trash2, Plus } from 'lucide-react';
import { pushApi, whatsappApi } from '@/lib/api';
import { disablePush, enablePush, pushState, type PushState } from '@/lib/push';
import { formatInZone, getErrorMessage, zoneLabel } from '@/lib/utils';
import type { WaAttentionRow, WaEvent, WaOverview, WaSettings, WaTemplateCopyResult, WaTemplateRow } from '@/types';
import { WhatsAppSignupButton } from '@/components/settings/whatsapp-signup-button';
import { MetaStatusPanel } from '@/components/whatsapp/meta-status';
import { useLocaleStore } from '@/store/locale';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const EVENT_LABELS: Record<WaEvent, string> = {
  assigned:     'Driver assigned',
  arriving:     'Arriving soon',
  delivered:    'Delivered',
  failed:       'Delivery problem — customer',
  failed_admin: 'Delivery problem — admin alert',
  inquiry_admin: 'Customer question — admin alert',
};

const STATUS_STYLE: Record<string, string> = {
  active: 'bg-green-100 text-green-700', error: 'bg-red-100 text-red-700',
  pending: 'bg-amber-100 text-amber-700', disconnected: 'bg-gray-100 text-gray-600',
};

const OVERVIEW_KEY = ['whatsapp', 'overview'];
const TEMPLATES_KEY = ['whatsapp', 'templates'];

function Toggle({ checked, onChange, label, sub, disabled }: {
  checked: boolean; onChange: (v: boolean) => void; label: string; sub?: string; disabled?: boolean;
}) {
  return (
    <label className={`flex items-start gap-3 ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <button
        type="button" role="switch" aria-checked={checked} disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative shrink-0 mt-0.5 w-10 h-5 rounded-full transition-colors ${checked ? 'bg-blue-600' : 'bg-gray-300'}`}
      >
        <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : 'translate-x-0'}`} />
      </button>
      <div>
        <p className="text-sm font-medium">{label}</p>
        {sub && <p className="text-xs text-gray-500">{sub}</p>}
      </div>
    </label>
  );
}

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <p className="text-xs font-medium text-gray-500 mb-1">{label}</p>
      <div className="flex items-center gap-2">
        <code className="flex-1 min-w-0 truncate rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-xs">{value}</code>
        <Button type="button" size="sm" variant="outline" onClick={() => {
          navigator.clipboard.writeText(value).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
        }}>
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        </Button>
      </div>
    </div>
  );
}

function Message({ error, ok }: { error?: string | null; ok?: string | null }) {
  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (ok) return <p className="text-sm text-green-600">{ok}</p>;
  return null;
}

/** The parts of the WhatsApp page (each is a tab there) */
export type WhatsAppSection = 'connection' | 'notifications' | 'alerts' | 'chat-orders' | 'all';

export function WhatsAppTab({ section = 'all' }: { section?: WhatsAppSection }) {
  const { data, isLoading } = useQuery({
    queryKey: OVERVIEW_KEY,
    queryFn: async () => (await whatsappApi.overview()).data.data as WaOverview,
  });

  if (isLoading || !data) return <div className="h-40 bg-gray-100 rounded animate-pulse" />;
  const show = (s: WhatsAppSection) => section === 'all' || section === s;

  return (
    <div className="space-y-6">
      {show('connection') && <NumberCard overview={data} />}
      {show('notifications') && <NotificationsCard overview={data} />}
      {show('alerts') && <AlertChannelsCard overview={data} />}
      {show('alerts') && <UnansweredCard overview={data} />}
      {show('chat-orders') && <IntakeCard overview={data} />}
      {show('chat-orders') && <AutoReplyCard overview={data} />}
      {show('notifications') && <TemplatesCard overview={data} />}
      {show('connection') && <TestCard overview={data} />}
    </div>
  );
}

// ── Number ────────────────────────────────────────────────────────────────────

function NumberCard({ overview }: { overview: WaOverview }) {
  const qc = useQueryClient();
  const account = overview.account;
  const [editing, setEditing] = useState(!account);
  const [form, setForm] = useState({ phone_number_id: account?.phone_number_id ?? '', waba_id: account?.waba_id ?? '', access_token: '', app_secret: '' });
  const [note, setNote] = useState<{ error?: string | null; ok?: string | null }>({});

  const done = (ok: string) => (res: { data: { data: WaOverview } }) => {
    qc.setQueryData(OVERVIEW_KEY, res.data.data);
    setNote({ ok });
    setEditing(false);
  };
  const failed = (err: unknown) => {
    const data = (err as { response?: { data?: { data?: WaOverview } } })?.response?.data?.data;
    if (data) qc.setQueryData(OVERVIEW_KEY, data); // saved, but Meta rejected the credentials
    setNote({ error: getErrorMessage(err) ?? data?.account?.last_error ?? 'Could not connect.' });
  };

  const connect = useMutation({
    mutationFn: () => whatsappApi.connect({
      phone_number_id: form.phone_number_id.trim(), waba_id: form.waba_id.trim() || null,
      ...(form.access_token.trim() ? { access_token: form.access_token.trim() } : {}),
      ...(form.app_secret.trim() ? { app_secret: form.app_secret.trim() } : {}),
    }),
    onSuccess: done('Connected — WhatsApp accepted the number and token.'),
    onError: failed,
  });
  const refresh = useMutation({ mutationFn: whatsappApi.refresh, onSuccess: done('Connection is working.'), onError: failed });
  const disconnect = useMutation({ mutationFn: whatsappApi.disconnect, onSuccess: done('Disconnected. Nothing will be sent.'), onError: failed });
  const metaCheck = useMutation({ mutationFn: whatsappApi.metaCheck, onSuccess: done('Checked with Meta.'), onError: failed });

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">WhatsApp number</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {overview.signup && <SignupBlock overview={overview} />}
        <p className="text-xs text-gray-500">
          Manual connection: uses the official WhatsApp Business Platform (Cloud API). Find the phone number ID and WhatsApp Business Account ID in
          Meta for Developers → your app → WhatsApp → API Setup. Use a permanent (system user) access token.
        </p>

        {account && (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-md border border-gray-200 bg-gray-50 px-4 py-3 text-sm">
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[account.status] ?? 'bg-gray-100'}`}>{account.status}</span>
            <span className="font-medium">{account.display_phone_number ?? '—'}</span>
            <span className="text-gray-500">{account.verified_name ?? ''}</span>
            <span className="text-gray-400 text-xs">Phone number ID {account.phone_number_id}</span>
            {account.last_webhook_at && (
              <span className="text-gray-400 text-xs">Last webhook {formatInZone(account.last_webhook_at, overview.timezone)} {zoneLabel(overview.timezone)}</span>
            )}
            {account.is_on_biz_app != null && (
              <span className={`rounded-full px-2 py-0.5 text-xs ${account.is_on_biz_app ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-600'}`}>
                {account.is_on_biz_app ? 'Also in the WhatsApp Business app' : 'Cloud API only'}
              </span>
            )}
            {account.last_error && <p className="w-full text-xs text-red-600">{account.last_error}</p>}
          </div>
        )}
        {account && (account.status === 'active' || account.status === 'error') && (
          <MetaStatusPanel meta={account.meta} compact checking={metaCheck.isPending} onCheck={() => { setNote({}); metaCheck.mutate(); }} />
        )}
        {account && <SetupChecklist overview={overview} />}

        {editing ? (
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); setNote({}); connect.mutate(); }}>
            <div>
              <Label htmlFor="wa-pnid">Phone number ID *</Label>
              <Input id="wa-pnid" value={form.phone_number_id} inputMode="numeric" onChange={(e) => setForm({ ...form, phone_number_id: e.target.value })} required />
            </div>
            <div>
              <Label htmlFor="wa-waba">WhatsApp Business Account ID</Label>
              <Input id="wa-waba" value={form.waba_id} inputMode="numeric" onChange={(e) => setForm({ ...form, waba_id: e.target.value })} placeholder="Needed to sync templates" />
            </div>
            <div>
              <Label htmlFor="wa-token">Access token {account?.has_access_token ? '' : '*'}</Label>
              <Input id="wa-token" type="password" autoComplete="off" value={form.access_token} onChange={(e) => setForm({ ...form, access_token: e.target.value })}
                placeholder={account?.has_access_token ? 'Saved — leave empty to keep' : 'EAAG…'} required={!account?.has_access_token} />
            </div>
            <div>
              <Label htmlFor="wa-secret">App secret</Label>
              <Input id="wa-secret" type="password" autoComplete="off" value={form.app_secret} onChange={(e) => setForm({ ...form, app_secret: e.target.value })}
                placeholder={account?.has_app_secret ? 'Saved — leave empty to keep'
                  : overview.webhook.platform_secret_present ? 'Optional — the Hontal app secret is used' : 'Needed to verify incoming webhooks'} />
            </div>
            <div className="sm:col-span-2 flex flex-wrap gap-2">
              <Button type="submit" disabled={connect.isPending}>{connect.isPending ? 'Checking with WhatsApp…' : 'Save and check'}</Button>
              {account && <Button type="button" variant="outline" onClick={() => setEditing(false)}>Cancel</Button>}
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => { setNote({}); refresh.mutate(); }} disabled={refresh.isPending}>
              <RefreshCw className={`h-3.5 w-3.5 ${refresh.isPending ? 'animate-spin' : ''}`} /> Check connection
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>Change number or token</Button>
            {account?.status !== 'disconnected' && (
              <Button type="button" variant="ghost" size="sm" className="text-red-600" disabled={disconnect.isPending}
                onClick={() => { if (confirm('Disconnect this WhatsApp number? No messages will be sent until it is connected again.')) { setNote({}); disconnect.mutate(); } }}>
                Disconnect
              </Button>
            )}
          </div>
        )}
        <Message {...note} />

        {account?.connection_type === 'embedded_signup' && (
          <p className="border-t border-gray-100 pt-4 text-xs text-gray-500">
            Connected through Hontal’s Meta app (Hubungkan WhatsApp): Hontal receives the webhooks, nothing to set up in Meta.
          </p>
        )}
        {account && account.connection_type !== 'embedded_signup' && (
          <div className="space-y-3 border-t border-gray-100 pt-4">
            <p className="text-sm font-medium">Webhook (delivery status and replies)</p>
            <p className="text-xs text-gray-500">
              In Meta for Developers → WhatsApp → Configuration, set the callback URL and verify token below, then subscribe to the
              <code className="mx-1">messages</code> field{account.is_on_biz_app ? (
                <> and the <code className="mx-1">smb_message_echoes</code> field (replies you send from the WhatsApp Business app)</>
              ) : null}.
            </p>
            <CopyField label="Callback URL" value={overview.webhook.url} />
            {overview.webhook.verify_token && <CopyField label="Verify token" value={overview.webhook.verify_token} />}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ── Notifications ─────────────────────────────────────────────────────────────

function NotificationsCard({ overview }: { overview: WaOverview }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<WaSettings>(overview.settings);
  const [note, setNote] = useState<{ error?: string | null; ok?: string | null }>({});

  const save = useMutation({
    // Only this card's fields, so it never overwrites what the auto-reply card saved meanwhile
    mutationFn: () => whatsappApi.updateSettings({
      enabled: form.enabled, notify_assigned: form.notify_assigned, notify_arriving: form.notify_arriving,
      notify_delivered: form.notify_delivered, notify_failed: form.notify_failed, eta_minutes: form.eta_minutes,
      avg_speed_kmh: form.avg_speed_kmh, stop_minutes: form.stop_minutes, eta_fallback_minutes: form.eta_fallback_minutes,
      failure_messages: form.failure_messages,
    }),
    onSuccess: (res) => { qc.setQueryData(OVERVIEW_KEY, res.data.data); setForm(res.data.data.settings); setNote({ ok: 'Saved.' }); },
    onError: (err) => setNote({ error: getErrorMessage(err) ?? 'Could not save.' }),
  });

  const set = (patch: Partial<WaSettings>) => setForm((f) => ({ ...f, ...patch }));
  const connected = overview.account?.status === 'active';
  const events: { key: keyof WaSettings; label: string; sub: string }[] = [
    { key: 'notify_assigned', label: EVENT_LABELS.assigned, sub: 'When a driver is assigned — with the estimated arrival time.' },
    { key: 'notify_arriving', label: EVENT_LABELS.arriving, sub: 'Once per order, when the driver is within the minutes below.' },
    { key: 'notify_delivered', label: EVENT_LABELS.delivered, sub: 'When the driver confirms delivery.' },
    { key: 'notify_failed', label: 'Delivery problem', sub: 'Customer gets the friendly wording below; admins get an alert with the driver’s details.' },
  ];

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Notifications</CardTitle>
      </CardHeader>
      <CardContent>
        <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); setNote({}); save.mutate(); }}>
          {!connected && <p className="text-xs text-amber-700">Connect a WhatsApp number first — nothing is sent until then.</p>}
          <Toggle checked={form.enabled} onChange={(v) => set({ enabled: v })} label="Send WhatsApp notifications"
            sub="Master switch. Off = nothing is sent, whatever is selected below." />
          <div className="space-y-3 pl-4 border-l-2 border-gray-100">
            {events.map((e) => (
              <Toggle key={e.key} checked={Boolean(form[e.key])} onChange={(v) => set({ [e.key]: v } as Partial<WaSettings>)} label={e.label} sub={e.sub} />
            ))}
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium">Estimated arrival</p>
            <p className="text-xs text-gray-500">
              From the driver’s GPS through the stops before the order: distance at the average speed, plus the handover time at each
              earlier stop, rounded to 5 minutes. Without a recent GPS position or a known place in the driver’s route, the fallback is used.
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label htmlFor="wa-speed">Average driver speed (km/h)</Label>
                <Input id="wa-speed" type="number" min={5} max={80} value={form.avg_speed_kmh} onChange={(e) => set({ avg_speed_kmh: Number(e.target.value) })} />
              </div>
              <div>
                <Label htmlFor="wa-stop">Handover time per stop (minutes)</Label>
                <Input id="wa-stop" type="number" min={0} max={30} value={form.stop_minutes} onChange={(e) => set({ stop_minutes: Number(e.target.value) })} />
              </div>
              <div>
                <Label htmlFor="wa-fallback">Fallback estimate (minutes)</Label>
                <Input id="wa-fallback" type="number" min={5} max={240} value={form.eta_fallback_minutes} onChange={(e) => set({ eta_fallback_minutes: Number(e.target.value) })} />
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="wa-eta">“Arriving soon” at (minutes)</Label>
              <Input id="wa-eta" type="number" min={1} max={60} value={form.eta_minutes} onChange={(e) => set({ eta_minutes: Number(e.target.value) })} />
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium">What the customer reads for a delivery problem</p>
            <p className="text-xs text-gray-500">
              The driver’s own words are never sent to customers. Each reason uses your wording, or the default shown in grey.
            </p>
            {overview.failure_reasons.map((r) => (
              <div key={r.code} className="grid sm:grid-cols-[14rem_1fr] gap-1 sm:gap-3 items-center">
                <Label htmlFor={`wa-fail-${r.code}`} className="text-xs text-gray-600">{r.label}</Label>
                <Input id={`wa-fail-${r.code}`} maxLength={200} placeholder={r.default} value={form.failure_messages?.[r.code] ?? ''}
                  onChange={(e) => set({ failure_messages: { ...(form.failure_messages ?? {}), [r.code]: e.target.value } })} />
              </div>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save notifications'}</Button>
            <Message {...note} />
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

// ── Auto-reply ────────────────────────────────────────────────────────────────

const ATTENTION_KEY = ['whatsapp', 'attention'];

const ATTENTION_REASONS: Record<string, string> = {
  unanswered:            'No reply yet',
  no_active_order:       'No order on the way for this number',
  several_active_orders: 'Several orders on the way',
  tracking_off:          'Public tracking is switched off',
  bot_unknown:           'The chat-order bot could not answer',
};

function AutoReplyCard({ overview }: { overview: WaOverview }) {
  const qc = useQueryClient();
  const defaults = overview.auto_reply_defaults;
  const [enabled, setEnabled] = useState(overview.settings.auto_reply_enabled);
  const [keywords, setKeywords] = useState((overview.settings.auto_reply_keywords ?? defaults.keywords).join('\n'));
  const [text, setText] = useState(overview.settings.auto_reply_text ?? defaults.text);
  const [note, setNote] = useState<{ error?: string | null; ok?: string | null }>({});

  const { data: flagged = [] } = useQuery({
    queryKey: ATTENTION_KEY,
    queryFn: async () => (await whatsappApi.attention()).data.data as WaAttentionRow[],
  });

  const save = useMutation({
    mutationFn: () => whatsappApi.updateSettings({
      auto_reply_enabled: enabled,
      auto_reply_keywords: keywords.split('\n').map((k) => k.trim()).filter(Boolean),
      auto_reply_text: text,
    }),
    onSuccess: (res) => { qc.setQueryData(OVERVIEW_KEY, res.data.data); setNote({ ok: 'Saved.' }); },
    onError: (err) => setNote({ error: getErrorMessage(err) ?? 'Could not save.' }),
  });
  const resolve = useMutation({
    mutationFn: (id: number) => whatsappApi.resolveAttention(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ATTENTION_KEY }),
  });
  const [started, setStarted] = useState<Record<number, string>>({});
  const startOrder = useMutation({
    mutationFn: (id: number) => whatsappApi.startOrder(id),
    onSuccess: (_res, id) => { setStarted((s) => ({ ...s, [id]: 'Bot started' })); qc.invalidateQueries({ queryKey: ATTENTION_KEY }); },
    onError: (err, id) => setStarted((s) => ({ ...s, [id]: getErrorMessage(err) ?? 'Could not start' })),
  });
  const canStart = overview.settings.enabled && !!overview.intake?.intake_enabled;

  const preview = text.replaceAll('{link}', `${overview.tracking_base_url}/track/AbC123xyz`);

  return (
    <Card>
      <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-base">Auto-reply to “where is my order?”</CardTitle>
        {flagged.length > 0 && (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">{flagged.length} waiting</span>
        )}
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setNote({}); save.mutate(); }}>
          <Toggle checked={enabled} onChange={setEnabled} label="Reply with the tracking link"
            sub="Only when the customer has exactly one order on the way and wrote in the last 24 hours. At most one reply per order every 10 minutes. Needs the master switch on." />
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between">
                <Label htmlFor="wa-keywords">Keywords (one per line)</Label>
                <button type="button" className="text-xs text-blue-600 hover:underline" onClick={() => setKeywords(defaults.keywords.join('\n'))}>
                  Reset
                </button>
              </div>
              <textarea id="wa-keywords" rows={6} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm" value={keywords}
                onChange={(e) => setKeywords(e.target.value)} />
              <p className="text-[11px] text-gray-400 mt-1">Matched anywhere in the message, ignoring capitals, spaces and punctuation.</p>
            </div>
            <div>
              <div className="flex items-center justify-between">
                <Label htmlFor="wa-reply">Reply</Label>
                <button type="button" className="text-xs text-blue-600 hover:underline" onClick={() => setText(defaults.text)}>
                  Reset
                </button>
              </div>
              <textarea id="wa-reply" rows={3} maxLength={1000} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm" value={text}
                onChange={(e) => setText(e.target.value)} />
              <p className="text-[11px] text-gray-400 mt-1">{'{link}'} becomes the order’s tracking link.</p>
              <div className="mt-2 rounded-md border border-green-100 bg-green-50 px-3 py-2 text-sm text-gray-800 whitespace-pre-wrap break-words">
                <p className="text-[11px] font-medium text-green-700 mb-1">Preview</p>{preview}
              </div>
            </div>
          </div>
          <p className="text-xs text-gray-500">
            With no order or several orders on the way there is no reply: the chat is listed below and the admin number gets the question alert template.
          </p>
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save auto-reply'}</Button>
            <Message {...note} />
          </div>
        </form>

        {(enabled || flagged.length > 0) && (
          <div className="mt-5 border-t border-gray-100 pt-4 space-y-2">
            <p className="text-sm font-medium">Questions waiting for a reply</p>
            {flagged.length === 0 && <p className="text-xs text-gray-400">Nothing waiting.</p>}
            {flagged.length > 0 && (
              <p className="text-xs text-gray-500">
                Times in {zoneLabel(overview.timezone)}. A customer’s questions close by themselves when a later auto-reply answers them.
              </p>
            )}
            {flagged.map((c) => (
              <div key={c.id} className="rounded-md border border-gray-200 px-3 py-2 text-sm">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <p className="font-medium min-w-0 flex-1">
                    {c.customer_name ?? c.profile_name ?? 'Customer'} <span className="font-normal text-gray-500">+{c.wa_id}</span>
                  </p>
                  {canStart && (
                    <Button type="button" size="sm" variant="outline" disabled={startOrder.isPending || !!started[c.id]} onClick={() => startOrder.mutate(c.id)}>
                      Start order
                    </Button>
                  )}
                  <Button type="button" size="sm" variant="outline" disabled={resolve.isPending} onClick={() => resolve.mutate(c.id)}>
                    Mark handled
                  </Button>
                </div>
                {started[c.id] && <p className="mt-0.5 text-[11px] text-violet-700">{started[c.id]}</p>}
                <p className="mt-0.5 text-[11px] text-gray-500">
                  Waiting since {formatInZone(c.waiting_since, overview.timezone)}
                  {c.alert_held_until
                    ? <> · <span className="text-amber-700">alert held until {formatInZone(c.alert_held_until, overview.timezone)} (quiet hours)</span></>
                    : c.alert_channels.length > 0 && <> · <ChannelStatus channels={c.alert_channels} /></>}
                </p>
                {c.last_app_reply && (
                  <p className="mt-1 text-[11px] text-blue-700 break-words">
                    Last reply from the WhatsApp app, {formatInZone(c.last_app_reply.at, overview.timezone)}: “{c.last_app_reply.body}”
                  </p>
                )}
                <ul className="mt-1.5 space-y-1.5">
                  {c.questions.map((q) => (
                    <li key={q.id} className="border-l-2 border-amber-200 pl-2">
                      <p className="text-xs text-gray-700 break-words">“{q.body}”</p>
                      <p className="text-[11px] text-gray-400">
                        {formatInZone(q.received_at, overview.timezone)} · <span className="text-amber-700">{ATTENTION_REASONS[q.reason ?? ''] ?? q.reason}</span>
                        {c.alert_channels.length === 0 && <>{' · '}<AlertStatus alert={q.alert} /></>}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ── Order via chat ────────────────────────────────────────────────────────────

function IntakeCard({ overview }: { overview: WaOverview }) {
  const qc = useQueryClient();
  const i = overview.intake;
  const [form, setForm] = useState({
    intake_enabled: i?.intake_enabled ?? false,
    intake_keywords_enabled: i?.intake_keywords_enabled ?? false,
    keywords: (i?.intake_keywords ?? i?.default_keywords ?? []).join('\n'),
    intake_ai_budget_usd: i?.intake_ai_budget_usd ?? 2,
    intake_cod_enabled: i?.intake_cod_enabled ?? true,
    intake_transfer_enabled: i?.intake_transfer_enabled ?? false,
    intake_bank_details: i?.intake_bank_details ?? '',
    payment_gateway_enabled: i?.payment_gateway_enabled ?? false,
    payment_gateway_server_key: '',
    payment_gateway_client_key: i?.payment_gateway_client_key ?? '',
    intake_followup_ai_cap: i?.intake_followup_ai_cap ?? 10,
    intake_reply_delay_min: i?.intake_reply_delay_min ?? 90,
    intake_reply_delay_max: i?.intake_reply_delay_max ?? 150,
    intake_remind_minutes: i?.intake_remind_minutes ?? 60,
    intake_expire_minutes: i?.intake_expire_minutes ?? 360,
    intake_auto_start: !!i?.intake_auto_start_minutes,
    intake_auto_start_minutes: i?.intake_auto_start_minutes ?? 5,
    intake_show_stock: i?.intake_show_stock ?? false,
  });
  const [note, setNote] = useState<{ error?: string | null; ok?: string | null }>({});
  const save = useMutation({
    mutationFn: () => whatsappApi.updateSettings({
      intake_enabled: form.intake_enabled,
      intake_keywords_enabled: form.intake_keywords_enabled,
      intake_keywords: form.keywords.split('\n').map((k) => k.trim()).filter(Boolean),
      intake_ai_budget_usd: Number(form.intake_ai_budget_usd),
      intake_cod_enabled: form.intake_cod_enabled,
      intake_transfer_enabled: form.intake_transfer_enabled,
      intake_bank_details: form.intake_bank_details,
      payment_gateway_enabled: form.payment_gateway_enabled,
      payment_gateway: form.payment_gateway_enabled || i?.has_gateway_server_key || form.payment_gateway_server_key ? 'midtrans' : null,
      payment_gateway_server_key: form.payment_gateway_server_key,
      payment_gateway_client_key: form.payment_gateway_client_key,
      intake_followup_ai_cap: Number(form.intake_followup_ai_cap),
      intake_reply_delay_min: Number(form.intake_reply_delay_min),
      intake_reply_delay_max: Number(form.intake_reply_delay_max),
      intake_remind_minutes: Number(form.intake_remind_minutes),
      intake_expire_minutes: Number(form.intake_expire_minutes),
      intake_auto_start_minutes: form.intake_auto_start ? Number(form.intake_auto_start_minutes) : null,
      intake_show_stock: form.intake_show_stock,
    }),
    onSuccess: (res) => {
      qc.setQueryData(OVERVIEW_KEY, res.data.data);
      qc.invalidateQueries({ queryKey: ['features'] });
      setForm((f) => ({ ...f, payment_gateway_server_key: '' }));
      setNote({ ok: 'Saved.' });
    },
    onError: (err) => setNote({ error: getErrorMessage(err) ?? 'Could not save.' }),
  });
  if (!i) return null;

  const spentPct = Math.min(100, form.intake_ai_budget_usd > 0 ? (i.ai_spent_usd / Number(form.intake_ai_budget_usd)) * 100 : 100);

  return (
    <Card>
      <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-base">Order via chat</CardTitle>
        <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-800">Pilot</span>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setNote({}); save.mutate(); }}>
          <Toggle checked={form.intake_enabled} onChange={(v) => setForm({ ...form, intake_enabled: v })} label="Let the bot take orders in the chat"
            sub="It asks for the products, the location, the name and the payment, sends a summary to confirm, then creates a normal order. It starts only from “Start order” in Chat orders or “#order” in your reply. Needs the master switch on." />
          {form.intake_enabled && (
            <div className="ml-[3.25rem] space-y-4">
              {!i.ai_configured && <p className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">The AI key is not set on the server, so the bot hands every chat to an admin.</p>}
              {i.catalogue_priced === 0 && (
                <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  No products with prices yet. The bot uses only your catalogue prices, so every item will wait for an admin to price it.
                </p>
              )}
              <div className="rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-600 space-y-1">
                <p>In the WhatsApp Business app, put a command inside a normal sentence (the customer sees it):</p>
                <p><code>#order</code> starts the bot · <code>#bot</code> resumes it · <code>#stop</code> cancels it (after an order: pauses it). Any other reply from the app answers what the customer wrote before it; the bot goes on with their next message.</p>
              </div>

              <div className="space-y-3">
                <p className="text-sm font-medium">What the bot says</p>
                <p className="text-xs text-gray-500">
                  Questions about your products (“ada barang apa saja?”, “harga telur berapa?”, “galon ready?”) are answered from your
                  catalogue: prices, and stock where inventory is on. Something the bot can’t answer gets no reply: it waits for you, and
                  admins get a push reminder after 5 and after 30 minutes until someone replies or marks the chat handled.
                </p>
                <p className="rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-600">
                  The bot&apos;s wording, which texts it sends (e.g. the order form for first-time customers) and your own questions
                  (“jam buka?”, “bisa COD?”) are set on the <b>Chatbot replies</b> page. Hontal opens that page for your shop on request,
                  and approves each change before the bot uses it.
                </p>
                <div className="space-y-1">
                  <Toggle checked={form.intake_auto_start} onChange={(v) => setForm({ ...form, intake_auto_start: v })} label="Start the bot by itself"
                    sub="When nobody pressed Start order or replied to a customer, the bot starts if the message greets or is about ordering. A complaint or a question for you stays with you." />
                  {form.intake_auto_start && (
                    <div className="flex flex-wrap items-center gap-2 pl-1 text-sm">
                      <Label htmlFor="wa-auto-start">After</Label>
                      <Input id="wa-auto-start" type="number" min={1} max={60} className="w-20" value={form.intake_auto_start_minutes}
                        onChange={(e) => setForm({ ...form, intake_auto_start_minutes: Number(e.target.value) })} />
                      <span className="text-gray-500">minutes without a reply</span>
                    </div>
                  )}
                </div>
                <Toggle checked={form.intake_show_stock} onChange={(v) => setForm({ ...form, intake_show_stock: v })} label="Show stock numbers in product answers"
                  sub="Off: the bot says “ready” or “habis” only. On: it also tells how many are left (“stok 12 tray”). Needs Inventory." />
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium">Timing</p>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Label htmlFor="wa-delay-min">Answer after</Label>
                  <Input id="wa-delay-min" type="number" min={0} max={600} className="w-20" value={form.intake_reply_delay_min}
                    onChange={(e) => setForm({ ...form, intake_reply_delay_min: Number(e.target.value) })} />
                  <span className="text-gray-500">to</span>
                  <Input id="wa-delay-max" type="number" min={0} max={600} className="w-20" value={form.intake_reply_delay_max}
                    onChange={(e) => setForm({ ...form, intake_reply_delay_max: Number(e.target.value) })} />
                  <span className="text-gray-500">seconds (random), with “typing…” shown just before</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Label htmlFor="wa-remind">Reminder after</Label>
                  <Input id="wa-remind" type="number" min={1} max={1380} className="w-20" value={form.intake_remind_minutes}
                    onChange={(e) => setForm({ ...form, intake_remind_minutes: Number(e.target.value) })} />
                  <Label htmlFor="wa-expire">min of silence, expires after</Label>
                  <Input id="wa-expire" type="number" min={2} max={1380} className="w-20" value={form.intake_expire_minutes}
                    onChange={(e) => setForm({ ...form, intake_expire_minutes: Number(e.target.value) })} />
                  <span className="text-gray-500">min (admins alerted)</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Label htmlFor="wa-ai-cap">After an order, use AI at most</Label>
                  <Input id="wa-ai-cap" type="number" min={1} max={50} className="w-20" value={form.intake_followup_ai_cap}
                    onChange={(e) => setForm({ ...form, intake_followup_ai_cap: Number(e.target.value) })} />
                  <span className="text-gray-500">times per order (status questions and thanks need none); then the admin takes over</span>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium">Payment</p>
                <Toggle checked={form.intake_cod_enabled} onChange={(v) => setForm({ ...form, intake_cod_enabled: v })} label="Cash on delivery"
                  sub="The order is created as soon as the customer confirms." />
                <Toggle checked={form.intake_transfer_enabled} onChange={(v) => setForm({ ...form, intake_transfer_enabled: v })} label="Bank transfer"
                  sub="The bot sends these details; the customer sends a photo of the proof; an owner or admin checks it and marks it paid, then the order is created." />
                {form.intake_transfer_enabled && (
                  <textarea rows={3} maxLength={500} className="ml-[3.25rem] w-[calc(100%-3.25rem)] rounded-md border border-gray-300 px-3 py-2 text-sm"
                    placeholder={'BCA 1234567890\na.n. Nama Toko'} value={form.intake_bank_details}
                    onChange={(e) => setForm({ ...form, intake_bank_details: e.target.value })} />
                )}
                <Toggle checked={form.payment_gateway_enabled} onChange={(v) => setForm({ ...form, payment_gateway_enabled: v })} label="QRIS / e-wallet (Midtrans sandbox)"
                  sub="Your own Midtrans account. Sandbox only for now: no real money moves." />
                {form.payment_gateway_enabled && (
                  <div className="ml-[3.25rem] grid gap-3 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="mt-server">Sandbox server key</Label>
                      <Input id="mt-server" type="password" autoComplete="off" value={form.payment_gateway_server_key}
                        placeholder={i.has_gateway_server_key ? 'Stored — leave empty to keep' : 'SB-Mid-server-…'}
                        onChange={(e) => setForm({ ...form, payment_gateway_server_key: e.target.value })} />
                    </div>
                    <div>
                      <Label htmlFor="mt-client">Sandbox client key</Label>
                      <Input id="mt-client" value={form.payment_gateway_client_key} placeholder="SB-Mid-client-…"
                        onChange={(e) => setForm({ ...form, payment_gateway_client_key: e.target.value })} />
                    </div>
                    <div className="sm:col-span-2"><CopyField label="Payment notification URL (Midtrans dashboard)" value={i.payment_notification_url} /></div>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <Toggle checked={form.intake_keywords_enabled} onChange={(v) => setForm({ ...form, intake_keywords_enabled: v })}
                  label="Customers can start it with their own words"
                  sub="When a message has one of these words, the AI checks whether it is really an order before the bot starts. Off by default." />
                {form.intake_keywords_enabled && (
                  <textarea rows={4} className="ml-[3.25rem] w-[calc(100%-3.25rem)] rounded-md border border-gray-300 px-3 py-2 text-sm" value={form.keywords}
                    onChange={(e) => setForm({ ...form, keywords: e.target.value })} />
                )}
              </div>

              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Label htmlFor="ai-budget">AI budget</Label>
                  <span className="text-gray-500">$</span>
                  <Input id="ai-budget" type="number" min={0} max={100} step={0.5} className="w-24" value={form.intake_ai_budget_usd}
                    onChange={(e) => setForm({ ...form, intake_ai_budget_usd: Number(e.target.value) })} />
                  <span className="text-gray-500">per month · spent ${i.ai_spent_usd.toFixed(4)} this month ({i.ai_model})</span>
                </div>
                <div className="h-1.5 w-full max-w-sm rounded-full bg-gray-100">
                  <div className={`h-1.5 rounded-full ${spentPct >= 90 ? 'bg-red-500' : 'bg-violet-500'}`} style={{ width: `${spentPct}%` }} />
                </div>
                <p className="text-[11px] text-gray-400">When it is reached, the bot hands each new chat to an admin with an alert until next month.</p>
              </div>
            </div>
          )}
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button>
            <Message {...note} />
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/** The "Hubungkan WhatsApp" block in both app languages (the sidebar's ID / EN switch) */
const SIGNUP_TEXT = {
  id: {
    title: 'Hubungkan WhatsApp',
    intro: 'Masuk dengan akun Facebook/Meta Anda dan pilih nomor WhatsApp toko. Nomor yang sudah dipakai di aplikasi WhatsApp Business tetap bisa dipakai di aplikasi (coexistence). Setelah selesai, Hontal menyambungkan nomornya ke akun Anda.',
    adminsOnly: 'Untuk sementara tombol ini hanya bisa dipakai oleh admin Hontal, selama aplikasi Meta Hontal masih ditinjau. Hubungi Hontal untuk menghubungkan nomor Anda.',
    received: (number: string, when: string) => `Akun WhatsApp ${number} sudah diterima${when}. Hontal sedang menyelesaikan koneksinya.`,
    website: (url: string) => `Situs web untuk Meta (sudah diisi otomatis): ${url}`,
    noWebsite: 'Belum punya situs web? Meta memintanya. Terbitkan Halaman Bisnis gratis di Pengaturan → Business Profile; alamatnya otomatis diisi untuk Meta.',
    openProfile: 'Buka Business Profile',
  },
  en: {
    title: 'Connect WhatsApp',
    intro: 'Log in with your Facebook/Meta account and choose the shop’s WhatsApp number. A number already used in the WhatsApp Business app keeps working in the app (coexistence). When you finish, Hontal connects the number to your account.',
    adminsOnly: 'For now only Hontal admins can use this button, while Hontal’s Meta app is in review. Contact Hontal to connect your number.',
    received: (number: string, when: string) => `WhatsApp account ${number} received${when}. Hontal is finishing the connection.`,
    website: (url: string) => `Website for Meta (filled in automatically): ${url}`,
    noWebsite: 'No website yet? Meta asks for one. Publish your free business page in Settings → Business Profile; its address is filled in for Meta automatically.',
    openProfile: 'Open Business Profile',
  },
};

/** "Hubungkan WhatsApp" (Meta Embedded Signup): the merchant's own number, also one already in the WhatsApp Business app */
function SignupBlock({ overview }: { overview: WaOverview }) {
  const qc = useQueryClient();
  const locale = useLocaleStore((s) => s.locale);
  const text = SIGNUP_TEXT[locale === 'en' ? 'en' : 'id'];
  const signup = overview.signup!;
  const pending = signup.pending;
  return (
    <div className="space-y-2 rounded-md border border-green-200 bg-green-50/60 px-4 py-3">
      <p className="text-sm font-medium">{text.title}</p>
      <p className="text-xs text-gray-600">{text.intro}</p>
      {!signup.open_to_merchants && (
        <p className="rounded bg-amber-50 px-2 py-1.5 text-xs text-amber-800">{text.adminsOnly}</p>
      )}
      {pending && (
        <p className="text-xs text-green-800">
          {text.received(pending.display_phone_number ?? pending.verified_name ?? '',
            pending.onboarded_at ? ` (${formatInZone(pending.onboarded_at, overview.timezone)} ${zoneLabel(overview.timezone)})` : '')}
        </p>
      )}
      {signup.prefill?.website ? (
        <p className="text-xs text-gray-600">{text.website(signup.prefill.website)}</p>
      ) : (
        <p className="text-xs text-gray-600">
          {text.noWebsite}{' '}
          <a href="/settings?tab=profile" className="font-medium text-blue-600 hover:underline">{text.openProfile}</a>
        </p>
      )}
      <WhatsAppSignupButton config={signup} label={text.title} onDone={() => qc.invalidateQueries({ queryKey: OVERVIEW_KEY })} />
    </div>
  );
}

// ── Setup checklist ───────────────────────────────────────────────────────────

function SetupChecklist({ overview }: { overview: WaOverview }) {
  const account = overview.account!;
  const items: { ok: boolean | null; label: string; detail: string }[] = [
    { ok: account.status === 'active', label: 'Number connected', detail: account.status === 'active' ? 'Token and number work.' : 'Save and check the number and token.' },
    {
      ok: account.webhook_subscribed,
      label: 'App subscribed to the WhatsApp account’s webhooks',
      detail: account.webhook_subscribed
        ? `Subscribed: ${(account.subscribed_apps ?? []).join(', ') || 'yes'}.`
        : account.subscription_error ?? 'Click “Check connection”: Hontal subscribes it automatically. Without it no customer message arrives.',
    },
    {
      ok: account.last_webhook_at ? true : null,
      label: 'Webhook receiving',
      detail: account.last_webhook_at
        ? `Last event ${formatInZone(account.last_webhook_at, overview.timezone)} ${zoneLabel(overview.timezone)}.`
        : 'Nothing received yet: set the callback URL and verify token in Meta, then send a message to the number.',
    },
    {
      ok: account.is_on_biz_app === null ? null : true,
      label: 'WhatsApp Business app',
      detail: account.is_on_biz_app
        ? 'The number is also used in the app: subscribe the smb_message_echoes field so replies sent from the app show here and close waiting questions.'
        : account.is_on_biz_app === false ? 'Not used in the app (Cloud API only).' : 'Unknown — click “Check connection”.',
    },
  ];
  return (
    <ul className="space-y-1.5 rounded-md border border-gray-200 px-4 py-3">
      {items.map((item) => (
        <li key={item.label} className="flex gap-2 text-sm">
          <span className={item.ok === true ? 'text-green-600' : item.ok === false ? 'text-red-600' : 'text-gray-400'}>
            {item.ok === true ? '✓' : item.ok === false ? '✗' : '•'}
          </span>
          <div>
            <p className="font-medium">{item.label}</p>
            <p className="text-xs text-gray-500">{item.detail}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

// ── Admin alert channels ──────────────────────────────────────────────────────

const PUSH_STATE_TEXT: Record<PushState, string> = {
  'on': 'On for this device.',
  'off': 'Off for this device.',
  'blocked': 'Notifications are blocked for this site — allow them in the browser’s site settings, then turn them on here.',
  'unsupported': 'This browser can’t receive push notifications.',
  'ios-needs-install': 'On iPhone/iPad: open Hontal in Safari, tap Share → Add to Home Screen, open Hontal from the home screen, then turn on notifications here (iOS 16.4 or later).',
};

function AlertChannelsCard({ overview }: { overview: WaOverview }) {
  const qc = useQueryClient();
  const s = overview.settings;
  const channels = overview.alert_channels;
  const [form, setForm] = useState({
    alert_in_app: s.alert_in_app, alert_push: s.alert_push, alert_email: s.alert_email,
    emails: (s.alert_emails ?? []).join('\n'), admin_wa_number: s.admin_wa_number ?? '',
  });
  const [note, setNote] = useState<{ error?: string | null; ok?: string | null }>({});
  const [device, setDevice] = useState<PushState | null>(null);
  const [deviceNote, setDeviceNote] = useState<{ error?: string | null; ok?: string | null }>({});

  useEffect(() => {
    pushState().then(setDevice).catch(() => setDevice('unsupported'));
  }, []);

  const save = useMutation({
    mutationFn: () => whatsappApi.updateSettings({
      alert_in_app: form.alert_in_app, alert_push: form.alert_push, alert_email: form.alert_email,
      alert_emails: form.emails.split('\n').map((e) => e.trim()).filter(Boolean), admin_wa_number: form.admin_wa_number.trim() || null,
    }),
    onSuccess: (res) => { qc.setQueryData(OVERVIEW_KEY, res.data.data); setNote({ ok: 'Saved.' }); },
    onError: (err) => setNote({ error: getErrorMessage(err) ?? 'Could not save.' }),
  });
  const turnOn = useMutation({
    mutationFn: enablePush,
    onSuccess: (state) => { setDevice(state); setDeviceNote(state === 'on' ? { ok: 'Notifications are on for this device.' } : {}); qc.invalidateQueries({ queryKey: OVERVIEW_KEY }); },
    onError: (err) => setDeviceNote({ error: getErrorMessage(err) ?? (err instanceof Error ? err.message : 'Could not turn on notifications.') }),
  });
  const turnOff = useMutation({
    mutationFn: disablePush,
    onSuccess: (state) => { setDevice(state); setDeviceNote({}); qc.invalidateQueries({ queryKey: OVERVIEW_KEY }); },
  });
  const test = useMutation({
    mutationFn: pushApi.test,
    onSuccess: (res) => {
      const results = res.data.data as { device: string; ok: boolean; error: string | null }[];
      const failed = results.filter((r) => !r.ok);
      setDeviceNote(failed.length ? { error: failed.map((r) => `${r.device}: ${r.error}`).join(' · ') } : { ok: `Test sent to ${results.length} device(s).` });
    },
    onError: (err) => setDeviceNote({ error: getErrorMessage(err) ?? 'Could not send the test.' }),
  });

  return (
    <Card>
      <CardHeader className="pb-3"><CardTitle className="text-base">Admin alerts</CardTitle></CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setNote({}); save.mutate(); }}>
          <p className="text-xs text-gray-500">
            For customer questions the auto-reply can’t answer and for failed deliveries. Several channels can be on at once;
            {` ${channels.recipients}`} admin user(s) of this shop receive them.
          </p>

          <Toggle checked={form.alert_in_app} onChange={(v) => setForm({ ...form, alert_in_app: v })} label="In the dashboard"
            sub="A bell with the unread count for every admin, and a sound while the dashboard is open." />

          <div className="space-y-2">
            <Toggle checked={form.alert_push} onChange={(v) => setForm({ ...form, alert_push: v })} label="Push notifications"
              sub="With sound on admins’ phones and computers, through the installed Hontal app. Each admin turns it on per device." />
            {form.alert_push && (
              <div className="ml-[3.25rem] space-y-2 rounded-md border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm">
                {!channels.push_configured && <p className="text-xs text-amber-700">Push notifications are not set up on the server yet.</p>}
                <p className="text-xs text-gray-600">This device: {device ? PUSH_STATE_TEXT[device] : 'checking…'}</p>
                <div className="flex flex-wrap gap-2">
                  {device === 'off' && channels.push_configured && (
                    <Button type="button" size="sm" disabled={turnOn.isPending} onClick={() => { setDeviceNote({}); turnOn.mutate(); }}>
                      {turnOn.isPending ? 'Turning on…' : 'Turn on notifications'}
                    </Button>
                  )}
                  {device === 'on' && (
                    <>
                      <Button type="button" size="sm" variant="outline" disabled={test.isPending} onClick={() => { setDeviceNote({}); test.mutate(); }}>
                        {test.isPending ? 'Sending…' : 'Send a test'}
                      </Button>
                      <Button type="button" size="sm" variant="ghost" disabled={turnOff.isPending} onClick={() => turnOff.mutate()}>Turn off on this device</Button>
                    </>
                  )}
                </div>
                <Message {...deviceNote} />
                <p className="text-[11px] text-gray-400">{channels.push_devices} device(s) receive push alerts for this shop.</p>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Toggle checked={form.alert_email} onChange={(v) => setForm({ ...form, alert_email: v })} label="Email"
              sub="The same alert by email, as a fallback." />
            {form.alert_email && (
              <div className="ml-[3.25rem]">
                {!channels.email_configured && <p className="text-xs text-amber-700 mb-1">Email is not set up on the server, so email alerts are logged as skipped.</p>}
                <Label htmlFor="wa-alert-emails" className="text-xs">Email addresses (one per line, up to 5)</Label>
                <textarea id="wa-alert-emails" rows={3} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm" value={form.emails}
                  onChange={(e) => setForm({ ...form, emails: e.target.value })} placeholder="owner@toko.id" />
              </div>
            )}
          </div>

          <div>
            <Label htmlFor="wa-admin">WhatsApp to another number</Label>
            <Input id="wa-admin" value={form.admin_wa_number} placeholder="0812… (not the shop’s own number)"
              onChange={(e) => setForm({ ...form, admin_wa_number: e.target.value })} />
            {overview.admin_number_is_business && (
              <p className="text-xs text-red-600 mt-1">
                This is the shop’s own WhatsApp number. WhatsApp can’t send a message to itself — use a different number, or rely
                on push and the dashboard bell.
              </p>
            )}
            <p className="text-[11px] text-gray-400 mt-1">Uses the admin alert templates. Leave empty if the shop has only one phone.</p>
          </div>

          <div className="flex items-center gap-3">
            <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save alerts'}</Button>
            <Message {...note} />
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

const CHANNEL_NAMES: Record<string, string> = { in_app: 'bell', push: 'push', email: 'email', whatsapp: 'WhatsApp' };

/** How the admins were alerted about a waiting customer: "alerted by bell, push · WhatsApp not sent: …" */
function ChannelStatus({ channels }: { channels: WaAttentionRow['alert_channels'] }) {
  const ok = channels.filter((c) => !['failed', 'skipped'].includes(c.status));
  const bad = channels.filter((c) => ['failed', 'skipped'].includes(c.status));
  return (
    <>
      {ok.length > 0 && <span className="text-green-700">admin alerted by {ok.map((c) => CHANNEL_NAMES[c.channel] ?? c.channel).join(', ')}</span>}
      {bad.map((c) => (
        <span key={c.channel} className="text-red-600">
          {ok.length > 0 || bad[0] !== c ? ' · ' : ''}{CHANNEL_NAMES[c.channel] ?? c.channel} {c.status === 'skipped' ? 'not sent' : 'failed'}{c.error ? `: ${c.error}` : ''}
        </span>
      ))}
    </>
  );
}

// ── Unanswered messages ───────────────────────────────────────────────────────

function UnansweredCard({ overview }: { overview: WaOverview }) {
  const qc = useQueryClient();
  const s = overview.settings;
  const [form, setForm] = useState({
    unanswered_alert_enabled: s.unanswered_alert_enabled, unanswered_minutes: s.unanswered_minutes,
    quiet_hours_enabled: s.quiet_hours_enabled, quiet_start: s.quiet_start ?? '21:00', quiet_end: s.quiet_end ?? '07:00',
  });
  const [note, setNote] = useState<{ error?: string | null; ok?: string | null }>({});
  const save = useMutation({
    mutationFn: () => whatsappApi.updateSettings(form),
    onSuccess: (res) => { qc.setQueryData(OVERVIEW_KEY, res.data.data); setNote({ ok: 'Saved.' }); },
    onError: (err) => setNote({ error: getErrorMessage(err) ?? 'Could not save.' }),
  });

  return (
    <Card>
      <CardHeader className="pb-3"><CardTitle className="text-base">Unanswered messages</CardTitle></CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setNote({}); save.mutate(); }}>
          <Toggle checked={form.unanswered_alert_enabled} onChange={(v) => setForm({ ...form, unanswered_alert_enabled: v })}
            label="Alert when a customer waits for a reply"
            sub="One alert per waiting customer, through the admin alert channels above. A reply from the WhatsApp Business app, a Hontal auto-reply or “Mark handled” counts as an answer; order notifications don’t. Messages that only say thanks or ok, emoji and stickers don’t alert." />
          {form.unanswered_alert_enabled && (
            <div className="ml-[3.25rem] space-y-3">
              <div className="flex items-center gap-2 text-sm">
                <Label htmlFor="wa-unanswered-min">Alert after</Label>
                <Input id="wa-unanswered-min" type="number" min={2} max={240} className="w-20" value={form.unanswered_minutes}
                  onChange={(e) => setForm({ ...form, unanswered_minutes: Number(e.target.value) })} />
                <span className="text-gray-500">minutes without a reply</span>
              </div>
              <Toggle checked={form.quiet_hours_enabled} onChange={(v) => setForm({ ...form, quiet_hours_enabled: v })} label="Quiet hours"
                sub={`No alerts in this window (${zoneLabel(overview.timezone)}); they go out when it ends, if the customer is still waiting.`} />
              {form.quiet_hours_enabled && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Label htmlFor="wa-quiet-start">From</Label>
                  <Input id="wa-quiet-start" type="time" className="w-28" value={form.quiet_start} onChange={(e) => setForm({ ...form, quiet_start: e.target.value })} />
                  <Label htmlFor="wa-quiet-end">to</Label>
                  <Input id="wa-quiet-end" type="time" className="w-28" value={form.quiet_end} onChange={(e) => setForm({ ...form, quiet_end: e.target.value })} />
                </div>
              )}
            </div>
          )}
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button>
            <Message {...note} />
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/** What happened to the admin alert sent for a waiting question */
function AlertStatus({ alert }: { alert: WaAttentionRow['questions'][number]['alert'] }) {
  if (!alert) return <span>admin already alerted for this customer</span>;
  if (alert.status === 'failed' || alert.status === 'skipped') {
    return <span className="text-red-600">admin alert {alert.status === 'failed' ? 'failed' : 'not sent'}: {alert.error ?? alert.error_code ?? 'unknown error'}</span>;
  }
  const label: Record<string, string> = { queued: 'admin alert queued', sent: 'admin alerted', delivered: 'admin alert delivered', read: 'admin alert read' };
  return <span className="text-green-700">{label[alert.status] ?? `admin alert ${alert.status}`}</span>;
}

// ── Templates ─────────────────────────────────────────────────────────────────

function TemplatesCard({ overview }: { overview: WaOverview }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<WaTemplateRow | 'new' | null>(null);
  const [note, setNote] = useState<{ error?: string | null; ok?: string | null }>({});
  const { data: templates = [], isLoading } = useQuery({
    queryKey: TEMPLATES_KEY,
    queryFn: async () => (await whatsappApi.templates()).data.data as WaTemplateRow[],
  });

  const sync = useMutation({
    mutationFn: whatsappApi.syncTemplates,
    onSuccess: (res) => { qc.setQueryData(TEMPLATES_KEY, res.data.data); setNote({ ok: `Synced ${res.data.synced} template(s) from Meta.` }); },
    onError: (err) => setNote({ error: getErrorMessage(err) ?? 'Sync failed.' }),
  });
  const remove = useMutation({
    mutationFn: (id: number) => whatsappApi.deleteTemplate(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: TEMPLATES_KEY }),
  });
  const copy = useMutation({
    mutationFn: whatsappApi.copyStandardTemplates,
    onSuccess: (res) => {
      qc.setQueryData(TEMPLATES_KEY, res.data.data);
      const results = res.data.results as WaTemplateCopyResult[];
      const failed = results.filter((r) => r.result === 'failed');
      setNote({
        ok: `Submitted ${results.filter((r) => r.result === 'submitted').length}, already there ${results.filter((r) => r.result === 'exists').length}. Meta reviews new templates, usually within minutes to a day.`,
        error: failed.length ? failed.map((r) => `${r.name}: ${r.error}`).join(' · ') : null,
      });
    },
    onError: (err) => setNote({ error: getErrorMessage(err) ?? 'Could not submit the templates.' }),
  });
  const submit = useMutation({
    mutationFn: (id: number) => whatsappApi.submitTemplate(id),
    onSuccess: (res) => { qc.invalidateQueries({ queryKey: TEMPLATES_KEY }); setNote({ ok: `Submitted ${res.data.data.name} to Meta: ${res.data.data.meta_status ?? 'PENDING'}.` }); },
    onError: (err) => setNote({ error: getErrorMessage(err) ?? 'Could not submit the template.' }),
  });
  const connected = overview.account?.status === 'active';

  // The admin alert is optional: only expected once an admin number is set
  // Admin alerts are only expected once an admin number is set; questions only with the auto-reply on
  // (without a question template the failed-delivery admin template is used)
  const missing = overview.events
    .filter((e) => e !== 'failed_admin' || overview.settings.admin_wa_number)
    .filter((e) => e !== 'inquiry_admin' || (overview.settings.admin_wa_number && overview.settings.auto_reply_enabled))
    .filter((e) => !templates.some((t) => t.event === e && t.is_active));

  return (
    <Card>
      <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-base">Message templates</CardTitle>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" size="sm" variant="outline" disabled={copy.isPending || !connected || !overview.account?.waba_id}
            title="Submit Hontal's six standard Utility templates to your WhatsApp Business account for review"
            onClick={() => { if (confirm('Submit Hontal’s 6 standard templates to your WhatsApp Business account for Meta’s review? Templates that are already there stay as they are.')) { setNote({}); copy.mutate(); } }}>
            {copy.isPending ? 'Submitting…' : 'Copy Hontal templates'}
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={sync.isPending || !connected} onClick={() => { setNote({}); sync.mutate(); }}>
            <RefreshCw className={`h-3.5 w-3.5 ${sync.isPending ? 'animate-spin' : ''}`} /> Sync from Meta
          </Button>
          <Button type="button" size="sm" onClick={() => setEditing('new')}><Plus className="h-3.5 w-3.5" /> Add</Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-gray-500">
          WhatsApp only delivers business-started messages from templates approved in your WhatsApp Business account (category Utility).
          Pick which notification uses each template and which value fills each {'{{n}}'}.
        </p>
        <Message {...note} />
        {missing.length > 0 && (
          <p className="text-xs text-amber-700">No active template yet for: {missing.map((e) => EVENT_LABELS[e]).join(', ')}.</p>
        )}
        {isLoading ? <div className="h-20 bg-gray-100 rounded animate-pulse" /> : (
          <div className="overflow-x-auto rounded-md border border-gray-200">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-xs text-gray-600">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold">Template</th>
                  <th className="px-3 py-2 text-left font-semibold">Used for</th>
                  <th className="px-3 py-2 text-left font-semibold">Variables</th>
                  <th className="px-3 py-2 text-left font-semibold">Meta status</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {templates.map((t) => (
                  <tr key={t.id} className={t.is_active ? '' : 'opacity-50'}>
                    <td className="px-3 py-2"><p className="font-medium">{t.name}</p><p className="text-xs text-gray-400">{t.language}{t.category ? ` · ${t.category}` : ''}</p></td>
                    <td className="px-3 py-2 text-xs">{t.event ? EVENT_LABELS[t.event] : <span className="text-gray-400">Not used</span>}</td>
                    <td className="px-3 py-2 text-xs text-gray-600">
                      {(t.parameters ?? []).map((p, i) => `{{${i + 1}}} ${p}`).join(' · ') || '—'}
                      {t.button_url_parameter && <span className="block text-gray-400">button: {t.button_url_parameter}</span>}
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {t.meta_status ?? (t.meta_template_id ? '—' : (
                        <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={submit.isPending || !connected || !t.body_text}
                          title={t.body_text ? 'Submit this template to Meta for review' : 'Add the template text first'}
                          onClick={() => { if (confirm(`Submit ${t.name} to Meta for review (category ${t.category ?? 'UTILITY'})?`)) { setNote({}); submit.mutate(t.id); } }}>
                          Submit to Meta
                        </Button>
                      ))}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-right">
                      <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(t)} aria-label={`Edit ${t.name}`}><Pencil className="h-3.5 w-3.5" /></Button>
                      <Button type="button" size="sm" variant="ghost" className="text-red-500" aria-label={`Delete ${t.name}`}
                        onClick={() => { if (confirm(`Delete template ${t.name}? It stays in Meta.`)) remove.mutate(t.id); }}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
                {templates.length === 0 && (
                  <tr><td colSpan={5} className="px-3 py-6 text-center text-gray-400 text-sm">No templates yet — sync from Meta or add one.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
      {editing && <TemplateDialog overview={overview} template={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </Card>
  );
}

const SAMPLE: Record<string, string> = {
  customer_name: 'Ibu Sari', order_number: 'ORD-20261203-0042', merchant_name: 'Toko Anda', driver_name: 'Asep',
  tracking_url: 'https://app.hontal.id/track/AbC123', tracking_token: 'AbC123', eta_minutes: '5',
  failure_reason: 'kurir kami belum menemukan alamat pengiriman', products: 'Air Mineral Galon 19L x2', order_value: 'Rp 44.000',
  failure_detail: 'Address not found', customer_phone: '0812-0000-0000', delivery_address: 'Jl. Contoh No. 1',
  customer_contact: 'Sari (0812-0000-0000)', customer_question: 'Kak, pesanan saya sampai mana ya?',
};

function TemplateDialog({ overview, template, onClose }: { overview: WaOverview; template: WaTemplateRow | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    name: template?.name ?? '', language: template?.language ?? 'id', category: template?.category ?? 'UTILITY',
    event: (template?.event ?? '') as WaEvent | '', body_text: template?.body_text ?? '',
    parameters: template?.parameters ?? [], button_url_parameter: template?.button_url_parameter ?? '', is_active: template?.is_active ?? true,
  });
  const [error, setError] = useState<string | null>(null);

  // One variable per {{n}} in the body
  const slots = useMemo(() => Math.max(0, ...[...form.body_text.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]))), [form.body_text]);
  const variables = form.event === 'inquiry_admin' ? [...overview.inquiry_variables, ...overview.variables, ...overview.admin_variables]
    : form.event === 'failed_admin' ? [...overview.variables, ...overview.admin_variables]
    : overview.variables;
  const params = Array.from({ length: slots }, (_, i) => form.parameters[i] ?? '');
  const preview = form.body_text.replace(/\{\{(\d+)\}\}/g, (m, n) => SAMPLE[params[Number(n) - 1]] ?? m);

  const save = useMutation({
    mutationFn: () => {
      const data = { ...form, event: form.event || null, button_url_parameter: form.button_url_parameter || null, parameters: params.filter(Boolean) };
      return template ? whatsappApi.updateTemplate(template.id, data) : whatsappApi.createTemplate(data);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: TEMPLATES_KEY }); onClose(); },
    onError: (err) => setError(getErrorMessage(err) ?? 'Could not save.'),
  });

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{template ? 'Edit template' : 'Add template'}</DialogTitle></DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); setError(null); save.mutate(); }}>
          <div className="grid grid-cols-[1fr_6rem] gap-3">
            <div>
              <Label htmlFor="tpl-name">Template name (exactly as in Meta)</Label>
              <Input id="tpl-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div>
              <Label htmlFor="tpl-lang">Language</Label>
              <Input id="tpl-lang" value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })} required />
            </div>
          </div>
          <div>
            <Label htmlFor="tpl-event">Used for</Label>
            <select id="tpl-event" className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm" value={form.event}
              onChange={(e) => setForm({ ...form, event: e.target.value as WaEvent | '', parameters: [], button_url_parameter: '' })}>
              <option value="">Not used</option>
              {overview.events.map((e) => <option key={e} value={e}>{EVENT_LABELS[e]}</option>)}
            </select>
          </div>
          <div>
            <Label htmlFor="tpl-body">Body text (with {'{{1}}'}, {'{{2}}'} … as in Meta)</Label>
            <textarea id="tpl-body" rows={3} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm" value={form.body_text}
              onChange={(e) => setForm({ ...form, body_text: e.target.value })} />
          </div>
          {slots > 0 && (
            <div className="grid gap-2 sm:grid-cols-2">
              {params.map((p, i) => (
                <div key={i}>
                  <Label className="text-xs">{`{{${i + 1}}}`}</Label>
                  <select className="w-full rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm" value={p} required
                    onChange={(e) => { const next = [...params]; next[i] = e.target.value; setForm({ ...form, parameters: next }); }}>
                    <option value="">Choose a value…</option>
                    {variables.map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                </div>
              ))}
            </div>
          )}
          <div>
            <Label htmlFor="tpl-button">Link button (optional)</Label>
            <select id="tpl-button" className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm" value={form.button_url_parameter}
              onChange={(e) => setForm({ ...form, button_url_parameter: e.target.value })}>
              <option value="">No button</option>
              {variables.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
            <p className="text-[11px] text-gray-400 mt-1">
              Only if the template in Meta has a dynamic URL button: its URL must be {overview.tracking_base_url}/track/{'{{1}}'}; choose tracking_token here.
            </p>
          </div>
          {form.body_text && (
            <div className="rounded-md bg-green-50 border border-green-100 px-3 py-2 text-sm text-gray-800 whitespace-pre-wrap">
              <p className="text-[11px] font-medium text-green-700 mb-1">Preview with sample values</p>{preview}
            </div>
          )}
          <Toggle checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} label="Active" />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ── Test ──────────────────────────────────────────────────────────────────────

function TestCard({ overview }: { overview: WaOverview }) {
  const qc = useQueryClient();
  const templates = (qc.getQueryData(TEMPLATES_KEY) as WaTemplateRow[] | undefined) ?? [];
  const [to, setTo] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [note, setNote] = useState<{ error?: string | null; ok?: string | null }>({});
  const test = useMutation({
    mutationFn: () => whatsappApi.test({ to, template_id: templateId ? Number(templateId) : null }),
    onSuccess: () => setNote({ ok: 'Sent. Check the phone — delivery status arrives through the webhook.' }),
    onError: (err) => setNote({ error: getErrorMessage(err) ?? 'Sending failed.' }),
  });
  if (overview.account?.status !== 'active') return null;

  return (
    <Card>
      <CardHeader className="pb-3"><CardTitle className="text-base">Send a test message</CardTitle></CardHeader>
      <CardContent>
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); setNote({}); test.mutate(); }}>
          <div>
            <Label htmlFor="wa-test-to">To</Label>
            <Input id="wa-test-to" value={to} placeholder="0812…" onChange={(e) => setTo(e.target.value)} required />
          </div>
          <div>
            <Label htmlFor="wa-test-tpl">Template</Label>
            <select id="wa-test-tpl" className="block rounded-md border border-gray-300 bg-white px-3 py-2 text-sm" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
              <option value="">hello_world (Meta sample)</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.language})</option>)}
            </select>
          </div>
          <Button type="submit" disabled={test.isPending}>{test.isPending ? 'Sending…' : 'Send test'}</Button>
        </form>
        <div className="mt-2"><Message {...note} /></div>
        <p className="text-[11px] text-gray-400 mt-2">With Meta’s test number, the recipient must be on the app’s allowed list.</p>
      </CardContent>
    </Card>
  );
}
