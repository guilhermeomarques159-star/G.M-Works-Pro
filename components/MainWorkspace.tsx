'use client';

import React from 'react';
import {
  Timer,
  Settings,
  Radio,
  Users,
  CalendarDays,
  Table2,
} from 'lucide-react';
import { MeetingProvider, useMeeting } from './MeetingProvider';
import FirebaseErrorBoundary from './FirebaseErrorBoundary';
import AppShell from './AppShell';
import AppSplashScreen from './AppSplashScreen';
import ChairmanTimerView from './ChairmanTimerView';
import SettingsView from './SettingsView';
import SpeakersCoordinatorView from './SpeakersCoordinatorView';
import PastoreioView from './PastoreioView';
import {
  ChairmanSubTab,
  PastoreioSubTab,
  SpeakersCoordinatorSubTab,
} from '@/lib/types';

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
  { id: 'planilha', label: 'Planilha de Oradores', icon: Table2 },
  { id: 'agenda', label: 'Áudio e Vídeo', icon: Radio },
  { id: 'audio_video', label: 'Configurações', icon: Settings },
];

const PASTOREIO_SUBTABS: {
  id: PastoreioSubTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'pessoas', label: 'Pessoas e Famílias', icon: Users },
  { id: 'agenda', label: 'Agenda de Visitas', icon: CalendarDays },
];

function PresidenteHub() {
  const { chairmanSubTab, setChairmanSubTab } = useMeeting();

  return (
    <div className="space-y-5 sm:space-y-6 min-w-0">
      <div className="flex flex-col md:landscape:flex-row md:landscape:items-center md:landscape:justify-between lg:flex-row lg:items-center lg:justify-between gap-3 sm:gap-4 min-w-0">
        <div className="min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-[#18171C] dark:text-[#F4F4F6] break-words">
            Painel do Presidente
          </h1>
        </div>

        <div className="w-full md:landscape:w-auto lg:w-auto grid grid-cols-2 md:landscape:inline-flex lg:inline-flex items-center gap-1.5 p-1.5 rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none shrink-0">
          {CHAIRMAN_SUBTABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = chairmanSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setChairmanSubTab(tab.id)}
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
      <div className="flex flex-col min-[860px]:landscape:flex-row min-[860px]:landscape:items-center min-[860px]:landscape:justify-between lg:flex-row lg:items-center lg:justify-between gap-3 sm:gap-4 min-w-0">
        <div className="min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-[#18171C] dark:text-[#F4F4F6] break-words">
            Coordenador de Oradores
          </h1>
        </div>

        <div className="w-full min-[860px]:landscape:w-auto lg:w-auto grid grid-cols-1 sm:grid-cols-3 min-[860px]:landscape:inline-flex lg:inline-flex items-center gap-1.5 p-1.5 rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none shrink-0">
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

function PastoreioHub() {
  const { pastoreioSubTab, setPastoreioSubTab, pastoreioVisits, nowMs } =
    useMeeting();

  const todayDate = nowMs > 0 ? new Date(nowMs) : new Date();
  const todayISO = `${todayDate.getFullYear()}-${String(todayDate.getMonth() + 1).padStart(2, '0')}-${String(todayDate.getDate()).padStart(2, '0')}`;
  const hasPendingToday = pastoreioVisits.some(
    (v) => v.status === 'scheduled' && v.scheduledDateISO === todayISO
  );

  return (
    <div className="space-y-5 sm:space-y-6 min-w-0">
      <div className="flex flex-col md:landscape:flex-row md:landscape:items-center md:landscape:justify-between lg:flex-row lg:items-center lg:justify-between gap-3 sm:gap-4 min-w-0">
        <div className="min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-[#18171C] dark:text-[#F4F4F6] break-words">
            Pastoreio
          </h1>
        </div>

        <div className="w-full md:landscape:w-auto lg:w-auto grid grid-cols-1 sm:grid-cols-2 md:landscape:inline-flex lg:inline-flex items-center gap-1.5 p-1.5 rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none shrink-0">
          {PASTOREIO_SUBTABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = pastoreioSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPastoreioSubTab(tab.id)}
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
                {tab.id === 'agenda' && hasPendingToday && (
                  <span
                    className="w-2 h-2 rounded-full bg-rose-500 shrink-0"
                    aria-label="Visitas pendentes para hoje"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div key={pastoreioSubTab} className="min-w-0 animate-in fade-in duration-150">
        <PastoreioView />
      </div>
    </div>
  );
}

function WorkspaceContent() {
  const { activeSidebarTab, hydrated } = useMeeting();

  if (!hydrated) {
    return <AppSplashScreen />;
  }

  return (
    <AppShell>
      {activeSidebarTab === 'presidente' && <PresidenteHub />}
      {activeSidebarTab === 'coordenador_oradores' && <SpeakersCoordinatorHub />}
      {activeSidebarTab === 'pastoreio' && <PastoreioHub />}
    </AppShell>
  );
}

export default function MainWorkspace() {
  return (
    <FirebaseErrorBoundary>
      <MeetingProvider>
        <WorkspaceContent />
      </MeetingProvider>
    </FirebaseErrorBoundary>
  );
}
