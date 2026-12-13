'use client';

import React from 'react';
import { Timer, Settings } from 'lucide-react';
import { MeetingProvider, useMeeting } from './MeetingProvider';
import AppShell from './AppShell';
import ChairmanTimerView from './ChairmanTimerView';
import SettingsView from './SettingsView';
import { ChairmanSubTab } from '@/lib/types';

const CHAIRMAN_SUBTABS: {
  id: ChairmanSubTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'cronometro', label: 'Cronômetro', icon: Timer },
  { id: 'configuracoes', label: 'Configurações', icon: Settings },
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

  const visibleSubTabs =
    chairmanSubTab === 'configuracoes'
      ? CHAIRMAN_SUBTABS.filter((tab) => tab.id === 'cronometro')
      : CHAIRMAN_SUBTABS;

  return (
    <div className="space-y-5 sm:space-y-6 min-w-0">
      {/* Navegação interna exclusiva da aba Presidente */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 min-w-0">
        <div className="min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-[#18171C] dark:text-[#F4F4F6] break-words">
            {pageHeading}
          </h1>
        </div>

        <div className="w-full sm:w-auto max-w-full flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none">
          {visibleSubTabs.map((tab) => {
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
                className={`flex-1 sm:flex-initial min-w-0 max-w-full min-h-[44px] px-3 sm:px-4 py-2 rounded-xl text-sm sm:text-base font-medium inline-flex items-center justify-center gap-2 transition-colors text-center ${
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

function WorkspaceContent() {
  const { activeSidebarTab } = useMeeting();

  return (
    <AppShell>
      {activeSidebarTab === 'presidente' && <PresidenteHub />}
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
