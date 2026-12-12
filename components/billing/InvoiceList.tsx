import Link from 'next/link';
import type { BillingInvoice } from '@/types';
import { INVOICE_CHIP, monthLabel, rp } from './format';

/** Invoices with their status; each opens the printable invoice. */
export function InvoiceList({ invoices, empty = 'No invoices yet.' }: { invoices: BillingInvoice[]; empty?: string }) {
  if (!invoices.length) return <p className="text-sm text-gray-500">{empty}</p>;
  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
          <tr>
            <th className="px-4 py-2 font-medium">Invoice</th><th className="px-3 py-2 font-medium">Period</th>
            <th className="px-3 py-2 font-medium">Type</th><th className="px-3 py-2 font-medium text-right">Amount</th>
            <th className="px-4 py-2 font-medium">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {invoices.map((i) => (
            <tr key={i.id}>
              <td className="px-4 py-2.5 whitespace-nowrap"><Link href={`/invoice/${i.id}`} className="font-medium text-blue-600 hover:underline">{i.number}</Link></td>
              <td className="px-3 py-2.5 whitespace-nowrap text-gray-700">{monthLabel(i.period)}</td>
              <td className="px-3 py-2.5 whitespace-nowrap text-gray-600">{i.type === 'commission' ? `Commission ${i.commission_rate}%` : 'Subscription'}</td>
              <td className="px-3 py-2.5 text-right tabular-nums font-medium whitespace-nowrap">{rp(i.amount_due)}</td>
              <td className="px-4 py-2.5 whitespace-nowrap">
                <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${INVOICE_CHIP[i.status].className}`}>{INVOICE_CHIP[i.status].label}</span>
                {i.status === 'issued' && i.client_reference && <span className="ml-2 text-xs text-gray-500">payment reported</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
