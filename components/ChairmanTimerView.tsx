'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Play,
  Pause,
  SkipForward,
  RotateCcw,
  Plus,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Square,
  Pencil,
  Trash2,
  FileInput,
  Check,
  X,
  CalendarOff,
  Music,
  RefreshCw,
  KeyRound,
  WifiOff,
} from 'lucide-react';
import { getWeekBlockKey, useMeeting } from './MeetingProvider';
import { SECTION_ACCENTS, SECTION_LABELS } from '@/lib/meeting-templates';
import { formatCleanMeetingHeader } from '@/lib/hourglass-parser';
import SectionIcon from './SectionIcon';
import CongregationLettersCard from './CongregationLettersCard';
import HourglassSyncModal from './HourglassSyncModal';
import {
  getHourglassSessionStatus,
  HourglassSessionStatus,
  HourglassSyncSuccess,
  syncHourglassWeek,
} from '@/lib/hourglass-sync-client';
import { HourglassSyncWeekTarget } from '@/lib/hourglass-sync-parser';
import {
  formatClockTime,
  formatCountdown,
  formatCurrentDateLabel,
  formatDurationLabel,
  formatElapsedForward,
  getSemaphoreStatus,
} from '@/lib/timer-utils';
import { parseLocalISODate } from '@/lib/week-utils';
import {
  ExtractedMeetingBlock,
  MeetingPart,
  MeetingSection,
} from '@/lib/types';

const SHORT_MONTHS_PT = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

const MONTH_NAME_TO_SHORT_PT: Record<string, string> = {
  janeiro: 'jan',
  fevereiro: 'fev',
  marco: 'mar',
  março: 'mar',
  abril: 'abr',
  maio: 'mai',
  junho: 'jun',
  julho: 'jul',
  agosto: 'ago',
  setembro: 'set',
  outubro: 'out',
  novembro: 'nov',
  dezembro: 'dez',
};

function formatSavedWeekOptionLabel(week: ExtractedMeetingBlock): string {
  const { datePart, weekText, chairmanName } = formatCleanMeetingHeader(
    week.dateLabel,
    week.chairmanName,
    week.weekText
  );

  let shortDate = '';
  if (week.meetingDateISO) {
    const dt = parseLocalISODate(week.meetingDateISO);
    if (dt) {
      const dd = String(dt.getDate()).padStart(2, '0');
      const mmm = SHORT_MONTHS_PT[dt.getMonth()];
      shortDate = `${dd}/${mmm}/${dt.getFullYear()}`;
    }
  }

  if (!shortDate) {
    const rawDate = (
      week.datePart ||
      datePart ||
      week.dateLabel.split('|')[0] ||
      ''
    ).trim();
    const match = rawDate.match(
      /^(\d{1,2})(?:º|°)?\s+de\s+([a-zçãõéíóú]+)\s+de\s+(\d{4})$/i
    );
    if (match) {
      const dd = match[1].padStart(2, '0');
      const mmm = MONTH_NAME_TO_SHORT_PT[match[2].toLowerCase()];
      if (mmm) {
        shortDate = `${dd}/${mmm}/${match[3]}`;
      }
    }
    if (!shortDate) {
      shortDate = rawDate || weekText || week.dateLabel;
    }
  }

  if (chairmanName) {
    return `${shortDate} | ${chairmanName}`;
  }

  if (week.noTimedParts) {
    return `${shortDate} | ${week.specialEventLabel || 'Sem partes cronometradas'}`;
  }

  return shortDate;
}

interface SwipeablePartRowProps {
  part: MeetingPart;
  isActive: boolean;
  isRunningThis: boolean;
  isSwipedOpen: boolean;
  warningThresholdSeconds: number;
  onOpenSwipe: (id: string) => void;
  onCloseSwipe: () => void;
  onEdit: (part: MeetingPart) => void;
  onSelect: (part: MeetingPart) => void;
}

const SWIPE_ACTION_WIDTH = 92;

function SwipeablePartRow({
  part,
  isActive,
  isRunningThis,
  isSwipedOpen,
  warningThresholdSeconds,
  onOpenSwipe,
  onCloseSwipe,
  onEdit,
  onSelect,
}: SwipeablePartRowProps) {
  const [dragOffset, setDragOffset] = useState<number | null>(null);
  const startPointRef = React.useRef<{
    x: number;
    y: number;
    baseOffset: number;
    dragging: boolean;
    pointerId: number;
  } | null>(null);

  const partRemaining = part.durationSeconds - part.actualSeconds;
  const partSemaphore = getSemaphoreStatus(
    partRemaining,
    warningThresholdSeconds
  );

  const reverseColor =
    partSemaphore === 'red'
      ? 'text-rose-600 dark:text-rose-400 animate-overtime-subtle'
      : partSemaphore === 'amber'
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-[#244437] dark:text-[#5EC498]';

  const currentTranslateX =
    dragOffset !== null
      ? dragOffset
      : isSwipedOpen
        ? -SWIPE_ACTION_WIDTH
        : 0;

  const isRevealed = currentTranslateX < -6;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    startPointRef.current = {
      x: e.clientX,
      y: e.clientY,
      baseOffset: isSwipedOpen ? -SWIPE_ACTION_WIDTH : 0,
      dragging: false,
      pointerId: e.pointerId,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = startPointRef.current;
    if (!start || start.pointerId !== e.pointerId) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (!start.dragging) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        startPointRef.current = null;
        setDragOffset(null);
        return;
      }
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
        start.dragging = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture errors on synthetic pointers
        }
      } else {
        return;
      }
    }

    const nextOffset = Math.max(
      -SWIPE_ACTION_WIDTH,
      Math.min(0, start.baseOffset + dx)
    );
    setDragOffset(nextOffset);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = startPointRef.current;
    if (!start || start.pointerId !== e.pointerId) return;

    if (start.dragging) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors
      }
      const dx = e.clientX - start.x;
      const finalOffset = Math.max(
        -SWIPE_ACTION_WIDTH,
        Math.min(0, start.baseOffset + dx)
      );
      if (finalOffset <= -SWIPE_ACTION_WIDTH * 0.35) {
        onOpenSwipe(part.id);
      } else {
        onCloseSwipe();
      }
    } else if (isSwipedOpen) {
      onCloseSwipe();
    } else {
      onSelect(part);
    }

    startPointRef.current = null;
    setDragOffset(null);
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = startPointRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    startPointRef.current = null;
    setDragOffset(null);
  };

  return (
    <div className="relative overflow-hidden select-none">
      {/* Ação revelada ao arrastar da direita para a esquerda */}
      <div
        aria-hidden={!isRevealed}
        className={`absolute inset-y-0 right-0 flex items-stretch transition-opacity duration-150 ${
          isRevealed ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        style={{ width: SWIPE_ACTION_WIDTH }}
      >
        <button
          type="button"
          tabIndex={isSwipedOpen ? 0 : -1}
          onClick={() => {
            onCloseSwipe();
            onEdit(part);
          }}
          className="w-full h-full bg-[#2756CA] hover:bg-[#1E46AD] active:bg-[#193B94] text-white font-semibold text-xs flex flex-col items-center justify-center gap-1 transition-colors"
        >
          <Pencil className="w-4 h-4" />
          <span>Editar</span>
        </button>
      </div>

      {/* Linha da parte (superfície deslizável, fundo opaco) */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={handlePointerCancel}
        style={{
          transform: `translate3d(${currentTranslateX}px, 0, 0)`,
        }}
        className={`relative z-10 touch-pan-y cursor-pointer active:cursor-grabbing p-3.5 sm:px-4 flex items-center justify-between gap-3 sm:gap-4 ${
          dragOffset === null
            ? 'transition-transform duration-200 ease-out'
            : ''
        } ${
          isActive
            ? 'bg-[#2756CA]/[0.08] dark:bg-[#2756CA]/20'
            : 'bg-white hover:bg-[#F4F4F6]/80 dark:bg-[#131217] dark:hover:bg-[#18171C]'
        }`}
      >
        {/* Esquerda: Tempo alocado + Número + Tema completo + Designado */}
        <div className="min-w-0 flex-1 flex items-start gap-2.5 sm:gap-3.5">
          <span
            translate="no"
            className={`notranslate font-display text-xs sm:text-sm font-semibold tabular-nums px-2 py-0.5 rounded-md bg-[#F4F4F6] dark:bg-white/[0.06] shrink-0 mt-0.5 ${
              isActive
                ? 'text-[#2756CA] dark:text-[#7AA2FF]'
                : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70'
            }`}
          >
            {formatDurationLabel(part.durationSeconds)}
          </span>

          <div className="min-w-0 flex-1 space-y-0.5">
            <p
              className={`text-[15px] sm:text-base font-medium leading-snug break-words ${
                isActive
                  ? 'text-[#18171C] dark:text-white'
                  : part.completed
                    ? 'text-[#18171C]/50 dark:text-[#F4F4F6]/50'
                    : 'text-[#18171C] dark:text-[#F4F4F6]'
              }`}
            >
              {part.partNumber !== undefined && (
                <span className="font-display font-bold tabular-nums text-[#2756CA] dark:text-[#7AA2FF] mr-1.5">
                  {part.partNumber}.
                </span>
              )}
              {part.isSpecialCircuitOverseer && (
                <span className="inline-block mr-1.5 px-1.5 py-0.5 rounded bg-[#765528]/15 dark:bg-[#765528]/40 text-[#765528] dark:text-[#D4A359] text-xs font-semibold align-middle">
                  Superintendente
                </span>
              )}
              {part.title}
            </p>
            <p className="text-xs sm:text-sm text-[#18171C]/65 dark:text-[#F4F4F6]/65 leading-snug break-words">
              {part.assistant
                ? `${part.assignee} / ${part.assistant}`
                : part.assignee}
            </p>
          </div>
        </div>

        {/* Direita: Cronômetros individuais alinhados no canto direito */}
        <div className="shrink-0 flex flex-col items-end justify-center text-right ml-auto">
          <span
            title="Tempo decorrido da parte"
            className={`font-display font-bold tabular-nums text-lg sm:text-xl leading-none ${
              isRunningThis
                ? 'text-[#18171C] dark:text-white'
                : part.actualSeconds > 0
                  ? 'text-[#18171C]/85 dark:text-[#F4F4F6]/90'
                  : 'text-[#18171C]/45 dark:text-[#F4F4F6]/45'
            }`}
          >
            {formatElapsedForward(part.actualSeconds)}
          </span>

          <span
            title="Tempo restante (reverso)"
            className={`font-display font-semibold tabular-nums text-sm sm:text-[15px] leading-none mt-1.5 ${reverseColor}`}
          >
            {formatCountdown(partRemaining)}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function ChairmanTimerView() {
  const {
    setChairmanSubTab,
    setSettingsSubSection,
    meetings,
    settings,
    timer,
    visibleParts,
    currentPart,
    startWholeMeeting,
    startTargetPart,
    pauseCurrentPart,
    resumeCurrentPart,
    nextPartAndStart,
    endWholeMeeting,
    resetMeetingTimers,
    selectPartById,
    updatePart,
    addPart,
    removePart,
    savedWeeks,
    selectedWeekKey,
    saveExtractedWeeks,
    selectSavedWeek,
    weekSyncNotice,
    dismissWeekSyncNotice,
    nowMs,
  } = useMeeting();

  const [syncWeekTarget, setSyncWeekTarget] =
    useState<HourglassSyncWeekTarget>('current');
  const [isHourglassSyncing, setIsHourglassSyncing] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [syncModalTab, setSyncModalTab] = useState<'login' | 'capture'>('login');
  const [hgSessionStatus, setHgSessionStatus] =
    useState<HourglassSessionStatus>({ connected: false });
  const [hgFeedback, setHgFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    canOpenLogin?: boolean;
    canOpenCapture?: boolean;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    getHourglassSessionStatus().then((status) => {
      if (!cancelled) {
        setHgSessionStatus(status);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const applySyncedSchedule = (result: HourglassSyncSuccess) => {
    saveExtractedWeeks(result.blocks);
    selectSavedWeek(getWeekBlockKey(result.selectedBlock));
    setHgFeedback({
      type: 'success',
      message: `Programação atualizada (${result.selectedBlock.datePart || result.selectedBlock.dateLabel}).`,
    });
  };

  const handleQuickSyncHourglass = async () => {
    setHgFeedback(null);

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setHgFeedback({
        type: 'error',
        message:
          savedWeeks.length > 0
            ? 'Sem conexão com a internet. Mantendo a última programação salva em cache offline.'
            : 'Sem conexão com a internet',
      });
      return;
    }

    if (!hgSessionStatus.connected) {
      setSyncModalTab('login');
      setSyncModalOpen(true);
      return;
    }

    setIsHourglassSyncing(true);
    try {
      const result = await syncHourglassWeek({ weekTarget: syncWeekTarget });
      if (result.ok) {
        applySyncedSchedule(result);
        return;
      }

      if (result.code === 'SESSION_EXPIRED') {
        setHgSessionStatus({ connected: false });
        setHgFeedback({
          type: 'error',
          message: 'Sessão expirada, faça login novamente',
          canOpenLogin: true,
        });
        return;
      }

      if (result.code === 'NETWORK_ERROR') {
        setHgFeedback({
          type: 'error',
          message:
            savedWeeks.length > 0
              ? 'Sem conexão com a internet. Mantendo a última programação salva em cache offline.'
              : 'Sem conexão com a internet',
        });
        return;
      }

      setHgFeedback({
        type: 'error',
        message: result.error,
        canOpenCapture:
          result.code === 'E2E_ENCRYPTED' ||
          result.code === 'SCHEDULE_NOT_FOUND',
      });
    } finally {
      setIsHourglassSyncing(false);
    }
  };

  const [swipedPartId, setSwipedPartId] = useState<string | null>(null);
  const [editingPartId, setEditingPartId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    title: string;
    assignee: string;
    assistant: string;
    minutes: string;
    section: MeetingSection;
    isChairmanPart: boolean;
  } | null>(null);

  const [addFormLocation, setAddFormLocation] = useState<
    'ministerio' | 'bottom' | null
  >(null);
  const [newPartDraft, setNewPartDraft] = useState<{
    title: string;
    assignee: string;
    assistant: string;
    minutes: string;
    section: MeetingSection;
    isChairmanPart: boolean;
  }>({
    title: '',
    assignee: '',
    assistant: '',
    minutes: '5',
    section: 'vida_crista',
    isChairmanPart: false,
  });

  const activeMeetingType = 'midweek' as const;

  const activePartIdx = useMemo(
    () =>
      currentPart
        ? visibleParts.findIndex((p) => p.id === currentPart.id)
        : -1,
    [currentPart, visibleParts]
  );

  const hasTimedParts = useMemo(
    () => visibleParts.some((p) => !p.isInfoOnly),
    [visibleParts]
  );

  const hasNextTimedPart = useMemo(
    () =>
      activePartIdx >= 0 &&
      visibleParts.slice(activePartIdx + 1).some((p) => !p.isInfoOnly),
    [activePartIdx, visibleParts]
  );

  const openingSongPart = useMemo(() => {
    const firstTimedNonOpeningIdx = visibleParts.findIndex(
      (p) => !p.isInfoOnly && p.section !== 'abertura'
    );
    const limit =
      firstTimedNonOpeningIdx >= 0
        ? firstTimedNonOpeningIdx
        : visibleParts.length;
    return visibleParts.slice(0, limit).find((p) => p.isInfoOnly) ?? null;
  }, [visibleParts]);

  const groupedParts = useMemo(() => {
    const groups: { section: MeetingSection; items: MeetingPart[] }[] = [];
    for (const part of visibleParts) {
      if (openingSongPart && part.id === openingSongPart.id) {
        continue;
      }
      const last = groups[groups.length - 1];
      if (last && last.section === part.section) {
        last.items.push(part);
      } else {
        groups.push({ section: part.section, items: [part] });
      }
    }
    return groups;
  }, [visibleParts, openingSongPart]);

  const startEditingPart = (part: MeetingPart) => {
    setSwipedPartId(null);
    setEditingPartId(part.id);
    setEditDraft({
      title: part.title,
      assignee: part.assignee,
      assistant: part.assistant || '',
      minutes: String(Math.max(1, Math.round(part.durationSeconds / 60))),
      section: part.section,
      isChairmanPart: Boolean(part.isChairmanPart),
    });
  };

  const saveEditingPart = (partId: string) => {
    if (!editDraft || !activeMeetingType) return;
    const mins = Math.max(1, Math.min(180, parseInt(editDraft.minutes, 10) || 1));
    updatePart(activeMeetingType, partId, {
      title: editDraft.title.trim() || 'Parte',
      assignee: editDraft.assignee.trim() || 'A designar',
      assistant: editDraft.assistant.trim() || undefined,
      durationSeconds: mins * 60,
      originalDurationSeconds: mins * 60,
      section: editDraft.section,
      isChairmanPart: editDraft.isChairmanPart,
    });
    setEditingPartId(null);
    setEditDraft(null);
  };

  const handleAddNewPart = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMeetingType) return;
    const mins = Math.max(1, Math.min(180, parseInt(newPartDraft.minutes, 10) || 5));
    addPart(activeMeetingType, {
      section: newPartDraft.section,
      title: newPartDraft.title.trim() || 'Nova Parte',
      assignee: newPartDraft.assignee.trim() || 'A designar',
      assistant: newPartDraft.assistant.trim() || undefined,
      durationSeconds: mins * 60,
      isChairmanPart: newPartDraft.isChairmanPart,
    });
    setNewPartDraft({
      title: '',
      assignee: '',
      assistant: '',
      minutes: '5',
      section: 'vida_crista',
      isChairmanPart: false,
    });
    setAddFormLocation(null);
  };

  const renderAddPartForm = () => (
    <form
      onSubmit={handleAddNewPart}
      className="p-3.5 rounded-xl bg-[#F4F4F6] dark:bg-[#131217] border border-[#18171C]/10 dark:border-white/[0.08] space-y-3"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <input
          type="text"
          required
          value={newPartDraft.title}
          onChange={(e) =>
            setNewPartDraft({ ...newPartDraft, title: e.target.value })
          }
          placeholder="Tema da nova parte"
          className="sm:col-span-2 min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
        />
        <input
          type="text"
          value={newPartDraft.assignee}
          onChange={(e) =>
            setNewPartDraft({
              ...newPartDraft,
              assignee: e.target.value,
            })
          }
          placeholder="Estudante"
          className="min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
        />
        <input
          type="text"
          value={newPartDraft.assistant}
          onChange={(e) =>
            setNewPartDraft({
              ...newPartDraft,
              assistant: e.target.value,
            })
          }
          placeholder="Ajudante"
          className="min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
        />
        <div className="flex items-center gap-2 sm:col-span-2">
          <label className="text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65 whitespace-nowrap">
            Minutos:
          </label>
          <input
            type="number"
            inputMode="numeric"
            pattern="[0-9]*"
            min={1}
            max={180}
            value={newPartDraft.minutes}
            onChange={(e) =>
              setNewPartDraft({
                ...newPartDraft,
                minutes: e.target.value.replace(/\D/g, ''),
              })
            }
            className="w-24 min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6] font-display tabular-nums"
          />
        </div>
      </div>
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setAddFormLocation(null)}
          className="min-h-[40px] px-3.5 rounded-lg bg-white hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] border border-[#18171C]/10 dark:border-transparent text-[#18171C] dark:text-[#F4F4F6] text-xs font-medium"
        >
          Cancelar
        </button>
        <button
          type="submit"
          className="min-h-[40px] px-4 rounded-lg bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs font-semibold"
        >
          Adicionar Parte
        </button>
      </div>
    </form>
  );

  return (
    <div className="space-y-5">
      {/* Top Meeting Bar: organizado em todas as larguras */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-[#18171C]/10 dark:border-white/[0.08]">
        <div className="flex items-center gap-2 text-sm sm:text-base text-[#18171C]/80 dark:text-[#F4F4F6]/80 shrink-0">
          <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-[#2756CA] dark:text-[#7AA2FF] shrink-0" />
          <span className="text-[#18171C]/65 dark:text-[#F4F4F6]/65">
            {nowMs > 0 ? formatCurrentDateLabel(new Date(nowMs)) : '--'}
          </span>
          <span className="font-display font-semibold tabular-nums text-[#18171C] dark:text-[#F4F4F6]">
            {nowMs > 0 ? formatClockTime(new Date(nowMs)) : '--:--:--'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 ml-auto max-w-full">
          <button
            type="button"
            onClick={() => {
              setSettingsSubSection('importar');
              setChairmanSubTab('configuracoes');
              setTimeout(() => {
                document
                  .getElementById('hourglass-upload-window')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
              }, 80);
            }}
            className="min-h-[42px] px-3 sm:px-3.5 py-1.5 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors max-w-full"
          >
            <FileInput className="w-4 h-4 shrink-0" />
            <span>Enviar PDF</span>
          </button>

          <button
            type="button"
            onClick={() => resetMeetingTimers(activeMeetingType)}
            title="Zerar todos os cronômetros mantendo os nomes dos designados"
            className="min-h-[42px] px-3 sm:px-3.5 py-1.5 rounded-xl bg-white hover:bg-[#E7E9F0] dark:bg-[#18171C] dark:hover:bg-[#23222A] border border-[#18171C]/10 dark:border-white/[0.08] text-[#18171C] dark:text-[#F4F4F6] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors max-w-full"
          >
            <RotateCcw className="w-4 h-4 text-[#765528] dark:text-[#D4A359] shrink-0" />
            <span translate="no" className="notranslate">
              Reset
            </span>
          </button>
        </div>
      </div>

      {/* Barra de Sincronização Direta com o Hourglass */}
      <div className="p-3 sm:px-4 rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => setSyncWeekTarget('current')}
              className={`min-h-[34px] px-2.5 sm:px-3 rounded-lg text-xs font-semibold transition-colors ${
                syncWeekTarget === 'current'
                  ? 'bg-[#2756CA] text-white'
                  : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:bg-white/70 dark:hover:bg-white/[0.06]'
              }`}
            >
              Semana Atual
            </button>
            <button
              type="button"
              onClick={() => setSyncWeekTarget('next')}
              className={`min-h-[34px] px-2.5 sm:px-3 rounded-lg text-xs font-semibold transition-colors ${
                syncWeekTarget === 'next'
                  ? 'bg-[#2756CA] text-white'
                  : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:bg-white/70 dark:hover:bg-white/[0.06]'
              }`}
            >
              Próxima Semana
            </button>
          </div>

          <span className="text-[11px] sm:text-xs text-[#18171C]/60 dark:text-[#F4F4F6]/60 truncate">
            {hgSessionStatus.connected
              ? `Hourglass: ${hgSessionStatus.emailHint || 'Conectado'}`
              : 'Hourglass: Desconectado'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isHourglassSyncing}
            onClick={handleQuickSyncHourglass}
            className="flex-1 sm:flex-initial min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#244437] hover:bg-[#1D372C] disabled:opacity-55 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <RefreshCw
              className={`w-4 h-4 shrink-0 ${isHourglassSyncing ? 'animate-spin' : ''}`}
            />
            <span>
              {isHourglassSyncing
                ? 'Sincronizando...'
                : 'Sincronizar Semana (Hourglass)'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSyncModalTab('login');
              setSyncModalOpen(true);
            }}
            title="Configurar conta ou captura E2E do Hourglass"
            aria-label="Configurar conexão Hourglass"
            className="min-h-[40px] px-3 rounded-xl bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#111015] dark:hover:bg-[#23222A] border border-[#18171C]/10 dark:border-white/[0.08] text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors relative"
          >
            <KeyRound className="w-3.5 h-3.5 text-[#2756CA] dark:text-[#7AA2FF]" />
            <span>Conectar</span>
            {hgSessionStatus.connected && (
              <span className="w-2 h-2 rounded-full bg-[#5EC498]" />
            )}
          </button>
        </div>
      </div>

      {hgFeedback && (
        <div
          className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
            hgFeedback.type === 'success'
              ? 'bg-[#244437]/10 dark:bg-[#244437]/35 border-[#244437]/30 dark:border-[#5EC498]/30'
              : 'bg-rose-500/10 border-rose-500/30'
          }`}
        >
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            {hgFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-[#244437] dark:text-[#5EC498] shrink-0 mt-0.5 sm:mt-0" />
            ) : hgFeedback.message.includes('internet') ? (
              <WifiOff className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5 sm:mt-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5 sm:mt-0" />
            )}
            <p className="text-xs sm:text-sm font-medium text-[#18171C] dark:text-[#F4F4F6] leading-snug">
              {hgFeedback.message}
            </p>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
            {hgFeedback.canOpenLogin && (
              <button
                type="button"
                onClick={() => {
                  setSyncModalTab('login');
                  setSyncModalOpen(true);
                }}
                className="min-h-[34px] px-3 rounded-lg bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs font-semibold transition-colors"
              >
                Fazer Login
              </button>
            )}
            {hgFeedback.canOpenCapture && (
              <button
                type="button"
                onClick={() => {
                  setSyncModalTab('capture');
                  setSyncModalOpen(true);
                }}
                className="min-h-[34px] px-3 rounded-lg bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs font-semibold transition-colors"
              >
                Importar JSON/DOM
              </button>
            )}
            <button
              type="button"
              onClick={() => setHgFeedback(null)}
              aria-label="Fechar aviso de sincronização"
              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#18171C]/60 dark:text-[#F4F4F6]/60 hover:bg-black/5 dark:hover:bg-white/[0.08]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {weekSyncNotice && weekSyncNotice.status === 'missing' && (
        <div className="p-4 rounded-2xl bg-[#765528]/10 dark:bg-[#765528]/25 border border-[#765528]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <AlertTriangle className="w-5 h-5 text-[#765528] dark:text-[#D4A359] shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-semibold text-[#18171C] dark:text-[#F4F4F6]">
                Designações da semana pendentes
              </p>
              <p className="text-xs text-[#18171C]/75 dark:text-[#F4F4F6]/75 leading-relaxed">
                {weekSyncNotice.message}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setSettingsSubSection('importar');
              setChairmanSubTab('configuracoes');
            }}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#765528] hover:bg-[#614520] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 sm:ml-auto transition-colors"
          >
            <FileInput className="w-4 h-4" />
            <span>Baixar e Extrair</span>
          </button>
        </div>
      )}

      {weekSyncNotice && weekSyncNotice.status === 'auto_applied' && (
        <div className="p-3.5 rounded-2xl bg-[#244437]/10 dark:bg-[#244437]/35 border border-[#244437]/30 dark:border-[#5EC498]/30 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-[#244437] dark:text-[#5EC498] shrink-0" />
            <p className="text-xs text-[#18171C] dark:text-[#F4F4F6] leading-snug">
              {weekSyncNotice.message}
            </p>
          </div>
          <button
            type="button"
            onClick={dismissWeekSyncNotice}
            aria-label="Fechar aviso"
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#244437] dark:text-[#5EC498] hover:bg-[#244437]/10 dark:hover:bg-white/[0.06] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Lista de Partes: Cabeçalho amplo com data da reunião, texto da semana e seletor de semanas salvas */}
      <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-3.5 sm:p-5 space-y-4">
        <div className="pb-3.5 border-b border-[#18171C]/10 dark:border-white/[0.07] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <h3 className="text-xs sm:text-sm font-semibold uppercase tracking-wider text-[#18171C]/55 dark:text-[#F4F4F6]/55">
              Meio de Semana
            </h3>

            {savedWeeks.length > 0 && (
              <div className="flex items-center gap-2 min-w-0">
                <label
                  htmlFor="saved-week-select"
                  className="text-xs sm:text-sm font-medium text-[#18171C]/65 dark:text-[#F4F4F6]/65 whitespace-nowrap"
                >
                  Semana:
                </label>
                <select
                  id="saved-week-select"
                  value={selectedWeekKey ?? ''}
                  onChange={(e) => {
                    if (e.target.value) {
                      selectSavedWeek(e.target.value);
                    }
                  }}
                  className="min-h-[40px] min-w-0 w-full sm:w-auto flex-1 sm:flex-initial max-w-full sm:max-w-xs px-3 py-1.5 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm font-medium text-[#18171C] dark:text-[#F4F4F6] truncate"
                >
                  {!selectedWeekKey && (
                    <option value="">Selecionar semana salva...</option>
                  )}
                  {savedWeeks.map((w) => {
                    const key = getWeekBlockKey(w);
                    return (
                      <option key={key} value={key}>
                        {formatSavedWeekOptionLabel(w)}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}
          </div>

          {(() => {
            const currentMeeting = meetings[activeMeetingType];
            const parsed = formatCleanMeetingHeader(
              currentMeeting.dateLabel,
              currentMeeting.chairmanName,
              currentMeeting.weekText
            );
            if (
              !parsed.headerText &&
              !openingSongPart &&
              !currentMeeting.openingPrayerAssignee
            ) {
              return null;
            }

            return (
              <div className="space-y-1.5">
                {parsed.headerText &&
                  (parsed.datePart ? (
                    <p className="font-display text-lg sm:text-2xl font-bold tracking-tight leading-snug break-words">
                      <span className="text-[#18171C] dark:text-[#F4F4F6]">
                        {parsed.datePart}
                      </span>
                      <span className="text-[#18171C]/35 dark:text-[#F4F4F6]/35 mx-2 font-normal">
                        |
                      </span>
                      <span className="text-[#2756CA] dark:text-[#7AA2FF]">
                        {parsed.weekText}
                      </span>
                    </p>
                  ) : (
                    <p className="font-display text-lg sm:text-2xl font-bold tracking-tight text-[#18171C] dark:text-[#F4F4F6] leading-snug break-words">
                      {parsed.weekText}
                    </p>
                  ))}
                {parsed.chairmanName && (
                  <p className="font-display text-base sm:text-lg font-semibold text-[#18171C]/80 dark:text-[#F4F4F6]/80 break-words">
                    <span className="text-[#18171C]/55 dark:text-[#F4F4F6]/55 font-medium">
                      Presidente:{' '}
                    </span>
                    <span className="font-semibold text-[#18171C] dark:text-[#F4F4F6]">
                      {parsed.chairmanName}
                    </span>
                  </p>
                )}
                {openingSongPart && (
                  <div className="flex items-center gap-2 pt-0.5">
                    <Music className="w-4 h-4 shrink-0 text-white" />
                    <p className="font-display text-sm sm:text-[15px] font-semibold text-[#18171C]/85 dark:text-[#F4F4F6]/85 leading-snug break-words">
                      {openingSongPart.title}
                    </p>
                  </div>
                )}
                {currentMeeting.openingPrayerAssignee && (
                  <p className="font-display text-sm sm:text-base font-medium text-[#18171C]/75 dark:text-[#F4F4F6]/75 break-words">
                    <span className="text-[#18171C]/55 dark:text-[#F4F4F6]/55">
                      Oração Inicial:{' '}
                    </span>
                    <span className="font-semibold text-[#18171C]/85 dark:text-[#F4F4F6]/85">
                      {currentMeeting.openingPrayerAssignee}
                    </span>
                  </p>
                )}
              </div>
            );
          })()}
        </div>

        {meetings[activeMeetingType].noTimedParts ? (
          <div className="p-6 rounded-xl bg-[#765528]/10 dark:bg-[#765528]/20 border border-[#765528]/35 text-center space-y-2">
            <CalendarOff className="w-8 h-8 text-[#765528] dark:text-[#D4A359] mx-auto" />
            <p className="font-display text-base font-bold text-[#18171C] dark:text-[#F4F4F6]">
              {meetings[activeMeetingType].specialEventLabel || 'Assembleia / Congresso'}
            </p>
            <p className="text-xs sm:text-sm text-[#18171C]/70 dark:text-[#F4F4F6]/70 max-w-md mx-auto">
              Semana registrada sem partes cronometradas. Selecione outra semana acima quando desejar cronometrar uma reunião regular.
            </p>
          </div>
        ) : (
        <div className="space-y-6">
          {groupedParts.map((group) => {
            const hasSectionIcon =
              group.section !== 'abertura' && group.section !== 'encerramento';
            return (
            <div key={group.section} className="space-y-2.5">
              <div className="px-1 flex items-center gap-3">
                {hasSectionIcon && (
                  <SectionIcon
                    section={group.section}
                    className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl"
                  />
                )}
                <h4
                  className={`font-display tracking-tight leading-tight ${
                    hasSectionIcon
                      ? 'text-lg sm:text-[22px] font-bold'
                      : 'text-sm sm:text-base font-semibold'
                  } ${SECTION_ACCENTS[group.section]}`}
                >
                  {SECTION_LABELS[group.section]}
                </h4>
              </div>

              <div className="divide-y divide-[#18171C]/10 dark:divide-white/[0.06] rounded-xl bg-white dark:bg-[#131217] border border-[#18171C]/10 dark:border-white/[0.07] overflow-hidden">
                {group.items.map((part) => {
                  if (part.isInfoOnly) {
                    return (
                      <div
                        key={part.id}
                        className="px-3.5 sm:px-4 py-2.5 sm:py-3 bg-[#F4F4F6]/65 dark:bg-white/[0.025] flex items-center gap-2.5 sm:gap-3"
                      >
                        <Music className="w-4 h-4 shrink-0 text-white" />
                        <p className="font-display text-sm sm:text-[15px] font-semibold text-[#18171C]/85 dark:text-[#F4F4F6]/85 leading-snug break-words">
                          {part.title}
                        </p>
                      </div>
                    );
                  }

                  const isActive = !part.isInfoOnly && currentPart?.id === part.id;
                  const isRunningThis =
                    isActive && timer.phase === 'part_running';
                  const isEditing = editingPartId === part.id;

                  if (isEditing && editDraft) {
                    return (
                      <div
                        key={part.id}
                        className="p-3.5 sm:p-4 space-y-3.5 bg-[#F4F4F6] dark:bg-[#1B1A22]"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            type="text"
                            value={editDraft.title}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                title: e.target.value,
                              })
                            }
                            placeholder="Tema da parte"
                            className="sm:col-span-2 min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                          />
                          <input
                            type="text"
                            value={editDraft.assignee}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                assignee: e.target.value,
                              })
                            }
                            placeholder="Estudante"
                            className="min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                          />
                          <input
                            type="text"
                            value={editDraft.assistant}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                assistant: e.target.value,
                              })
                            }
                            placeholder="Ajudante"
                            className="min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                          />
                          <div className="flex items-center gap-2 sm:col-span-2">
                            <label className="text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65 whitespace-nowrap">
                              Minutos:
                            </label>
                            <input
                              type="number"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              min={1}
                              max={180}
                              value={editDraft.minutes}
                              onChange={(e) =>
                                setEditDraft({
                                  ...editDraft,
                                  minutes: e.target.value.replace(/\D/g, ''),
                                })
                              }
                              className="w-24 min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6] font-display tabular-nums"
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                removePart(activeMeetingType, part.id);
                                setEditingPartId(null);
                              }}
                              aria-label="Remover parte"
                              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-500/25"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          <div className="flex items-center gap-2 ml-auto">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPartId(null);
                                setEditDraft(null);
                              }}
                              className="min-h-[38px] px-3 rounded-lg bg-white dark:bg-[#23222A] border border-[#18171C]/10 dark:border-transparent text-[#18171C] dark:text-[#F4F4F6] text-xs font-medium inline-flex items-center gap-1"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>Cancelar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => saveEditingPart(part.id)}
                              className="min-h-[38px] px-3 rounded-lg bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Salvar</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <SwipeablePartRow
                      key={part.id}
                      part={part}
                      isActive={isActive}
                      isRunningThis={isRunningThis}
                      isSwipedOpen={swipedPartId === part.id}
                      warningThresholdSeconds={settings.warningThresholdSeconds}
                      onOpenSwipe={(id) => setSwipedPartId(id)}
                      onCloseSwipe={() => setSwipedPartId(null)}
                      onEdit={startEditingPart}
                      onSelect={(selected) => selectPartById(selected.id)}
                    />
                  );
                })}
              </div>

              {group.section === 'ministerio' &&
                (addFormLocation === 'ministerio' ? (
                  renderAddPartForm()
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setNewPartDraft({
                        title: '',
                        assignee: '',
                        assistant: '',
                        minutes: '5',
                        section: 'ministerio',
                        isChairmanPart: false,
                      });
                      setAddFormLocation('ministerio');
                    }}
                    className="w-full min-h-[44px] rounded-xl border border-dashed border-zinc-300 dark:border-white/[0.14] hover:border-zinc-400 dark:hover:border-white/[0.28] text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Adicionar Parte Manualmente</span>
                  </button>
                ))}
            </div>
            );
          })}
        </div>
        )}

        {!meetings[activeMeetingType].noTimedParts &&
          meetings[activeMeetingType].closingPrayerAssignee && (
            <div className="px-3.5 py-3 rounded-xl bg-[#F4F4F6] dark:bg-[#131217] border border-[#18171C]/10 dark:border-white/[0.07]">
              <p className="font-display text-sm sm:text-base font-medium text-[#18171C]/75 dark:text-[#F4F4F6]/75 break-words">
                <span className="text-[#18171C]/55 dark:text-[#F4F4F6]/55">
                  Oração Final:{' '}
                </span>
                <span className="font-semibold text-[#18171C] dark:text-[#F4F4F6]">
                  {meetings[activeMeetingType].closingPrayerAssignee}
                </span>
              </p>
            </div>
          )}

        {!meetings[activeMeetingType].noTimedParts && (addFormLocation === 'bottom' ? (
          renderAddPartForm()
        ) : (
          <button
            type="button"
            onClick={() => {
              setNewPartDraft({
                title: '',
                assignee: '',
                assistant: '',
                minutes: '5',
                section: 'vida_crista',
                isChairmanPart: false,
              });
              setAddFormLocation('bottom');
            }}
            className="w-full min-h-[44px] rounded-xl border border-dashed border-zinc-300 dark:border-white/[0.14] hover:border-zinc-400 dark:hover:border-white/[0.28] text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Adicionar Parte Manualmente</span>
          </button>
        ))}
      </section>

      {/* Janela no final da página de cronômetro para múltiplos PDFs de leitura de cartas */}
      <CongregationLettersCard />

      {/* Barra Fixa no Final da Página: altura útil 64px + safe-area-inset-bottom (mín. 16px) */}
      {!meetings[activeMeetingType].noTimedParts && hasTimedParts && (
      <div className="fixed bottom-0 left-0 right-0 w-full z-30 bg-white/95 dark:bg-[#18171C]/95 backdrop-blur-md border-t border-[#18171C]/10 dark:border-white/[0.1] pb-safe">
        <div className="mx-auto w-full max-w-6xl h-[64px] px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
          {/* Esquerda: Duração Total da Reunião (só pausa quando acionar Fim) */}
          <div className="flex flex-col min-w-0 shrink-0">
            <span className="text-[11px] font-medium text-[#18171C]/60 dark:text-[#F4F4F6]/60 leading-none mb-1 whitespace-nowrap">
              Duração Total
            </span>
            <span
              className={`font-display font-bold tabular-nums text-sm sm:text-2xl leading-none ${
                timer.phase === 'idle'
                  ? 'text-[#18171C]/55 dark:text-[#F4F4F6]/55'
                  : 'text-[#244437] dark:text-[#5EC498]'
              }`}
            >
              {formatElapsedForward(timer.meetingElapsedSeconds, true)}
            </span>
          </div>

          {/* Direita: Botões com área mínima 48x48px, espaçamento mínimo 8px, ícones 24x24px e rótulos 11-12px */}
          <div className="flex items-center justify-end gap-1.5 sm:gap-2 flex-1 sm:flex-initial min-w-0">
            {timer.phase === 'idle' && (
              <button
                type="button"
                onClick={startWholeMeeting}
                className="flex-1 sm:flex-none min-w-0 max-w-[152px] sm:max-w-none sm:min-w-[116px] min-h-[48px] h-[52px] px-2.5 sm:px-4 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white inline-flex flex-col items-center justify-center gap-0.5 transition-all active:scale-[0.98]"
              >
                <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-current shrink-0" />
                <span className="text-[11px] sm:text-xs font-semibold leading-none truncate max-w-full">
                  Começar
                </span>
              </button>
            )}

            {timer.phase === 'meeting_started' && (
              <>
                <button
                  type="button"
                  onClick={startTargetPart}
                  className="flex-1 sm:flex-none min-w-0 max-w-[132px] sm:max-w-none sm:min-w-[100px] min-h-[48px] h-[52px] px-2 sm:px-4 rounded-xl bg-[#244437] hover:bg-[#1D372C] text-white inline-flex flex-col items-center justify-center gap-0.5 transition-all active:scale-[0.98]"
                >
                  <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-current shrink-0" />
                  <span className="text-[11px] sm:text-xs font-semibold leading-none truncate max-w-full">
                    Iniciar
                  </span>
                </button>

                <button
                  type="button"
                  onClick={endWholeMeeting}
                  className="flex-1 sm:flex-none min-w-0 max-w-[132px] sm:max-w-none sm:min-w-[100px] min-h-[48px] h-[52px] px-2 sm:px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-700 dark:text-rose-300 inline-flex flex-col items-center justify-center gap-0.5 transition-all active:scale-[0.98]"
                >
                  <Square className="w-5 h-5 sm:w-6 sm:h-6 fill-current shrink-0" />
                  <span className="text-[11px] sm:text-xs font-semibold leading-none truncate max-w-full">
                    Fim
                  </span>
                </button>
              </>
            )}

            {(timer.phase === 'part_running' ||
              timer.phase === 'part_paused') && (
              <>
                {timer.phase === 'part_running' ? (
                  <button
                    type="button"
                    onClick={pauseCurrentPart}
                    className="flex-1 sm:flex-none min-w-0 sm:min-w-[88px] min-h-[48px] h-[52px] px-1.5 sm:px-3.5 rounded-xl bg-[#765528] hover:bg-[#614520] text-white inline-flex flex-col items-center justify-center gap-0.5 transition-all active:scale-[0.98]"
                  >
                    <Pause className="w-5 h-5 sm:w-6 sm:h-6 fill-current shrink-0" />
                    <span className="text-[11px] sm:text-xs font-semibold leading-none truncate max-w-full">
                      Pausar
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={resumeCurrentPart}
                    className="flex-1 sm:flex-none min-w-0 sm:min-w-[88px] min-h-[48px] h-[52px] px-1.5 sm:px-3.5 rounded-xl bg-[#244437] hover:bg-[#1D372C] text-white inline-flex flex-col items-center justify-center gap-0.5 transition-all active:scale-[0.98]"
                  >
                    <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-current shrink-0" />
                    <span className="text-[11px] sm:text-xs font-semibold leading-none truncate max-w-full">
                      Retomar
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={nextPartAndStart}
                  disabled={!hasNextTimedPart}
                  className="flex-1 sm:flex-none min-w-0 sm:min-w-[88px] min-h-[48px] h-[52px] px-1.5 sm:px-3.5 rounded-xl bg-[#2756CA]/12 hover:bg-[#2756CA]/20 dark:bg-[#2756CA]/25 dark:hover:bg-[#2756CA]/35 disabled:opacity-40 text-[#2756CA] dark:text-[#7AA2FF] inline-flex flex-col items-center justify-center gap-0.5 transition-all active:scale-[0.98]"
                >
                  <SkipForward className="w-5 h-5 sm:w-6 sm:h-6 shrink-0" />
                  <span className="text-[11px] sm:text-xs font-semibold leading-none truncate max-w-full">
                    Próximo
                  </span>
                </button>

                <button
                  type="button"
                  onClick={endWholeMeeting}
                  className="flex-1 sm:flex-none min-w-0 sm:min-w-[88px] min-h-[48px] h-[52px] px-1.5 sm:px-3.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-700 dark:text-rose-300 inline-flex flex-col items-center justify-center gap-0.5 transition-all active:scale-[0.98]"
                >
                  <Square className="w-5 h-5 sm:w-6 sm:h-6 fill-current shrink-0" />
                  <span className="text-[11px] sm:text-xs font-semibold leading-none truncate max-w-full">
                    Fim
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
      )}

      {syncModalOpen && (
        <HourglassSyncModal
          key={`${syncModalTab}-${syncModalOpen ? 'open' : 'closed'}`}
          isOpen={syncModalOpen}
          onClose={() => setSyncModalOpen(false)}
          weekTarget={syncWeekTarget}
          onChangeWeekTarget={setSyncWeekTarget}
          sessionStatus={hgSessionStatus}
          onSessionChanged={setHgSessionStatus}
          onSyncApplied={applySyncedSchedule}
          initialTab={syncModalTab}
        />
      )}
    </div>
  );
}
