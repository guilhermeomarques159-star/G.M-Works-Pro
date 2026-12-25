'use client';

import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import {
  Timer,
  Mic,
  HeartHandshake,
  Menu,
  X,
  Download,
  Share,
  FolderArchive,
  FolderUp,
  Loader2,
  Check,
  Cloud,
  CloudOff,
  RefreshCw,
  LogIn,
  LogOut,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMeeting } from './MeetingProvider';
import ConfirmDialog from './ConfirmDialog';
import { usePWAInstall } from '@/hooks/use-pwa-install';
import {
  applyParsedLocalBackup,
  createAndSaveLocalBackup,
  parseLocalBackupFile,
  ParsedLocalBackup,
  pickBackupFileWithNativeApi,
} from '@/lib/local-backup';
import {
  LOGOTIPO_DATA_URI,
  LOGOTIPO_HEIGHT,
  LOGOTIPO_WIDTH,
} from '@/src/assets/logotipo-data';

function formatLastSyncLabel(timestamp: number | null, nowMs: number): string {
  if (!timestamp) return '';
  const dt = new Date(timestamp);
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  const ref = nowMs > 0 ? new Date(nowMs) : new Date();
  const sameDay =
    dt.getFullYear() === ref.getFullYear() &&
    dt.getMonth() === ref.getMonth() &&
    dt.getDate() === ref.getDate();
  if (sameDay) return `Sincronizado às ${hh}:${mm}`;
  const dd = String(dt.getDate()).padStart(2, '0');
  const mo = String(dt.getMonth() + 1).padStart(2, '0');
  return `Sincronizado em ${dd}/${mo} às ${hh}:${mm}`;
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const {
    activeSidebarTab,
    setActiveSidebarTab,
    setChairmanSubTab,
    timer,
    pastoreioVisits,
    nowMs,
    cloudUser,
    authReady,
    authLoading,
    authError,
    syncStatus,
    lastSyncedAt,
    syncError,
    connectGoogleAccount,
    disconnectGoogleAccount,
    syncNow,
  } = useMeeting();
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(true);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const [pendingRestore, setPendingRestore] =
    useState<ParsedLocalBackup | null>(null);
  const [backupFeedback, setBackupFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const [keyboardInset, setKeyboardInset] = useState(0);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const isEditableElement = (el: Element | null): el is HTMLElement => {
      if (!(el instanceof HTMLElement)) return false;
      if (el.isContentEditable) return true;
      const tag = el.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (tag === 'INPUT') {
        const type = (el as HTMLInputElement).type?.toLowerCase();
        return (
          type !== 'button' &&
          type !== 'submit' &&
          type !== 'reset' &&
          type !== 'checkbox' &&
          type !== 'radio' &&
          type !== 'file' &&
          type !== 'range'
        );
      }
      return false;
    };

    const resetRootViewportScroll = () => {
      if (window.scrollX !== 0 || window.scrollY !== 0) {
        window.scrollTo(0, 0);
      }
      if (document.documentElement.scrollTop !== 0) {
        document.documentElement.scrollTop = 0;
      }
      if (document.documentElement.scrollLeft !== 0) {
        document.documentElement.scrollLeft = 0;
      }
      if (document.body.scrollTop !== 0) {
        document.body.scrollTop = 0;
      }
      if (document.body.scrollLeft !== 0) {
        document.body.scrollLeft = 0;
      }
    };

    const timeouts: number[] = [];
    const schedule = (fn: () => void, ms: number) => {
      const id = window.setTimeout(fn, ms);
      timeouts.push(id);
    };

    const syncViewportState = () => {
      const vv = window.visualViewport;
      const activeIsEditable = isEditableElement(document.activeElement);

      if (!vv) {
        if (!activeIsEditable) {
          setKeyboardInset(0);
          resetRootViewportScroll();
        }
        return;
      }

      const heightDiff = Math.max(0, window.innerHeight - vv.height);
      if (activeIsEditable && heightDiff > 110) {
        const overlap = Math.max(
          0,
          Math.round(window.innerHeight - vv.height - vv.offsetTop)
        );
        setKeyboardInset(overlap > 40 ? overlap : Math.round(heightDiff));
      } else {
        setKeyboardInset(0);
        if (heightDiff <= 80 || !activeIsEditable) {
          resetRootViewportScroll();
        }
      }
    };

    const handleFocusOut = () => {
      schedule(() => {
        if (!isEditableElement(document.activeElement)) {
          setKeyboardInset(0);
          resetRootViewportScroll();
        }
      }, 60);
      schedule(() => {
        if (!isEditableElement(document.activeElement)) {
          setKeyboardInset(0);
          resetRootViewportScroll();
        }
      }, 240);
    };

    const handleFocusIn = (e: FocusEvent) => {
      const target = e.target as Element | null;
      if (!isEditableElement(target)) return;

      schedule(() => {
        resetRootViewportScroll();
        syncViewportState();
        if (target instanceof HTMLElement) {
          const scrollContainer =
            target.closest<HTMLElement>('.overflow-y-auto') ??
            mainScrollRef.current;
          if (scrollContainer && scrollContainer.contains(target)) {
            const targetRect = target.getBoundingClientRect();
            const vv = window.visualViewport;
            const visibleBottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
            if (targetRect.bottom > visibleBottom - 20) {
              target.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
          }
        }
      }, 260);
    };

    const handleOrientationChange = () => {
      setKeyboardInset(0);
      schedule(resetRootViewportScroll, 80);
      schedule(resetRootViewportScroll, 280);
    };

    const vv = window.visualViewport;
    vv?.addEventListener('resize', syncViewportState);
    vv?.addEventListener('scroll', syncViewportState);
    window.addEventListener('focusin', handleFocusIn);
    window.addEventListener('focusout', handleFocusOut);
    window.addEventListener('orientationchange', handleOrientationChange);
    window.addEventListener('resize', syncViewportState);

    return () => {
      for (const id of timeouts) {
        window.clearTimeout(id);
      }
      vv?.removeEventListener('resize', syncViewportState);
      vv?.removeEventListener('scroll', syncViewportState);
      window.removeEventListener('focusin', handleFocusIn);
      window.removeEventListener('focusout', handleFocusOut);
      window.removeEventListener('orientationchange', handleOrientationChange);
      window.removeEventListener('resize', syncViewportState);
    };
  }, []);

  const handleLocalBackup = async () => {
    if (backingUp || restoringBackup) return;
    setBackingUp(true);
    setBackupFeedback(null);
    try {
      const result = await createAndSaveLocalBackup();
      if (result.status === 'cancelled') {
        return;
      }
      const message =
        result.status === 'saved_in_folder'
          ? `Backup salvo em "${result.destinationFolder}/${result.zipFileName}"`
          : `Backup gerado: "${result.zipFileName}"`;
      setBackupFeedback({ kind: 'success', message });
      window.setTimeout(() => {
        setBackupFeedback((prev) =>
          prev?.message === message ? null : prev
        );
      }, 6000);
    } catch {
      setBackupFeedback({
        kind: 'error',
        message: 'Não foi possível gerar o arquivo ZIP de backup.',
      });
    } finally {
      setBackingUp(false);
    }
  };

  const processSelectedRestoreFile = async (file: File) => {
    setRestoringBackup(true);
    setBackupFeedback(null);
    try {
      const parsed = await parseLocalBackupFile(file);
      setPendingRestore(parsed);
    } catch (err) {
      setBackupFeedback({
        kind: 'error',
        message:
          err instanceof Error && err.message
            ? err.message
            : 'Arquivo de backup inválido ou corrompido.',
      });
    } finally {
      setRestoringBackup(false);
    }
  };

  const handleTriggerRestoreBackup = async () => {
    if (backingUp || restoringBackup) return;
    setBackupFeedback(null);
    const nativePick = await pickBackupFileWithNativeApi();
    if (nativePick.status === 'cancelled') {
      return;
    }
    if (nativePick.status === 'picked') {
      await processSelectedRestoreFile(nativePick.file);
      return;
    }
    restoreInputRef.current?.click();
  };

  const handleRestoreFileInputChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processSelectedRestoreFile(file);
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore || restoringBackup) return;
    const toApply = pendingRestore;
    setPendingRestore(null);
    setRestoringBackup(true);
    setBackupFeedback(null);
    try {
      await applyParsedLocalBackup(toApply);
      setBackupFeedback({
        kind: 'success',
        message: 'Backup restaurado! Atualizando aplicativo...',
      });
      window.setTimeout(() => {
        window.location.reload();
      }, 500);
    } catch {
      setRestoringBackup(false);
      setBackupFeedback({
        kind: 'error',
        message: 'Não foi possível restaurar o backup selecionado.',
      });
    }
  };

  const todayDate = nowMs > 0 ? new Date(nowMs) : new Date();
  const todayISO = `${todayDate.getFullYear()}-${String(todayDate.getMonth() + 1).padStart(2, '0')}-${String(todayDate.getDate()).padStart(2, '0')}`;
  const hasPendingPastoreioToday = pastoreioVisits.some(
    (v) => v.status === 'scheduled' && v.scheduledDateISO === todayISO
  );

  const openPresidente = () => {
    setActiveSidebarTab('presidente');
    setMenuOpen(false);
  };

  const openPresidenteTimer = () => {
    setActiveSidebarTab('presidente');
    setChairmanSubTab('cronometro');
    setMenuOpen(false);
  };

  const openSpeakersCoordinator = () => {
    setActiveSidebarTab('coordenador_oradores');
    setMenuOpen(false);
  };

  const openPastoreio = () => {
    setActiveSidebarTab('pastoreio');
    setMenuOpen(false);
  };

  const pageTitle =
    activeSidebarTab === 'coordenador_oradores'
      ? 'Coordenador de Oradores'
      : activeSidebarTab === 'pastoreio'
        ? 'Pastoreio'
        : 'Presidente';

  return (
    <div className="fixed inset-0 w-full max-w-full overflow-hidden bg-[#F4F4F6] dark:bg-[#111015] text-[#18171C] dark:text-[#F4F4F6] flex flex-col">

      {/* Collapsible Slide-Over Sidebar Drawer styled with the #18171C + #2756CA + #765528 + #244437 palette and full-width Logotipo */}
      <AnimatePresence initial={false}>
        {menuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 bg-black/50 dark:bg-black/75 backdrop-blur-sm flex"
          >
            <motion.aside
              initial={{ x: -304 }}
              animate={{ x: 0 }}
              exit={{ x: -304 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="w-[292px] max-w-[84vw] h-full pt-safe-header pb-safe pl-safe overflow-y-auto bg-white dark:bg-[#18171C] text-[#18171C] dark:text-[#F4F4F6] border-r border-[#18171C]/10 dark:border-white/[0.1] flex flex-col shadow-2xl"
            >
              {/* Brand header: transparent background with enlarged centered GM icon + Works Pro filling the header area */}
              <div className="relative h-[116px] [@media(orientation:landscape)_and_(max-height:520px)]:h-[74px] px-3 pt-3 [@media(orientation:landscape)_and_(max-height:520px)]:pt-2 pb-2 flex items-center justify-center overflow-hidden shrink-0">
                <div className="w-full flex items-center justify-center gap-2.5 min-w-0 structural-media-lock">
                  <Image
                    src={LOGOTIPO_DATA_URI}
                    alt="Works Pro Logotipo"
                    width={LOGOTIPO_WIDTH}
                    height={LOGOTIPO_HEIGHT}
                    unoptimized
                    priority
                    decoding="sync"
                    draggable={false}
                    className="h-11 min-[380px]:h-[52px] [@media(orientation:landscape)_and_(max-height:520px)]:h-9 w-auto shrink-0 object-contain structural-media-lock"
                  />
                  <span className="font-display text-[28px] min-[380px]:text-[34px] [@media(orientation:landscape)_and_(max-height:520px)]:text-[24px] font-bold tracking-tight leading-none whitespace-nowrap">
                    <span className="text-black dark:text-white">Works</span>{' '}
                    <span className="text-[#0E588C] dark:text-[#2B7EC1]">Pro</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  aria-label="Fechar menu"
                  className="absolute top-1.5 right-1.5 z-10 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#18171C]/70 dark:text-[#F4F4F6]/80 hover:text-[#18171C] dark:hover:text-[#F4F4F6] hover:bg-[#18171C]/[0.06] dark:hover:bg-white/[0.1] transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Palette accent bar: Cobalt -> Bronze -> Forest */}
              <div className="h-[2px] w-full bg-gradient-to-r from-[#2756CA] via-[#765528] to-[#244437] shrink-0" />

              <nav className="flex-1 [@media(orientation:landscape)_and_(max-height:520px)]:flex-none px-3 py-4 [@media(orientation:landscape)_and_(max-height:520px)]:py-2 overflow-y-auto space-y-1.5">
                <button
                  type="button"
                  onClick={openPresidente}
                  className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors ${
                    activeSidebarTab === 'presidente'
                      ? 'bg-[#2756CA] text-white shadow-sm'
                      : 'text-[#18171C]/80 dark:text-[#F4F4F6]/75 hover:text-[#18171C] dark:hover:text-[#F4F4F6] hover:bg-[#18171C]/[0.06] dark:hover:bg-white/[0.07]'
                  }`}
                >
                  <Timer
                    className={`w-5 h-5 shrink-0 ${
                      activeSidebarTab === 'presidente'
                        ? 'text-white'
                        : 'text-[#2756CA] dark:text-[#7AA2FF]'
                    }`}
                  />
                  <span>Presidente</span>
                </button>

                <button
                  type="button"
                  onClick={openSpeakersCoordinator}
                  className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors ${
                    activeSidebarTab === 'coordenador_oradores'
                      ? 'bg-[#2756CA] text-white shadow-sm'
                      : 'text-[#18171C]/80 dark:text-[#F4F4F6]/75 hover:text-[#18171C] dark:hover:text-[#F4F4F6] hover:bg-[#18171C]/[0.06] dark:hover:bg-white/[0.07]'
                  }`}
                >
                  <Mic
                    className={`w-5 h-5 shrink-0 ${
                      activeSidebarTab === 'coordenador_oradores'
                        ? 'text-white'
                        : 'text-[#2756CA] dark:text-[#7AA2FF]'
                    }`}
                  />
                  <span className="text-left leading-snug">
                    Coordenador de Oradores
                  </span>
                </button>

                <button
                  type="button"
                  onClick={openPastoreio}
                  className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors ${
                    activeSidebarTab === 'pastoreio'
                      ? 'bg-[#2756CA] text-white shadow-sm'
                      : 'text-[#18171C]/80 dark:text-[#F4F4F6]/75 hover:text-[#18171C] dark:hover:text-[#F4F4F6] hover:bg-[#18171C]/[0.06] dark:hover:bg-white/[0.07]'
                  }`}
                >
                  <HeartHandshake
                    className={`w-5 h-5 shrink-0 ${
                      activeSidebarTab === 'pastoreio'
                        ? 'text-white'
                        : 'text-[#2756CA] dark:text-[#7AA2FF]'
                    }`}
                  />
                  <span className="text-left leading-snug">Pastoreio</span>
                  {hasPendingPastoreioToday && (
                    <span
                      className="ml-auto w-2 h-2 rounded-full bg-rose-500 shrink-0"
                      aria-label="Visitas pendentes para hoje"
                    />
                  )}
                </button>
              </nav>

              <div className="p-4 [@media(orientation:landscape)_and_(max-height:520px)]:p-2.5 border-t border-[#18171C]/10 dark:border-white/[0.08] space-y-2.5 [@media(orientation:landscape)_and_(max-height:520px)]:space-y-1.5 shrink-0 bg-[#F4F4F6]/80 dark:bg-[#141318]">
                {timer.phase !== 'idle' && timer.selectedMeeting && (
                  <button
                    type="button"
                    onClick={openPresidenteTimer}
                    className="w-full min-h-[48px] px-3.5 py-2 rounded-xl bg-[#244437] hover:bg-[#2B5343] text-[#F4F4F6] text-xs font-semibold flex items-center justify-between transition-colors"
                  >
                    <span>Reunião em andamento</span>
                    <span className="font-display">Abrir</span>
                  </button>
                )}

                {!isInstalled && (isInstallable || isIOS) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (isInstallable) {
                        void install();
                      } else {
                        setShowIOSGuide(true);
                      }
                    }}
                    className="w-full min-h-[48px] px-3.5 py-2 rounded-xl bg-[#2756CA]/10 dark:bg-[#2756CA]/20 hover:bg-[#2756CA]/15 dark:hover:bg-[#2756CA]/30 border border-[#2756CA]/30 dark:border-[#2756CA]/40 text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold flex items-center justify-between gap-2 transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <Download className="w-4 h-4 text-[#0E588C] dark:text-[#89A8FF]" />
                      <span>Instalar Web App</span>
                    </span>
                    <span className="text-[#0E588C] dark:text-[#89A8FF]">G.M</span>
                  </button>
                )}

                {/* Mostrador de Sincronização entre dispositivos */}
                <div
                  role="region"
                  aria-label="Sincronização entre dispositivos"
                  className={`rounded-xl border p-3 space-y-2.5 transition-colors ${
                    cloudUser
                      ? syncStatus === 'error'
                        ? 'bg-rose-500/[0.06] dark:bg-rose-500/[0.1] border-rose-500/25 dark:border-rose-500/35'
                        : syncStatus === 'syncing'
                          ? 'bg-[#2756CA]/[0.06] dark:bg-[#2756CA]/[0.14] border-[#2756CA]/25 dark:border-[#7AA2FF]/30'
                          : 'bg-[#244437]/[0.07] dark:bg-[#244437]/25 border-[#244437]/20 dark:border-[#5EC498]/25'
                      : 'bg-white dark:bg-[#1F1E25] border-[#18171C]/12 dark:border-white/[0.1]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      {!cloudUser ? (
                        <CloudOff className="w-4 h-4 text-[#18171C]/55 dark:text-[#F4F4F6]/55 shrink-0" />
                      ) : syncStatus === 'syncing' ? (
                        <RefreshCw className="w-4 h-4 text-[#2756CA] dark:text-[#7AA2FF] animate-spin shrink-0" />
                      ) : syncStatus === 'error' ? (
                        <CloudOff className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                      ) : (
                        <Cloud className="w-4 h-4 text-[#244437] dark:text-[#5EC498] shrink-0" />
                      )}
                      <span className="text-xs font-bold text-[#18171C] dark:text-[#F4F4F6] truncate">
                        Sincronização
                      </span>
                    </div>
                    <span
                      className={`text-[11px] font-semibold shrink-0 whitespace-nowrap ${
                        !cloudUser
                          ? 'text-[#18171C]/55 dark:text-[#F4F4F6]/55'
                          : syncStatus === 'syncing'
                            ? 'text-[#2756CA] dark:text-[#7AA2FF]'
                            : syncStatus === 'error'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-[#244437] dark:text-[#5EC498]'
                      }`}
                    >
                      {!cloudUser
                        ? 'Desconectado'
                        : syncStatus === 'syncing'
                          ? 'Sincronizando...'
                          : syncStatus === 'error'
                            ? 'Erro'
                            : 'Ativa'}
                    </span>
                  </div>

                  {!cloudUser ? (
                    <>
                      <p className="text-[11px] leading-snug text-[#18171C]/65 dark:text-[#F4F4F6]/65">
                        Entre com a mesma conta Google em outros dispositivos para manter tudo sincronizado.
                      </p>
                      <button
                        type="button"
                        onClick={() => void connectGoogleAccount()}
                        disabled={authLoading || !authReady}
                        className="w-full min-h-[44px] px-3 rounded-lg bg-[#2756CA] hover:bg-[#1E46AD] disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                      >
                        {authLoading ? (
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        ) : (
                          <LogIn className="w-4 h-4 shrink-0" />
                        )}
                        <span>
                          {authLoading
                            ? 'Conectando...'
                            : 'Entrar com Google'}
                        </span>
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {cloudUser.photoURL &&
                          failedAvatarUrl !== cloudUser.photoURL ? (
                            <Image
                              src={cloudUser.photoURL}
                              alt={cloudUser.displayName}
                              width={30}
                              height={30}
                              unoptimized
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedAvatarUrl(cloudUser.photoURL)
                              }
                              className="w-[30px] h-[30px] rounded-full object-cover shrink-0 border border-[#18171C]/10 dark:border-white/15"
                            />
                          ) : (
                            <span
                              aria-hidden="true"
                              className="w-[30px] h-[30px] rounded-full bg-[#2756CA] text-white text-xs font-bold flex items-center justify-center shrink-0"
                            >
                              {(
                                cloudUser.displayName ||
                                cloudUser.email ||
                                'G'
                              )
                                .charAt(0)
                                .toUpperCase()}
                            </span>
                          )}
                          <p className="text-xs font-semibold text-[#18171C] dark:text-[#F4F4F6] truncate min-w-0 flex-1">
                            {cloudUser.displayName}
                          </p>
                        </div>
                        {cloudUser.email && (
                          <p className="text-[11px] text-[#18171C]/60 dark:text-[#F4F4F6]/60 truncate">
                            {cloudUser.email}
                          </p>
                        )}
                      </div>

                      {lastSyncedAt && syncStatus !== 'syncing' && (
                        <p className="text-[11px] text-[#18171C]/60 dark:text-[#F4F4F6]/60 tabular-nums">
                          {formatLastSyncLabel(lastSyncedAt, nowMs)}
                        </p>
                      )}

                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => void syncNow()}
                          disabled={authLoading}
                          className="min-h-[44px] px-2.5 rounded-lg bg-white dark:bg-[#1F1E25] hover:bg-[#2756CA]/10 dark:hover:bg-[#2756CA]/20 disabled:opacity-60 border border-[#18171C]/12 dark:border-white/[0.1] text-[#18171C] dark:text-[#F4F4F6] text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 text-[#2756CA] dark:text-[#7AA2FF] shrink-0 ${
                              syncStatus === 'syncing' ? 'animate-spin' : ''
                            }`}
                          />
                          <span className="truncate">Sincronizar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void disconnectGoogleAccount()}
                          disabled={authLoading}
                          className="min-h-[44px] px-2.5 rounded-lg bg-white dark:bg-[#1F1E25] hover:bg-rose-500/10 dark:hover:bg-rose-500/20 disabled:opacity-60 border border-[#18171C]/12 dark:border-white/[0.1] text-[#18171C]/80 dark:text-[#F4F4F6]/80 hover:text-rose-700 dark:hover:text-rose-300 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <LogOut className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">Sair</span>
                        </button>
                      </div>
                    </>
                  )}

                  {(authError || syncError) && (
                    <p
                      role="alert"
                      className="text-[11px] leading-snug font-medium text-rose-600 dark:text-rose-400 break-words"
                    >
                      {authError || syncError}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleLocalBackup}
                  disabled={backingUp || restoringBackup}
                  className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#1F1E25] hover:bg-[#2756CA]/10 dark:hover:bg-[#2756CA]/20 disabled:opacity-60 border border-[#18171C]/12 dark:border-white/[0.1] text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold flex items-center justify-between gap-2 transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {backingUp ? (
                      <Loader2 className="w-4 h-4 text-[#2756CA] dark:text-[#7AA2FF] animate-spin shrink-0" />
                    ) : (
                      <FolderArchive className="w-4 h-4 text-[#2756CA] dark:text-[#7AA2FF] shrink-0" />
                    )}
                    <span className="truncate">
                      {backingUp ? 'Gerando backup...' : 'Fazer Backup Local'}
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleTriggerRestoreBackup}
                  disabled={backingUp || restoringBackup}
                  className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#1F1E25] hover:bg-[#244437]/10 dark:hover:bg-[#244437]/25 disabled:opacity-60 border border-[#18171C]/12 dark:border-white/[0.1] text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold flex items-center justify-between gap-2 transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {restoringBackup ? (
                      <Loader2 className="w-4 h-4 text-[#244437] dark:text-[#5EC498] animate-spin shrink-0" />
                    ) : (
                      <FolderUp className="w-4 h-4 text-[#244437] dark:text-[#5EC498] shrink-0" />
                    )}
                    <span className="truncate">
                      {restoringBackup
                        ? 'Restaurando backup...'
                        : 'Restaurar Backup Local'}
                    </span>
                  </span>
                </button>

                <input
                  ref={restoreInputRef}
                  type="file"
                  accept=".zip,.json,application/zip,application/x-zip-compressed,application/json"
                  onChange={handleRestoreFileInputChange}
                  className="hidden"
                  aria-hidden="true"
                />

                {backupFeedback && (
                  <p
                    role="status"
                    className={`px-2.5 py-2 rounded-lg text-[11px] leading-snug font-medium flex items-start gap-1.5 break-words ${
                      backupFeedback.kind === 'success'
                        ? 'bg-[#244437]/12 dark:bg-[#244437]/30 text-[#244437] dark:text-[#5EC498]'
                        : 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {backupFeedback.kind === 'success' && (
                      <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    )}
                    <span className="min-w-0 break-words">
                      {backupFeedback.message}
                    </span>
                  </p>
                )}

                <div className="flex flex-col items-center justify-center text-center text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65 pt-1 leading-snug">
                  <span>Desenvolvido por</span>
                  <span className="font-semibold text-[#18171C] dark:text-[#F4F4F6]">
                    Guilherme Marques
                  </span>
                </div>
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

      {/* iOS Safari Add-to-Home-Screen guide modal */}
      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-[90vw] max-w-[90vw] sm:max-w-[500px] max-h-[88dvh] overflow-y-auto rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/10 p-5 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <Image
                src="/app-icon.webp"
                alt="G.M Works Pro"
                width={48}
                height={48}
                unoptimized
                decoding="sync"
                draggable={false}
                className="w-12 h-12 rounded-xl object-cover shrink-0 structural-media-lock"
              />
              <div>
                <h3 className="font-display text-base font-bold text-[#18171C] dark:text-[#F4F4F6]">
                  Instalar G.M Works Pro
                </h3>
                <p className="text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65">
                  Aplicativo Web na Tela de Início
                </p>
              </div>
            </div>
            <ol className="text-xs sm:text-sm text-[#18171C]/85 dark:text-[#F4F4F6]/85 space-y-2 list-decimal pl-4 leading-relaxed">
              <li>
                Toque no botão{' '}
                <span className="inline-flex items-center gap-1 font-semibold text-[#2756CA] dark:text-[#89A8FF]">
                  <Share className="w-3.5 h-3.5" /> Compartilhar
                </span>{' '}
                na barra do Safari.
              </li>
              <li>
                Role e selecione{' '}
                <strong className="font-semibold">
                  Adicionar à Tela de Início
                </strong>
                .
              </li>
              <li>
                Confirme o nome <strong className="font-semibold">G.M Works Pro</strong>.
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[48px] rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-sm font-semibold transition-colors"
            >
              Entendi
            </button>
          </div>
        </div>
      )}

      {/* Independent Scrollable Main Content Area (header scrolls with page; only bottom timer bar stays fixed) */}
      <main
        ref={mainScrollRef}
        style={
          keyboardInset > 0
            ? { paddingBottom: `${keyboardInset + 20}px` }
            : undefined
        }
        className="flex-1 min-h-0 w-full overflow-y-auto overflow-x-hidden overscroll-contain pb-safe"
      >
        <header className="w-full pt-safe-header px-safe bg-white/95 dark:bg-[#18171C]/95 border-b border-[#18171C]/10 dark:border-white/[0.08]">
          <div className="mx-auto w-full md:max-w-[840px] landscape:max-w-none h-[56px] sm:h-[60px] px-3 min-[390px]:px-4 sm:px-5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Abrir menu lateral"
              className={`fixed top-[calc(env(safe-area-inset-top,0px)+6px)] sm:top-[calc(env(safe-area-inset-top,0px)+8px)] left-[calc(env(safe-area-inset-left,0px)+12px)] min-[390px]:left-[calc(env(safe-area-inset-left,0px)+16px)] sm:left-[calc(env(safe-area-inset-left,0px)+20px)] z-40 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/95 dark:bg-[#23222B]/95 backdrop-blur-md text-[#18171C] dark:text-[#F4F4F6] border border-[#18171C]/18 dark:border-white/22 shadow-[0_6px_18px_rgba(24,23,28,0.20),0_2px_6px_rgba(24,23,28,0.12),inset_0_1px_0_rgba(255,255,255,0.92)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.6),0_2px_6px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.16)] ring-1 ring-[#2756CA]/10 dark:ring-[#7AA2FF]/15 hover:bg-white dark:hover:bg-[#2D2B38] active:translate-y-[1px] active:scale-[0.97] transition ${
                menuOpen ? 'opacity-0 pointer-events-none' : 'opacity-100'
              }`}
            >
              <Menu className="w-6 h-6" />
            </button>

            <div className="w-[44px] h-[44px] shrink-0" aria-hidden="true" />

            <div className="min-w-0 flex items-center justify-center flex-1">
              <span className="font-display text-base sm:text-lg font-bold tracking-tight text-[#18171C] dark:text-[#F4F4F6] truncate">
                {pageTitle}
              </span>
            </div>

            <div className="w-[44px] shrink-0" aria-hidden="true" />
          </div>
        </header>

        <div className="w-full px-safe">
          <div className="mx-auto w-full md:max-w-[840px] landscape:max-w-none px-3 min-[390px]:px-4 sm:px-5 pt-4 sm:pt-6 pb-4 sm:pb-5">
            {children}
          </div>
        </div>
      </main>

      <ConfirmDialog
        open={Boolean(pendingRestore)}
        title="Restaurar backup local"
        description={
          pendingRestore
            ? `Deseja restaurar o backup "${pendingRestore.backupFolderLabel}"${
                pendingRestore.createdAtLabel
                  ? ` (${pendingRestore.createdAtLabel})`
                  : ''
              }${
                pendingRestore.letters.length > 0
                  ? ` com ${pendingRestore.letters.length} carta(s) em PDF`
                  : ''
              }? Os dados atuais salvos neste dispositivo serão substituídos.`
            : ''
        }
        confirmLabel="Restaurar"
        onConfirm={() => void handleConfirmRestore()}
        onCancel={() => setPendingRestore(null)}
      />
    </div>
  );
}
