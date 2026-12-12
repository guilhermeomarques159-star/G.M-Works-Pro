export interface PdfTextExtractionResult {
  text: string;
  pages: string[];
  pageCount: number;
}

interface PositionedTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
}

interface VisualRow {
  y: number;
  items: PositionedTextItem[];
}

export async function createPdfLoadingTask(data: ArrayBuffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

  return pdfjs.getDocument({
    data: new Uint8Array(data.slice(0)),
    useSystemFonts: true,
  });
}

export async function loadPdfDocumentFromBytes(data: ArrayBuffer) {
  const loadingTask = await createPdfLoadingTask(data);
  return loadingTask.promise;
}

/**
 * Extrai texto puro página a página de um arquivo PDF 100% localmente no navegador usando pdfjs-dist,
 * reconstruindo cada linha visual com base nas coordenadas Y e X.
 */
export async function extractPagesFromPdf(
  file: File
): Promise<PdfTextExtractionResult> {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = await createPdfLoadingTask(arrayBuffer);

  try {
    const pdf = await loadingTask.promise;
    const pages: string[] = [];

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();

      const rows: VisualRow[] = [];
      const yTolerance = 3.5;

      for (const rawItem of content.items) {
        if (!('str' in rawItem)) continue;
        const str = rawItem.str;
        if (!str || !str.trim()) continue;

        const transform = Array.isArray(rawItem.transform)
          ? rawItem.transform
          : [1, 0, 0, 1, 0, 0];
        const x = Number(transform[4]) || 0;
        const y = Number(transform[5]) || 0;
        const width = Number(rawItem.width) || 0;

        let targetRow = rows.find((r) => Math.abs(r.y - y) <= yTolerance);
        if (!targetRow) {
          targetRow = { y, items: [] };
          rows.push(targetRow);
        }

        targetRow.items.push({ str, x, y, width });
      }

      // Ordenar linhas de cima para baixo (no PDF, Y cresce para cima)
      rows.sort((a, b) => b.y - a.y);

      const pageLines: string[] = [];
      for (const row of rows) {
        row.items.sort((a, b) => a.x - b.x);

        let lineText = '';
        let prevEndX = 0;

        for (let i = 0; i < row.items.length; i++) {
          const item = row.items[i];
          const text = item.str;
          if (i === 0) {
            lineText = text;
          } else {
            const gap = item.x - prevEndX;
            const needsSpace =
              gap > 1.5 &&
              !lineText.endsWith(' ') &&
              !text.startsWith(' ');
            lineText += (needsSpace ? ' ' : '') + text;
          }
          prevEndX = Math.max(prevEndX, item.x + item.width);
        }

        const normalized = lineText.replace(/\s+/g, ' ').trim();
        if (normalized) {
          pageLines.push(normalized);
        }
      }

      pages.push(pageLines.join('\n'));
    }

    const pageCount = pdf.numPages;
    await pdf.cleanup?.();

    return {
      pages,
      text: pages.filter(Boolean).join('\n'),
      pageCount,
    };
  } finally {
    await loadingTask.destroy().catch(() => {});
  }
}

export async function extractTextFromPdf(
  file: File
): Promise<{ text: string; pageCount: number }> {
  const result = await extractPagesFromPdf(file);
  return {
    text: result.text,
    pageCount: result.pageCount,
  };
}
