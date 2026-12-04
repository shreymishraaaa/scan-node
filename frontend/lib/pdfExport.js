// Builds a real PDF file from the on-screen dashboard.
// Every element marked [data-pdf-block] is captured as an image; blocks that sit side by
// side on screen stay side by side, and page breaks only fall between rows of blocks, so a
// chart is never cut in half (only a block taller than a whole page is split).

const PAGE = { format: 'a4', orientation: 'landscape' };
const MARGIN = 28;
const HEADER_GAP = 10;
const ROW_GAP = 8;

// SVG text styled by CSS classes loses those styles when rasterised; copy the computed
// values onto attributes in the cloned document so labels keep their size and colour.
function inlineSvgStyles(clonedDoc) {
  const view = clonedDoc.defaultView;
  clonedDoc.querySelectorAll('svg text, svg path, svg circle, svg line').forEach((node) => {
    const cs = view.getComputedStyle(node);
    if (node.tagName === 'text') {
      node.setAttribute('font-size', cs.fontSize);
      node.setAttribute('font-weight', cs.fontWeight);
      node.setAttribute('font-family', cs.fontFamily);
    }
    if (cs.fill && cs.fill !== 'none' && !node.getAttribute('fill')) node.setAttribute('fill', cs.fill);
  });
  // Scrollable lists (e.g. spending by member) are expanded so the PDF shows every row.
  clonedDoc.querySelectorAll('[data-pdf-expand]').forEach((el) => { el.style.maxHeight = 'none'; el.style.overflow = 'visible'; });
  clonedDoc.querySelectorAll('[data-pdf-ignore]').forEach((el) => { el.style.display = 'none'; });
}

// jsPDF's built-in Helvetica only covers Latin-1: map ₹, curly quotes etc. to safe text.
const pdfText = (text) => String(text)
  .replace(/₹\s?(?=\d)/g, 'Rs ').replace(/₹/g, 'Rs').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/…/g, '...')
  .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');

export async function exportDashboardPdf(root, { filename, title: rawTitle, subtitle: rawSubtitle, onProgress }) {
  const title = pdfText(rawTitle);
  const subtitle = pdfText(rawSubtitle);
  const [{ jsPDF }, html2canvasModule] = await Promise.all([import('jspdf'), import('html2canvas-pro')]);
  const html2canvas = html2canvasModule.default || html2canvasModule;

  const doc = new jsPDF({ unit: 'pt', ...PAGE });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const contentW = pageW - MARGIN * 2;
  const bottom = pageH - MARGIN - 14; // leave room for the footer

  const rootBox = root.getBoundingClientRect();
  const k = contentW / rootBox.width; // on-screen px -> pdf pt (one scale for every block)

  // Group blocks into visual rows by their on-screen top edge.
  const blocks = [...root.querySelectorAll('[data-pdf-block]')].filter((el) => el.offsetParent !== null);
  const rows = [];
  blocks.forEach((el) => {
    const box = el.getBoundingClientRect();
    const row = rows.find((r) => Math.abs(r.top - box.top) < 4);
    const item = { el, left: box.left - rootBox.left, width: box.width };
    if (row) row.items.push(item); else rows.push({ top: box.top, items: [item] });
  });
  rows.sort((a, b) => a.top - b.top);

  // Header on the first page.
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.setTextColor('#102033');
  doc.text(title, MARGIN, MARGIN + 6);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor('#64748b');
  const subLines = doc.splitTextToSize(subtitle, contentW);
  doc.text(subLines, MARGIN, MARGIN + 22);
  let y = MARGIN + 22 + subLines.length * 11 + HEADER_GAP;

  // Capture every row first so layout can look ahead (headings stay with their content).
  const captured = [];
  for (let r = 0; r < rows.length; r += 1) {
    onProgress?.(r + 1, rows.length);
    // eslint-disable-next-line no-await-in-loop
    const shots = await Promise.all(rows[r].items.map(async (item) => ({
      ...item,
      canvas: await html2canvas(item.el, { scale: 2, backgroundColor: '#ffffff', logging: false, useCORS: true, onclone: inlineSvgStyles }),
    })));
    captured.push({ shots, height: Math.max(...shots.map((sh) => (sh.canvas.height / 2) * k)), keepNext: rows[r].items.some((it) => it.el.hasAttribute('data-pdf-keep-next')) });
  }

  const fullPage = bottom - MARGIN;
  const img = (canvas) => canvas.toDataURL('image/jpeg', 0.92);
  for (let r = 0; r < captured.length; r += 1) {
    const { shots, height: rowH, keepNext } = captured[r];
    // A section heading needs room for itself plus (the start of) the row after it.
    const next = keepNext ? captured[r + 1] : null;
    const needed = rowH + (next ? Math.min(next.height, fullPage - rowH - ROW_GAP) + ROW_GAP : 0);

    if (rowH <= fullPage) {
      // Fits on one page: move to a new page if it (and a following row for headings) doesn't fit.
      if (y + needed > bottom && y > MARGIN + 1) { doc.addPage(); y = MARGIN; }
      shots.forEach((shot) => {
        doc.addImage(img(shot.canvas), 'JPEG', MARGIN + shot.left * k, y, shot.width * k, (shot.canvas.height / 2) * k, undefined, 'FAST');
      });
      y += rowH + ROW_GAP;
    } else {
      // Taller than a whole page (e.g. a long table): slice each block across pages.
      if (y > MARGIN + fullPage * 0.6) { doc.addPage(); y = MARGIN; }
      let endY = y;
      shots.forEach((shot) => {
        const x = MARGIN + shot.left * k;
        const w = shot.width * k;
        const h = (shot.canvas.height / 2) * k;
        const pxPerPt = shot.canvas.height / h;
        let done = 0;
        let sliceY = y;
        while (done < h - 0.5) {
          const take = Math.min(bottom - sliceY, h - done);
          const slice = document.createElement('canvas');
          slice.width = shot.canvas.width;
          slice.height = Math.max(1, Math.round(take * pxPerPt));
          slice.getContext('2d').drawImage(shot.canvas, 0, Math.round(done * pxPerPt), slice.width, slice.height, 0, 0, slice.width, slice.height);
          doc.addImage(img(slice), 'JPEG', x, sliceY, w, take, undefined, 'FAST');
          done += take;
          sliceY += take;
          if (done < h - 0.5) { doc.addPage(); sliceY = MARGIN; }
        }
        endY = sliceY;
      });
      y = endY + ROW_GAP;
    }
  }

  // Footer with page numbers.
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p += 1) {
    doc.setPage(p);
    doc.setFontSize(8); doc.setTextColor('#94a3b8');
    doc.text(`${title} · page ${p} of ${pages}`, MARGIN, pageH - MARGIN + 6);
    doc.text(`Generated ${new Date().toLocaleString()}`, pageW - MARGIN, pageH - MARGIN + 6, { align: 'right' });
  }
  doc.save(filename);
}

