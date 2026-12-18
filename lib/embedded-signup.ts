'use client';

/**
 * WhatsApp Embedded Signup (Meta's popup, launched with the Facebook JavaScript SDK).
 *
 * The popup returns two things separately: a short-lived code to the FB.login callback (sent to
 * our server at once, which exchanges it for the client's business token) and a session event
 * ("WA_EMBEDDED_SIGNUP") with the account and number IDs. v4 needs featureType to allow numbers
 * already in the WhatsApp Business app (coexistence); on v5 that is on by default.
 */

interface FacebookSdk {
  init: (options: Record<string, unknown>) => void;
  login: (callback: (response: { authResponse?: { code?: string } | null }) => void, options: Record<string, unknown>) => void;
}

declare global {
  interface Window {
    FB?: FacebookSdk;
    fbAsyncInit?: () => void;
  }
}

export interface SignupConfig {
  appId: string;
  configId: string;
  version: 'v4' | 'v5';
  graphVersion: string;
  /** Pre-fills Meta's business portfolio screen (the client can still edit it) */
  prefill?: { name?: string; email?: string; website?: string; country?: string; timezone?: string };
}

/** extras.setup.business for FB.login: only the values Hontal knows */
function setupBusiness(p: SignupConfig['prefill']): Record<string, unknown> | undefined {
  if (!p) return undefined;
  const business: Record<string, unknown> = {};
  if (p.name) business.name = p.name;
  if (p.email) business.email = p.email;
  if (p.website) business.website = p.website;
  if (p.country) business.address = { country: p.country };
  if (p.timezone) business.timezone = p.timezone;
  return Object.keys(business).length ? business : undefined;
}

export interface SignupResult {
  event: string;
  data: Record<string, unknown>;
  code: string | null;
}

export class SignupCancelled extends Error {
  constructor(public readonly step: string | null = null) {
    super(step ? `The signup was closed at “${step}”.` : 'The signup was closed before it finished.');
  }
}

const FINISH = ['FINISH', 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING', 'FINISH_ONLY_WABA'];
const FACEBOOK_ORIGIN = /^https:\/\/([a-z0-9-]+\.)*facebook\.com$/;

let loading: Promise<void> | null = null;

/** Loads and initialises the SDK once. Call it before the click: the popup must open straight from the click. */
export function loadFacebookSdk(appId: string, graphVersion: string): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.FB) return Promise.resolve();
  if (loading) return loading;
  loading = new Promise<void>((resolve, reject) => {
    window.fbAsyncInit = () => {
      window.FB!.init({ appId, autoLogAppEvents: true, xfbml: false, version: graphVersion });
      resolve();
    };
    const script = document.createElement('script');
    script.src = 'https://connect.facebook.net/en_US/sdk.js';
    script.async = true;
    script.defer = true;
    script.crossOrigin = 'anonymous';
    script.onerror = () => { loading = null; reject(new Error('Could not load Facebook. Check the connection or an ad blocker, then try again.')); };
    document.body.appendChild(script);
  });
  return loading;
}

/** Opens the signup popup. Resolves with the session event and code when the client finishes. */
export function launchEmbeddedSignup(cfg: SignupConfig): Promise<SignupResult> {
  const fb = window.FB;
  if (!fb) return Promise.reject(new Error('Facebook is still loading. Try again in a moment.'));

  return new Promise<SignupResult>((resolve, reject) => {
    let session: { event: string; data: Record<string, unknown> } | null = null;
    let code: string | null | undefined; // undefined: the login callback has not run yet
    let wait: ReturnType<typeof setTimeout> | undefined;

    const finish = (fn: () => void) => { window.removeEventListener('message', onMessage); clearTimeout(wait); fn(); };
    const settle = () => {
      if (code === undefined) return;
      if (session && FINISH.includes(session.event)) {
        const s = session;
        return finish(() => resolve({ event: s.event, data: s.data, code: code ?? null }));
      }
      if (session?.event === 'CANCEL') {
        const step = typeof session.data.current_step === 'string' ? session.data.current_step : null;
        return finish(() => reject(new SignupCancelled(step)));
      }
      if (session?.event === 'ERROR') {
        const message = typeof session.data.error_message === 'string' ? session.data.error_message : 'Meta reported an error in the signup.';
        return finish(() => reject(new Error(message)));
      }
      if (code) {
        // The session event can arrive a little after the code; without it the server finds the account from the token
        clearTimeout(wait);
        wait = setTimeout(() => finish(() => resolve({ event: 'FINISH', data: {}, code: code ?? null })), 4000);
        return;
      }
      finish(() => reject(new SignupCancelled()));
    };
    const onMessage = (event: MessageEvent) => {
      if (!FACEBOOK_ORIGIN.test(event.origin)) return;
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (data?.type === 'WA_EMBEDDED_SIGNUP') {
          session = { event: String(data.event ?? ''), data: (data.data ?? {}) as Record<string, unknown> };
          settle();
        }
      } catch {
        // other messages from Facebook's frames
      }
    };
    window.addEventListener('message', onMessage);

    const business = setupBusiness(cfg.prefill);
    const setup = business ? { business } : {};
    const extras = cfg.version === 'v5'
      ? { version: 'v5', setup }
      : { setup, featureType: 'whatsapp_business_app_onboarding', sessionInfoVersion: '3' };
    fb.login((response) => {
      code = response?.authResponse?.code ?? null;
      settle();
    }, { config_id: cfg.configId, response_type: 'code', override_default_response_type: true, extras });
  });
}
