'use client';

import React, { useMemo, useState } from 'react';
import {
  FileText,
  Upload,
  Sparkles,
  Wand2,
  Trash2,
  Check,
  AlertCircle,
  FilePlus2,
  CalendarRange,
  Timer,
  Bookmark,
  BookmarkCheck,
  FolderOpen,
} from 'lucide-react';
import { useMeeting } from './MeetingProvider';
import {
  SAMPLE_HOURGLASS_MIDWEEK,
  SAMPLE_HOURGLASS_WEEKEND,
} from '@/lib/meeting-templates';
import { parseHourglassClient } from '@/lib/hourglass-parser';
import {
  doWeekRangesOverlap,
  getWeekBoundsMondayToSunday,
  isDateWithinWeek,
  toLocalISODate,
} from '@/lib/week-utils';
import {
  ExtractedMeetingBlock,
  MeetingType,
  SavedExtraction,
} from '@/lib/types';

interface GroupedWeek {
  weekKey: string;
  weekLabel: string;
  isCurrentWeek: boolean;
  blocks: ExtractedMeetingBlock[];
}

export default function HourglassImportView() {
  const {
    applyImportedMeeting,
    applyImportedMeetingsBatch,
    resetToBlankMeeting,
    selectMeeting,
    savedExtractions,
    saveExtraction,
    deleteSavedExtraction,
  } = useMeeting();

  const currentWeek = useMemo(() => getWeekBoundsMondayToSunday(new Date()), []);
  const todayISO = useMemo(() => toLocalISODate(new Date()), []);

  const [importMode, setImportMode] = useState<'paste' | 'file'>('file');
  const [rawText, setRawText] = useState('');
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [pendingPdf, setPendingPdf] = useState<{
    base64: string;
    mimeType: string;
  } | null>(null);

  const [isExtracting, setIsExtracting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const [extractedBlocks, setExtractedBlocks] = useState<
    ExtractedMeetingBlock[]
  >([]);
  const [selectedBlockIndex, setSelectedBlockIndex] = useState<number>(0);
  const [extractionTitle, setExtractionTitle] = useState<string>('');
  const [justSavedId, setJustSavedId] = useState<string | null>(null);

  // Agrupar blocos extraídos por semana (Segunda a Domingo) para facilitar escolha de outra semana
  const groupedWeeks = useMemo<GroupedWeek[]>(() => {
    const map = new Map<string, GroupedWeek>();
    for (const block of extractedBlocks) {
      const weekKey =
        block.weekStartISO ||
        block.meetingDateISO ||
        block.dateLabel ||
        'sem-data';
      const isCurr =
        isDateWithinWeek(block.meetingDateISO, currentWeek) ||
        doWeekRangesOverlap(block.weekStartISO, block.weekEndISO, currentWeek);

      const existing = map.get(weekKey);
      if (existing) {
        existing.blocks.push(block);
        if (isCurr) existing.isCurrentWeek = true;
      } else {
        const weekLabel =
          block.weekStartISO && block.weekEndISO
            ? `${block.weekStartISO.split('-').reverse().slice(0, 2).join('/')} a ${block.weekEndISO.split('-').reverse().slice(0, 2).join('/')}`
            : block.dateLabel;
        map.set(weekKey, {
          weekKey,
          weekLabel,
          isCurrentWeek: isCurr,
          blocks: [block],
        });
      }
    }
    return Array.from(map.values());
  }, [extractedBlocks, currentWeek]);

  const processExtractedBlocks = (
    blocks: ExtractedMeetingBlock[],
    sourceLabel: string,
    autoApplyCurrentWeek: boolean,
    suggestedName?: string
  ) => {
    setExtractedBlocks(blocks);
    setJustSavedId(null);
    setExtractionTitle(
      suggestedName ||
        selectedFileName?.replace(/\.[^/.]+$/, '') ||
        `Programação (${blocks[0]?.dateLabel || 'Extraída'})`
    );

    // Filtrar reuniões pertencentes à semana atual (Segunda-feira até Domingo)
    const currentWeekMatches = blocks.filter(
      (b) =>
        isDateWithinWeek(b.meetingDateISO, currentWeek) ||
        doWeekRangesOverlap(b.weekStartISO, b.weekEndISO, currentWeek)
    );

    if (currentWeekMatches.length > 0) {
      const midweekMatch = currentWeekMatches.find(
        (b) => b.meetingType === 'midweek'
      );
      const weekendMatch = currentWeekMatches.find(
        (b) => b.meetingType === 'weekend'
      );
      const toApply = [midweekMatch, weekendMatch].filter(
        (b): b is ExtractedMeetingBlock => Boolean(b)
      );

      if (autoApplyCurrentWeek && toApply.length > 0) {
        applyImportedMeetingsBatch(toApply);
      }

      const firstMatchIdx = blocks.indexOf(toApply[0] ?? currentWeekMatches[0]);
      setSelectedBlockIndex(Math.max(0, firstMatchIdx));

      const appliedLabels = toApply
        .map((m) =>
          m.meetingType === 'midweek' ? 'Meio de Semana' : 'Fim de Semana'
        )
        .join(' e ');

      setInfoMsg(
        `Semana atual (${currentWeek.formattedRange}) identificada (${sourceLabel}): ${appliedLabels} ${autoApplyCurrentWeek ? 'aplicado(s) automaticamente' : 'pronto(s) para aplicar'}! Total extraído: ${blocks.length} reunião(ões).`
      );
    } else {
      setSelectedBlockIndex(0);
      setInfoMsg(
        `${blocks.length} reunião(ões) coletada(s) (${sourceLabel}), mas nenhuma data coincide com a semana atual (${currentWeek.formattedRange}). Escolha abaixo qual semana deseja aplicar.`
      );
    }
  };

  const handleSaveExtraction = () => {
    if (extractedBlocks.length === 0) return;
    const id = saveExtraction(
      extractionTitle ||
        selectedFileName?.replace(/\.[^/.]+$/, '') ||
        'Programação Guardada',
      extractedBlocks
    );
    setJustSavedId(id);
  };

  const handleLoadSavedExtraction = (saved: SavedExtraction) => {
    setErrorMsg(null);
    setExtractedBlocks(saved.meetings);
    setExtractionTitle(saved.name);
    setJustSavedId(saved.id);
    if (saved.meetings.length > 0) {
      setSelectedBlockIndex(0);
      setInfoMsg(
        `Extração guardada "${saved.name}" carregada (${saved.meetings.length} reunião/ões). Escolha a semana desejada abaixo para aplicar.`
      );
    }
  };

  const handleApplyWeekGroup = (week: GroupedWeek) => {
    applyImportedMeetingsBatch(week.blocks);
    if (week.blocks[0]) {
      const idx = extractedBlocks.indexOf(week.blocks[0]);
      setSelectedBlockIndex(Math.max(0, idx));
    }
    const labels = week.blocks
      .map((b) =>
        b.meetingType === 'midweek' ? 'Meio de Semana' : 'Fim de Semana'
      )
      .join(' e ');
    setInfoMsg(
      `Semana "${week.weekLabel}" (${labels}) aplicada com sucesso! Você já pode ir para o Cronômetro.`
    );
  };

  const handleExtractRegex = () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!rawText.trim()) {
      setErrorMsg(
        'Cole o texto, HTML, CSV ou JSON do Hourglass antes de extrair.'
      );
      return;
    }
    const parsed = parseHourglassClient(rawText);
    if (parsed.parts.length === 0) {
      setErrorMsg(
        'Não foi possível identificar tempos (ex: 10 min) via Regex. Tente usar "Extrair com IA" ou ajuste o formato.'
      );
      return;
    }

    const block: ExtractedMeetingBlock = {
      meetingType: parsed.meetingType,
      dateLabel: parsed.dateLabel,
      parts: parsed.parts,
    };
    setExtractedBlocks([block]);
    setJustSavedId(null);
    setExtractionTitle(`Programação (${parsed.dateLabel})`);
    setSelectedBlockIndex(0);
    setInfoMsg(
      `${parsed.parts.length} partes extraídas (Extração Rápida Local). Guarde ou aplique abaixo.`
    );
  };

  const runAIExtraction = async (
    payload:
      | { fileBase64: string; mimeType: string }
      | { content: string },
    autoApplyCurrentWeek: boolean,
    fileNameHint?: string
  ) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setIsExtracting(true);
    try {
      const res = await fetch('/api/parse-hourglass', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          currentDateISO: todayISO,
          currentWeekStartISO: currentWeek.mondayISO,
          currentWeekEndISO: currentWeek.sundayISO,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao analisar conteúdo com IA.');
      }

      const blocks: ExtractedMeetingBlock[] = Array.isArray(data.meetings)
        ? data.meetings
        : data.parts?.length
          ? [
              {
                meetingType: data.meetingType || 'midweek',
                dateLabel: data.dateLabel || 'Semana Atual',
                parts: data.parts,
              },
            ]
          : [];

      if (blocks.length === 0) {
        throw new Error('Nenhuma parte encontrada no documento enviado.');
      }

      processExtractedBlocks(
        blocks,
        'PDF / IA Inteligente',
        autoApplyCurrentWeek,
        fileNameHint?.replace(/\.[^/.]+$/, '')
      );
    } catch (err) {
      if ('content' in payload && payload.content.trim()) {
        const fallback = parseHourglassClient(payload.content);
        if (fallback.parts.length > 0) {
          const block: ExtractedMeetingBlock = {
            meetingType: fallback.meetingType,
            dateLabel: fallback.dateLabel,
            parts: fallback.parts,
          };
          setExtractedBlocks([block]);
          setJustSavedId(null);
          setExtractionTitle(`Programação (${fallback.dateLabel})`);
          setSelectedBlockIndex(0);
          setInfoMsg(
            `${fallback.parts.length} partes extraídas via Regex Local (contingência).`
          );
          setIsExtracting(false);
          return;
        }
      }
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Erro ao processar arquivo. Verifique o conteúdo.'
      );
    } finally {
      setIsExtracting(false);
    }
  };

  const handleExtractAI = async () => {
    if (!rawText.trim() && !pendingPdf) {
      setErrorMsg(
        'Cole o texto/HTML ou envie um arquivo PDF, CSV ou JSON do Hourglass.'
      );
      return;
    }
    await runAIExtraction(
      pendingPdf
        ? { fileBase64: pendingPdf.base64, mimeType: pendingPdf.mimeType }
        : { content: rawText },
      Boolean(pendingPdf),
      selectedFileName ?? undefined
    );
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    setInfoMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;

    setSelectedFileName(file.name);
    setPendingPdf(null);

    const isPdf =
      file.type === 'application/pdf' ||
      file.name.toLowerCase().endsWith('.pdf');

    if (isPdf) {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const base64 = result.includes(',') ? result.split(',')[1] : result;
        setPendingPdf({ base64, mimeType: 'application/pdf' });
        setRawText('');
        void runAIExtraction(
          { fileBase64: base64, mimeType: 'application/pdf' },
          true,
          file.name
        );
      };
      reader.readAsDataURL(file);
    } else {
      const text = await file.text();
      setRawText(text);
      const local = parseHourglassClient(text);
      if (local.parts.length > 0) {
        const block: ExtractedMeetingBlock = {
          meetingType: local.meetingType,
          dateLabel: local.dateLabel,
          parts: local.parts,
        };
        setExtractedBlocks([block]);
        setJustSavedId(null);
        setExtractionTitle(file.name.replace(/\.[^/.]+$/, ''));
        setSelectedBlockIndex(0);
        setInfoMsg(
          `Arquivo "${file.name}" carregado (${local.parts.length} partes).`
        );
      } else {
        setInfoMsg(
          `Arquivo "${file.name}" carregado. Clique em "Extrair e Aplicar Semana Atual" para analisar.`
        );
      }
    }
  };

  const handleApplyToMeeting = () => {
    const selectedBlock = extractedBlocks[selectedBlockIndex];
    if (!selectedBlock || selectedBlock.parts.length === 0) return;
    applyImportedMeeting(
      selectedBlock.meetingType,
      selectedBlock.dateLabel,
      selectedBlock.parts
    );
  };

  const handleStartFromScratch = (type: MeetingType) => {
    resetToBlankMeeting(type);
    selectMeeting(type);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-white tracking-tight">
            Importar Designações
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Envie o PDF do Hourglass, guarde a programação extraída e escolha qualquer semana quando quiser.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => handleStartFromScratch('midweek')}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white hover:bg-zinc-100 dark:bg-[#1E1E22] dark:hover:bg-[#27272D] border border-zinc-200 dark:border-transparent text-zinc-800 dark:text-zinc-200 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FilePlus2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <span>Criar Meio de Semana do Zero</span>
          </button>
          <button
            type="button"
            onClick={() => handleStartFromScratch('weekend')}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white hover:bg-zinc-100 dark:bg-[#1E1E22] dark:hover:bg-[#27272D] border border-zinc-200 dark:border-transparent text-zinc-800 dark:text-zinc-200 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FilePlus2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Criar Fim de Semana do Zero</span>
          </button>
        </div>
      </div>

      {/* Semana Atual (Segunda a Domingo) */}
      <div className="p-3.5 sm:px-4 rounded-xl bg-white dark:bg-[#17171A] border border-zinc-200 dark:border-white/[0.08] shadow-xs dark:shadow-none flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
        <div className="flex items-center gap-2 text-zinc-800 dark:text-zinc-200">
          <CalendarRange className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span className="font-medium">Semana Atual (Segunda a Domingo):</span>
          <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {currentWeek.formattedRange}
          </span>
        </div>
        <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
          Hoje:{' '}
          {new Date().toLocaleDateString('pt-BR', {
            weekday: 'long',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
          })}
        </span>
      </div>

      {/* Mode Switcher */}
      <div className="inline-flex p-1 rounded-xl bg-white dark:bg-[#1A1A1D] border border-zinc-200 dark:border-white/[0.08] shadow-xs dark:shadow-none">
        <button
          type="button"
          onClick={() => setImportMode('file')}
          className={`min-h-[40px] px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
            importMode === 'file'
              ? 'bg-zinc-900 text-white dark:bg-[#28282E] dark:text-white'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
          }`}
        >
          <Upload className="w-4 h-4" />
          <span>Enviar PDF / Arquivo</span>
        </button>
        <button
          type="button"
          onClick={() => setImportMode('paste')}
          className={`min-h-[40px] px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
            importMode === 'paste'
              ? 'bg-zinc-900 text-white dark:bg-[#28282E] dark:text-white'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Colar Texto / HTML</span>
        </button>
      </div>

      {/* Input Area */}
      <div className="rounded-2xl bg-white dark:bg-[#17171A] border border-zinc-200 dark:border-white/[0.08] shadow-xs dark:shadow-none p-4 sm:p-6 space-y-4">
        {importMode === 'file' ? (
          <div className="space-y-3">
            <label className="block rounded-xl border border-dashed border-zinc-300 dark:border-white/[0.16] hover:border-emerald-500/60 dark:hover:border-emerald-500/50 bg-zinc-50 dark:bg-[#121214] p-8 text-center cursor-pointer transition-colors">
              <Upload className="w-8 h-8 text-emerald-600 dark:text-emerald-400 mx-auto mb-3" />
              <p className="text-sm font-medium text-zinc-900 dark:text-white">
                {isExtracting
                  ? 'Lendo PDF e identificando a semana atual...'
                  : selectedFileName
                    ? `Arquivo selecionado: ${selectedFileName}`
                    : 'Toque para enviar o PDF da programação (ou CSV, JSON, HTML, TXT)'}
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                Ao enviar um PDF, todas as datas são extraídas automaticamente. Guardando a extração, toda segunda-feira às 00:00 o aplicativo aplica a nova semana no cronômetro.
              </p>
              <input
                type="file"
                accept=".pdf,.csv,.json,.txt,.html,.htm"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="hourglass-paste"
                className="text-sm font-medium text-zinc-800 dark:text-zinc-200"
              >
                Cole a programação copiada da aba Designações do Hourglass
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPendingPdf(null);
                    setRawText(SAMPLE_HOURGLASS_MIDWEEK);
                  }}
                  className="text-xs text-sky-600 dark:text-sky-400 hover:text-sky-500 dark:hover:text-sky-300 font-medium min-h-[32px] px-2"
                >
                  Exemplo Meio de Semana
                </button>
                <span className="text-zinc-400 dark:text-zinc-600">·</span>
                <button
                  type="button"
                  onClick={() => {
                    setPendingPdf(null);
                    setRawText(SAMPLE_HOURGLASS_WEEKEND);
                  }}
                  className="text-xs text-emerald-600 dark:text-emerald-400 hover:text-emerald-500 dark:hover:text-emerald-300 font-medium min-h-[32px] px-2"
                >
                  Exemplo Fim de Semana
                </button>
              </div>
            </div>

            <textarea
              id="hourglass-paste"
              rows={8}
              value={rawText}
              onChange={(e) => {
                setPendingPdf(null);
                setRawText(e.target.value);
              }}
              placeholder="Cole aqui o texto, tabela ou código HTML copiado do Hourglass..."
              className="w-full p-4 rounded-xl bg-zinc-50 dark:bg-[#121214] border border-zinc-300 dark:border-white/[0.08] text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 font-mono focus:outline-none focus:border-emerald-500/50"
            />
          </div>
        )}

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-300 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 text-sm flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-300 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-300 text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Check className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              <span>{infoMsg}</span>
            </div>
            <button
              type="button"
              onClick={() =>
                selectMeeting(
                  extractedBlocks[selectedBlockIndex]?.meetingType ?? 'midweek'
                )
              }
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Timer className="w-3.5 h-3.5" />
              <span>Abrir Cronômetro</span>
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            disabled={isExtracting}
            onClick={handleExtractAI}
            className="min-h-[46px] px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-zinc-950 text-sm font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <Sparkles className="w-4 h-4" />
            <span>
              {isExtracting
                ? 'Extraindo PDF / IA...'
                : 'Extrair e Aplicar Semana Atual'}
            </span>
          </button>

          {!pendingPdf && importMode === 'paste' && (
            <button
              type="button"
              onClick={handleExtractRegex}
              className="min-h-[46px] px-4 py-2.5 rounded-xl bg-zinc-200 hover:bg-zinc-300 dark:bg-[#24242A] dark:hover:bg-[#2F2F37] text-zinc-900 dark:text-zinc-100 text-sm font-medium inline-flex items-center gap-2 transition-colors"
            >
              <Wand2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>Extração Instantânea (Regex)</span>
            </button>
          )}
        </div>
      </div>

      {/* Painel de Ações da Extração Atual: Guardar Extração + Escolher Outra Semana */}
      {extractedBlocks.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-[#17171A] border border-zinc-200 dark:border-white/[0.08] shadow-xs dark:shadow-none p-4 sm:p-5 space-y-4">
          {/* Barra para Guardar a Extração */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-zinc-200 dark:border-white/[0.07]">
            <div className="space-y-0.5">
              <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-white">
                Programação Extraída ({groupedWeeks.length}{' '}
                {groupedWeeks.length === 1 ? 'semana' : 'semanas'} ·{' '}
                {extractedBlocks.length}{' '}
                {extractedBlocks.length === 1 ? 'reunião' : 'reuniões'})
              </h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Guarde esta extração para poder trocar para outra semana a qualquer momento sem precisar reenviar o arquivo.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={extractionTitle}
                onChange={(e) => {
                  setExtractionTitle(e.target.value);
                  setJustSavedId(null);
                }}
                placeholder="Nome para guardar (ex: Dezembro)"
                className="min-h-[42px] px-3 rounded-xl bg-zinc-50 dark:bg-[#121214] border border-zinc-300 dark:border-white/10 text-xs sm:text-sm text-zinc-900 dark:text-white w-52"
              />
              <button
                type="button"
                onClick={handleSaveExtraction}
                disabled={Boolean(justSavedId)}
                className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                  justSavedId
                    ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                    : 'bg-sky-500 hover:bg-sky-400 text-zinc-950'
                }`}
              >
                {justSavedId ? (
                  <>
                    <BookmarkCheck className="w-4 h-4" />
                    <span>Extração Guardada</span>
                  </>
                ) : (
                  <>
                    <Bookmark className="w-4 h-4" />
                    <span>Guardar Extração</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Lista agrupada por semana (Segunda a Domingo) para escolher qualquer semana */}
          <div className="space-y-3">
            {groupedWeeks.map((week) => (
              <div
                key={week.weekKey}
                className={`p-3.5 rounded-xl border space-y-3 ${
                  week.isCurrentWeek
                    ? 'bg-emerald-50 dark:bg-emerald-500/[0.06] border-emerald-400/60 dark:border-emerald-500/35'
                    : 'bg-zinc-50 dark:bg-[#121214] border-zinc-200 dark:border-white/[0.07]'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs sm:text-sm">
                    <span className="font-semibold text-zinc-900 dark:text-white">
                      Semana: {week.weekLabel}
                    </span>
                    {week.isCurrentWeek && (
                      <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        · Semana Atual
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleApplyWeekGroup(week)}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-zinc-200 dark:bg-[#24242B] hover:bg-emerald-500 hover:text-zinc-950 text-zinc-900 dark:text-zinc-100 text-xs font-semibold transition-colors whitespace-nowrap self-start sm:self-auto"
                  >
                    Aplicar esta Semana
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {week.blocks.map((block) => {
                    const globalIdx = extractedBlocks.indexOf(block);
                    const isSelected = selectedBlockIndex === globalIdx;
                    return (
                      <button
                        key={`${block.meetingType}-${block.dateLabel}-${globalIdx}`}
                        type="button"
                        onClick={() => {
                          setSelectedBlockIndex(globalIdx);
                        }}
                        className={`text-left p-3 rounded-lg border transition-colors ${
                          isSelected
                            ? 'bg-emerald-50 dark:bg-[#222229] border-emerald-500/60 dark:border-emerald-500/50 text-zinc-950 dark:text-white'
                            : 'bg-white dark:bg-[#17171B] border-zinc-200 dark:border-white/[0.06] text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span
                            className={
                              block.meetingType === 'midweek'
                                ? 'text-sky-700 dark:text-sky-400 font-semibold'
                                : 'text-emerald-700 dark:text-emerald-400 font-semibold'
                            }
                          >
                            {block.meetingType === 'midweek'
                              ? 'Meio de Semana'
                              : 'Fim de Semana'}
                          </span>
                          <span className="text-zinc-500 dark:text-zinc-400 tabular-nums">
                            {block.parts.length} partes
                          </span>
                        </div>
                        <p className="text-sm font-medium text-zinc-900 dark:text-white mt-1 truncate">
                          {block.dateLabel}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end pt-2 border-t border-zinc-200 dark:border-white/[0.07]">
            <button
              type="button"
              onClick={handleApplyToMeeting}
              disabled={!extractedBlocks[selectedBlockIndex]}
              className="min-h-[46px] px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-zinc-950 text-sm font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <Check className="w-4 h-4" />
              <span>Aplicar na Reunião e Abrir Cronômetro</span>
            </button>
          </div>
        </div>
      )}

      {/* Extrações Guardadas Persistentemente */}
      {savedExtractions.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-[#17171A] border border-zinc-200 dark:border-white/[0.08] shadow-xs dark:shadow-none p-4 sm:p-5 space-y-3">
          <div>
            <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-white">
              Extrações Guardadas ({savedExtractions.length})
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Abra qualquer programação guardada anteriormente para escolher outra semana.
            </p>
          </div>

          <div className="divide-y divide-zinc-200 dark:divide-white/[0.06] rounded-xl bg-zinc-50 dark:bg-[#121214] border border-zinc-200 dark:border-white/[0.06] overflow-hidden">
            {savedExtractions.map((saved) => (
              <div
                key={saved.id}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-zinc-900 dark:text-white truncate">
                    {saved.name}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                    Guardada em{' '}
                    {new Date(saved.savedAt).toLocaleDateString('pt-BR')} ·{' '}
                    {saved.meetings.length}{' '}
                    {saved.meetings.length === 1 ? 'reunião' : 'reuniões'}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleLoadSavedExtraction(saved)}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-white hover:bg-zinc-100 dark:bg-[#222229] dark:hover:bg-[#2C2C35] border border-zinc-200 dark:border-transparent text-zinc-900 dark:text-zinc-100 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Carregar / Escolher Semana</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      deleteSavedExtraction(saved.id);
                      if (justSavedId === saved.id) setJustSavedId(null);
                    }}
                    aria-label={`Excluir extração ${saved.name}`}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg bg-white dark:bg-[#222229] border border-zinc-200 dark:border-transparent hover:bg-rose-500/15 dark:hover:bg-rose-500/20 text-zinc-500 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

    </div>
  );
}
