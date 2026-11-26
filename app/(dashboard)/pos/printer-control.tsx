'use client';

import { useEffect, useRef, useState } from 'react';
import { Bluetooth, BluetoothOff, Loader2, Printer, X } from 'lucide-react';
import { useBluetoothPrinter } from '@/hooks/use-bluetooth-printer';
import { usePrinterSettings } from '@/store/printer';
import type { PaperWidth } from '@/lib/escpos';
import { Button } from '@/components/ui/button';

const STATUS_TEXT: Record<string, string> = {
  none: 'No printer',
  connecting: 'Connecting…',
  ready: 'Connected',
  idle: 'Reconnects when printing',
  printing: 'Printing…',
};

/** POS header button: choose the Bluetooth receipt printer, paper width, auto-print, test page. */
export default function PrinterControl() {
  const printer = useBluetoothPrinter();
  const { paperWidth, setPaperWidth, autoPrint, setAutoPrint } = usePrinterSettings();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const busy = printer.status === 'connecting' || printer.status === 'printing';
  const dot = printer.status === 'ready' ? 'bg-green-500' : printer.hasPrinter ? 'bg-amber-400' : 'bg-gray-300';

  return (
    <div className="relative" ref={ref}>
      <Button variant="outline" size="sm" onClick={() => setOpen((o) => !o)} aria-expanded={open} title="Bluetooth printer">
        <span className="relative">
          <Printer className="h-4 w-4" />
          <span className={`absolute -right-1 -top-1 h-2 w-2 rounded-full ring-2 ring-white ${dot}`} />
        </span>
        <span className="max-w-32 truncate">{printer.hasPrinter ? printer.name : 'Printer'}</span>
      </Button>

      {open && (
        <div className="absolute right-0 z-30 mt-2 w-80 rounded-lg border bg-white p-4 shadow-lg text-sm space-y-3">
          <div className="flex items-center justify-between">
            <p className="font-semibold flex items-center gap-1.5"><Bluetooth className="h-4 w-4 text-blue-600" /> Bluetooth printer</p>
            <button onClick={() => setOpen(false)} className="text-gray-400 hover:text-gray-700" aria-label="Close"><X className="h-4 w-4" /></button>
          </div>

          {!printer.supported ? (
            <div className="rounded-md bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800 space-y-1">
              <p className="font-medium flex items-center gap-1"><BluetoothOff className="h-3.5 w-3.5" /> Not available in this browser</p>
              <p>Use Chrome or Edge on Android, Windows, Mac or Chromebook. On iPhone / iPad, use the normal Print button.</p>
            </div>
          ) : (
            <>
              <div className="rounded-md bg-gray-50 border px-3 py-2">
                <p className="font-medium truncate">{printer.name ?? 'No printer chosen'}</p>
                <p className="text-xs text-gray-500 flex items-center gap-1">
                  {busy && <Loader2 className="h-3 w-3 animate-spin" />}
                  {STATUS_TEXT[printer.status]}
                  {printer.status === 'none' && printer.lastUsed && ` · last used: ${printer.lastUsed}`}
                </p>
              </div>

              <div className="flex gap-2">
                <Button size="sm" className="flex-1" disabled={busy} onClick={() => printer.connect().catch(() => {})}>
                  {printer.hasPrinter ? 'Change printer' : 'Connect printer'}
                </Button>
                {printer.hasPrinter && (
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => printer.printTest().catch(() => {})}>
                    Test print
                  </Button>
                )}
              </div>

              <div>
                <p className="text-xs font-medium text-gray-600 mb-1">Paper width</p>
                <div className="flex gap-2">
                  {([58, 80] as PaperWidth[]).map((w) => (
                    <button
                      key={w}
                      onClick={() => setPaperWidth(w)}
                      className={`flex-1 rounded-md border px-2 py-1.5 text-xs ${paperWidth === w ? 'border-blue-500 bg-blue-50 text-blue-700 font-medium' : 'hover:bg-gray-50'}`}
                    >
                      {w} mm
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={autoPrint} onChange={(e) => setAutoPrint(e.target.checked)} />
                Print the receipt automatically after each sale
              </label>

              {printer.error && <p className="text-xs text-red-600">{printer.error}</p>}

              {printer.hasPrinter && (
                <button onClick={() => printer.disconnect()} className="text-xs text-gray-400 hover:text-red-600">
                  Forget this printer
                </button>
              )}

              <p className="text-[11px] text-gray-400 leading-snug">
                Turn the printer on, then choose it from the list — no pairing in phone settings needed.
                Printers that only support classic Bluetooth (not Bluetooth LE) will not appear; use the normal Print for those.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
