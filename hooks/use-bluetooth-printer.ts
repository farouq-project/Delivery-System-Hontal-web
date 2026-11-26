'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import {
  connectPrinter, disconnectPrinter, getPrinterServerState, getPrinterState, isBluetoothSupported,
  printBytes, restorePrinter, subscribePrinter,
} from '@/lib/bluetooth-printer';
import { receiptBytes, testPageBytes } from '@/lib/escpos';
import { usePrinterSettings } from '@/store/printer';
import type { PosTransaction } from '@/types/pos';

/** Bluetooth receipt printer: status, connect / disconnect, print a sale or a test page. */
export function useBluetoothPrinter() {
  const printer   = useSyncExternalStore(subscribePrinter, getPrinterState, getPrinterServerState);
  const supported = useSyncExternalStore(subscribePrinter, isBluetoothSupported, () => false);
  const paperWidth = usePrinterSettings((s) => s.paperWidth);

  useEffect(() => { restorePrinter(); }, []);

  const printSale = useCallback(
    (tx: PosTransaction, paymentLabel?: string) => printBytes(receiptBytes(tx, paymentLabel, paperWidth)),
    [paperWidth],
  );
  const printTest = useCallback(
    () => printBytes(testPageBytes(paperWidth, printer.name ?? 'Printer')),
    [paperWidth, printer.name],
  );

  return {
    ...printer,
    supported,
    /** A printer is chosen (linked now, or reopened automatically on the next print) */
    hasPrinter: printer.status !== 'none' && printer.status !== 'connecting',
    connect: connectPrinter,
    disconnect: disconnectPrinter,
    printSale,
    printTest,
  };
}
