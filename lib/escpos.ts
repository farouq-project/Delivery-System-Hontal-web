import type { PosTransaction } from '@/types/pos';
import { formatQty, num, PAYMENT_LABELS } from '@/lib/pos';
import { formatDate, idr } from '@/lib/pos-receipt';

/**
 * ESC/POS receipts for Bluetooth thermal printers — the command set almost every 58/80 mm
 * receipt printer understands. Same content as the browser receipt (lib/pos-receipt.ts).
 */

export type PaperWidth = 58 | 80;

/** Characters per line in the printer's normal font. */
export const PAPER_COLUMNS: Record<PaperWidth, number> = { 58: 32, 80: 48 };

const ESC = 0x1b;
const GS  = 0x1d;
const LF  = 0x0a;

/** Printers use a one-byte code page; plain ASCII prints the same on all of them. */
export function toAscii(text: string): string {
  return text
    .replace(/[   ]/g, ' ')       // Intl puts a no-break space after "Rp"
    .replace(/[×✕]/g, 'x')
    .replace(/[‐-―−]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, '...')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\x20-\x7e]/g, '?');
}

/** Word-wraps to the line width; words longer than a line are cut. */
export function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (let word of toAscii(text).split(/\s+/).filter(Boolean)) {
    while (word.length > width) {
      if (line) { lines.push(line); line = ''; }
      lines.push(word.slice(0, width));
      word = word.slice(width);
    }
    if (!word) continue;
    if (!line) line = word;
    else if (line.length + 1 + word.length <= width) line += ` ${word}`;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

/** Label left, value right on one line; when they do not fit, the value goes on its own line. */
export function columns(left: string, right: string, width: number): string[] {
  const l = toAscii(left);
  const r = toAscii(right);
  if (l.length + 1 + r.length <= width) return [l + ' '.repeat(width - l.length - r.length) + r];
  return [...wrap(l, width), r.slice(0, width).padStart(width)];
}

class Receipt {
  private out: number[] = [ESC, 0x40]; // initialise printer

  constructor(private readonly width: number) {}

  private raw(...bytes: number[]) { this.out.push(...bytes); return this; }

  line(text = '') {
    for (const ch of toAscii(text)) this.out.push(ch.charCodeAt(0));
    return this.raw(LF);
  }
  lines(list: string[]) { list.forEach((l) => this.line(l)); return this; }
  wrapped(text: string) { return this.lines(wrap(text, this.width)); }
  row(label: string, value: string) { return this.lines(columns(label, value, this.width)); }
  rule() { return this.line('-'.repeat(this.width)); }

  align(a: 'left' | 'center') { return this.raw(ESC, 0x61, a === 'center' ? 1 : 0); }
  bold(on: boolean) { return this.raw(ESC, 0x45, on ? 1 : 0); }
  /** Double height only, so the line width stays the same. */
  tall(on: boolean) { return this.raw(GS, 0x21, on ? 0x01 : 0x00); }

  /** Feed past the tear bar; 80 mm printers usually have a cutter, 58 mm portables do not. */
  finish(cut: boolean) {
    this.raw(LF, LF, LF, LF);
    if (cut) this.raw(GS, 0x56, 0x42, 0x00);
    return Uint8Array.from(this.out);
  }
}

export function receiptBytes(tx: PosTransaction, paymentLabel: string | undefined, paper: PaperWidth): Uint8Array {
  const r = tx.receipt;
  const p = new Receipt(PAPER_COLUMNS[paper]);
  const method = paymentLabel ?? PAYMENT_LABELS[tx.payment_method ?? ''] ?? tx.payment_method ?? '-';

  p.align('center').bold(true).tall(true).wrapped(r?.merchant_name ?? 'Struk Penjualan').tall(false).bold(false);
  if (r?.merchant_address) p.wrapped(r.merchant_address);
  if (r?.merchant_phone) p.wrapped(r.merchant_phone);
  p.align('left').rule();

  p.row('No', tx.transaction_number);
  p.row('Tanggal', formatDate(tx.completed_at ?? tx.created_at, r?.invoice_date_format ?? 'DD/MM/YYYY'));
  if (tx.cashier_name) p.row('Kasir', tx.cashier_name);
  p.row('Jenis', tx.type === 'delivery' ? 'Pengiriman' : 'Walk-in');
  if (tx.type === 'delivery') {
    p.row('Pelanggan', tx.customer_name ?? '-');
    if (tx.customer_phone) p.row('Telepon', tx.customer_phone);
    if (tx.delivery_order) p.row('No. Pesanan', tx.delivery_order.order_number);
  }
  p.rule();

  for (const item of tx.items) {
    p.wrapped(item.name_snapshot);
    p.row(`  ${formatQty(item.qty)} ${item.unit_label_snapshot} x ${idr(item.unit_price)}`, idr(item.subtotal));
  }
  p.rule();

  p.row('Subtotal', idr(tx.subtotal));
  if (num(tx.discount) > 0) p.row('Diskon', `- ${idr(tx.discount)}`);
  if (num(tx.delivery_fee) > 0) p.row('Ongkos Kirim', idr(tx.delivery_fee));
  p.bold(true).row('TOTAL', idr(tx.total)).bold(false);
  p.rule();

  p.row('Pembayaran', method);
  if (tx.amount_paid !== null) {
    p.row('Dibayar', idr(tx.amount_paid));
    if (num(tx.change_amount) > 0) p.bold(true).row('Kembalian', idr(tx.change_amount)).bold(false);
  } else {
    p.row('Status', 'Bayar saat diterima');
  }
  p.rule();

  p.align('center').wrapped(r?.invoice_footer || 'Terima kasih atas kunjungan Anda.').align('left');
  return p.finish(paper === 80);
}

/** Short page to check the printer, paper width and alignment. */
export function testPageBytes(paper: PaperWidth, printerName: string): Uint8Array {
  const width = PAPER_COLUMNS[paper];
  const p = new Receipt(width);
  p.align('center').bold(true).tall(true).line('Tes Printer').tall(false).bold(false);
  p.wrapped(printerName).line(`Kertas ${paper} mm`).align('left').rule();
  p.line('1234567890'.repeat(Math.ceil(width / 10)).slice(0, width));
  p.row('Kiri', 'Kanan');
  p.bold(true).row('TOTAL', idr(12500)).bold(false);
  p.rule().align('center').line('Printer siap dipakai').align('left');
  return p.finish(paper === 80);
}
