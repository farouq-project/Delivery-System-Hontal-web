'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface CashierState {
  cashierName: string;
  setCashierName: (name: string) => void;
}

export const useCashierStore = create<CashierState>()(
  persist(
    (set) => ({
      // A neutral default, not a person's name; a merchant's own cashiers replace it on the orders page
      cashierName: 'Kasir',
      setCashierName: (name) => set({ cashierName: name }),
    }),
    { name: 'hontal_cashier_store' },
  ),
);
