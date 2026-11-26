'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { PaperWidth } from '@/lib/escpos';

/** Bluetooth receipt printer preferences, kept per device (each till has its own printer). */
interface PrinterSettings {
  paperWidth: PaperWidth;
  autoPrint: boolean;
  setPaperWidth: (w: PaperWidth) => void;
  setAutoPrint: (on: boolean) => void;
}

export const usePrinterSettings = create<PrinterSettings>()(
  persist(
    (set) => ({
      paperWidth: 58,
      autoPrint: false,
      setPaperWidth: (paperWidth) => set({ paperWidth }),
      setAutoPrint: (autoPrint) => set({ autoPrint }),
    }),
    { name: 'hontal_printer_settings' },
  ),
);
