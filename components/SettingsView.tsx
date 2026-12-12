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
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-white">
            Configurações
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Ajuste preferências da tribuna, importe designações do Hourglass ou exporte relatórios finais em PDF.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-start gap-1 p-1 rounded-xl bg-white dark:bg-[#17171A] border border-zinc-200 dark:border-white/[0.08] shadow-xs dark:shadow-none sm:ml-auto max-w-full">
          <button
            type="button"
            onClick={() => setSettingsSubSection('preferencias')}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
              settingsSubSection === 'preferencias'
                ? 'bg-zinc-900 text-white dark:bg-[#26262C] dark:text-white'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <SlidersHorizontal
              className={`w-4 h-4 ${
                settingsSubSection === 'preferencias'
                  ? 'text-emerald-400'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            />
            <span>Preferências</span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsSubSection('importar')}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
              settingsSubSection === 'importar'
                ? 'bg-zinc-900 text-white dark:bg-[#26262C] dark:text-white'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <FileInput
              className={`w-4 h-4 ${
                settingsSubSection === 'importar'
                  ? 'text-emerald-400'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            />
            <span>Importar Hourglass</span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsSubSection('relatorio')}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
              settingsSubSection === 'relatorio'
                ? 'bg-zinc-900 text-white dark:bg-[#26262C] dark:text-white'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <ClipboardList
              className={`w-4 h-4 ${
                settingsSubSection === 'relatorio'
                  ? 'text-emerald-400'
                  : 'text-zinc-500 dark:text-zinc-400'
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
        <div className="space-y-6 max-w-3xl">
          {/* Warning Threshold */}
          <section className="rounded-2xl bg-white dark:bg-[#17171A] border border-zinc-200 dark:border-white/[0.08] shadow-xs dark:shadow-none p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              Alerta Amarelo / Laranja (Semáforo)
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
              Define quando o cronômetro muda de verde para amarelo/laranja antes do fim da parte.
            </p>
          </div>

          <div className="inline-flex p-1 rounded-xl bg-zinc-100 dark:bg-[#121214] border border-zinc-200 dark:border-white/[0.07] shrink-0">
            <button
              type="button"
              onClick={() => updateSettings({ warningThresholdSeconds: 60 })}
              className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                settings.warningThresholdSeconds === 60
                  ? 'bg-amber-500 text-zinc-950'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              1 minuto (60s)
            </button>
            <button
              type="button"
              onClick={() => updateSettings({ warningThresholdSeconds: 30 })}
              className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                settings.warningThresholdSeconds === 30
                  ? 'bg-amber-500 text-zinc-950'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              30 segundos
            </button>
          </div>
        </div>

        <div className="border-t border-zinc-200 dark:border-white/[0.07] pt-4 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              Cronometrar falas do presidente automaticamente
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
              Inclui automaticamente comentários iniciais, transições (1 min) e comentários finais na sequência.
            </p>
          </div>

          <label className="inline-flex items-center cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={settings.autoTimeChairmanParts}
              onChange={(e) =>
                updateSettings({ autoTimeChairmanParts: e.target.checked })
              }
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-zinc-300 dark:bg-zinc-700 rounded-full peer peer-checked:bg-emerald-500 relative transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-5 after:h-5 after:bg-white after:rounded-full after:transition-all peer-checked:after:translate-x-5" />
          </label>
        </div>

        <div className="border-t border-zinc-200 dark:border-white/[0.07] pt-4 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Manter tela sempre ativa (Wake Lock API)</span>
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
              {wakeLockSupported
                ? wakeLockActive
                  ? 'Tela protegida contra bloqueio automático enquanto o cronômetro roda.'
                  : 'Ativado automaticamente sempre que você iniciar o cronômetro.'
                : 'Este navegador não suporta Wake Lock nativo.'}
            </p>
          </div>

          <label className="inline-flex items-center cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={settings.keepScreenAwake}
              onChange={(e) =>
                updateSettings({ keepScreenAwake: e.target.checked })
              }
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-zinc-300 dark:bg-zinc-700 rounded-full peer peer-checked:bg-emerald-500 relative transition-colors after:content-[''] after:top-0.5 after:left-0.5 after:w-5 after:h-5 after:bg-white after:rounded-full after:transition-all peer-checked:after:translate-x-5 after:absolute" />
          </label>
        </div>

        <div className="border-t border-zinc-200 dark:border-white/[0.07] pt-4 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              Sinal sonoro discreto ao esgotar o tempo
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
              Emite um toque suave único quando o cronômetro atinge 00:00 (mantenha desativado se usar o aparelho na tribuna com som ligado).
            </p>
          </div>

          <label className="inline-flex items-center cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={settings.soundAlertOnExpire}
              onChange={(e) =>
                updateSettings({ soundAlertOnExpire: e.target.checked })
              }
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-zinc-300 dark:bg-zinc-700 rounded-full peer peer-checked:bg-emerald-500 relative transition-colors after:content-[''] after:top-0.5 after:left-0.5 after:w-5 after:h-5 after:bg-white after:rounded-full after:transition-all peer-checked:after:translate-x-5 after:absolute" />
          </label>
        </div>
      </section>

      {/* Scheduled Start Times */}
      <section className="rounded-2xl bg-white dark:bg-[#17171A] border border-zinc-200 dark:border-white/[0.08] shadow-xs dark:shadow-none p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
            Horários Previstos de Início
          </h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
            Usados para calcular se a previsão de término está no horário ou atrasada.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="midweek-start"
              className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Início — Meio de Semana
            </label>
            <input
              id="midweek-start"
              type="time"
              value={settings.midweekStartTime}
              onChange={(e) =>
                updateSettings({ midweekStartTime: e.target.value })
              }
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-zinc-50 dark:bg-[#121214] border border-zinc-300 dark:border-white/10 text-sm text-zinc-900 dark:text-white font-mono tabular-nums"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="weekend-start"
              className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Início — Fim de Semana
            </label>
            <input
              id="weekend-start"
              type="time"
              value={settings.weekendStartTime}
              onChange={(e) =>
                updateSettings({ weekendStartTime: e.target.value })
              }
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-zinc-50 dark:bg-[#121214] border border-zinc-300 dark:border-white/10 text-sm text-zinc-900 dark:text-white font-mono tabular-nums"
            />
          </div>
        </div>
      </section>

      {/* Restore Default Templates */}
      <section className="rounded-2xl bg-white dark:bg-[#17171A] border border-zinc-200 dark:border-white/[0.08] shadow-xs dark:shadow-none p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
            Restaurar Modelos Padrão
          </h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
            Recarrega a estrutura tradicional completa caso deseje recomeçar uma programação.
          </p>
        </div>

        {restoredMsg && (
          <div className="p-3 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-medium inline-flex items-center gap-2">
            <Check className="w-4 h-4" />
            <span>{restoredMsg}</span>
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => handleRestore('midweek')}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 dark:bg-[#232329] dark:hover:bg-[#2E2E36] text-zinc-800 dark:text-zinc-200 text-xs font-medium inline-flex items-center gap-2"
          >
            <RotateCcw className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <span>Restaurar Meio de Semana</span>
          </button>
          <button
            type="button"
            onClick={() => handleRestore('weekend')}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 dark:bg-[#232329] dark:hover:bg-[#2E2E36] text-zinc-800 dark:text-zinc-200 text-xs font-medium inline-flex items-center gap-2"
          >
            <RotateCcw className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Restaurar Fim de Semana</span>
          </button>
        </div>
      </section>
        </div>
      )}
    </div>
  );
}
