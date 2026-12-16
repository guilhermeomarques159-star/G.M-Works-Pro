'use client';

import React, { useMemo, useState } from 'react';
import {
  Upload,
  Trash2,
  Check,
  AlertCircle,
  CalendarRange,
  Timer,
  CalendarOff,
  CheckCircle2,
} from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';
import { getWeekBlockKey, useMeeting } from './MeetingProvider';
import { extractTextFromPdf } from '@/lib/pdf-extractor';
import {
  formatCleanMeetingHeader,
  parseHourglassPdfText,
} from '@/lib/hourglass-parser';
import {
  doWeekRangesOverlap,
  getWeekBoundsMondayToSunday,
  isDateWithinWeek,
} from '@/lib/week-utils';
import { ExtractedMeetingBlock, MeetingType } from '@/lib/types';

export default function HourglassImportView() {
  const {
    selectMeeting,
    savedWeeks,
    selectedWeekKey,
    saveExtractedWeeks,
    selectSavedWeek,
    deleteSavedWeek,
    deleteAllSavedWeeks,
    hydrated,
    nowMs,
  } = useMeeting();

  const currentWeek = useMemo(
    () =>
      hydrated && nowMs > 0
        ? getWeekBoundsMondayToSunday(new Date(nowMs))
        : null,
    [hydrated, nowMs]
  );

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [lastExtractedCount, setLastExtractedCount] = useState<number>(0);
  const [lastAppliedMeetingType, setLastAppliedMeetingType] =
    useState<MeetingType>('midweek');
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    description: string;
    confirmLabel?: string;
    onConfirm: () => void;
  } | null>(null);

  const runLocalPdfExtraction = async (fileToProcess: File) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setIsExtracting(true);

    try {
      const { text } = await extractTextFromPdf(fileToProcess);
      const blocks = parseHourglassPdfText(text);

      if (blocks.length === 0) {
        throw new Error(
          'Nenhuma semana ou parte foi identificada no PDF. Verifique se o arquivo segue o padrão do Hourglass (ex: "5 de novembro de 2026 | JEREMIAS 49-50").'
        );
      }

      const appliedBlock = saveExtractedWeeks(blocks);
      if (appliedBlock) {
        setLastAppliedMeetingType(appliedBlock.meetingType);
      }
      setLastExtractedCount(blocks.length);

      const noTimedCount = blocks.filter((b) => b.noTimedParts).length;
      const timedCount = blocks.length - noTimedCount;

      const appliedSummary = appliedBlock
        ? `Semana selecionada automaticamente: ${appliedBlock.dateLabel}.`
        : '';

      setInfoMsg(
        `${blocks.length} ${blocks.length === 1 ? 'semana extraída' : 'semanas extraídas'} localmente e salvas no aparelho (${timedCount} com partes, ${noTimedCount} sem partes cronometradas). ${appliedSummary}`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Não foi possível ler o arquivo PDF localmente.'
      );
    } finally {
      setIsExtracting(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    setInfoMsg(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const isPdf =
      file.type === 'application/pdf' ||
      file.name.toLowerCase().endsWith('.pdf');

    if (!isPdf) {
      setErrorMsg('Selecione um arquivo PDF válido (.pdf) exportado do Hourglass.');
      return;
    }

    setSelectedFile(file);
    await runLocalPdfExtraction(file);
  };

  const handleApplySavedWeek = (block: ExtractedMeetingBlock) => {
    const key = getWeekBlockKey(block);
    selectSavedWeek(key);
    selectMeeting(block.meetingType);
  };

  const handleDeleteSavedWeek = (weekKey: string, label: string) => {
    setPendingConfirm({
      title: 'Excluir semana salva',
      description: `Tem certeza que deseja excluir a semana "${label}"?`,
      confirmLabel: 'Excluir',
      onConfirm: () => {
        const isLast = savedWeeks.length <= 1;
        deleteSavedWeek(weekKey);
        if (isLast) {
          setSelectedFile(null);
          setInfoMsg(null);
          setErrorMsg(null);
          setLastExtractedCount(0);
        }
        setPendingConfirm(null);
      },
    });
  };

  const handleDeleteAllSavedWeeks = () => {
    setPendingConfirm({
      title: 'Excluir todas as semanas',
      description: `Tem certeza que deseja excluir todas as ${savedWeeks.length} semanas salvas no aparelho?`,
      confirmLabel: 'Excluir todas',
      onConfirm: () => {
        deleteAllSavedWeeks();
        setSelectedFile(null);
        setInfoMsg(null);
        setErrorMsg(null);
        setLastExtractedCount(0);
        setPendingConfirm(null);
      },
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg sm:text-xl font-bold text-[#18171C] dark:text-[#F4F4F6] tracking-tight">
          Enviar PDF do Hourglass
        </h2>
        <p className="text-xs sm:text-sm text-[#18171C]/65 dark:text-[#F4F4F6]/65 mt-1">
          Leitura 100% local e offline. Todas as semanas ficam gravadas no aparelho.
        </p>
      </div>

      {/* Semana Atual (Segunda a Domingo) */}
      <div className="p-3.5 sm:px-4 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[#18171C] dark:text-[#F4F4F6] min-w-0">
          <CalendarRange className="w-4 h-4 text-[#2756CA] dark:text-[#7AA2FF] shrink-0" />
          <span className="font-medium">Semana Atual (Segunda a Domingo):</span>
          <span className="font-mono font-semibold text-[#2756CA] dark:text-[#7AA2FF] tabular-nums">
            {currentWeek ? currentWeek.formattedRange : '--/-- até --/--'}
          </span>
        </div>
        <span className="text-xs text-[#18171C]/60 dark:text-[#F4F4F6]/60 tabular-nums font-mono shrink-0">
          Hoje:{' '}
          {hydrated && nowMs > 0
            ? new Date(nowMs).toLocaleDateString('pt-BR', {
                weekday: 'long',
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
              })
            : '--/--/----'}
        </span>
      </div>

      {/* Área única: Enviar PDF */}
      <div
        id="hourglass-upload-window"
        className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-4 sm:p-6 space-y-4"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-[#18171C] dark:text-[#F4F4F6]">
          <Upload className="w-4 h-4 text-[#2756CA] dark:text-[#7AA2FF]" />
          <span>Enviar PDF</span>
        </div>

        <label className="block rounded-xl border border-dashed border-[#2756CA]/35 dark:border-[#7AA2FF]/35 hover:border-[#2756CA] dark:hover:border-[#7AA2FF] bg-[#F4F4F6] dark:bg-[#111015] p-5 sm:p-8 text-center cursor-pointer transition-colors">
          <Upload className="w-8 h-8 text-[#2756CA] dark:text-[#7AA2FF] mx-auto mb-3" />
          <span className="block text-sm font-medium text-[#18171C] dark:text-[#F4F4F6] break-words">
            {isExtracting
              ? 'Lendo PDF localmente no dispositivo...'
              : selectedFile
                ? `PDF selecionado: ${selectedFile.name}`
                : 'Toque para enviar o PDF da programação do Hourglass'}
          </span>
          <span className="block text-xs text-[#18171C]/60 dark:text-[#F4F4F6]/60 mt-1">
            Processamento 100% offline via leitor local de PDF e Regex. Todas as semanas, partes, visitas do superintendente e assembleias/congressos são salvos automaticamente.
          </span>
          <input
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileChange}
            className="sr-only"
          />
        </label>

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-300 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 text-sm flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div className="p-3.5 rounded-xl bg-[#244437]/10 dark:bg-[#244437]/35 border border-[#244437]/30 dark:border-[#5EC498]/35 text-[#18171C] dark:text-[#F4F4F6] text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Check className="w-4 h-4 shrink-0 mt-0.5 text-[#244437] dark:text-[#5EC498]" />
              <span>{infoMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => selectMeeting(lastAppliedMeetingType)}
              className="w-full sm:w-auto min-h-[44px] px-3.5 py-2 rounded-lg bg-[#244437] hover:bg-[#1D372C] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Timer className="w-3.5 h-3.5" />
              <span>Abrir Cronômetro</span>
            </button>
          </div>
        )}

        {lastExtractedCount > 0 && !isExtracting && (
          <div className="pt-1">
            <span className="text-xs font-mono tabular-nums text-[#18171C]/65 dark:text-[#F4F4F6]/65">
              {lastExtractedCount}{' '}
              {lastExtractedCount === 1
                ? 'semana processada'
                : 'semanas processadas'}
            </span>
          </div>
        )}
      </div>

      {/* Semanas Extraídas e Salvas no Aparelho */}
      {savedWeeks.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#18171C]/10 dark:border-white/[0.07]">
            <div>
              <h2 className="font-display text-base font-semibold text-[#18171C] dark:text-[#F4F4F6]">
                Semanas Salvas ({savedWeeks.length})
              </h2>
              <p className="text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65">
                Armazenadas localmente no aparelho. Toque em qualquer semana para abrir no cronômetro.
              </p>
            </div>

            <button
              type="button"
              onClick={handleDeleteAllSavedWeeks}
              className="min-h-[44px] px-3.5 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap self-start sm:self-auto shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>Excluir todas</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {savedWeeks.map((week) => {
              const key = getWeekBlockKey(week);
              const isSelected = selectedWeekKey === key;
              const isCurr = Boolean(
                currentWeek &&
                  (isDateWithinWeek(week.meetingDateISO, currentWeek) ||
                    doWeekRangesOverlap(
                      week.weekStartISO,
                      week.weekEndISO,
                      currentWeek
                    ))
              );

              return (
                <div
                  key={key}
                  className={`p-3.5 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                    isSelected
                      ? 'bg-[#244437]/10 dark:bg-[#244437]/30 border-[#244437]/50 dark:border-[#5EC498]/45'
                      : isCurr
                        ? 'bg-[#2756CA]/8 dark:bg-[#2756CA]/15 border-[#2756CA]/40 dark:border-[#7AA2FF]/35'
                        : 'bg-[#F4F4F6] dark:bg-[#111015] border-[#18171C]/10 dark:border-white/[0.07]'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-[#18171C] dark:text-[#F4F4F6]">
                          {week.datePart || week.dateLabel.split('|')[0]?.trim()}
                        </span>
                        {isCurr && (
                          <span className="text-[11px] font-semibold text-[#2756CA] dark:text-[#7AA2FF]">
                            · Semana Atual
                          </span>
                        )}
                        {isSelected && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#244437] dark:text-[#5EC498]">
                            <CheckCircle2 className="w-3 h-3" />
                            Em uso
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          handleDeleteSavedWeek(
                            key,
                            week.datePart ||
                              week.dateLabel.split('|')[0]?.trim() ||
                              'Semana'
                          )
                        }
                        aria-label={`Remover semana ${week.datePart || week.dateLabel.split('|')[0]?.trim()}`}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#18171C]/45 dark:text-[#F4F4F6]/45 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {(() => {
                      const { weekText, chairmanName } =
                        formatCleanMeetingHeader(
                          week.dateLabel,
                          week.chairmanName,
                          week.weekText
                        );
                      return (
                        <div className="space-y-0.5">
                          <p className="text-sm font-semibold text-[#2756CA] dark:text-[#7AA2FF] truncate font-display">
                            {weekText}
                          </p>
                          {chairmanName && (
                            <p className="text-xs font-medium text-[#18171C]/75 dark:text-[#F4F4F6]/75 truncate font-display">
                              {chairmanName}
                            </p>
                          )}
                          {(week.openingPrayerAssignee ||
                            week.closingPrayerAssignee) && (
                            <p className="text-[11px] text-[#18171C]/65 dark:text-[#F4F4F6]/65 truncate">
                              {[
                                week.openingPrayerAssignee
                                  ? `Oração Inicial: ${week.openingPrayerAssignee}`
                                  : '',
                                week.closingPrayerAssignee
                                  ? `Oração Final: ${week.closingPrayerAssignee}`
                                  : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </div>
                      );
                    })()}

                    {week.noTimedParts ? (
                      <div className="inline-flex items-center gap-1.5 text-xs text-[#765528] dark:text-[#D4A359] font-medium pt-0.5">
                        <CalendarOff className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {week.specialEventLabel || 'Evento Especial'} — Sem partes cronometradas
                        </span>
                      </div>
                    ) : (
                      (() => {
                        const timedPartsCount = week.parts.filter(
                          (p) => !p.isInfoOnly
                        ).length;
                        return (
                          <p className="text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65 font-mono tabular-nums">
                            {timedPartsCount}{' '}
                            {timedPartsCount === 1 ? 'parte' : 'partes'}{' '}
                            cronometradas
                          </p>
                        );
                      })()
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleApplySavedWeek(week)}
                    className="w-full min-h-[44px] px-3.5 py-1.5 rounded-lg bg-white hover:bg-[#2756CA] hover:text-white dark:bg-[#23222A] dark:hover:bg-[#2756CA] dark:hover:text-white border border-[#18171C]/10 dark:border-transparent text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold transition-colors"
                  >
                    Abrir no Cronômetro
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title}
        description={pendingConfirm?.description || ''}
        confirmLabel={pendingConfirm?.confirmLabel || 'Excluir'}
        onConfirm={() => pendingConfirm?.onConfirm()}
        onCancel={() => setPendingConfirm(null)}
      />
    </div>
  );
}
