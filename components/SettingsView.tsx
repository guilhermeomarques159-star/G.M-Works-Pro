'use client';

import React, { useState } from 'react';
import {
  Lock,
  RotateCcw,
  Check,
  SlidersHorizontal,
  ClipboardList,
  FileInput,
} from 'lucide-react';
import { useMeeting } from './MeetingProvider';
import ReportView from './ReportView';
import HourglassImportView from './HourglassImportView';

export default function SettingsView() {
  const {
    settings,
    updateSettings,
    wakeLockSupported,
    wakeLockActive,
    resetToDefaultTemplate,
    settingsSubSection,
    setSettingsSubSection,
    reports,
  } = useMeeting();

  const [restoredMsg, setRestoredMsg] = useState<string | null>(null);

  const handleRestore = (type: 'midweek' | 'weekend') => {
    resetToDefaultTemplate(type);
    setRestoredMsg(
      type === 'midweek'
        ? 'Modelo padrão do Meio de Semana restaurado.'
        : 'Modelo padrão do Fim de Semana restaurado.'
    );
    setTimeout(() => setRestoredMsg(null), 2500);
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex justify-end w-full">
        <div className="w-full grid grid-cols-3 sm:inline-flex sm:w-auto sm:ml-auto items-stretch gap-1.5 p-1.5 rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none">
          <button
            type="button"
            onClick={() => setSettingsSubSection('preferencias')}
            className={`min-h-[48px] sm:min-h-[42px] px-2 sm:px-4 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-sm font-medium flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 transition-colors text-center leading-tight sm:whitespace-nowrap ${
              settingsSubSection === 'preferencias'
                ? 'bg-[#2756CA] text-white shadow-xs'
                : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:text-[#18171C] dark:hover:text-[#F4F4F6] hover:bg-[#F4F4F6] dark:hover:bg-white/[0.06]'
            }`}
          >
            <SlidersHorizontal
              className={`w-4 h-4 shrink-0 ${
                settingsSubSection === 'preferencias'
                  ? 'text-white'
                  : 'text-[#2756CA] dark:text-[#7AA2FF]'
              }`}
            />
            <span>Preferências</span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsSubSection('importar')}
            className={`min-h-[48px] sm:min-h-[42px] px-2 sm:px-4 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-sm font-medium flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 transition-colors text-center leading-tight sm:whitespace-nowrap ${
              settingsSubSection === 'importar'
                ? 'bg-[#2756CA] text-white shadow-xs'
                : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:text-[#18171C] dark:hover:text-[#F4F4F6] hover:bg-[#F4F4F6] dark:hover:bg-white/[0.06]'
            }`}
          >
            <FileInput
              className={`w-4 h-4 shrink-0 ${
                settingsSubSection === 'importar'
                  ? 'text-white'
                  : 'text-[#2756CA] dark:text-[#7AA2FF]'
              }`}
            />
            <span>Enviar PDF</span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsSubSection('relatorio')}
            className={`min-h-[48px] sm:min-h-[42px] px-2 sm:px-4 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-sm font-medium flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 transition-colors text-center leading-tight sm:whitespace-nowrap ${
              settingsSubSection === 'relatorio'
                ? 'bg-[#2756CA] text-white shadow-xs'
                : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:text-[#18171C] dark:hover:text-[#F4F4F6] hover:bg-[#F4F4F6] dark:hover:bg-white/[0.06]'
            }`}
          >
            <ClipboardList
              className={`w-4 h-4 shrink-0 ${
                settingsSubSection === 'relatorio'
                  ? 'text-white'
                  : 'text-[#2756CA] dark:text-[#7AA2FF]'
              }`}
            />
            <span>
              Relatório & PDF{reports.length > 0 ? ` (${reports.length})` : ''}
            </span>
          </button>
        </div>
      </div>

      {settingsSubSection === 'relatorio' ? (
        <ReportView />
      ) : settingsSubSection === 'importar' ? (
        <HourglassImportView />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 items-stretch w-full">
          {/* Janela 1: Preferências de Cronometragem */}
          <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-5 flex flex-col justify-between gap-5">
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-[#18171C] dark:text-[#F4F4F6]">
                    Cronometrar falas do presidente automaticamente
                  </h2>
                  <p className="text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65 mt-0.5">
                    Inclui automaticamente comentários iniciais, transições (1 min) e comentários finais na sequência.
                  </p>
                </div>

                <label className="inline-flex items-center cursor-pointer shrink-0 pt-0.5">
                  <input
                    type="checkbox"
                    checked={settings.autoTimeChairmanParts}
                    onChange={(e) =>
                      updateSettings({ autoTimeChairmanParts: e.target.checked })
                    }
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-zinc-300 dark:bg-zinc-700 rounded-full peer peer-checked:bg-[#2756CA] relative transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-5 after:h-5 after:bg-white after:rounded-full after:transition-all peer-checked:after:translate-x-5" />
                </label>
              </div>

              <div className="border-t border-[#18171C]/10 dark:border-white/[0.07] pt-4 flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-[#18171C] dark:text-[#F4F4F6] flex items-center gap-2">
                    <Lock className="w-4 h-4 text-[#244437] dark:text-[#5EC498] shrink-0" />
                    <span>Manter tela sempre ativa</span>
                  </h2>
                  <p className="text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65 mt-0.5">
                    {wakeLockSupported
                      ? wakeLockActive
                        ? 'Tela protegida contra bloqueio automático enquanto o cronômetro roda.'
                        : 'Ativado automaticamente sempre que você iniciar o cronômetro.'
                      : 'Este navegador não suporta bloqueio de inatividade automático.'}
                  </p>
                </div>

                <label className="inline-flex items-center cursor-pointer shrink-0 pt-0.5">
                  <input
                    type="checkbox"
                    checked={settings.keepScreenAwake}
                    onChange={(e) =>
                      updateSettings({ keepScreenAwake: e.target.checked })
                    }
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-zinc-300 dark:bg-zinc-700 rounded-full peer peer-checked:bg-[#2756CA] relative transition-colors after:content-[''] after:top-0.5 after:left-0.5 after:w-5 after:h-5 after:bg-white after:rounded-full after:transition-all peer-checked:after:translate-x-5 after:absolute" />
                </label>
              </div>
            </div>
          </section>

          {/* Janela 2: Dia e Horário das Reuniões (registrados no PDF final) */}
          <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#18171C] dark:text-[#F4F4F6]">
                Dia e Horário da Reunião
              </h2>
              <p className="text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65 mt-0.5">
                Defina o dia e horário de cada reunião para exibição no relatório e formulário final em PDF.
              </p>
            </div>

            <div className="space-y-3.5">
              {/* Meio de Semana */}
              <div className="p-3.5 rounded-xl bg-[#F4F4F6]/70 dark:bg-[#111015]/70 border border-[#18171C]/8 dark:border-white/[0.06] space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#2756CA] dark:text-[#7AA2FF]">
                  Reunião do Meio de Semana
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label
                      htmlFor="midweek-day"
                      className="text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                    >
                      Dia da Semana
                    </label>
                    <select
                      id="midweek-day"
                      value={settings.midweekDay}
                      onChange={(e) =>
                        updateSettings({ midweekDay: e.target.value })
                      }
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                    >
                      <option value="Segunda-feira">Segunda-feira</option>
                      <option value="Terça-feira">Terça-feira</option>
                      <option value="Quarta-feira">Quarta-feira</option>
                      <option value="Quinta-feira">Quinta-feira</option>
                      <option value="Sexta-feira">Sexta-feira</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="midweek-start"
                      className="text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                    >
                      Horário de Início
                    </label>
                    <input
                      id="midweek-start"
                      type="time"
                      value={settings.midweekStartTime}
                      onChange={(e) =>
                        updateSettings({ midweekStartTime: e.target.value })
                      }
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6] font-display tabular-nums"
                    />
                  </div>
                </div>
              </div>

              {/* Fim de Semana */}
              <div className="p-3.5 rounded-xl bg-[#F4F4F6]/70 dark:bg-[#111015]/70 border border-[#18171C]/8 dark:border-white/[0.06] space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#244437] dark:text-[#5EC498]">
                  Reunião do Fim de Semana
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label
                      htmlFor="weekend-day"
                      className="text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                    >
                      Dia da Semana
                    </label>
                    <select
                      id="weekend-day"
                      value={settings.weekendDay}
                      onChange={(e) =>
                        updateSettings({ weekendDay: e.target.value })
                      }
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                    >
                      <option value="Sábado">Sábado</option>
                      <option value="Domingo">Domingo</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="weekend-start"
                      className="text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                    >
                      Horário de Início
                    </label>
                    <input
                      id="weekend-start"
                      type="time"
                      value={settings.weekendStartTime}
                      onChange={(e) =>
                        updateSettings({ weekendStartTime: e.target.value })
                      }
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6] font-display tabular-nums"
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Janela 3: Restore Default Templates */}
          <section className="md:col-span-2 lg:col-span-1 rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <h2 className="text-base font-semibold text-[#18171C] dark:text-[#F4F4F6]">
                Restaurar Modelos Padrão
              </h2>
              <p className="text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65">
                Recarrega a estrutura tradicional completa caso deseje recomeçar uma programação.
              </p>

              {restoredMsg && (
                <div className="p-3 rounded-xl bg-[#244437]/15 dark:bg-[#244437]/40 text-[#244437] dark:text-[#5EC498] text-xs font-medium inline-flex items-center gap-2">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>{restoredMsg}</span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              <button
                type="button"
                onClick={() => handleRestore('midweek')}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#24232B] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] text-xs font-medium inline-flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4 text-[#2756CA] dark:text-[#7AA2FF] shrink-0" />
                <span>Restaurar Meio de Semana</span>
              </button>
              <button
                type="button"
                onClick={() => handleRestore('weekend')}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#24232B] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] text-xs font-medium inline-flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4 text-[#244437] dark:text-[#5EC498] shrink-0" />
                <span>Restaurar Fim de Semana</span>
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
