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
import { useMeeting } from './MeetingProvider';
import { formatCountdown, formatElapsedForward } from '@/lib/timer-utils';
import { exportAllReportsToPdf, exportReportToPdf } from '@/lib/pdf-report';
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
  } = useMeeting();

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const formatReportText = (rep: CompletedMeetingReport): string => {
    const typeLabel =
      rep.type === 'midweek'
        ? 'Reunião do Meio de Semana'
        : 'Reunião do Fim de Semana';
    const totalDiff = rep.totalActualSeconds - rep.totalPlannedSeconds;
    const diffPrefix = totalDiff > 0 ? '+' : '';
    const lines = [
      `*G.M Works Pro — Resumo da Reunião*`,
      `${typeLabel} (${rep.dateLabel})`,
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-zinc-900 dark:text-white">
            Histórico e Relatório Final
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Compare o tempo previsto com o tempo real de cada parte, copie o resumo ou exporte em PDF.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:justify-end">
          {reports.length > 0 && (
            <button
              type="button"
              onClick={() => exportAllReportsToPdf(reports)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-700 dark:text-sky-300 text-xs font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <FileDown className="w-4 h-4" />
              <span>Exportar Todos (PDF)</span>
            </button>
          )}

          {activeMeetingType && (
            <button
              type="button"
              onClick={endWholeMeeting}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold inline-flex items-center gap-2"
            >
              <Clock className="w-4 h-4" />
              <span>Gerar Relatório da Reunião Atual</span>
            </button>
          )}

          {confirmClear ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  clearMeetingForNextWeek('midweek');
                  clearMeetingForNextWeek('weekend');
                  setConfirmClear(false);
                }}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-rose-500 text-white text-xs font-semibold"
              >
                Confirmar Limpeza
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[42px] px-3 py-2 rounded-xl bg-zinc-200 dark:bg-[#24242A] text-zinc-800 dark:text-zinc-300 text-xs font-medium"
              >
                Cancelar
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-zinc-200 hover:bg-zinc-300 dark:bg-[#202026] dark:hover:bg-[#2A2A32] text-zinc-800 dark:text-zinc-200 text-xs font-medium inline-flex items-center gap-2"
            >
              <RotateCcw className="w-4 h-4 text-zinc-600 dark:text-zinc-400" />
              <span>Limpar Dados para Próxima Semana</span>
            </button>
          )}
        </div>
      </div>

      {activeMeetingType && visibleParts.length > 0 && reports.length === 0 && (
        <div className="p-5 rounded-2xl bg-white dark:bg-[#17171A] border border-zinc-200 dark:border-white/[0.08] shadow-xs dark:shadow-none space-y-2">
          <p className="text-sm font-medium text-zinc-900 dark:text-white">
            Reunião atual ({meetings[activeMeetingType].dateLabel}) em andamento
          </p>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Ao acionar &ldquo;Fim&rdquo; na barra inferior ou clicar em &ldquo;Gerar Relatório da Reunião Atual&rdquo;, o resumo completo aparecerá aqui.
          </p>
        </div>
      )}

      {reports.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white dark:bg-[#17171A] border border-zinc-200 dark:border-white/[0.08] shadow-xs dark:shadow-none text-center space-y-2">
          <p className="text-base font-medium text-zinc-800 dark:text-zinc-200">
            Nenhum relatório finalizado ainda
          </p>
          <p className="text-sm text-zinc-500 max-w-md mx-auto">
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
                className="rounded-2xl bg-white dark:bg-[#17171A] border border-zinc-200 dark:border-white/[0.08] shadow-xs dark:shadow-none overflow-hidden"
              >
                <div className="p-5 border-b border-zinc-200 dark:border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <span>
                        {rep.type === 'midweek'
                          ? 'Reunião do Meio de Semana'
                          : 'Reunião do Fim de Semana'}
                      </span>
                      <span>·</span>
                      <span>{rep.dateLabel}</span>
                      <span>·</span>
                      <span>
                        {new Date(rep.completedAt).toLocaleDateString('pt-BR')}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 pt-1">
                      <span className="text-sm text-zinc-700 dark:text-zinc-300">
                        Duração Total:{' '}
                        <strong className="font-mono tabular-nums text-zinc-950 dark:text-white">
                          {formatElapsedForward(
                            rep.totalMeetingClockSeconds ??
                              rep.totalActualSeconds,
                            true
                          )}
                        </strong>
                      </span>
                      <span className="text-sm text-zinc-700 dark:text-zinc-300">
                        Previsto:{' '}
                        <strong className="font-mono tabular-nums text-zinc-950 dark:text-white">
                          {formatCountdown(rep.totalPlannedSeconds)}
                        </strong>
                      </span>
                      <span className="text-sm text-zinc-700 dark:text-zinc-300">
                        Real Partes:{' '}
                        <strong className="font-mono tabular-nums text-zinc-950 dark:text-white">
                          {formatCountdown(rep.totalActualSeconds)}
                        </strong>
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 text-sm font-semibold font-mono tabular-nums ${
                          isOvertime
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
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

                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    <button
                      type="button"
                      onClick={() => exportReportToPdf(rep)}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-zinc-950 text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                    >
                      <FileDown className="w-4 h-4" />
                      <span>Exportar PDF</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopy(rep)}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                    >
                      {copiedId === rep.id ? (
                        <>
                          <Check className="w-4 h-4" />
                          <span>Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" />
                          <span>Copiar Resumo</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => deleteReport(rep.id)}
                      aria-label="Excluir relatório"
                      className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl bg-zinc-100 dark:bg-[#222228] hover:bg-rose-500/20 text-zinc-500 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-zinc-200 dark:border-white/[0.06] text-xs text-zinc-500 dark:text-zinc-400">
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
                    <tbody className="divide-y divide-zinc-200/80 dark:divide-white/[0.05] text-sm">
                      {rep.parts.map((part) => {
                        const diff = part.actualSeconds - part.plannedSeconds;
                        return (
                          <tr
                            key={part.id}
                            className="hover:bg-zinc-50 dark:hover:bg-white/[0.02] transition-colors"
                          >
                            <td className="py-3 px-4 text-zinc-900 dark:text-zinc-100 font-medium">
                              {part.title}
                            </td>
                            <td className="py-3 px-4 text-zinc-600 dark:text-zinc-400">
                              {part.assignee}
                              {part.assistant ? ` · ${part.assistant}` : ''}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                              {formatCountdown(part.plannedSeconds)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-zinc-950 dark:text-white font-medium">
                              {formatCountdown(part.actualSeconds)}
                            </td>
                            <td
                              className={`py-3 px-4 text-right font-mono tabular-nums font-medium ${
                                diff > 15
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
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
    </div>
  );
}
