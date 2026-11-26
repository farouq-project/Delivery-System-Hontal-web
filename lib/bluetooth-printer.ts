'use client';

/**
 * Bluetooth (BLE) receipt printer over Web Bluetooth.
 *
 * Works in Chrome / Edge on Android, Windows, macOS and ChromeOS over HTTPS. Not available on
 * iPhone / iPad or in Firefox — those keep the browser Print. Printers that only speak classic
 * Bluetooth (no BLE) do not show up in the picker.
 *
 * One printer per browser: the choice is remembered, and the link is re-opened automatically
 * when the printer has gone to sleep.
 */

// ── Minimal Web Bluetooth types (not part of TypeScript's DOM library) ──────────────────────
interface BtCharacteristic {
  uuid: string;
  properties: { write: boolean; writeWithoutResponse: boolean };
  writeValueWithResponse(value: BufferSource): Promise<void>;
  writeValueWithoutResponse(value: BufferSource): Promise<void>;
}
interface BtService { uuid: string; getCharacteristics(): Promise<BtCharacteristic[]> }
interface BtServer {
  connected: boolean;
  connect(): Promise<BtServer>;
  disconnect(): void;
  getPrimaryServices(): Promise<BtService[]>;
}
interface BtDevice extends EventTarget { id: string; name?: string; gatt?: BtServer }
interface BtApi {
  requestDevice(options: { acceptAllDevices: boolean; optionalServices: string[] }): Promise<BtDevice>;
  getDevices?(): Promise<BtDevice[]>;
}

/** Printer services used by common 58/80 mm thermal printers (listed so the browser allows them). */
const PRINTER_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb', // most generic 58 mm printers
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2', // Xprinter and many others
  '49535343-fe7d-4ae5-8fa9-9fafd205e455', // ISSC / Microchip serial
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb', // HM-10 style serial
  '0000fee7-0000-1000-8000-00805f9b34fb',
  '0000ae30-0000-1000-8000-00805f9b34fb',
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e', // Nordic UART
];

const STORAGE_KEY = 'hontal_bt_printer';
const CONNECT_TIMEOUT_MS = 10_000;

export type PrinterStatus =
  | 'none'        // no printer chosen in this browser
  | 'connecting'
  | 'ready'       // linked
  | 'idle'        // chosen, link closed (asleep / out of range) — reopened on the next print
  | 'printing';

export interface PrinterState {
  status: PrinterStatus;
  name: string | null;
  /** Name of the printer used last time, when this browser cannot reopen it without asking */
  lastUsed: string | null;
  error: string | null;
}

const bluetooth = (): BtApi | undefined =>
  typeof navigator === 'undefined' ? undefined : (navigator as unknown as { bluetooth?: BtApi }).bluetooth;

export function isBluetoothSupported(): boolean {
  return typeof window !== 'undefined' && window.isSecureContext && !!bluetooth();
}

// ── State shared by every component (useSyncExternalStore) ──────────────────────────────────
let state: PrinterState = { status: 'none', name: null, lastUsed: readRemembered()?.name ?? null, error: null };
let device: BtDevice | null = null;
let channel: BtCharacteristic | null = null;
const listeners = new Set<() => void>();

function update(patch: Partial<PrinterState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function subscribePrinter(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export const getPrinterState = (): PrinterState => state;
const SERVER_STATE: PrinterState = { status: 'none', name: null, lastUsed: null, error: null };
export const getPrinterServerState = (): PrinterState => SERVER_STATE;

// ── Remembering the printer ────────────────────────────────────────────────────────────────
function readRemembered(): { id: string; name: string } | null {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function remember(d: BtDevice) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ id: d.id, name: d.name ?? 'Printer' })); } catch { /* private mode */ }
}
function forget() {
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* private mode */ }
}

function message(err: unknown): string {
  const e = err as { name?: string; message?: string };
  if (e?.name === 'NotFoundError') return 'No printer chosen.';
  if (e?.name === 'SecurityError') return 'The browser blocked Bluetooth. Allow it for this site and try again.';
  if (e?.name === 'NetworkError') return 'Could not reach the printer. Check it is on and close by, then try again.';
  return e?.message || 'Printer error.';
}

function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${what} took too long. Is the printer on?`)), ms)),
  ]);
}

/** Opens the link and finds the channel the printer accepts data on. */
async function openChannel(d: BtDevice): Promise<BtCharacteristic> {
  if (!d.gatt) throw new Error('This device does not support Bluetooth LE printing.');
  const server = await withTimeout(d.gatt.connect(), CONNECT_TIMEOUT_MS, 'Connecting');
  const services = await server.getPrimaryServices();
  services.sort((a, b) => rank(a.uuid) - rank(b.uuid));
  for (const service of services) {
    for (const c of await service.getCharacteristics()) {
      if (c.properties.write || c.properties.writeWithoutResponse) return c;
    }
  }
  server.disconnect();
  throw new Error('This device is not a supported printer. Choose the receipt printer from the list.');
}
const rank = (uuid: string) => {
  const i = PRINTER_SERVICES.indexOf(uuid.toLowerCase());
  return i === -1 ? PRINTER_SERVICES.length : i;
};

function onDisconnected() {
  channel = null;
  if (device) update({ status: 'idle' });
}

async function attach(d: BtDevice) {
  if (device && device !== d) device.removeEventListener('gattserverdisconnected', onDisconnected);
  channel = await openChannel(d);
  device = d;
  d.addEventListener('gattserverdisconnected', onDisconnected);
  remember(d);
  update({ status: 'ready', name: d.name ?? 'Printer', lastUsed: d.name ?? 'Printer', error: null });
}

// ── Public actions ─────────────────────────────────────────────────────────────────────────

/** Shows the browser's device picker. Must run from a click. */
export async function connectPrinter(): Promise<void> {
  const bt = bluetooth();
  if (!bt) throw new Error('Bluetooth printing is not available in this browser.');
  update({ status: 'connecting', error: null });
  try {
    const d = await bt.requestDevice({ acceptAllDevices: true, optionalServices: PRINTER_SERVICES });
    await attach(d);
  } catch (err) {
    update({ status: device ? 'idle' : 'none', error: message(err) });
    throw err;
  }
}

/**
 * Picks the remembered printer back up after a page reload, without the picker, where the
 * browser allows it (Chrome with saved Bluetooth permissions). The link opens on the next print.
 */
export async function restorePrinter(): Promise<void> {
  const bt = bluetooth();
  const saved = readRemembered();
  if (device || !bt?.getDevices || !saved) return;
  try {
    const found = (await bt.getDevices()).find((d) => d.id === saved.id);
    if (found) {
      device = found;
      found.addEventListener('gattserverdisconnected', onDisconnected);
      update({ status: 'idle', name: found.name ?? saved.name, error: null });
    }
  } catch { /* not allowed here — the user connects again */ }
}

export function disconnectPrinter() {
  if (device) {
    device.removeEventListener('gattserverdisconnected', onDisconnected);
    if (device.gatt?.connected) device.gatt.disconnect();
  }
  device = null;
  channel = null;
  forget();
  update({ status: 'none', name: null, lastUsed: null, error: null });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Sends in small pieces: BLE links carry ~20–180 bytes per write. */
async function send(c: BtCharacteristic, data: Uint8Array) {
  let size = 100;
  for (let i = 0; i < data.length;) {
    const part = data.slice(i, i + size);
    try {
      if (c.properties.write) {
        await c.writeValueWithResponse(part);
      } else {
        await c.writeValueWithoutResponse(part);
        await sleep(20); // let the printer's buffer drain
      }
      i += part.length;
    } catch (err) {
      if (size > 20) { size = 20; continue; } // link allows only small packets — retry smaller
      throw err;
    }
  }
}

export async function printBytes(data: Uint8Array): Promise<void> {
  if (!device) throw new Error('Connect a Bluetooth printer first.');
  update({ status: 'printing', error: null });
  try {
    if (!channel || !device.gatt?.connected) channel = await openChannel(device);
    await send(channel, data);
    update({ status: 'ready' });
  } catch (err) {
    channel = null;
    update({ status: device?.gatt?.connected ? 'ready' : 'idle', error: message(err) });
    throw err;
  }
}
