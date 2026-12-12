'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { currentMonth, monthLabel, shiftMonth } from './format';

/** Previous / next month; the future is not selectable. */
export function MonthPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const atNow = value >= currentMonth();
  return (
    <div className="inline-flex items-center rounded-lg border border-gray-200 bg-white" role="group" aria-label="Month">
      <button type="button" onClick={() => onChange(shiftMonth(value, -1))} className="p-2 text-gray-600 hover:bg-gray-50 rounded-l-lg" aria-label="Previous month">
        <ChevronLeft className="h-4 w-4" />
      </button>
      <span className="min-w-36 px-3 text-center text-sm font-medium text-gray-900" aria-live="polite">{monthLabel(value)}</span>
      <button type="button" onClick={() => onChange(shiftMonth(value, 1))} disabled={atNow}
        className="p-2 text-gray-600 hover:bg-gray-50 rounded-r-lg disabled:opacity-30 disabled:hover:bg-transparent" aria-label="Next month">
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}
