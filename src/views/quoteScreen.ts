// The async work behind a saved quote's page: draw the design image, build the
// PDF, share it. The page layout itself is quotePage in quote.ts.

import type { Property, QuoteDetail, SavedQuote } from '../core/model';
import type { Settings } from '../core/settings';
import { renderDesignImage } from '../designImage';
import { h, toast } from '../dom';
import { buildQuotePdf, quoteFileName } from '../pdf';
import { shareFile } from '../share';
import { quotePage } from './quote';

let renderToken = 0;

export function quoteScreen(
  p: Property,
  q: SavedQuote,
  s: Settings,
  onDetailChange: (detail: QuoteDetail) => void,
  onLogVisit: () => void,
): HTMLElement {
  const token = ++renderToken;
  const imageBox = h('div', { class: 'design-img' }, h('p', { class: 'muted' }, 'Drawing the design…'));
  let pdf: Promise<Blob> | null = null;

  const page = quotePage(p, q, s, imageBox, {
    onDetailChange,
    onLogVisit,
    async onShare() {
      if (!pdf) return toast('Still preparing the PDF…');
      try {
        const result = await shareFile(await pdf, quoteFileName(p, q), 'application/pdf');
        if (result === 'downloaded') toast('PDF downloaded');
      } catch (err) {
        toast(`Could not share: ${(err as Error).message}`);
      }
    },
  });

  // Render the image, then build the PDF right away so tapping Share can open
  // the share sheet immediately (iOS rejects share() if the tap was too long ago).
  renderDesignImage({ ...q.design, center: p.center }, q.detail, undefined, undefined, s.imageryApiKey)
    .then((canvas) => {
      if (token !== renderToken) return;
      const img = new Image();
      img.alt = 'Irrigation design';
      img.src = canvas.toDataURL('image/jpeg', 0.9);
      imageBox.replaceChildren(img);
      pdf = buildQuotePdf(p, q, s, canvas);
    })
    .catch((err) => {
      if (token !== renderToken) return;
      imageBox.replaceChildren(h('p', { class: 'muted' }, `Could not draw the design image: ${(err as Error).message}`));
    });

  return page;
}
