// One-page quote PDF, drawn directly with jsPDF (loaded only when needed,
// so the app itself stays small), then shared through the phone's share sheet.

import { quoteFootnote } from './core/estimate';
import type { Property, SavedQuote } from './core/model';
import { formatMoney } from './core/pricing';
import type { Settings } from './core/settings';
import { DISCLAIMER } from './designImage';
import { fmtDate, fmtDays, hidesQty, validUntil } from './views/quote';

export async function buildQuotePdf(p: Property, q: SavedQuote, s: Settings, image: HTMLCanvasElement): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = doc.internal.pageSize.getWidth();
  const M = 40;
  const right = W - M;
  let y = M + 10;

  // Header
  doc.setFont('helvetica', 'bold').setFontSize(20).text(s.businessName, M, y);
  doc.setFontSize(22).text('QUOTE', right, y, { align: 'right' });
  doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(90);
  if (s.businessPhone) doc.text(s.businessPhone, M, y + 16);
  doc.text(`#${q.number}`, right, y + 16, { align: 'right' });
  doc.text(fmtDate(q.createdAt), right, y + 29, { align: 'right' });
  y += 52;

  // Prepared for
  doc.setFontSize(9).text('PREPARED FOR', M, y);
  doc.setTextColor(20).setFontSize(11);
  const forLines = [p.customerName, p.address, p.phone].filter(Boolean);
  forLines.forEach((line, i) => doc.text(line, M, y + 15 + i * 14));
  y += 15 + Math.max(forLines.length, 1) * 14 + 8;

  // Line items. Cost-plus and repair quotes have no quantity column.
  const grouped = hidesQty(q);
  const H = doc.internal.pageSize.getHeight();
  const noteLines = q.note ? (doc.setFontSize(11).splitTextToSize(q.note, right - M) as string[]) : [];

  // Design image, shrunk when a long list of lines needs the room to stay on one page.
  const fullW = right - M;
  const below = 92 + q.lineItems.reduce((sum, i) => sum + (i.qty > 1 ? 29 : 18), 0) + noteLines.length * 14;
  const room = H - M - 24 - y - below;
  const imgH = Math.max(160, Math.min((fullW * image.height) / image.width, room));
  const imgW = (imgH * image.width) / image.height;
  doc.addImage(image.toDataURL('image/jpeg', 0.85), 'JPEG', M + (fullW - imgW) / 2, y, imgW, imgH);
  y += imgH + 22;

  const colQty = right - 150;
  const colAmt = right;
  doc.setFont('helvetica', 'bold').setFontSize(10).setTextColor(90);
  doc.text('ITEM', M, y);
  if (!grouped) doc.text('QTY', colQty, y, { align: 'right' });
  doc.text('AMOUNT', colAmt, y, { align: 'right' });
  y += 6;
  doc.setDrawColor(210).line(M, y, right, y);
  y += 16;
  doc.setFont('helvetica', 'normal').setFontSize(11).setTextColor(20);
  for (const item of q.lineItems) {
    doc.text(item.label, M, y);
    if (!grouped) doc.text(String(item.qty), colQty, y, { align: 'right' });
    doc.text(formatMoney(item.total), colAmt, y, { align: 'right' });
    if (item.qty > 1) {
      doc.setFontSize(9).setTextColor(110).text(`${formatMoney(item.unitPrice)} each`, M, y + 11);
      doc.setFontSize(11).setTextColor(20);
      y += 11;
    }
    y += 18;
  }
  doc.line(M, y - 8, right, y - 8);
  y += 6;
  doc.setFont('helvetica', 'bold').setFontSize(14).text('Total', M, y);
  doc.text(formatMoney(q.total), colAmt, y, { align: 'right' });
  y += 24;

  doc.setFont('helvetica', 'normal').setFontSize(11).text(`Estimated time: ${fmtDays(q.workdays)}`, M, y);
  y += 18;
  if (noteLines.length) doc.text(noteLines, M, y);

  // Footer
  doc.setFontSize(9).setTextColor(110).text(`${DISCLAIMER} Valid until ${validUntil(q, s)}.`, M, H - M);
  const footnote = quoteFootnote(q);
  if (footnote) doc.text(footnote, M, H - M - 13);

  return doc.output('blob');
}

export function quoteFileName(p: Property, q: SavedQuote): string {
  const who = (p.customerName || p.address || 'Customer').replace(/[^\w\s-]/g, '').trim().slice(0, 40);
  return `Quote ${q.number} - ${who}.pdf`;
}

