'use client';

import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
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
    setShowMeetingSelector,
  } = useMeeting();

  return (
    <div className="space-y-6">
      {/* Navegação interna exclusiva da aba Presidente */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-white whitespace-nowrap">
            Painel do Presidente
          </h2>
        </div>

        <div className="flex flex-wrap items-center justify-start gap-1.5 p-1.5 rounded-2xl bg-white dark:bg-[#17171A] border border-zinc-200 dark:border-white/[0.08] shadow-xs dark:shadow-none ml-auto max-w-full">
          {CHAIRMAN_SUBTABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = chairmanSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (
                    tab.id === 'cronometro' &&
                    chairmanSubTab === 'cronometro'
                  ) {
                    setShowMeetingSelector(true);
                  }
                  setChairmanSubTab(tab.id);
                }}
                className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-zinc-900 text-white dark:bg-[#26262C] dark:text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.04]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive
                      ? 'text-emerald-400'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={chairmanSubTab}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        >
          {chairmanSubTab === 'cronometro' && <ChairmanTimerView />}
          {chairmanSubTab === 'configuracoes' && <SettingsView />}
        </motion.div>
      </AnimatePresence>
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
