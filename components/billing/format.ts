import type { AgreementModel, BillingInvoice, CommissionBasis, InvoiceStatus, SetupPlan } from '@/types';

export const rp = (n: number | null | undefined) => `Rp ${Math.round(n ?? 0).toLocaleString('id-ID')}`;

export function currentMonth(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }).slice(0, 7);
}

export function todayJakarta(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
}

export function shiftMonth(period: string, by: number): string {
  const [y, m] = period.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function monthLabel(period: string): string {
  const [y, m] = period.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export function dayLabel(date: string | null | undefined): string {
  if (!date) return '—';
  return new Date(`${date.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export const MODEL_LABEL: Record<AgreementModel, string> = { revenue_share: 'Revenue sharing', subscription: 'Subscription' };

export const INVOICE_CHIP: Record<InvoiceStatus | 'not_generated', { label: string; className: string }> = {
  not_generated: { label: 'Not generated', className: 'bg-gray-100 text-gray-600' },
  issued:        { label: 'Issued · unpaid', className: 'bg-amber-100 text-amber-800' },
  paid:          { label: 'Paid · verified', className: 'bg-emerald-100 text-emerald-700' },
  void:          { label: 'Void', className: 'bg-gray-100 text-gray-500 line-through' },
};

export const AGREEMENT_CHIP: Record<string, string> = {
  draft: 'bg-gray-100 text-gray-600', active: 'bg-emerald-100 text-emerald-700', scheduled: 'bg-sky-100 text-sky-700',
  expired: 'bg-amber-100 text-amber-800', ended: 'bg-gray-100 text-gray-600', terminated: 'bg-red-50 text-red-700',
};

export const REASON_LABEL: Record<string, string> = {
  cancelled: 'Cancelled before delivery', before_agreement: 'Recorded before the agreement started',
  baseline_not_locked: 'Customer baseline not locked yet', existing_customer: 'Customer is in the baseline',
  no_customer: 'No customer or phone on the order', no_amount: 'No commissionable amount',
  picked_up: 'Picked up at the store', hontal_kirim: 'Hontal Kirim order',
};

export const COMMISSION_BASIS_LABEL: Record<CommissionBasis, string> = {
  new_customers: 'New customers only (old rule)',
  all_delivery: 'Every delivery order',
};

export const SETUP_PLAN_LABEL: Record<SetupPlan, string> = {
  single: 'Once',
  instalments: '3 instalments (40% / 30% / 30%)',
};

/** "Commission 5%", "Subscription", "Setup 1/3", "Setup" */
export function invoiceTypeLabel(i: Pick<BillingInvoice, 'type' | 'commission_rate' | 'installment'> & { commission_basis?: CommissionBasis | null }): string {
  if (i.type === 'commission') return `${i.commission_basis === 'all_delivery' ? 'Usage fee' : 'Commission'} ${i.commission_rate}%`;
  if (i.type === 'setup') return i.installment ? `Setup ${i.installment}/3` : 'Setup';
  return 'Subscription';
}

export const BASIS_LABEL: Record<string, string> = { pos: 'POS (subtotal − discount)', chat: 'WhatsApp order lines', order_value: 'Order value' };
