'use client';

import React from 'react';
import {
  Timer,
  Settings,
  Users,
  CalendarRange,
  Radio,
} from 'lucide-react';
import { MeetingProvider, useMeeting } from './MeetingProvider';
import AppShell from './AppShell';
import ChairmanTimerView from './ChairmanTimerView';
import SettingsView from './SettingsView';
import SpeakersCoordinatorView from './SpeakersCoordinatorView';
import { ChairmanSubTab, SpeakersCoordinatorSubTab } from '@/lib/types';

const CHAIRMAN_SUBTABS: {
  id: ChairmanSubTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'cronometro', label: 'Cronômetro', icon: Timer },
  { id: 'configuracoes', label: 'Configurações', icon: Settings },
];

const SPEAKERS_SUBTABS: {
  id: SpeakersCoordinatorSubTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'oradores_locais', label: 'Oradores Locais', icon: Users },
  { id: 'agenda', label: 'Arranjo de Discursos', icon: CalendarRange },
  { id: 'audio_video', label: 'Áudio e Vídeo', icon: Radio },
];

function PresidenteHub() {
  const {
    chairmanSubTab,
    setChairmanSubTab,
    setSettingsSubSection,
  } = useMeeting();

  const pageHeading =
    chairmanSubTab === 'configuracoes'
      ? 'Configurações'
      : 'Painel do Presidente';

  return (
    <div className="space-y-5 sm:space-y-6 min-w-0">
      {/* Navegação interna exclusiva da aba Presidente */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 min-w-0">
        <div className="min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-[#18171C] dark:text-[#F4F4F6] break-words">
            {pageHeading}
          </h1>
        </div>

        <div className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex items-center gap-1.5 p-1.5 rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none shrink-0">
          {CHAIRMAN_SUBTABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = chairmanSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id === 'configuracoes') {
                    setSettingsSubSection('preferencias');
                  }
                  setChairmanSubTab(tab.id);
                }}
                className={`min-w-0 min-h-[44px] px-3 sm:px-4 py-2 rounded-xl text-sm sm:text-base font-medium inline-flex items-center justify-center gap-2 transition-colors text-center whitespace-nowrap ${
                  isActive
                    ? 'bg-[#2756CA] text-white shadow-xs'
                    : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:text-[#18171C] dark:hover:text-[#F4F4F6] hover:bg-[#F4F4F6] dark:hover:bg-white/[0.06]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive
                      ? 'text-white'
                      : 'text-[#2756CA] dark:text-[#7AA2FF]'
                  }`}
                />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div key={chairmanSubTab} className="min-w-0 animate-in fade-in duration-150">
        {chairmanSubTab === 'cronometro' && <ChairmanTimerView />}
        {chairmanSubTab === 'configuracoes' && <SettingsView />}
      </div>
    </div>
  );
}

function SpeakersCoordinatorHub() {
  const { speakersSubTab, setSpeakersSubTab } = useMeeting();

  return (
    <div className="space-y-5 sm:space-y-6 min-w-0">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 sm:gap-4 min-w-0">
        <div className="min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-[#18171C] dark:text-[#F4F4F6] break-words">
            Coordenador de Oradores
          </h1>
        </div>

        <div className="w-full lg:w-auto grid grid-cols-1 sm:grid-cols-3 lg:inline-flex items-center gap-1.5 p-1.5 rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none shrink-0">
          {SPEAKERS_SUBTABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = speakersSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSpeakersSubTab(tab.id)}
                className={`min-w-0 min-h-[44px] px-3 sm:px-4 py-2 rounded-xl text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors text-center whitespace-nowrap ${
                  isActive
                    ? 'bg-[#2756CA] text-white shadow-xs'
                    : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:text-[#18171C] dark:hover:text-[#F4F4F6] hover:bg-[#F4F4F6] dark:hover:bg-white/[0.06]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive
                      ? 'text-white'
                      : 'text-[#2756CA] dark:text-[#7AA2FF]'
                  }`}
                />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div key={speakersSubTab} className="min-w-0 animate-in fade-in duration-150">
        <SpeakersCoordinatorView />
      </div>
    </div>
  );
}

function WorkspaceContent() {
  const { activeSidebarTab } = useMeeting();

  return (
    <AppShell>
      {activeSidebarTab === 'presidente' && <PresidenteHub />}
      {activeSidebarTab === 'coordenador_oradores' && <SpeakersCoordinatorHub />}
    </AppShell>
  );
}

export default function MainWorkspace() {
  return (
    <MeetingProvider>
      <WorkspaceContent />
    </MeetingProvider>
  );
}
