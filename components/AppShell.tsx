'use client';

import React, { useState } from 'react';
import { Timer, Menu, X, Lock } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMeeting } from './MeetingProvider';
import { SidebarTab } from '@/lib/types';

const SIDEBAR_TABS: {
  id: SidebarTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'presidente',
    label: 'Presidente',
    icon: Timer,
  },
];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const {
    activeSidebarTab,
    setActiveSidebarTab,
    setChairmanSubTab,
    setShowMeetingSelector,
    timer,
    wakeLockActive,
  } = useMeeting();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleSidebarClick = (tab: SidebarTab) => {
    setActiveSidebarTab(tab);
    if (tab === 'presidente') {
      setChairmanSubTab('cronometro');
      setShowMeetingSelector(true);
    }
    setMenuOpen(false);
  };

  const currentTabTitle =
    SIDEBAR_TABS.find((item) => item.id === activeSidebarTab)?.label ??
    'Presidente';

  return (
    <div className="min-h-screen bg-[#F4F4F6] dark:bg-[#121212] text-zinc-900 dark:text-[#F3F4F6] flex flex-col">
      {/* Unified Top Bar for all devices */}
      <header className="sticky top-0 z-30 h-13 px-3 sm:px-6 bg-white/95 dark:bg-[#171719]/95 backdrop-blur-md border-b border-zinc-200 dark:border-white/[0.08] flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Abrir aba lateral"
          className="min-h-[44px] min-w-[44px] -ml-1 flex items-center justify-center rounded-xl text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] active:scale-[0.97] transition"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="min-w-0 text-center flex-1">
          <span className="font-display text-sm font-semibold text-zinc-900 dark:text-white truncate block">
            G.M Works Pro · {currentTabTitle}
          </span>
        </div>

        <div className="w-[44px]" aria-hidden="true" />
      </header>

      {/* Unified Slide-Over Sidebar Drawer for all devices */}
      <AnimatePresence>
        {menuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 bg-black/40 dark:bg-black/70 backdrop-blur-sm flex"
          >
            <motion.aside
              initial={{ x: -288 }}
              animate={{ x: 0 }}
              exit={{ x: -288 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="w-72 max-w-[82vw] h-full bg-white dark:bg-[#171719] border-r border-zinc-200 dark:border-white/[0.08] flex flex-col shadow-xl dark:shadow-none"
            >
              <div className="h-14 px-4 flex items-center justify-between border-b border-zinc-200 dark:border-white/[0.08]">
                <span className="font-display text-base font-bold text-zinc-900 dark:text-white whitespace-nowrap">
                  G.M Works Pro
                </span>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  aria-label="Fechar menu"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
                {SIDEBAR_TABS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeSidebarTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSidebarClick(item.id)}
                      className={`w-full min-h-[46px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors ${
                        isActive
                          ? 'bg-zinc-100 dark:bg-[#242428] text-zinc-900 dark:text-white'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]'
                      }`}
                    >
                      <Icon
                        className={`w-4.5 h-4.5 ${
                          isActive
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>

              <div className="p-4 border-t border-zinc-200 dark:border-white/[0.08] space-y-2.5">
                <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                  <span>Tela ativa</span>
                  <span
                    className={`inline-flex items-center gap-1.5 font-medium ${
                      wakeLockActive
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-zinc-500'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    {wakeLockActive ? 'Protegida' : 'Padrão'}
                  </span>
                </div>
                {timer.phase !== 'idle' && timer.selectedMeeting && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSidebarTab('presidente');
                      setChairmanSubTab('cronometro');
                      setShowMeetingSelector(false);
                      setMenuOpen(false);
                    }}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-medium flex items-center justify-between hover:bg-emerald-500/20 transition-colors"
                  >
                    <span>Reunião em andamento</span>
                    <span>Abrir</span>
                  </button>
                )}
              </div>
            </motion.aside>
            <div
              className="flex-1"
              onClick={() => setMenuOpen(false)}
              aria-hidden="true"
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Area (extra bottom padding for fixed bottom bar) */}
      <main className="flex-1 pb-28 min-w-0">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
          {children}
        </div>
      </main>
    </div>
  );
}
