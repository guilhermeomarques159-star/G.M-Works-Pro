'use client';

import React, { useState } from 'react';
import {
  Copy,
  Check,
  Trash2,
  RotateCcw,
  Clock,
  CheckCircle2,
  AlertTriangle,
  FileDown,
} from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';
import { useMeeting } from './MeetingProvider';
import { formatCountdown, formatElapsedForward } from '@/lib/timer-utils';
import { exportAllReportsToPdf, exportReportToPdf } from '@/lib/pdf-report';
import { formatCleanMeetingHeader } from '@/lib/hourglass-parser';
import { CompletedMeetingReport } from '@/lib/types';

export default function ReportView() {
  const {
    reports,
    timer,
    visibleParts,
    meetings,
    clearMeetingForNextWeek,
    deleteReport,
    endWholeMeeting,
    hydrated,
  } = useMeeting();

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDeleteReport, setConfirmDeleteReport] = useState<{
    id: string;
    label: string;
  } | null>(null);

  const formatReportText = (rep: CompletedMeetingReport): string => {
    const typeLabel = 'Reunião do Meio de Semana';
    const totalDiff = rep.totalActualSeconds - rep.totalPlannedSeconds;
    const diffPrefix = totalDiff > 0 ? '+' : '';
    const scheduleLine =
      rep.meetingDay || rep.meetingStartTime
        ? `Dia e Horário: ${[rep.meetingDay, rep.meetingStartTime ? `às ${rep.meetingStartTime}` : ''].filter(Boolean).join(' ')}`
        : null;
    const lines = [
      `*G.M Works Pro — Resumo da Reunião*`,
      `${typeLabel} (${formatCleanMeetingHeader(rep.dateLabel).headerText})`,
      ...(scheduleLine ? [scheduleLine] : []),
      `Duração Total da Reunião (Cronômetro Geral): ${formatElapsedForward(rep.totalMeetingClockSeconds ?? rep.totalActualSeconds, true)}`,
      `Soma das Partes — Previsto: ${formatCountdown(rep.totalPlannedSeconds)} | Real: ${formatCountdown(rep.totalActualSeconds)} (${diffPrefix}${formatCountdown(totalDiff)})`,
      '',
      ...rep.parts.map((p) => {
        const diff = p.actualSeconds - p.plannedSeconds;
        const sign = diff > 0 ? '+' : '';
        return `• ${p.title} (${p.assignee}): Previsto ${formatCountdown(p.plannedSeconds)} / Real ${formatCountdown(p.actualSeconds)} [${sign}${formatCountdown(diff)}]`;
      }),
    ];
    return lines.join('\n');
  };

  const handleCopy = async (rep: CompletedMeetingReport) => {
    try {
      await navigator.clipboard.writeText(formatReportText(rep));
      setCopiedId(rep.id);
      setTimeout(() => setCopiedId(null), 2200);
    } catch {
      // Fallback ignored
    }
  };

  const activeMeetingType = timer.selectedMeeting;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-[#18171C] dark:text-[#F4F4F6]">
            Histórico e Relatório Final
          </h2>
          <p className="text-xs sm:text-sm text-[#18171C]/65 dark:text-[#F4F4F6]/65 mt-1">
            Compare o tempo previsto com o tempo real de cada parte, copie o resumo ou exporte em PDF.
          </p>
        </div>

        <div className="w-full lg:w-auto max-w-full flex flex-wrap items-stretch sm:items-center gap-2 lg:justify-end">
          {reports.length > 0 && (
            <button
              type="button"
              onClick={() => exportAllReportsToPdf(reports)}
              className="w-full sm:w-auto max-w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#2756CA]/15 hover:bg-[#2756CA]/25 border border-[#2756CA]/35 text-[#2756CA] dark:text-[#7AA2FF] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors text-center"
            >
              <FileDown className="w-4 h-4 shrink-0" />
              <span>Exportar Todos (PDF)</span>
            </button>
          )}

          {activeMeetingType && (
            <button
              type="button"
              onClick={endWholeMeeting}
              className="w-full sm:w-auto max-w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#244437] hover:bg-[#1D372C] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors text-center"
            >
              <Clock className="w-4 h-4 shrink-0" />
              <span>Gerar Relatório da Reunião Atual</span>
            </button>
          )}

          {confirmClear ? (
            <div className="w-full sm:w-auto flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  clearMeetingForNextWeek('midweek');
                  setConfirmClear(false);
                }}
                className="flex-1 sm:flex-initial min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold inline-flex items-center justify-center text-center"
              >
                Confirmar Limpeza
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="flex-1 sm:flex-initial min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-[#23222A] border border-[#18171C]/10 dark:border-transparent text-[#18171C] dark:text-[#F4F4F6] text-xs font-medium inline-flex items-center justify-center text-center"
              >
                Cancelar
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="w-full sm:w-auto max-w-full min-h-[44px] px-4 py-2 rounded-xl bg-white hover:bg-[#E7E9F0] dark:bg-[#18171C] dark:hover:bg-[#24232B] border border-[#18171C]/10 dark:border-white/[0.08] text-[#18171C] dark:text-[#F4F4F6] text-xs font-medium inline-flex items-center justify-center gap-2 text-center"
            >
              <RotateCcw className="w-4 h-4 text-[#765528] dark:text-[#D4A359] shrink-0" />
              <span>Limpar Dados para Próxima Semana</span>
            </button>
          )}
        </div>
      </div>

      {activeMeetingType && visibleParts.length > 0 && reports.length === 0 && (
        <div className="p-5 rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none space-y-2">
          <p className="text-sm font-medium text-[#18171C] dark:text-[#F4F4F6]">
            Reunião atual ({formatCleanMeetingHeader(meetings[activeMeetingType].dateLabel, meetings[activeMeetingType].chairmanName).headerText}) em andamento
          </p>
          <p className="text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65">
            Ao acionar &ldquo;Fim&rdquo; na barra inferior ou clicar em &ldquo;Gerar Relatório da Reunião Atual&rdquo;, o resumo completo aparecerá aqui.
          </p>
        </div>
      )}

      {reports.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none text-center space-y-2">
          <p className="font-display text-base font-semibold text-[#18171C] dark:text-[#F4F4F6]">
            Nenhum relatório finalizado ainda
          </p>
          <p className="text-sm text-[#18171C]/60 dark:text-[#F4F4F6]/60 max-w-md mx-auto">
            Quando finalizar uma reunião pelo botão Fim, o comparativo completo de tempos previstos e reais ficará salvo aqui.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {reports.map((rep) => {
            const totalDiff = rep.totalActualSeconds - rep.totalPlannedSeconds;
            const isOvertime = totalDiff > 60;
            return (
              <section
                key={rep.id}
                className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none overflow-hidden"
              >
                <div className="p-4 sm:p-5 border-b border-[#18171C]/10 dark:border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#18171C]/60 dark:text-[#F4F4F6]/60">
                      <span>Reunião do Meio de Semana</span>
                      <span>·</span>
                      <span>{formatCleanMeetingHeader(rep.dateLabel).headerText}</span>
                      {(rep.meetingDay || rep.meetingStartTime) && (
                        <>
                          <span>·</span>
                          <span className="font-medium text-[#2756CA] dark:text-[#7AA2FF]">
                            {[
                              rep.meetingDay,
                              rep.meetingStartTime ? `às ${rep.meetingStartTime}` : '',
                            ]
                              .filter(Boolean)
                              .join(' ')}
                          </span>
                        </>
                      )}
                      <span>·</span>
                      <span className="font-mono tabular-nums">
                        {hydrated
                          ? new Date(rep.completedAt).toLocaleDateString('pt-BR')
                          : '--/--/----'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1">
                      <span className="text-xs sm:text-sm text-[#18171C]/80 dark:text-[#F4F4F6]/80">
                        Duração Total:{' '}
                        <strong className="font-mono tabular-nums text-[#18171C] dark:text-[#F4F4F6]">
                          {formatElapsedForward(
                            rep.totalMeetingClockSeconds ??
                              rep.totalActualSeconds,
                            true
                          )}
                        </strong>
                      </span>
                      <span className="text-xs sm:text-sm text-[#18171C]/80 dark:text-[#F4F4F6]/80">
                        Previsto:{' '}
                        <strong className="font-mono tabular-nums text-[#18171C] dark:text-[#F4F4F6]">
                          {formatCountdown(rep.totalPlannedSeconds)}
                        </strong>
                      </span>
                      <span className="text-xs sm:text-sm text-[#18171C]/80 dark:text-[#F4F4F6]/80">
                        Real Partes:{' '}
                        <strong className="font-mono tabular-nums text-[#18171C] dark:text-[#F4F4F6]">
                          {formatCountdown(rep.totalActualSeconds)}
                        </strong>
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold font-mono tabular-nums ${
                          isOvertime
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-[#244437] dark:text-[#5EC498]'
                        }`}
                      >
                        {isOvertime ? (
                          <AlertTriangle className="w-4 h-4" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4" />
                        )}
                        {totalDiff > 0 ? '+' : ''}
                        {formatCountdown(totalDiff)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:justify-end shrink-0">
                    <button
                      type="button"
                      onClick={() => exportReportToPdf(rep)}
                      className="flex-1 sm:flex-initial min-h-[44px] px-3.5 sm:px-4 py-2 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                    >
                      <FileDown className="w-4 h-4 shrink-0" />
                      <span>Exportar PDF</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopy(rep)}
                      className="flex-1 sm:flex-initial min-h-[44px] px-3.5 sm:px-4 py-2 rounded-xl bg-[#244437]/15 hover:bg-[#244437]/25 dark:bg-[#244437]/50 dark:hover:bg-[#244437]/70 text-[#244437] dark:text-[#5EC498] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                    >
                      {copiedId === rep.id ? (
                        <>
                          <Check className="w-4 h-4 shrink-0" />
                          <span>Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4 shrink-0" />
                          <span>Copiar Resumo</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDeleteReport({
                          id: rep.id,
                          label: formatCleanMeetingHeader(rep.dateLabel)
                            .headerText,
                        })
                      }
                      aria-label="Excluir relatório"
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#F4F4F6] dark:bg-[#23222A] hover:bg-rose-500/20 text-[#18171C]/60 dark:text-[#F4F4F6]/60 hover:text-rose-600 dark:hover:text-rose-400 transition-colors shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Lista em cartões no celular para leitura sem rolagem horizontal */}
                <div className="sm:hidden divide-y divide-[#18171C]/10 dark:divide-white/[0.06]">
                  {rep.parts.map((part) => {
                    const diff = part.actualSeconds - part.plannedSeconds;
                    return (
                      <div key={part.id} className="p-4 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[#18171C] dark:text-[#F4F4F6] break-words">
                              {part.title}
                            </p>
                            <p className="text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65 mt-0.5 break-words">
                              {part.assignee}
                              {part.assistant ? ` · ${part.assistant}` : ''}
                            </p>
                          </div>
                          <span
                            className={`text-xs font-display tabular-nums font-semibold shrink-0 ${
                              diff > 15
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-[#244437] dark:text-[#5EC498]'
                            }`}
                          >
                            {diff > 0 ? '+' : ''}
                            {formatCountdown(diff)}
                          </span>
                        </div>
                        <div className="flex items-center gap-4 text-xs text-[#18171C]/70 dark:text-[#F4F4F6]/70 font-display tabular-nums">
                          <span>Previsto: {formatCountdown(part.plannedSeconds)}</span>
                          <span className="font-semibold text-[#18171C] dark:text-white">
                            Real: {formatCountdown(part.actualSeconds)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#18171C]/10 dark:border-white/[0.06] text-xs text-[#18171C]/60 dark:text-[#F4F4F6]/60">
                        <th className="py-3 px-4 font-medium">Parte</th>
                        <th className="py-3 px-4 font-medium">Designado</th>
                        <th className="py-3 px-4 font-medium text-right">
                          Previsto
                        </th>
                        <th className="py-3 px-4 font-medium text-right">
                          Real
                        </th>
                        <th className="py-3 px-4 font-medium text-right">
                          Saldo
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#18171C]/10 dark:divide-white/[0.05] text-sm">
                      {rep.parts.map((part) => {
                        const diff = part.actualSeconds - part.plannedSeconds;
                        return (
                          <tr
                            key={part.id}
                            className="hover:bg-[#F4F4F6]/60 dark:hover:bg-white/[0.03] transition-colors"
                          >
                            <td className="py-3 px-4 text-[#18171C] dark:text-[#F4F4F6] font-medium">
                              {part.title}
                            </td>
                            <td className="py-3 px-4 text-[#18171C]/65 dark:text-[#F4F4F6]/65">
                              {part.assignee}
                              {part.assistant ? ` · ${part.assistant}` : ''}
                            </td>
                            <td className="py-3 px-4 text-right font-display tabular-nums text-[#18171C]/80 dark:text-[#F4F4F6]/80">
                              {formatCountdown(part.plannedSeconds)}
                            </td>
                            <td className="py-3 px-4 text-right font-display tabular-nums text-[#18171C] dark:text-white font-semibold">
                              {formatCountdown(part.actualSeconds)}
                            </td>
                            <td
                              className={`py-3 px-4 text-right font-display tabular-nums font-semibold ${
                                diff > 15
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-[#244437] dark:text-[#5EC498]'
                              }`}
                            >
                              {diff > 0 ? '+' : ''}
                              {formatCountdown(diff)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteReport)}
        title="Excluir relatório"
        description={
          confirmDeleteReport
            ? `Tem certeza que deseja excluir o relatório de "${confirmDeleteReport.label}"?`
            : ''
        }
        onConfirm={() => {
          if (confirmDeleteReport) {
            deleteReport(confirmDeleteReport.id);
            setConfirmDeleteReport(null);
          }
        }}
        onCancel={() => setConfirmDeleteReport(null)}
      />
    </div>
  );
}
