'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActiveTimerState,
  ChairmanSubTab,
  CompletedMeetingReport,
  ExtractedMeetingBlock,
  MeetingData,
  MeetingPart,
  MeetingType,
  SavedExtraction,
  SettingsSubSection,
  SidebarTab,
  TimerSettings,
  WeekSyncNotice,
} from '@/lib/types';
import {
  doWeekRangesOverlap,
  getWeekBoundsMondayToSunday,
  isDateWithinWeek,
  WeekBounds,
} from '@/lib/week-utils';
import {
  createBlankMeetingParts,
  createDefaultMidweekParts,
  createDefaultWeekendParts,
  createPart,
  DEFAULT_SETTINGS,
} from '@/lib/meeting-templates';

const STORAGE_KEY = 'gm_works_pro_state_v2';

interface PersistedState {
  meetings: MeetingData;
  settings: TimerSettings;
  timer: ActiveTimerState;
  reports: CompletedMeetingReport[];
  savedExtractions: SavedExtraction[];
  lastAutoAppliedWeekMondayISO: string | null;
  lastCheckedWeekMondayISO: string | null;
  weekSyncNotice: WeekSyncNotice | null;
}

interface MeetingContextValue {
  activeSidebarTab: SidebarTab;
  setActiveSidebarTab: (tab: SidebarTab) => void;
  chairmanSubTab: ChairmanSubTab;
  setChairmanSubTab: (tab: ChairmanSubTab) => void;
  settingsSubSection: SettingsSubSection;
  setSettingsSubSection: (section: SettingsSubSection) => void;
  showMeetingSelector: boolean;
  setShowMeetingSelector: (show: boolean) => void;
  meetings: MeetingData;
  settings: TimerSettings;
  timer: ActiveTimerState;
  reports: CompletedMeetingReport[];
  visibleParts: MeetingPart[];
  currentPart: MeetingPart | null;
  nextPartToStartLabel: string;
  wakeLockActive: boolean;
  wakeLockSupported: boolean;
  selectMeeting: (type: MeetingType) => void;
  startWholeMeeting: () => void;
  startTargetPart: () => void;
  pauseCurrentPart: () => void;
  resumeCurrentPart: () => void;
  nextPartAndStart: () => void;
  endWholeMeeting: () => CompletedMeetingReport | null;
  resetMeetingTimers: (type: MeetingType) => void;
  resetPartTimer: (partId: string) => void;
  adjustPartMinutes: (partId: string, deltaMinutes: number) => void;
  selectPartById: (partId: string) => void;
  togglePartPlayPause: (partId: string) => void;
  updatePart: (
    type: MeetingType,
    partId: string,
    patch: Partial<MeetingPart>
  ) => void;
  addPart: (
    type: MeetingType,
    part: Omit<
      MeetingPart,
      'id' | 'actualSeconds' | 'completed' | 'originalDurationSeconds'
    >
  ) => void;
  removePart: (type: MeetingType, partId: string) => void;
  movePart: (type: MeetingType, partId: string, direction: 'up' | 'down') => void;
  applyImportedMeeting: (
    type: MeetingType,
    dateLabel: string,
    parts: Omit<
      MeetingPart,
      'id' | 'actualSeconds' | 'completed' | 'originalDurationSeconds'
    >[]
  ) => void;
  applyImportedMeetingsBatch: (blocks: ExtractedMeetingBlock[]) => void;
  resetToBlankMeeting: (type: MeetingType) => void;
  resetToDefaultTemplate: (type: MeetingType) => void;
  updateSettings: (patch: Partial<TimerSettings>) => void;
  clearMeetingForNextWeek: (type: MeetingType) => void;
  deleteReport: (reportId: string) => void;
  savedExtractions: SavedExtraction[];
  saveExtraction: (name: string, meetings: ExtractedMeetingBlock[]) => string;
  deleteSavedExtraction: (extractionId: string) => void;
  weekSyncNotice: WeekSyncNotice | null;
  dismissWeekSyncNotice: () => void;
  nowMs: number;
}

const MeetingContext = createContext<MeetingContextValue | null>(null);

function getInitialState(): PersistedState {
  return {
    meetings: {
      midweek: {
        dateLabel: 'Semana Atual',
        parts: createDefaultMidweekParts(),
      },
      weekend: {
        dateLabel: 'Fim de Semana Atual',
        parts: createDefaultWeekendParts(),
      },
    },
    settings: DEFAULT_SETTINGS,
    timer: {
      selectedMeeting: null,
      activePartIndex: 0,
      phase: 'idle',
      meetingElapsedSeconds: 0,
      lastMeetingTickAt: null,
      lastPartTickAt: null,
      meetingStartedAt: null,
    },
    reports: [],
    savedExtractions: [],
    lastAutoAppliedWeekMondayISO: null,
    lastCheckedWeekMondayISO: null,
    weekSyncNotice: null,
  };
}

function applyWeekSync(
  prev: PersistedState,
  referenceDate: Date
): PersistedState {
  const currentWeek: WeekBounds = getWeekBoundsMondayToSunday(referenceDate);

  // Se esta semana (Segunda-Domingo) já foi aplicada, apenas registra que foi verificada
  if (prev.lastAutoAppliedWeekMondayISO === currentWeek.mondayISO) {
    if (
      prev.lastCheckedWeekMondayISO === currentWeek.mondayISO &&
      prev.weekSyncNotice?.status !== 'missing'
    ) {
      return prev;
    }
    return {
      ...prev,
      lastCheckedWeekMondayISO: currentWeek.mondayISO,
      weekSyncNotice:
        prev.weekSyncNotice?.status === 'missing' ? null : prev.weekSyncNotice,
    };
  }

  // Nova semana (Segunda 00:00) ou primeira verificação: buscar na extração guardada
  let matchedMidweek: ExtractedMeetingBlock | undefined;
  let matchedWeekend: ExtractedMeetingBlock | undefined;
  let sourceName = '';

  for (const ext of prev.savedExtractions) {
    const weekBlocks = ext.meetings.filter(
      (b) =>
        Array.isArray(b.parts) &&
        b.parts.length > 0 &&
        (isDateWithinWeek(b.meetingDateISO, currentWeek) ||
          doWeekRangesOverlap(b.weekStartISO, b.weekEndISO, currentWeek))
    );

    if (weekBlocks.length === 0) continue;

    if (!matchedMidweek) {
      matchedMidweek = weekBlocks.find((b) => b.meetingType === 'midweek');
    }
    if (!matchedWeekend) {
      matchedWeekend = weekBlocks.find((b) => b.meetingType === 'weekend');
    }
    if (!sourceName && (matchedMidweek || matchedWeekend)) {
      sourceName = ext.name;
    }
    if (matchedMidweek && matchedWeekend) break;
  }

  const matchedBlocks = [matchedMidweek, matchedWeekend].filter(
    (b): b is ExtractedMeetingBlock => Boolean(b)
  );

  if (matchedBlocks.length > 0) {
    const nextMeetings = { ...prev.meetings };
    for (const block of matchedBlocks) {
      nextMeetings[block.meetingType] = {
        dateLabel: block.dateLabel || currentWeek.formattedRange,
        parts: block.parts.map((p) => createPart(p)),
      };
    }

    return {
      ...prev,
      meetings: nextMeetings,
      timer:
        prev.timer.phase === 'idle'
          ? {
              ...prev.timer,
              activePartIndex: 0,
              meetingElapsedSeconds: 0,
              lastMeetingTickAt: null,
              lastPartTickAt: null,
              meetingStartedAt: null,
            }
          : prev.timer,
      lastAutoAppliedWeekMondayISO: currentWeek.mondayISO,
      lastCheckedWeekMondayISO: currentWeek.mondayISO,
      weekSyncNotice: {
        status: 'auto_applied',
        weekMondayISO: currentWeek.mondayISO,
        weekRange: currentWeek.formattedRange,
        extractionName: sourceName,
        message: `Programação da semana (${currentWeek.formattedRange}) aplicada automaticamente da extração guardada "${sourceName}".`,
      },
    };
  }

  // Nada guardado ou resultado zero para a semana atual
  const missingMessage =
    prev.savedExtractions.length === 0
      ? `Nenhuma extração guardada encontrada para a semana atual (${currentWeek.formattedRange}). Baixe a programação do Hourglass e faça a extração.`
      : `O resultado para a semana atual (${currentWeek.formattedRange}) foi zero nas extrações guardadas. Baixe o arquivo atualizado do Hourglass e faça a extração.`;

  return {
    ...prev,
    lastCheckedWeekMondayISO: currentWeek.mondayISO,
    weekSyncNotice: {
      status: 'missing',
      weekMondayISO: currentWeek.mondayISO,
      weekRange: currentWeek.formattedRange,
      message: missingMessage,
    },
  };
}

function playSubtleChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(528, ctx.currentTime);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.65);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.7);
  } catch {
    // Ignore audio context restriction errors
  }
}

export function MeetingProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [activeSidebarTab, setActiveSidebarTab] =
    useState<SidebarTab>('presidente');
  const [chairmanSubTab, setChairmanSubTab] =
    useState<ChairmanSubTab>('cronometro');
  const [settingsSubSection, setSettingsSubSection] =
    useState<SettingsSubSection>('preferencias');
  const [showMeetingSelector, setShowMeetingSelector] = useState(true);
  const [state, setState] = useState<PersistedState>(getInitialState);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [wakeLockSupported, setWakeLockSupported] = useState(false);

  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const expiredChimedPartRef = useRef<string | null>(null);

  // Hydrate from localStorage on mount
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<PersistedState>;
          setState((prev) => {
            const merged: PersistedState = {
              meetings: parsed.meetings ?? prev.meetings,
              settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
              timer: {
                ...prev.timer,
                ...(parsed.timer ?? {}),
                phase:
                  parsed.timer?.phase === 'part_running'
                    ? 'part_paused'
                    : parsed.timer?.phase === 'meeting_started'
                      ? 'meeting_started'
                      : parsed.timer?.phase ?? 'idle',
                lastMeetingTickAt:
                  parsed.timer?.phase && parsed.timer.phase !== 'idle'
                    ? Date.now()
                    : null,
                lastPartTickAt: null,
              },
              reports: Array.isArray(parsed.reports) ? parsed.reports : [],
              savedExtractions: Array.isArray(parsed.savedExtractions)
                ? parsed.savedExtractions
                : [],
              lastAutoAppliedWeekMondayISO:
                parsed.lastAutoAppliedWeekMondayISO ?? null,
              lastCheckedWeekMondayISO: parsed.lastCheckedWeekMondayISO ?? null,
              weekSyncNotice: parsed.weekSyncNotice ?? null,
            };
            return applyWeekSync(merged, new Date());
          });
        } else {
          setState((prev) => applyWeekSync(prev, new Date()));
        }
      } catch {
        // ignore corrupted storage
      }
      setWakeLockSupported(
        typeof navigator !== 'undefined' && 'wakeLock' in navigator
      );
      setHydrated(true);
    }, 0);
    return () => clearTimeout(id);
  }, []);

  // Persist to localStorage
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }, [state, hydrated]);

  // Continuous total meeting stopwatch + active part stopwatch tick
  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      setNowMs(now);

      setState((prev) => {
        const currentWeek = getWeekBoundsMondayToSunday(new Date(now));
        let baseState = prev;
        if (baseState.lastCheckedWeekMondayISO !== currentWeek.mondayISO) {
          baseState = applyWeekSync(baseState, new Date(now));
        }

        const { timer } = baseState;
        if (timer.phase === 'idle' || !timer.selectedMeeting) {
          return baseState;
        }

        const meetingDelta = timer.lastMeetingTickAt
          ? Math.floor((now - timer.lastMeetingTickAt) / 1000)
          : 0;
        const partDelta =
          timer.phase === 'part_running' && timer.lastPartTickAt
            ? Math.floor((now - timer.lastPartTickAt) / 1000)
            : 0;

        if (meetingDelta < 1 && partDelta < 1) {
          return baseState;
        }

        const mType = timer.selectedMeeting;
        const allParts = baseState.meetings[mType].parts;
        const filtered = baseState.settings.autoTimeChairmanParts
          ? allParts
          : allParts.filter((p) => !p.isChairmanPart);
        const idx = Math.min(
          timer.activePartIndex,
          Math.max(0, filtered.length - 1)
        );
        const active = filtered[idx];

        let updatedMeetings = baseState.meetings;
        if (partDelta >= 1 && active) {
          updatedMeetings = {
            ...baseState.meetings,
            [mType]: {
              ...baseState.meetings[mType],
              parts: allParts.map((p) =>
                p.id === active.id
                  ? { ...p, actualSeconds: p.actualSeconds + partDelta }
                  : p
              ),
            },
          };
        }

        return {
          ...baseState,
          meetings: updatedMeetings,
          timer: {
            ...timer,
            meetingElapsedSeconds:
              meetingDelta >= 1
                ? timer.meetingElapsedSeconds + meetingDelta
                : timer.meetingElapsedSeconds,
            lastMeetingTickAt:
              meetingDelta >= 1 && timer.lastMeetingTickAt
                ? timer.lastMeetingTickAt + meetingDelta * 1000
                : timer.lastMeetingTickAt,
            lastPartTickAt:
              partDelta >= 1 && timer.lastPartTickAt
                ? timer.lastPartTickAt + partDelta * 1000
                : timer.lastPartTickAt,
          },
        };
      });
    }, 250);

    return () => clearInterval(interval);
  }, []);

  const visibleParts = useMemo(() => {
    if (!state.timer.selectedMeeting) return [];
    const all = state.meetings[state.timer.selectedMeeting].parts;
    if (state.settings.autoTimeChairmanParts) return all;
    return all.filter((p) => !p.isChairmanPart);
  }, [
    state.meetings,
    state.timer.selectedMeeting,
    state.settings.autoTimeChairmanParts,
  ]);

  const safeIndex = Math.min(
    state.timer.activePartIndex,
    Math.max(0, visibleParts.length - 1)
  );
  const currentPart = visibleParts[safeIndex] ?? null;

  // Determine which part will start when clicking "Começar parte: ..." in meeting_started phase
  const targetStartPartIndex = useMemo(() => {
    if (visibleParts.length === 0) return 0;
    if (
      state.timer.phase === 'meeting_started' &&
      visibleParts[0]?.section === 'abertura' &&
      visibleParts.length > 1
    ) {
      return 1;
    }
    return safeIndex;
  }, [visibleParts, state.timer.phase, safeIndex]);

  const nextPartToStartLabel =
    visibleParts[targetStartPartIndex]?.title ?? 'Parte';

  // Optional subtle acoustic chime when active part expires
  useEffect(() => {
    if (
      state.timer.phase !== 'part_running' ||
      !state.settings.soundAlertOnExpire ||
      !currentPart
    ) {
      return;
    }
    const remaining = currentPart.durationSeconds - currentPart.actualSeconds;
    if (remaining <= 0 && expiredChimedPartRef.current !== currentPart.id) {
      expiredChimedPartRef.current = currentPart.id;
      playSubtleChime();
    }
  }, [
    state.timer.phase,
    state.settings.soundAlertOnExpire,
    currentPart,
  ]);

  // Wake Lock API management while meeting is active
  const acquireWakeLock = useCallback(async () => {
    if (
      typeof navigator === 'undefined' ||
      !('wakeLock' in navigator) ||
      !state.settings.keepScreenAwake
    ) {
      return;
    }
    try {
      if (wakeLockRef.current) return;
      const sentinel = await navigator.wakeLock.request('screen');
      wakeLockRef.current = sentinel;
      setWakeLockActive(true);
      sentinel.addEventListener('release', () => {
        wakeLockRef.current = null;
        setWakeLockActive(false);
      });
    } catch {
      setWakeLockActive(false);
    }
  }, [state.settings.keepScreenAwake]);

  const releaseWakeLock = useCallback(async () => {
    if (wakeLockRef.current) {
      try {
        await wakeLockRef.current.release();
      } catch {
        // ignore
      }
      wakeLockRef.current = null;
      setWakeLockActive(false);
    }
  }, []);

  const isMeetingActive = state.timer.phase !== 'idle';

  useEffect(() => {
    const id = setTimeout(() => {
      if (isMeetingActive && state.settings.keepScreenAwake) {
        acquireWakeLock();
      } else {
        releaseWakeLock();
      }
    }, 0);
    return () => clearTimeout(id);
  }, [
    isMeetingActive,
    state.settings.keepScreenAwake,
    acquireWakeLock,
    releaseWakeLock,
  ]);

  useEffect(() => {
    const onVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        isMeetingActive &&
        state.settings.keepScreenAwake
      ) {
        acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [isMeetingActive, state.settings.keepScreenAwake, acquireWakeLock]);

  const selectMeeting = useCallback((type: MeetingType) => {
    expiredChimedPartRef.current = null;
    setState((prev) => ({
      ...prev,
      timer: {
        ...prev.timer,
        selectedMeeting: type,
        activePartIndex:
          prev.timer.selectedMeeting === type ? prev.timer.activePartIndex : 0,
        phase: prev.timer.selectedMeeting === type ? prev.timer.phase : 'idle',
        meetingElapsedSeconds:
          prev.timer.selectedMeeting === type
            ? prev.timer.meetingElapsedSeconds
            : 0,
        lastMeetingTickAt:
          prev.timer.selectedMeeting === type
            ? prev.timer.lastMeetingTickAt
            : null,
        lastPartTickAt:
          prev.timer.selectedMeeting === type
            ? prev.timer.lastPartTickAt
            : null,
      },
    }));
    setShowMeetingSelector(false);
    setActiveSidebarTab('presidente');
    setChairmanSubTab('cronometro');
  }, []);

  // 1. Botão "Começar Reunião" -> inicia o cronômetro contínuo da barra e muda para 2 botões (Play + Fim)
  const startWholeMeeting = useCallback(() => {
    expiredChimedPartRef.current = null;
    const now = Date.now();
    setState((prev) => {
      if (!prev.timer.selectedMeeting) return prev;
      return {
        ...prev,
        timer: {
          ...prev.timer,
          activePartIndex: 0,
          phase: 'meeting_started',
          meetingElapsedSeconds: 0,
          lastMeetingTickAt: now,
          lastPartTickAt: null,
          meetingStartedAt: now,
        },
      };
    });
  }, []);

  // 2. Botão Play ("Começar parte: Discurso") -> inicia cronômetro da primeira parte de discurso (Tesouros / Discurso Público)
  const startTargetPart = useCallback(() => {
    expiredChimedPartRef.current = null;
    const now = Date.now();
    setState((prev) => {
      const mType = prev.timer.selectedMeeting;
      if (!mType) return prev;
      const allParts = prev.meetings[mType].parts;
      const filtered = prev.settings.autoTimeChairmanParts
        ? allParts
        : allParts.filter((p) => !p.isChairmanPart);

      const startIdx =
        filtered[0]?.section === 'abertura' && filtered.length > 1 ? 1 : 0;

      // Mark abertura completed if skipped into Discurso
      const updatedAll =
        startIdx === 1 && filtered[0]
          ? allParts.map((p) =>
              p.id === filtered[0].id ? { ...p, completed: true } : p
            )
          : allParts;

      return {
        ...prev,
        meetings: {
          ...prev.meetings,
          [mType]: {
            ...prev.meetings[mType],
            parts: updatedAll,
          },
        },
        timer: {
          ...prev.timer,
          activePartIndex: startIdx,
          phase: 'part_running',
          lastMeetingTickAt: prev.timer.lastMeetingTickAt ?? now,
          lastPartTickAt: now,
        },
      };
    });
  }, []);

  // 3a. Botão "Pausar" -> pausa diretamente a parte atual, mantendo a barra total rodando!
  const pauseCurrentPart = useCallback(() => {
    setState((prev) => {
      if (prev.timer.phase !== 'part_running') return prev;
      return {
        ...prev,
        timer: {
          ...prev.timer,
          phase: 'part_paused',
          lastPartTickAt: null,
        },
      };
    });
  }, []);

  // Retomar parte pausada
  const resumeCurrentPart = useCallback(() => {
    const now = Date.now();
    setState((prev) => {
      if (!prev.timer.selectedMeeting) return prev;
      return {
        ...prev,
        timer: {
          ...prev.timer,
          phase: 'part_running',
          lastMeetingTickAt: prev.timer.lastMeetingTickAt ?? now,
          lastPartTickAt: now,
          meetingStartedAt: prev.timer.meetingStartedAt ?? now,
        },
      };
    });
  }, []);

  // 3b. Botão "Próximo" -> pausa a parte anterior, marca como concluída, avança e aciona imediatamente o cronômetro da próxima!
  const nextPartAndStart = useCallback(() => {
    expiredChimedPartRef.current = null;
    const now = Date.now();
    setState((prev) => {
      const mType = prev.timer.selectedMeeting;
      if (!mType) return prev;
      const allParts = prev.meetings[mType].parts;
      const filtered = prev.settings.autoTimeChairmanParts
        ? allParts
        : allParts.filter((p) => !p.isChairmanPart);

      const idx = Math.min(
        prev.timer.activePartIndex,
        Math.max(0, filtered.length - 1)
      );
      const active = filtered[idx];
      if (!active) return prev;

      const updatedAll = allParts.map((p) =>
        p.id === active.id ? { ...p, completed: true } : p
      );

      const nextIndex = Math.min(idx + 1, Math.max(0, filtered.length - 1));
      const hasNext = idx + 1 < filtered.length;

      return {
        ...prev,
        meetings: {
          ...prev.meetings,
          [mType]: {
            ...prev.meetings[mType],
            parts: updatedAll,
          },
        },
        timer: {
          ...prev.timer,
          activePartIndex: nextIndex,
          phase: hasNext ? 'part_running' : 'part_paused',
          lastMeetingTickAt: prev.timer.lastMeetingTickAt ?? now,
          lastPartTickAt: hasNext ? now : null,
        },
      };
    });
  }, []);

  // 3c. Botão "Fim" -> único botão que para o cronômetro total da barra e gera o relatório final
  const endWholeMeeting = useCallback((): CompletedMeetingReport | null => {
    let createdReport: CompletedMeetingReport | null = null;
    setState((prev) => {
      const mType = prev.timer.selectedMeeting;
      if (!mType) return prev;
      const allParts = prev.meetings[mType].parts;
      const filtered = prev.settings.autoTimeChairmanParts
        ? allParts
        : allParts.filter((p) => !p.isChairmanPart);

      const finalizedParts = filtered.map((p) => ({
        id: p.id,
        section: p.section,
        title: p.title,
        assignee: p.assignee,
        assistant: p.assistant,
        plannedSeconds: p.originalDurationSeconds,
        actualSeconds: p.actualSeconds,
        isChairmanPart: p.isChairmanPart,
      }));

      const totalPlannedSeconds = finalizedParts.reduce(
        (s, p) => s + p.plannedSeconds,
        0
      );
      const totalActualSeconds = finalizedParts.reduce(
        (s, p) => s + p.actualSeconds,
        0
      );

      createdReport = {
        id: `rep-${Date.now()}`,
        type: mType,
        dateLabel: prev.meetings[mType].dateLabel,
        completedAt: new Date().toISOString(),
        totalPlannedSeconds,
        totalActualSeconds,
        totalMeetingClockSeconds: prev.timer.meetingElapsedSeconds,
        parts: finalizedParts,
      };

      const updatedAll = allParts.map((p) => ({
        ...p,
        completed: true,
      }));

      return {
        ...prev,
        meetings: {
          ...prev.meetings,
          [mType]: {
            ...prev.meetings[mType],
            parts: updatedAll,
          },
        },
        timer: {
          ...prev.timer,
          phase: 'idle',
          lastMeetingTickAt: null,
          lastPartTickAt: null,
        },
        reports: [createdReport, ...prev.reports].slice(0, 20),
      };
    });
    setActiveSidebarTab('presidente');
    setChairmanSubTab('configuracoes');
    setSettingsSubSection('relatorio');
    return createdReport;
  }, []);

  // Individual part controls
  const togglePartPlayPause = useCallback((partId: string) => {
    const now = Date.now();
    setState((prev) => {
      const mType = prev.timer.selectedMeeting;
      if (!mType) return prev;
      const allParts = prev.meetings[mType].parts;
      const filtered = prev.settings.autoTimeChairmanParts
        ? allParts
        : allParts.filter((p) => !p.isChairmanPart);
      const targetIdx = filtered.findIndex((p) => p.id === partId);
      if (targetIdx < 0) return prev;

      const isCurrentlyActive = prev.timer.activePartIndex === targetIdx;
      const isCurrentlyRunning =
        isCurrentlyActive && prev.timer.phase === 'part_running';

      if (isCurrentlyRunning) {
        return {
          ...prev,
          timer: {
            ...prev.timer,
            phase: 'part_paused',
            lastPartTickAt: null,
          },
        };
      }

      expiredChimedPartRef.current = null;
      return {
        ...prev,
        timer: {
          ...prev.timer,
          activePartIndex: targetIdx,
          phase: 'part_running',
          lastMeetingTickAt: prev.timer.lastMeetingTickAt ?? now,
          lastPartTickAt: now,
          meetingStartedAt: prev.timer.meetingStartedAt ?? now,
        },
      };
    });
  }, []);

  const resetPartTimer = useCallback((partId: string) => {
    expiredChimedPartRef.current = null;
    setState((prev) => {
      const mType = prev.timer.selectedMeeting;
      if (!mType) return prev;
      const allParts = prev.meetings[mType].parts;
      const filtered = prev.settings.autoTimeChairmanParts
        ? allParts
        : allParts.filter((p) => !p.isChairmanPart);
      const active = filtered[prev.timer.activePartIndex];
      const resettingActive = active?.id === partId;

      return {
        ...prev,
        meetings: {
          ...prev.meetings,
          [mType]: {
            ...prev.meetings[mType],
            parts: allParts.map((p) =>
              p.id === partId
                ? { ...p, actualSeconds: 0, completed: false }
                : p
            ),
          },
        },
        timer: resettingActive
          ? {
              ...prev.timer,
              phase:
                prev.timer.phase === 'part_running'
                  ? 'part_paused'
                  : prev.timer.phase,
              lastPartTickAt: null,
            }
          : prev.timer,
      };
    });
  }, []);

  const adjustPartMinutes = useCallback(
    (partId: string, deltaMinutes: number) => {
      setState((prev) => {
        const mType = prev.timer.selectedMeeting;
        if (!mType) return prev;
        return {
          ...prev,
          meetings: {
            ...prev.meetings,
            [mType]: {
              ...prev.meetings[mType],
              parts: prev.meetings[mType].parts.map((p) =>
                p.id === partId
                  ? {
                      ...p,
                      durationSeconds: Math.max(
                        60,
                        p.durationSeconds + deltaMinutes * 60
                      ),
                    }
                  : p
              ),
            },
          },
        };
      });
    },
    []
  );

  const selectPartById = useCallback((partId: string) => {
    expiredChimedPartRef.current = null;
    setState((prev) => {
      const mType = prev.timer.selectedMeeting;
      if (!mType) return prev;
      const allParts = prev.meetings[mType].parts;
      const filtered = prev.settings.autoTimeChairmanParts
        ? allParts
        : allParts.filter((p) => !p.isChairmanPart);
      const targetIdx = filtered.findIndex((p) => p.id === partId);
      if (targetIdx < 0) return prev;

      return {
        ...prev,
        timer: {
          ...prev.timer,
          activePartIndex: targetIdx,
          phase:
            prev.timer.phase === 'part_running'
              ? 'part_paused'
              : prev.timer.phase,
          lastPartTickAt: null,
        },
      };
    });
  }, []);

  const updatePart = useCallback(
    (type: MeetingType, partId: string, patch: Partial<MeetingPart>) => {
      setState((prev) => ({
        ...prev,
        meetings: {
          ...prev.meetings,
          [type]: {
            ...prev.meetings[type],
            parts: prev.meetings[type].parts.map((p) =>
              p.id === partId ? { ...p, ...patch } : p
            ),
          },
        },
      }));
    },
    []
  );

  const addPart = useCallback(
    (
      type: MeetingType,
      part: Omit<
        MeetingPart,
        'id' | 'actualSeconds' | 'completed' | 'originalDurationSeconds'
      >
    ) => {
      const created = createPart(part);
      setState((prev) => {
        const existing = [...prev.meetings[type].parts];
        let lastSectionIdx = -1;
        for (let i = 0; i < existing.length; i++) {
          if (existing[i].section === created.section) {
            lastSectionIdx = i;
          }
        }

        if (lastSectionIdx >= 0) {
          existing.splice(lastSectionIdx + 1, 0, created);
        } else if (created.section !== 'encerramento') {
          const closingIdx = existing.findIndex(
            (p) => p.section === 'encerramento'
          );
          if (closingIdx >= 0) {
            existing.splice(closingIdx, 0, created);
          } else {
            existing.push(created);
          }
        } else {
          existing.push(created);
        }

        return {
          ...prev,
          meetings: {
            ...prev.meetings,
            [type]: {
              ...prev.meetings[type],
              parts: existing,
            },
          },
        };
      });
    },
    []
  );

  const removePart = useCallback((type: MeetingType, partId: string) => {
    setState((prev) => ({
      ...prev,
      meetings: {
        ...prev.meetings,
        [type]: {
          ...prev.meetings[type],
          parts: prev.meetings[type].parts.filter((p) => p.id !== partId),
        },
      },
    }));
  }, []);

  const movePart = useCallback(
    (type: MeetingType, partId: string, direction: 'up' | 'down') => {
      setState((prev) => {
        const list = [...prev.meetings[type].parts];
        const idx = list.findIndex((p) => p.id === partId);
        if (idx < 0) return prev;
        const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (swapIdx < 0 || swapIdx >= list.length) return prev;
        [list[idx], list[swapIdx]] = [list[swapIdx], list[idx]];
        return {
          ...prev,
          meetings: {
            ...prev.meetings,
            [type]: {
              ...prev.meetings[type],
              parts: list,
            },
          },
        };
      });
    },
    []
  );

  const applyImportedMeeting = useCallback(
    (
      type: MeetingType,
      dateLabel: string,
      partsInput: Omit<
        MeetingPart,
        'id' | 'actualSeconds' | 'completed' | 'originalDurationSeconds'
      >[]
    ) => {
      const newParts = partsInput.map((p) => createPart(p));
      const currentWeek = getWeekBoundsMondayToSunday(new Date());
      setState((prev) => ({
        ...prev,
        meetings: {
          ...prev.meetings,
          [type]: {
            dateLabel: dateLabel || 'Semana Importada',
            parts: newParts,
          },
        },
        timer: {
          selectedMeeting: type,
          activePartIndex: 0,
          phase: 'idle',
          meetingElapsedSeconds: 0,
          lastMeetingTickAt: null,
          lastPartTickAt: null,
          meetingStartedAt: null,
        },
        lastAutoAppliedWeekMondayISO: currentWeek.mondayISO,
        lastCheckedWeekMondayISO: currentWeek.mondayISO,
        weekSyncNotice: null,
      }));
      setShowMeetingSelector(false);
      setActiveSidebarTab('presidente');
      setChairmanSubTab('cronometro');
    },
    []
  );

  const applyImportedMeetingsBatch = useCallback(
    (blocks: ExtractedMeetingBlock[]) => {
      if (blocks.length === 0) return;
      expiredChimedPartRef.current = null;
      const currentWeek = getWeekBoundsMondayToSunday(new Date());
      const matchesCurrentWeek = blocks.some(
        (b) =>
          isDateWithinWeek(b.meetingDateISO, currentWeek) ||
          doWeekRangesOverlap(b.weekStartISO, b.weekEndISO, currentWeek)
      );

      setState((prev) => {
        const nextMeetings = { ...prev.meetings };
        for (const block of blocks) {
          nextMeetings[block.meetingType] = {
            dateLabel: block.dateLabel || 'Semana Atual',
            parts: block.parts.map((p) => createPart(p)),
          };
        }
        return {
          ...prev,
          meetings: nextMeetings,
          timer: {
            ...prev.timer,
            selectedMeeting:
              prev.timer.selectedMeeting ?? blocks[0].meetingType,
            activePartIndex: 0,
            phase: 'idle',
            meetingElapsedSeconds: 0,
            lastMeetingTickAt: null,
            lastPartTickAt: null,
            meetingStartedAt: null,
          },
          lastAutoAppliedWeekMondayISO: matchesCurrentWeek
            ? currentWeek.mondayISO
            : prev.lastAutoAppliedWeekMondayISO,
          lastCheckedWeekMondayISO: currentWeek.mondayISO,
          weekSyncNotice: matchesCurrentWeek ? null : prev.weekSyncNotice,
        };
      });
    },
    []
  );

  const resetToBlankMeeting = useCallback((type: MeetingType) => {
    setState((prev) => ({
      ...prev,
      meetings: {
        ...prev.meetings,
        [type]: {
          dateLabel: 'Nova Programação',
          parts: createBlankMeetingParts(type),
        },
      },
    }));
  }, []);

  const resetToDefaultTemplate = useCallback((type: MeetingType) => {
    setState((prev) => ({
      ...prev,
      meetings: {
        ...prev.meetings,
        [type]: {
          dateLabel:
            type === 'midweek' ? 'Semana Atual' : 'Fim de Semana Atual',
          parts:
            type === 'midweek'
              ? createDefaultMidweekParts()
              : createDefaultWeekendParts(),
        },
      },
      timer:
        prev.timer.selectedMeeting === type
          ? {
              ...prev.timer,
              activePartIndex: 0,
              phase: 'idle',
              meetingElapsedSeconds: 0,
              lastMeetingTickAt: null,
              lastPartTickAt: null,
              meetingStartedAt: null,
            }
          : prev.timer,
    }));
  }, []);

  const updateSettings = useCallback((patch: Partial<TimerSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  }, []);

  const resetMeetingTimers = useCallback((type: MeetingType) => {
    expiredChimedPartRef.current = null;
    setState((prev) => ({
      ...prev,
      meetings: {
        ...prev.meetings,
        [type]: {
          ...prev.meetings[type],
          parts: prev.meetings[type].parts.map((p) => ({
            ...p,
            durationSeconds: p.originalDurationSeconds,
            actualSeconds: 0,
            completed: false,
          })),
        },
      },
      timer:
        prev.timer.selectedMeeting === type
          ? {
              ...prev.timer,
              activePartIndex: 0,
              phase: 'idle',
              meetingElapsedSeconds: 0,
              lastMeetingTickAt: null,
              lastPartTickAt: null,
              meetingStartedAt: null,
            }
          : prev.timer,
    }));
  }, []);

  const clearMeetingForNextWeek = useCallback((type: MeetingType) => {
    setState((prev) => ({
      ...prev,
      meetings: {
        ...prev.meetings,
        [type]: {
          dateLabel:
            type === 'midweek' ? 'Próxima Semana' : 'Próximo Fim de Semana',
          parts: prev.meetings[type].parts.map((p) => ({
            ...p,
            durationSeconds: p.originalDurationSeconds,
            actualSeconds: 0,
            completed: false,
          })),
        },
      },
      timer:
        prev.timer.selectedMeeting === type
          ? {
              ...prev.timer,
              activePartIndex: 0,
              phase: 'idle',
              meetingElapsedSeconds: 0,
              lastMeetingTickAt: null,
              lastPartTickAt: null,
              meetingStartedAt: null,
            }
          : prev.timer,
    }));
  }, []);

  const deleteReport = useCallback((reportId: string) => {
    setState((prev) => ({
      ...prev,
      reports: prev.reports.filter((r) => r.id !== reportId),
    }));
  }, []);

  const saveExtraction = useCallback(
    (name: string, meetingsToSave: ExtractedMeetingBlock[]): string => {
      const id = `ext-${Date.now()}`;
      const newExtraction: SavedExtraction = {
        id,
        name: name.trim() || 'Programação Extraída',
        savedAt: new Date().toISOString(),
        meetings: meetingsToSave,
      };
      setState((prev) => {
        const withExtraction: PersistedState = {
          ...prev,
          savedExtractions: [newExtraction, ...prev.savedExtractions].slice(
            0,
            15
          ),
        };
        return applyWeekSync(withExtraction, new Date());
      });
      return id;
    },
    []
  );

  const deleteSavedExtraction = useCallback((extractionId: string) => {
    setState((prev) => ({
      ...prev,
      savedExtractions: prev.savedExtractions.filter(
        (e) => e.id !== extractionId
      ),
    }));
  }, []);

  const dismissWeekSyncNotice = useCallback(() => {
    setState((prev) => ({
      ...prev,
      weekSyncNotice: null,
    }));
  }, []);

  const value: MeetingContextValue = {
    activeSidebarTab,
    setActiveSidebarTab,
    chairmanSubTab,
    setChairmanSubTab,
    settingsSubSection,
    setSettingsSubSection,
    showMeetingSelector,
    setShowMeetingSelector,
    meetings: state.meetings,
    settings: state.settings,
    timer: state.timer,
    reports: state.reports,
    savedExtractions: state.savedExtractions,
    visibleParts,
    currentPart,
    nextPartToStartLabel,
    wakeLockActive,
    wakeLockSupported,
    selectMeeting,
    startWholeMeeting,
    startTargetPart,
    pauseCurrentPart,
    resumeCurrentPart,
    nextPartAndStart,
    endWholeMeeting,
    resetMeetingTimers,
    resetPartTimer,
    adjustPartMinutes,
    selectPartById,
    togglePartPlayPause,
    updatePart,
    addPart,
    removePart,
    movePart,
    applyImportedMeeting,
    applyImportedMeetingsBatch,
    resetToBlankMeeting,
    resetToDefaultTemplate,
    updateSettings,
    clearMeetingForNextWeek,
    deleteReport,
    saveExtraction,
    deleteSavedExtraction,
    weekSyncNotice: state.weekSyncNotice,
    dismissWeekSyncNotice,
    nowMs,
  };

  return (
    <MeetingContext.Provider value={value}>{children}</MeetingContext.Provider>
  );
}

export function useMeeting() {
  const ctx = useContext(MeetingContext);
  if (!ctx) {
    throw new Error('useMeeting must be used inside MeetingProvider');
  }
  return ctx;
}
