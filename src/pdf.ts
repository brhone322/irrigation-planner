// One-page quote PDF, drawn directly with jsPDF (loaded only when needed,
// so the app itself stays small), then shared through the phone's share sheet.

import type { Property, SavedQuote } from './core/model';
import { formatMoney } from './core/pricing';
import type { Settings } from './core/settings';
import { DISCLAIMER } from './designImage';
import { fmtDate, fmtDays, validUntil } from './views/quote';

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

  // Design image
  const imgW = right - M;
  const imgH = (imgW * image.height) / image.width;
  doc.addImage(image.toDataURL('image/jpeg', 0.85), 'JPEG', M, y, imgW, imgH);
  y += imgH + 22;

  // Line items
  const colQty = right - 150;
  const colAmt = right;
  doc.setFont('helvetica', 'bold').setFontSize(10).setTextColor(90);
  doc.text('ITEM', M, y);
  doc.text('QTY', colQty, y, { align: 'right' });
  doc.text('AMOUNT', colAmt, y, { align: 'right' });
  y += 6;
  doc.setDrawColor(210).line(M, y, right, y);
  y += 16;
  doc.setFont('helvetica', 'normal').setFontSize(11).setTextColor(20);
  for (const item of q.lineItems) {
    doc.text(item.label, M, y);
    doc.text(String(item.qty), colQty, y, { align: 'right' });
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
  if (q.note) {
    const lines = doc.splitTextToSize(q.note, right - M) as string[];
    doc.text(lines, M, y);
    y += lines.length * 14;
  }

  // Footer
  const H = doc.internal.pageSize.getHeight();
  doc.setFontSize(9).setTextColor(110).text(`${DISCLAIMER} Valid until ${validUntil(q, s)}.`, M, H - M);

  return doc.output('blob');
}

export function quoteFileName(p: Property, q: SavedQuote): string {
  const who = (p.customerName || p.address || 'Customer').replace(/[^\w\s-]/g, '').trim().slice(0, 40);
  return `Quote ${q.number} - ${who}.pdf`;
}

/** Share sheet on phones (text/email/AirDrop); download elsewhere. */
export async function sharePdf(blob: Blob, fileName: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], fileName, { type: 'application/pdf' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: fileName });
      return 'shared';
    } catch (err) {
      if ((err as Error).name === 'AbortError') return 'cancelled';
      // Fall through to download if sharing fails for another reason.
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}
