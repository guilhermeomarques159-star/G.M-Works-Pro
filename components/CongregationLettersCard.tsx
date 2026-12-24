'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileText,
  Upload,
  Trash2,
  AlertCircle,
  Plus,
  ArrowRight,
  RotateCcw,
  Heading2,
  Bold,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  Music,
  Check,
  Pencil,
} from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';
import { useMeeting } from './MeetingProvider';
import { createPdfLoadingTask } from '@/lib/pdf-extractor';
import {
  CongregationLetterRecord,
  clearAllLettersFromDb,
  loadLettersFromDb,
  saveLetterToDb,
} from '@/lib/letters-storage';

const ANNOUNCEMENTS_STORAGE_KEY =
  'gm-works-pro-congregation-announcements-v1';
const ANNOUNCEMENTS_LOCKED_STORAGE_KEY =
  'gm-works-pro-congregation-announcements-locked-v1';

type TextAlignOption = 'left' | 'center' | 'right' | 'justify';

interface EditorFormatState {
  heading: boolean;
  bold: boolean;
  align: TextAlignOption;
  unorderedList: boolean;
  orderedList: boolean;
}

const DEFAULT_FORMAT_STATE: EditorFormatState = {
  heading: false,
  bold: false,
  align: 'left',
  unorderedList: false,
  orderedList: false,
};

const ALLOWED_ALIGN_VALUES = new Set<TextAlignOption>([
  'left',
  'center',
  'right',
  'justify',
]);

const ALLOWED_RICHTEXT_TAGS = new Set([
  'P',
  'DIV',
  'BR',
  'H1',
  'H2',
  'H3',
  'B',
  'STRONG',
  'I',
  'EM',
  'U',
  'UL',
  'OL',
  'LI',
  'SPAN',
]);

const BLOCK_LEVEL_TAGS = new Set([
  'P',
  'DIV',
  'H1',
  'H2',
  'H3',
  'UL',
  'OL',
  'LI',
]);

function hasMeaningfulText(rawText: string | null | undefined): boolean {
  if (!rawText) return false;
  return rawText.replace(/[\u200B\u00A0\s]/g, '').length > 0;
}

function sanitizeNodeIntoFragment(
  sourceNode: Node,
  targetParent: Node,
  doc: Document
) {
  if (sourceNode.nodeType === Node.TEXT_NODE) {
    const text = sourceNode.textContent ?? '';
    if (text.length > 0) {
      targetParent.appendChild(doc.createTextNode(text));
    }
    return;
  }

  if (sourceNode.nodeType !== Node.ELEMENT_NODE) return;

  const sourceEl = sourceNode as HTMLElement;
  const rawTag = sourceEl.tagName.toUpperCase();

  if (!ALLOWED_RICHTEXT_TAGS.has(rawTag)) {
    for (const child of Array.from(sourceEl.childNodes)) {
      sanitizeNodeIntoFragment(child, targetParent, doc);
    }
    return;
  }

  if (rawTag === 'BR') {
    targetParent.appendChild(doc.createElement('br'));
    return;
  }

  let mappedTag = rawTag.toLowerCase();
  if (mappedTag === 'h1' || mappedTag === 'h3') {
    mappedTag = 'h2';
  } else if (mappedTag === 'b') {
    mappedTag = 'strong';
  }

  if (mappedTag === 'span') {
    const fontWeight = sourceEl.style.fontWeight?.toLowerCase();
    const isBoldSpan =
      fontWeight === 'bold' ||
      fontWeight === '700' ||
      fontWeight === '800' ||
      fontWeight === '900';
    if (isBoldSpan) {
      mappedTag = 'strong';
    } else {
      for (const child of Array.from(sourceEl.childNodes)) {
        sanitizeNodeIntoFragment(child, targetParent, doc);
      }
      return;
    }
  }

  const cleanEl = doc.createElement(mappedTag);

  if (BLOCK_LEVEL_TAGS.has(rawTag)) {
    const rawAlign = (
      sourceEl.style.textAlign ||
      sourceEl.getAttribute('align') ||
      ''
    )
      .toLowerCase()
      .trim() as TextAlignOption;
    if (ALLOWED_ALIGN_VALUES.has(rawAlign) && rawAlign !== 'left') {
      cleanEl.style.textAlign = rawAlign;
    }
  }

  for (const child of Array.from(sourceEl.childNodes)) {
    sanitizeNodeIntoFragment(child, cleanEl, doc);
  }

  targetParent.appendChild(cleanEl);
}

function sanitizeRichTextHtml(rawHtml: string): {
  fragment: DocumentFragment;
  cleanHtml: string;
  hasText: boolean;
} {
  const fragment = document.createDocumentFragment();
  if (!rawHtml.trim()) {
    return { fragment, cleanHtml: '', hasText: false };
  }

  const parser = new DOMParser();
  const parsedDoc = parser.parseFromString(rawHtml, 'text/html');
  const wrapper = document.createElement('div');

  for (const child of Array.from(parsedDoc.body.childNodes)) {
    sanitizeNodeIntoFragment(child, wrapper, document);
  }

  const hasText = hasMeaningfulText(wrapper.textContent);
  if (!hasText) {
    return { fragment, cleanHtml: '', hasText: false };
  }

  const cleanHtml = wrapper.innerHTML;
  while (wrapper.firstChild) {
    fragment.appendChild(wrapper.firstChild);
  }

  return { fragment, cleanHtml, hasText };
}

function findAncestorBlockInEditor(
  node: Node | null,
  editorRoot: HTMLElement
): HTMLElement | null {
  let current: Node | null = node;
  while (current && current !== editorRoot) {
    if (current.nodeType === Node.ELEMENT_NODE) {
      const el = current as HTMLElement;
      const tag = el.tagName.toUpperCase();
      if (
        tag === 'H1' ||
        tag === 'H2' ||
        tag === 'H3' ||
        tag === 'P' ||
        tag === 'DIV' ||
        tag === 'LI'
      ) {
        return el;
      }
    }
    current = current.parentNode;
  }
  return null;
}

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

interface CongregationLettersCardProps {
  closingSongTitle?: string;
  closingPrayerAssignee?: string;
}

export default function CongregationLettersCard({
  closingSongTitle,
  closingPrayerAssignee,
}: CongregationLettersCardProps) {
  const {
    announcementsHtml: syncedAnnouncementsHtml,
    announcementsLocked: syncedAnnouncementsLocked,
    setAnnouncementsContent,
    setAnnouncementsLockedState,
  } = useMeeting();

  const [letters, setLetters] = useState<CongregationLetterRecord[]>([]);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmClearLetters, setConfirmClearLetters] = useState(false);
  const [confirmClearText, setConfirmClearText] = useState(false);
  const [hasAnnouncementText, setHasAnnouncementText] = useState(false);
  const [isTextLocked, setIsTextLocked] = useState(false);
  const [formatState, setFormatState] = useState<EditorFormatState>(
    DEFAULT_FORMAT_STATE
  );

  const inputRef = useRef<HTMLInputElement | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const preservedScrollRef = useRef<number | null>(null);
  const lastAppliedSyncedHtmlRef = useRef<string | null>(null);
  const pendingCleanHtmlRef = useRef<string | null>(null);
  const announceSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );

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

  useEffect(() => {
    const editorEl = editorRef.current;
    if (!editorEl) return;
    if (document.activeElement === editorEl) return;

    let rafId: number | null = null;
    const isInitialMount = lastAppliedSyncedHtmlRef.current === null;
    let nextHtml = syncedAnnouncementsHtml;
    let nextLocked = syncedAnnouncementsLocked;

    if (isInitialMount && !nextHtml) {
      try {
        nextHtml = window.localStorage.getItem(ANNOUNCEMENTS_STORAGE_KEY) ?? '';
        nextLocked =
          window.localStorage.getItem(ANNOUNCEMENTS_LOCKED_STORAGE_KEY) ===
          'true';
      } catch {
        // Ignore storage access errors
      }
    }

    if (lastAppliedSyncedHtmlRef.current !== nextHtml) {
      lastAppliedSyncedHtmlRef.current = nextHtml;
      if (nextHtml) {
        const { fragment, hasText } = sanitizeRichTextHtml(nextHtml);
        editorEl.replaceChildren(fragment);
        rafId = window.requestAnimationFrame(() => {
          setHasAnnouncementText(hasText);
          setIsTextLocked(hasText ? nextLocked : false);
        });
      } else {
        editorEl.replaceChildren();
        rafId = window.requestAnimationFrame(() => {
          setHasAnnouncementText(false);
          setIsTextLocked(false);
        });
      }
    } else {
      rafId = window.requestAnimationFrame(() => {
        setIsTextLocked((prev) => (prev === nextLocked ? prev : nextLocked));
      });
    }

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [syncedAnnouncementsHtml, syncedAnnouncementsLocked]);

  useEffect(() => {
    return () => {
      if (announceSyncTimerRef.current) {
        clearTimeout(announceSyncTimerRef.current);
        announceSyncTimerRef.current = null;
        if (pendingCleanHtmlRef.current !== null) {
          const pendingHtml = pendingCleanHtmlRef.current;
          pendingCleanHtmlRef.current = null;
          setAnnouncementsContent(pendingHtml);
        }
      }
    };
  }, [setAnnouncementsContent]);

  const syncFormatState = useCallback(() => {
    const editorEl = editorRef.current;
    if (!editorEl) return;
    const selection = window.getSelection();
    if (
      !selection ||
      selection.rangeCount === 0 ||
      !editorEl.contains(selection.anchorNode)
    ) {
      return;
    }

    const blockEl = findAncestorBlockInEditor(selection.anchorNode, editorEl);
    const blockTag = blockEl?.tagName.toUpperCase() ?? '';
    const heading = blockTag === 'H1' || blockTag === 'H2' || blockTag === 'H3';

    let bold = false;
    let unorderedList = false;
    let orderedList = false;
    let align: TextAlignOption = 'left';

    try {
      bold = document.queryCommandState('bold');
      unorderedList = document.queryCommandState('insertUnorderedList');
      orderedList = document.queryCommandState('insertOrderedList');
      if (document.queryCommandState('justifyCenter')) {
        align = 'center';
      } else if (document.queryCommandState('justifyRight')) {
        align = 'right';
      } else if (document.queryCommandState('justifyFull')) {
        align = 'justify';
      } else if (blockEl) {
        const computedAlign = window
          .getComputedStyle(blockEl)
          .textAlign.toLowerCase();
        if (
          computedAlign === 'center' ||
          computedAlign === 'right' ||
          computedAlign === 'justify'
        ) {
          align = computedAlign;
        }
      }
    } catch {
      // Ignore unsupported command state checks
    }

    setFormatState({
      heading,
      bold,
      align,
      unorderedList,
      orderedList,
    });
  }, []);

  useEffect(() => {
    const handleSelectionChange = () => {
      syncFormatState();
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange);
    };
  }, [syncFormatState]);

  const persistEditorContent = useCallback(() => {
    const editorEl = editorRef.current;
    if (!editorEl) return;

    const textPresent = hasMeaningfulText(editorEl.textContent);
    setHasAnnouncementText(textPresent);

    try {
      if (announceSyncTimerRef.current) {
        clearTimeout(announceSyncTimerRef.current);
        announceSyncTimerRef.current = null;
      }
      if (!textPresent) {
        window.localStorage.removeItem(ANNOUNCEMENTS_STORAGE_KEY);
        window.localStorage.removeItem(ANNOUNCEMENTS_LOCKED_STORAGE_KEY);
        pendingCleanHtmlRef.current = null;
        lastAppliedSyncedHtmlRef.current = '';
        setIsTextLocked(false);
        setAnnouncementsContent('', false);
      } else {
        const { cleanHtml } = sanitizeRichTextHtml(editorEl.innerHTML);
        window.localStorage.setItem(ANNOUNCEMENTS_STORAGE_KEY, cleanHtml);
        pendingCleanHtmlRef.current = cleanHtml;
        lastAppliedSyncedHtmlRef.current = cleanHtml;
        announceSyncTimerRef.current = setTimeout(() => {
          announceSyncTimerRef.current = null;
          pendingCleanHtmlRef.current = null;
          setAnnouncementsContent(cleanHtml);
        }, 350);
      }
    } catch {
      // Ignore storage access errors
    }
  }, [setAnnouncementsContent]);

  const ensureSelectionInsideEditor = useCallback(() => {
    const editorEl = editorRef.current;
    if (!editorEl) return;
    editorEl.focus();
    const selection = window.getSelection();
    if (
      selection &&
      (selection.rangeCount === 0 || !editorEl.contains(selection.anchorNode))
    ) {
      const range = document.createRange();
      range.selectNodeContents(editorEl);
      range.collapse(false);
      selection.removeAllRanges();
      selection.addRange(range);
    }
  }, []);

  const executeEditorCommand = useCallback(
    (command: string, value?: string) => {
      if (isTextLocked) return;
      ensureSelectionInsideEditor();
      try {
        document.execCommand(command, false, value);
      } catch {
        // Ignore browser command fallback
      }
      persistEditorContent();
      syncFormatState();
    },
    [ensureSelectionInsideEditor, isTextLocked, persistEditorContent, syncFormatState]
  );

  const handleToggleHeading = useCallback(() => {
    if (isTextLocked) return;
    const editorEl = editorRef.current;
    if (!editorEl) return;
    ensureSelectionInsideEditor();
    const selection = window.getSelection();
    const blockEl = selection
      ? findAncestorBlockInEditor(selection.anchorNode, editorEl)
      : null;
    const isHeading =
      blockEl?.tagName.toUpperCase() === 'H1' ||
      blockEl?.tagName.toUpperCase() === 'H2' ||
      blockEl?.tagName.toUpperCase() === 'H3';

    try {
      document.execCommand('formatBlock', false, isHeading ? 'p' : 'h2');
    } catch {
      // Ignore browser command fallback
    }
    persistEditorContent();
    syncFormatState();
  }, [ensureSelectionInsideEditor, isTextLocked, persistEditorContent, syncFormatState]);

  const handleToggleLockText = useCallback(() => {
    setIsTextLocked((prev) => {
      const next = !prev;
      try {
        if (next) {
          window.localStorage.setItem(ANNOUNCEMENTS_LOCKED_STORAGE_KEY, 'true');
        } else {
          window.localStorage.removeItem(ANNOUNCEMENTS_LOCKED_STORAGE_KEY);
        }
      } catch {
        // Ignore storage access errors
      }
      setAnnouncementsLockedState(next);
      if (!next) {
        window.requestAnimationFrame(() => {
          ensureSelectionInsideEditor();
        });
      } else {
        editorRef.current?.blur();
      }
      return next;
    });
  }, [ensureSelectionInsideEditor, setAnnouncementsLockedState]);

  const handleClearText = useCallback(() => {
    if (announceSyncTimerRef.current) {
      clearTimeout(announceSyncTimerRef.current);
      announceSyncTimerRef.current = null;
    }
    pendingCleanHtmlRef.current = null;
    const editorEl = editorRef.current;
    if (editorEl) {
      editorEl.replaceChildren();
    }
    setHasAnnouncementText(false);
    setIsTextLocked(false);
    setFormatState(DEFAULT_FORMAT_STATE);
    lastAppliedSyncedHtmlRef.current = '';
    try {
      window.localStorage.removeItem(ANNOUNCEMENTS_STORAGE_KEY);
      window.localStorage.removeItem(ANNOUNCEMENTS_LOCKED_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
    setAnnouncementsContent('', false);
  }, [setAnnouncementsContent]);

  const safeIndex =
    letters.length > 0 ? Math.min(activeIndex, letters.length - 1) : 0;
  const activeLetter = letters[safeIndex] ?? null;
  const hasMultiplePdfs = letters.length > 1;
  const isLastPdf = hasMultiplePdfs && safeIndex === letters.length - 1;
  const showClosingSummary = letters.length > 0 || hasAnnouncementText;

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
      <div className="space-y-2 pb-3 border-b border-[#18171C]/10 dark:border-white/[0.07]">
        <div className="flex flex-nowrap items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-[#2756CA]/12 dark:bg-[#2756CA]/25 text-[#2756CA] dark:text-[#7AA2FF] flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <h3 className="font-display text-sm min-[400px]:text-base sm:text-lg font-bold tracking-tight text-[#18171C] dark:text-[#F4F4F6] truncate">
              Anúncios e Lembretes
            </h3>
          </div>

          <div className="flex items-center flex-nowrap gap-1.5 sm:gap-2 shrink-0">
            {letters.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClearLetters(true)}
                className="min-h-[44px] px-2.5 sm:px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span>Excluir Tudo</span>
              </button>
            )}

            <label className="min-h-[44px] px-2.5 sm:px-4 py-2 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-[11px] sm:text-sm font-semibold inline-flex items-center justify-center gap-1 sm:gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0">
              <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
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

        <p className="text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65 leading-snug">
          Carregue um ou mais PDFs ou escreva anúncios e avisos para leitura sem interromper o cronômetro.
        </p>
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
                className={`min-h-[44px] px-4 py-2 rounded-xl text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors max-w-full ${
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

      {/* Caixa de texto livre com largura total abaixo do PDF */}
      <div className="w-full rounded-2xl border border-[#18171C]/10 dark:border-white/[0.08] bg-[#F4F4F6] dark:bg-[#111015] overflow-hidden">
        <div className="px-3 py-2.5 sm:px-4 bg-white dark:bg-[#18171C] border-b border-[#18171C]/10 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
          <span className="font-display text-xs sm:text-sm font-bold text-[#18171C] dark:text-[#F4F4F6]">
            Anúncios Locais
          </span>

          {hasAnnouncementText && (
            <div className="flex items-center flex-wrap gap-2">
              <button
                type="button"
                onClick={handleToggleLockText}
                className={`min-h-[44px] px-3.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  isTextLocked
                    ? 'bg-[#2756CA]/10 hover:bg-[#2756CA]/20 border-[#2756CA]/30 text-[#2756CA] dark:bg-[#2756CA]/20 dark:hover:bg-[#2756CA]/30 dark:text-[#7AA2FF]'
                    : 'bg-[#244437] hover:bg-[#1D372C] border-[#244437] text-white'
                }`}
              >
                {isTextLocked ? (
                  <>
                    <Pencil className="w-3.5 h-3.5 shrink-0" />
                    <span>Editar Texto</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span>Ok</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setConfirmClearText(true)}
                className="min-h-[44px] px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>Limpar texto</span>
              </button>
            </div>
          )}
        </div>

        {/* Barra de formatação */}
        <div
          role="toolbar"
          aria-label="Formatação do texto de anúncios"
          aria-disabled={isTextLocked}
          className={`px-3 py-2 sm:px-4 bg-white/80 dark:bg-[#16151B] border-b border-[#18171C]/10 dark:border-white/[0.08] flex flex-wrap items-center gap-1.5 transition-opacity ${
            isTextLocked ? 'opacity-45 pointer-events-none select-none' : ''
          }`}
        >
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleToggleHeading}
            title="Título"
            aria-pressed={formatState.heading}
            className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors ${
              formatState.heading
                ? 'bg-[#2756CA] text-white border-[#2756CA]'
                : 'bg-white dark:bg-[#1D1C24] text-[#18171C] dark:text-[#F4F4F6] border-[#18171C]/12 dark:border-white/10 hover:bg-[#E7E9F0] dark:hover:bg-[#262530]'
            }`}
          >
            <Heading2 className="w-4 h-4 shrink-0" />
            <span>Título</span>
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => executeEditorCommand('bold')}
            title="Negrito"
            aria-pressed={formatState.bold}
            className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors ${
              formatState.bold
                ? 'bg-[#2756CA] text-white border-[#2756CA]'
                : 'bg-white dark:bg-[#1D1C24] text-[#18171C] dark:text-[#F4F4F6] border-[#18171C]/12 dark:border-white/10 hover:bg-[#E7E9F0] dark:hover:bg-[#262530]'
            }`}
          >
            <Bold className="w-4 h-4 shrink-0" />
            <span>Negrito</span>
          </button>

          <div
            className="inline-flex items-center rounded-lg border border-[#18171C]/12 dark:border-white/10 bg-white dark:bg-[#1D1C24] overflow-hidden"
            role="group"
            aria-label="Alinhamento do texto"
          >
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => executeEditorCommand('justifyLeft')}
              title="Alinhar à esquerda"
              aria-label="Alinhar à esquerda"
              aria-pressed={formatState.align === 'left'}
              className={`min-h-[44px] min-w-[44px] px-2 inline-flex items-center justify-center transition-colors ${
                formatState.align === 'left'
                  ? 'bg-[#2756CA] text-white'
                  : 'text-[#18171C] dark:text-[#F4F4F6] hover:bg-[#E7E9F0] dark:hover:bg-[#262530]'
              }`}
            >
              <AlignLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => executeEditorCommand('justifyCenter')}
              title="Centralizar"
              aria-label="Centralizar"
              aria-pressed={formatState.align === 'center'}
              className={`min-h-[44px] min-w-[44px] px-2 border-l border-[#18171C]/10 dark:border-white/10 inline-flex items-center justify-center transition-colors ${
                formatState.align === 'center'
                  ? 'bg-[#2756CA] text-white'
                  : 'text-[#18171C] dark:text-[#F4F4F6] hover:bg-[#E7E9F0] dark:hover:bg-[#262530]'
              }`}
            >
              <AlignCenter className="w-4 h-4" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => executeEditorCommand('justifyRight')}
              title="Alinhar à direita"
              aria-label="Alinhar à direita"
              aria-pressed={formatState.align === 'right'}
              className={`min-h-[44px] min-w-[44px] px-2 border-l border-[#18171C]/10 dark:border-white/10 inline-flex items-center justify-center transition-colors ${
                formatState.align === 'right'
                  ? 'bg-[#2756CA] text-white'
                  : 'text-[#18171C] dark:text-[#F4F4F6] hover:bg-[#E7E9F0] dark:hover:bg-[#262530]'
              }`}
            >
              <AlignRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => executeEditorCommand('justifyFull')}
              title="Justificar"
              aria-label="Justificar"
              aria-pressed={formatState.align === 'justify'}
              className={`min-h-[44px] min-w-[44px] px-2 border-l border-[#18171C]/10 dark:border-white/10 inline-flex items-center justify-center transition-colors ${
                formatState.align === 'justify'
                  ? 'bg-[#2756CA] text-white'
                  : 'text-[#18171C] dark:text-[#F4F4F6] hover:bg-[#E7E9F0] dark:hover:bg-[#262530]'
              }`}
            >
              <AlignJustify className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => executeEditorCommand('insertUnorderedList')}
            title="Lista de marcadores"
            aria-pressed={formatState.unorderedList}
            className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors ${
              formatState.unorderedList
                ? 'bg-[#2756CA] text-white border-[#2756CA]'
                : 'bg-white dark:bg-[#1D1C24] text-[#18171C] dark:text-[#F4F4F6] border-[#18171C]/12 dark:border-white/10 hover:bg-[#E7E9F0] dark:hover:bg-[#262530]'
            }`}
          >
            <List className="w-4 h-4 shrink-0" />
            <span>Marcadores</span>
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => executeEditorCommand('insertOrderedList')}
            title="Lista numerada"
            aria-pressed={formatState.orderedList}
            className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors ${
              formatState.orderedList
                ? 'bg-[#2756CA] text-white border-[#2756CA]'
                : 'bg-white dark:bg-[#1D1C24] text-[#18171C] dark:text-[#F4F4F6] border-[#18171C]/12 dark:border-white/10 hover:bg-[#E7E9F0] dark:hover:bg-[#262530]'
            }`}
          >
            <ListOrdered className="w-4 h-4 shrink-0" />
            <span>Numerada</span>
          </button>
        </div>

        {/* Área editável com largura total para facilitar a leitura */}
        <div className="relative bg-white dark:bg-[#131217]">
          {!hasAnnouncementText && (
            <p
              aria-hidden="true"
              className="pointer-events-none select-none absolute top-3.5 sm:top-4 left-3.5 sm:left-4 right-3.5 sm:right-4 text-base text-[#18171C]/40 dark:text-[#F4F4F6]/35 leading-relaxed"
            >
              Escreva aqui anúncios, avisos ou textos livres para leitura na reunião...
            </p>
          )}
          <div
            ref={editorRef}
            contentEditable={!isTextLocked}
            suppressContentEditableWarning
            role="textbox"
            aria-multiline="true"
            aria-readonly={isTextLocked}
            aria-label="Anúncios Locais"
            onInput={persistEditorContent}
            onBlur={persistEditorContent}
            onKeyUp={syncFormatState}
            onMouseUp={syncFormatState}
            onPaste={(e) => {
              if (isTextLocked) {
                e.preventDefault();
                return;
              }
              const plainText = e.clipboardData?.getData('text/plain');
              if (typeof plainText === 'string') {
                e.preventDefault();
                try {
                  document.execCommand('insertText', false, plainText);
                } catch {
                  // Fallback ignored
                }
                persistEditorContent();
              }
            }}
            className={`w-full min-h-[180px] sm:min-h-[210px] p-3.5 sm:p-4 text-base leading-relaxed text-[#18171C] dark:text-[#F4F4F6] focus:outline-none break-words [&_h2]:font-display [&_h2]:text-lg sm:[&_h2]:text-xl [&_h2]:font-bold [&_h2]:leading-snug [&_h2]:mt-2 [&_h2]:mb-1.5 [&_h2]:text-[#18171C] dark:[&_h2]:text-white [&_p]:my-1 [&_b]:font-bold [&_strong]:font-bold [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:my-1.5 [&_ul]:space-y-0.5 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:my-1.5 [&_ol]:space-y-0.5 [&_li]:pl-0.5 ${
              isTextLocked ? 'cursor-default' : ''
            }`}
          />
        </div>
      </div>

      {/* Exibido abaixo do PDF e do texto escrito manualmente sempre que houver PDF ou texto */}
      {showClosingSummary && (
        <div className="rounded-2xl bg-[#F4F4F6] dark:bg-[#131217] border border-[#18171C]/10 dark:border-white/[0.08] p-3.5 sm:p-4 space-y-2.5 text-center">
          <div className="flex items-center justify-center gap-2">
            <Music className="w-5 h-5 shrink-0 text-[#2756CA] dark:text-[#7AA2FF]" />
            <p className="font-display text-base sm:text-lg font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80 break-words">
              <span className="text-[#18171C]/55 dark:text-[#F4F4F6]/55">
                Cântico Final:{' '}
              </span>
              <span className="font-semibold text-[#18171C] dark:text-[#F4F4F6]">
                {closingSongTitle || 'Não informado'}
              </span>
            </p>
          </div>

          <div className="flex items-center justify-center gap-2">
            <p className="font-display text-base sm:text-lg font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80 break-words">
              <span className="text-[#18171C]/55 dark:text-[#F4F4F6]/55">
                Oração Final:{' '}
              </span>
              <span className="font-semibold text-[#18171C] dark:text-[#F4F4F6]">
                {closingPrayerAssignee || 'Não informado'}
              </span>
            </p>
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

      <ConfirmDialog
        open={confirmClearText}
        title="Limpar texto dos anúncios"
        description="Tem certeza que deseja apagar todo o texto escrito manualmente nesta seção?"
        confirmLabel="Limpar texto"
        onConfirm={() => {
          setConfirmClearText(false);
          handleClearText();
        }}
        onCancel={() => setConfirmClearText(false)}
      />
    </section>
  );
}
