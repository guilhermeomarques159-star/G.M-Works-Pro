'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  FileText,
  Upload,
  Trash2,
  AlertCircle,
  Plus,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';
import { createPdfLoadingTask } from '@/lib/pdf-extractor';
import {
  CongregationLetterRecord,
  clearAllLettersFromDb,
  loadLettersFromDb,
  saveLetterToDb,
} from '@/lib/letters-storage';

function PdfOriginalCanvasViewer({
  pdfBytes,
  fileName,
  onRendered,
}: {
  pdfBytes: ArrayBuffer;
  fileName: string;
  onRendered?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onRenderedRef = useRef(onRendered);
  const [rendering, setRendering] = useState(true);
  const [hasPages, setHasPages] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    onRenderedRef.current = onRendered;
  }, [onRendered]);

  useEffect(() => {
    let cancelled = false;
    let activeTask: Awaited<ReturnType<typeof createPdfLoadingTask>> | null =
      null;
    const container = containerRef.current;
    if (!container) return;

    const renderAllPages = async () => {
      setRendering(true);
      setRenderError(null);

      try {
        activeTask = await createPdfLoadingTask(pdfBytes);
        if (cancelled) {
          await activeTask.destroy().catch(() => {});
          return;
        }

        const pdf = await activeTask.promise;
        if (cancelled) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const containerWidth = Math.max(container.clientWidth - 4, 280);
        const fragment = document.createDocumentFragment();

        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
          const page = await pdf.getPage(pageNum);
          if (cancelled) return;

          const baseViewport = page.getViewport({ scale: 1 });
          const targetScale =
            Math.max(containerWidth / baseViewport.width, 1) * dpr;
          const viewport = page.getViewport({ scale: targetScale });

          const pageWrapper = document.createElement('div');
          pageWrapper.className =
            'rounded-xl overflow-hidden bg-white border border-[#18171C]/10 shadow-xs';

          if (pdf.numPages > 1) {
            const label = document.createElement('div');
            label.className =
              'px-3 py-1.5 bg-[#F4F4F6] text-[11px] font-semibold text-[#18171C]/65 border-b border-[#18171C]/10';
            label.textContent = `Página ${pageNum} de ${pdf.numPages}`;
            pageWrapper.appendChild(label);
          }

          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          canvas.style.width = '100%';
          canvas.style.maxWidth = '100%';
          canvas.style.height = 'auto';
          canvas.style.display = 'block';
          canvas.setAttribute(
            'aria-label',
            `${fileName} — Página ${pageNum}`
          );

          const ctx = canvas.getContext('2d');
          if (ctx) {
            await page.render({
              canvasContext: ctx,
              viewport,
              canvas,
            }).promise;
          }

          if (cancelled) return;
          pageWrapper.appendChild(canvas);
          fragment.appendChild(pageWrapper);
        }

        if (cancelled) return;
        container.replaceChildren(fragment);
        setHasPages(true);
        requestAnimationFrame(() => {
          onRenderedRef.current?.();
        });
      } catch {
        if (!cancelled) {
          setRenderError('Não foi possível renderizar o PDF original.');
        }
      } finally {
        if (!cancelled) {
          setRendering(false);
        }
      }
    };

    void renderAllPages();

    return () => {
      cancelled = true;
      if (activeTask) {
        void activeTask.destroy().catch(() => {});
      }
    };
  }, [pdfBytes, fileName]);

  return (
    <div className="relative space-y-3">
      {rendering && !hasPages && (
        <p className="text-xs text-[#18171C]/60 dark:text-[#F4F4F6]/60 py-2">
          Carregando PDF original...
        </p>
      )}
      {renderError && (
        <p className="text-xs text-rose-600 dark:text-rose-400 py-2">
          {renderError}
        </p>
      )}
      <div
        ref={containerRef}
        className={`space-y-3 transition-opacity duration-150 ${
          rendering && hasPages ? 'opacity-60' : 'opacity-100'
        }`}
      />
    </div>
  );
}

export default function CongregationLettersCard() {
  const [letters, setLetters] = useState<CongregationLetterRecord[]>([]);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmClearLetters, setConfirmClearLetters] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const preservedScrollRef = useRef<number | null>(null);

  useEffect(() => {
    let mounted = true;
    void loadLettersFromDb().then((stored) => {
      if (mounted) {
        setLetters(stored);
        setActiveIndex(0);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const safeIndex =
    letters.length > 0 ? Math.min(activeIndex, letters.length - 1) : 0;
  const activeLetter = letters[safeIndex] ?? null;
  const hasMultiplePdfs = letters.length > 1;
  const isLastPdf = hasMultiplePdfs && safeIndex === letters.length - 1;

  const handleFilesSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (fileList.length === 0) return;

    setErrorMsg(null);
    setIsLoadingFiles(true);

    const addedRecords: CongregationLetterRecord[] = [];
    const failedNames: string[] = [];

    try {
      for (const file of fileList) {
        const isPdf =
          file.type === 'application/pdf' ||
          file.name.toLowerCase().endsWith('.pdf');

        if (!isPdf) {
          failedNames.push(file.name);
          continue;
        }

        let tempTask: Awaited<ReturnType<typeof createPdfLoadingTask>> | null =
          null;
        try {
          const pdfBytes = await file.arrayBuffer();
          tempTask = await createPdfLoadingTask(pdfBytes);
          const pdfDoc = await tempTask.promise;
          const cleanTitle = file.name.replace(/\.pdf$/i, '').trim() || 'Carta';
          const record: CongregationLetterRecord = {
            id: `letter-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            fileName: file.name,
            title: cleanTitle,
            addedAt: new Date().toISOString(),
            pageCount: pdfDoc.numPages,
            pages: [],
            read: false,
            pdfBytes,
          };

          await saveLetterToDb(record);
          addedRecords.push(record);
        } catch {
          failedNames.push(file.name);
        } finally {
          if (tempTask) {
            await tempTask.destroy().catch(() => {});
          }
        }
      }

      if (addedRecords.length > 0) {
        setLetters((prev) => {
          const next = [...prev, ...addedRecords];
          if (prev.length === 0) {
            setActiveIndex(0);
          }
          return next;
        });
      }

      if (failedNames.length > 0) {
        setErrorMsg(
          `Não foi possível carregar ${failedNames.length === 1 ? 'o arquivo' : 'os arquivos'}: ${failedNames.join(', ')}. Verifique se são PDFs válidos.`
        );
      }
    } finally {
      setIsLoadingFiles(false);
    }
  };

  const handleNextOrRestartPdf = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!hasMultiplePdfs) return;
    e.currentTarget.blur();
    const scrollParent = sectionRef.current?.closest('main');
    if (scrollParent) {
      preservedScrollRef.current = scrollParent.scrollTop;
    }
    setActiveIndex((prev) => (prev >= letters.length - 1 ? 0 : prev + 1));
  };

  const restoreScrollPosition = () => {
    if (preservedScrollRef.current === null) return;
    const scrollParent = sectionRef.current?.closest('main');
    if (scrollParent) {
      scrollParent.scrollTop = preservedScrollRef.current;
    }
    preservedScrollRef.current = null;
  };

  const handleClearAll = async () => {
    preservedScrollRef.current = null;
    setLetters([]);
    setActiveIndex(0);
    setErrorMsg(null);
    await clearAllLettersFromDb();
  };

  return (
    <section
      ref={sectionRef}
      className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-3.5 sm:p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#18171C]/10 dark:border-white/[0.07]">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#2756CA]/12 dark:bg-[#2756CA]/25 text-[#2756CA] dark:text-[#7AA2FF] flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-base sm:text-lg font-bold tracking-tight text-[#18171C] dark:text-[#F4F4F6]">
              Cartas para a Congregação (PDF)
            </h3>
            <p className="text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65 mt-0.5 leading-snug">
              Carregue um ou mais PDFs para leitura no formato original sem interromper o cronômetro.
            </p>
          </div>
        </div>

        <div className="flex items-center flex-wrap gap-2 w-full sm:w-auto max-w-full sm:ml-auto">
          {letters.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClearLetters(true)}
              className="flex-auto sm:flex-initial max-w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Trash2 className="w-4 h-4 shrink-0" />
              <span>Excluir tudo</span>
            </button>
          )}

          <label className="flex-auto sm:flex-initial max-w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors">
            <Plus className="w-4 h-4 shrink-0" />
            <span>
              {isLoadingFiles
                ? 'Carregando...'
                : letters.length > 0
                  ? 'Adicionar PDFs'
                  : 'Carregar PDFs'}
            </span>
            <input
              ref={inputRef}
              type="file"
              accept=".pdf,application/pdf"
              multiple
              onChange={handleFilesSelected}
              className="sr-only"
            />
          </label>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-300 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 text-xs sm:text-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {!activeLetter ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="w-full rounded-xl border border-dashed border-[#2756CA]/35 dark:border-[#7AA2FF]/30 hover:border-[#2756CA] dark:hover:border-[#7AA2FF] bg-[#F4F4F6]/80 dark:bg-[#111015] p-5 sm:p-6 text-center transition-colors flex flex-col items-center justify-center gap-2"
        >
          <Upload className="w-6 h-6 text-[#2756CA] dark:text-[#7AA2FF]" />
          <span className="block text-xs sm:text-sm font-medium text-[#18171C] dark:text-[#F4F4F6]">
            Toque para carregar um ou mais PDFs das cartas
          </span>
          <span className="block text-xs text-[#18171C]/60 dark:text-[#F4F4F6]/60">
            As cartas serão exibidas diretamente em PDF Original.
          </span>
        </button>
      ) : (
        <div className="rounded-2xl border border-[#18171C]/10 dark:border-white/[0.08] bg-[#F4F4F6] dark:bg-[#111015] overflow-hidden">
          <div className="p-3 sm:px-4 bg-white dark:bg-[#18171C] border-b border-[#18171C]/10 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-display text-sm sm:text-base font-bold text-[#18171C] dark:text-[#F4F4F6] truncate">
                {activeLetter.title}
              </p>
              <p className="text-xs text-[#18171C]/60 dark:text-[#F4F4F6]/60 font-display tabular-nums">
                {`${safeIndex + 1} de ${letters.length}`}
              </p>
            </div>

            {hasMultiplePdfs && (
              <button
                type="button"
                onClick={handleNextOrRestartPdf}
                className={`min-h-[42px] px-4 py-2 rounded-xl text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors max-w-full ${
                  isLastPdf
                    ? 'bg-[#244437] hover:bg-[#1D372C]'
                    : 'bg-[#2756CA] hover:bg-[#1E46AD]'
                }`}
              >
                {isLastPdf ? (
                  <>
                    <RotateCcw className="w-4 h-4 shrink-0" />
                    <span>Voltar ao início</span>
                  </>
                ) : (
                  <>
                    <span>Próximo PDF</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </>
                )}
              </button>
            )}
          </div>

          <div className="p-3 sm:p-4">
            <PdfOriginalCanvasViewer
              pdfBytes={activeLetter.pdfBytes}
              fileName={activeLetter.fileName}
              onRendered={restoreScrollPosition}
            />
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmClearLetters}
        title="Excluir todas as cartas"
        description={`Tem certeza que deseja excluir todas as ${letters.length} carta(s) em PDF carregadas?`}
        confirmLabel="Excluir tudo"
        onConfirm={() => {
          setConfirmClearLetters(false);
          void handleClearAll();
        }}
        onCancel={() => setConfirmClearLetters(false)}
      />
    </section>
  );
}
