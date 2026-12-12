'use client';

import React, { useMemo, useState } from 'react';
import {
  Play,
  Pause,
  SkipForward,
  RotateCcw,
  Plus,
  Minus,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Square,
  Pencil,
  Trash2,
  ArrowUp,
  ArrowDown,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  FileInput,
  Check,
  X,
} from 'lucide-react';
import { useMeeting } from './MeetingProvider';
import { SECTION_ACCENTS, SECTION_LABELS } from '@/lib/meeting-templates';
import {
  calculateMeetingForecast,
  formatClockTime,
  formatCountdown,
  formatDurationLabel,
  formatElapsedForward,
  getSemaphoreStatus,
} from '@/lib/timer-utils';
import { MeetingPart, MeetingSection } from '@/lib/types';

interface SwipeablePartRowProps {
  part: MeetingPart;
  isActive: boolean;
  isRunningThis: boolean;
  isSwipedOpen: boolean;
  warningThresholdSeconds: number;
  onOpenSwipe: (id: string) => void;
  onCloseSwipe: () => void;
  onEdit: (part: MeetingPart) => void;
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
      ? 'text-rose-600 dark:text-rose-500 animate-overtime-subtle'
      : partSemaphore === 'amber'
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-emerald-600 dark:text-emerald-400';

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
          className="w-full h-full bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 text-zinc-950 font-semibold text-xs flex flex-col items-center justify-center gap-1 transition-colors"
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
        className={`relative z-10 touch-pan-y cursor-grab active:cursor-grabbing p-3.5 sm:px-4 flex items-center justify-between gap-3 sm:gap-4 ${
          dragOffset === null
            ? 'transition-transform duration-200 ease-out'
            : ''
        } ${
          isActive
            ? 'bg-emerald-50 dark:bg-[#172821]'
            : 'bg-white hover:bg-zinc-50 dark:bg-[#131316] dark:hover:bg-[#17171B]'
        }`}
      >
        {/* Esquerda: Tempo alocado + Tema completo + Designado */}
        <div className="min-w-0 flex-1 flex items-start gap-2.5 sm:gap-3.5">
          <span
            className={`font-mono text-xs font-semibold tabular-nums px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-white/[0.04] shrink-0 mt-0.5 ${
              isActive
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            {formatDurationLabel(part.durationSeconds)}
          </span>

          <div className="min-w-0 flex-1 space-y-0.5">
            <p
              className={`text-sm sm:text-[15px] font-medium leading-snug break-words ${
                isActive
                  ? 'text-zinc-950 dark:text-white'
                  : part.completed
                    ? 'text-zinc-500 dark:text-zinc-400'
                    : 'text-zinc-900 dark:text-zinc-100'
              }`}
            >
              {part.title}
            </p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-snug break-words">
              {part.assignee}
              {part.assistant ? ` · ${part.assistant}` : ''}
            </p>
          </div>
        </div>

        {/* Direita: Cronômetros individuais alinhados no canto direito */}
        <div className="shrink-0 flex flex-col items-end justify-center text-right ml-auto">
          <span
            title="Tempo decorrido da parte"
            className={`font-mono font-bold tabular-nums text-base sm:text-xl leading-none ${
              isRunningThis
                ? 'text-zinc-950 dark:text-white'
                : part.actualSeconds > 0
                  ? 'text-zinc-800 dark:text-zinc-100'
                  : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            {formatElapsedForward(part.actualSeconds)}
          </span>

          <span
            title="Tempo restante (reverso)"
            className={`font-mono font-semibold tabular-nums text-xs sm:text-sm leading-none mt-1.5 ${reverseColor}`}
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
    showMeetingSelector,
    setShowMeetingSelector,
    setChairmanSubTab,
    setSettingsSubSection,
    meetings,
    settings,
    timer,
    visibleParts,
    currentPart,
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
    togglePartPlayPause,
    updatePart,
    addPart,
    removePart,
    movePart,
    weekSyncNotice,
    dismissWeekSyncNotice,
    nowMs,
  } = useMeeting();

  const [swipedPartId, setSwipedPartId] = useState<string | null>(null);
  const [editingPartId, setEditingPartId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    title: string;
    assignee: string;
    assistant: string;
    minutes: number;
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
    minutes: number;
    section: MeetingSection;
    isChairmanPart: boolean;
  }>({
    title: '',
    assignee: '',
    assistant: '',
    minutes: 5,
    section: 'vida_crista',
    isChairmanPart: false,
  });

  const activeMeetingType = timer.selectedMeeting;

  const groupedParts = useMemo(() => {
    if (!activeMeetingType) return [];
    const groups: { section: MeetingSection; items: MeetingPart[] }[] = [];
    for (const part of visibleParts) {
      const last = groups[groups.length - 1];
      if (last && last.section === part.section) {
        last.items.push(part);
      } else {
        groups.push({ section: part.section, items: [part] });
      }
    }
    return groups;
  }, [visibleParts, activeMeetingType]);

  const scheduledStartHHMM =
    activeMeetingType === 'weekend'
      ? settings.weekendStartTime
      : settings.midweekStartTime;

  const forecast = useMemo(() => {
    return calculateMeetingForecast(
      visibleParts,
      timer.activePartIndex,
      currentPart?.actualSeconds ?? 0,
      scheduledStartHHMM,
      nowMs
    );
  }, [
    visibleParts,
    timer.activePartIndex,
    currentPart?.actualSeconds,
    scheduledStartHHMM,
    nowMs,
  ]);

  // Lista para escolher qual reunião cronometrar: Meio de Semana ou Fim de Semana
  if (showMeetingSelector || !activeMeetingType) {
    const midweekTotalMin = Math.round(
      meetings.midweek.parts.reduce((s, p) => s + p.durationSeconds, 0) / 60
    );
    const weekendTotalMin = Math.round(
      meetings.weekend.parts.reduce((s, p) => s + p.durationSeconds, 0) / 60
    );

    const renderSyncBanner = () => {
      if (!weekSyncNotice) return null;
      if (weekSyncNotice.status === 'missing') {
        return (
          <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                  Designações da semana pendentes
                </p>
                <p className="text-xs text-amber-800 dark:text-amber-100/80 leading-relaxed">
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
              className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 sm:ml-auto transition-colors"
            >
              <FileInput className="w-4 h-4" />
              <span>Baixar e Extrair</span>
            </button>
          </div>
        );
      }

      return (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-300 dark:border-emerald-500/25 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <p className="text-xs text-emerald-900 dark:text-emerald-200 leading-snug">
              {weekSyncNotice.message}
            </p>
          </div>
          <button
            type="button"
            onClick={dismissWeekSyncNotice}
            aria-label="Fechar aviso"
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-emerald-700 dark:text-emerald-300/80 hover:text-zinc-900 dark:hover:text-white hover:bg-emerald-500/10 dark:hover:bg-white/[0.06] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      );
    };

    return (
      <div className="space-y-6">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-white">
            Modo Presidente
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Escolha qual reunião deseja cronometrar agora.
          </p>
        </div>

        {renderSyncBanner()}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => selectMeeting('midweek')}
            className="text-left p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#1A1A1D] border border-zinc-200 dark:border-white/[0.08] hover:border-emerald-500/50 dark:hover:border-emerald-500/40 hover:bg-zinc-50 dark:hover:bg-[#1F1F23] shadow-xs dark:shadow-none transition-all active:scale-[0.99] flex flex-col justify-between gap-5"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="w-10 h-10 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <BookOpen className="w-5 h-5" />
                </div>
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 tabular-nums">
                  Início previsto · {settings.midweekStartTime}
                </span>
              </div>

              <div>
                <h2 className="font-display text-xl font-semibold text-zinc-900 dark:text-white">
                  Reunião do Meio de Semana
                </h2>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
                  Nossa Vida e Ministério Cristão
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-zinc-200/80 dark:border-white/[0.06] flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
              <span>
                {meetings.midweek.dateLabel} · {meetings.midweek.parts.length}{' '}
                partes · {midweekTotalMin} min
              </span>
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                {timer.selectedMeeting === 'midweek' && timer.phase !== 'idle'
                  ? 'Em andamento'
                  : 'Selecionar →'}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => selectMeeting('weekend')}
            className="text-left p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#1A1A1D] border border-zinc-200 dark:border-white/[0.08] hover:border-emerald-500/50 dark:hover:border-emerald-500/40 hover:bg-zinc-50 dark:hover:bg-[#1F1F23] shadow-xs dark:shadow-none transition-all active:scale-[0.99] flex flex-col justify-between gap-5"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <CalendarDays className="w-5 h-5" />
                </div>
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 tabular-nums">
                  Início previsto · {settings.weekendStartTime}
                </span>
              </div>

              <div>
                <h2 className="font-display text-xl font-semibold text-zinc-900 dark:text-white">
                  Reunião do Fim de Semana
                </h2>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
                  Discurso Público e Estudo de A Sentinela
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-zinc-200/80 dark:border-white/[0.06] flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
              <span>
                {meetings.weekend.dateLabel} · {meetings.weekend.parts.length}{' '}
                partes · {weekendTotalMin} min
              </span>
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                {timer.selectedMeeting === 'weekend' && timer.phase !== 'idle'
                  ? 'Em andamento'
                  : 'Selecionar →'}
              </span>
            </div>
          </button>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#18181B] border border-zinc-200 dark:border-white/[0.07] shadow-xs dark:shadow-none flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <p className="text-sm font-medium text-zinc-900 dark:text-white">
              Deseja carregar a programação da semana direto do Hourglass?
            </p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Cole o texto/HTML ou envie CSV, PDF ou JSON para preencher nomes e tempos automaticamente.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSettingsSubSection('importar');
              setChairmanSubTab('configuracoes');
            }}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 dark:bg-[#26262B] dark:hover:bg-[#303036] text-zinc-900 dark:text-white text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors sm:ml-auto"
          >
            <FileInput className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Importar Designações</span>
          </button>
        </div>
      </div>
    );
  }

  const startEditingPart = (part: MeetingPart) => {
    setSwipedPartId(null);
    setEditingPartId(part.id);
    setEditDraft({
      title: part.title,
      assignee: part.assignee,
      assistant: part.assistant || '',
      minutes: Math.max(1, Math.round(part.durationSeconds / 60)),
      section: part.section,
      isChairmanPart: Boolean(part.isChairmanPart),
    });
  };

  const saveEditingPart = (partId: string) => {
    if (!editDraft || !activeMeetingType) return;
    updatePart(activeMeetingType, partId, {
      title: editDraft.title.trim() || 'Parte',
      assignee: editDraft.assignee.trim() || 'A designar',
      assistant: editDraft.assistant.trim() || undefined,
      durationSeconds: Math.max(1, editDraft.minutes) * 60,
      originalDurationSeconds: Math.max(1, editDraft.minutes) * 60,
      section: editDraft.section,
      isChairmanPart: editDraft.isChairmanPart,
    });
    setEditingPartId(null);
    setEditDraft(null);
  };

  const handleAddNewPart = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMeetingType) return;
    addPart(activeMeetingType, {
      section: newPartDraft.section,
      title: newPartDraft.title.trim() || 'Nova Parte',
      assignee: newPartDraft.assignee.trim() || 'A designar',
      assistant: newPartDraft.assistant.trim() || undefined,
      durationSeconds: Math.max(1, newPartDraft.minutes) * 60,
      isChairmanPart: newPartDraft.isChairmanPart,
    });
    setNewPartDraft({
      title: '',
      assignee: '',
      assistant: '',
      minutes: 5,
      section: activeMeetingType === 'midweek' ? 'vida_crista' : 'sentinela',
      isChairmanPart: false,
    });
    setAddFormLocation(null);
  };

  const sectionOptionsForType: MeetingSection[] =
    activeMeetingType === 'midweek'
      ? ['abertura', 'tesouros', 'ministerio', 'vida_crista', 'encerramento']
      : ['abertura', 'discurso_publico', 'sentinela', 'encerramento'];

  const renderAddPartForm = () => (
    <form
      onSubmit={handleAddNewPart}
      className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#131316] border border-zinc-200 dark:border-white/[0.08] space-y-3"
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
          className="sm:col-span-2 min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#1A1A1E] border border-zinc-300 dark:border-white/10 text-sm text-zinc-900 dark:text-white"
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
          placeholder="Nome do designado"
          className="min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#1A1A1E] border border-zinc-300 dark:border-white/10 text-sm text-zinc-900 dark:text-white"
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
          placeholder="Ajudante / Leitor (opcional)"
          className="min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#1A1A1E] border border-zinc-300 dark:border-white/10 text-sm text-zinc-900 dark:text-white"
        />
        <div className="flex items-center gap-2">
          <label className="text-xs text-zinc-600 dark:text-zinc-400">
            Minutos:
          </label>
          <input
            type="number"
            min={1}
            max={120}
            value={newPartDraft.minutes}
            onChange={(e) =>
              setNewPartDraft({
                ...newPartDraft,
                minutes: Number(e.target.value) || 5,
              })
            }
            className="w-20 min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#1A1A1E] border border-zinc-300 dark:border-white/10 text-sm text-zinc-900 dark:text-white font-mono tabular-nums"
          />
        </div>
        <select
          value={newPartDraft.section}
          onChange={(e) =>
            setNewPartDraft({
              ...newPartDraft,
              section: e.target.value as MeetingSection,
            })
          }
          className="min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#1A1A1E] border border-zinc-300 dark:border-white/10 text-sm text-zinc-900 dark:text-white"
        >
          {sectionOptionsForType.map((sec) => (
            <option key={sec} value={sec}>
              {SECTION_LABELS[sec]}
            </option>
          ))}
        </select>
      </div>
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setAddFormLocation(null)}
          className="min-h-[40px] px-3.5 rounded-lg bg-zinc-200 hover:bg-zinc-300 dark:bg-[#242429] dark:hover:bg-[#2F2F36] text-zinc-800 dark:text-zinc-300 text-xs font-medium"
        >
          Cancelar
        </button>
        <button
          type="submit"
          className="min-h-[40px] px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold"
        >
          Adicionar Parte
        </button>
      </div>
    </form>
  );

  return (
    <div className="space-y-5">
      {/* Top Meeting Bar: Informações à esquerda, todos os botões alinhados ao canto direito */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-zinc-200 dark:border-white/[0.08]">
        {/* Esquerda: Hora atual + Previsão de Término */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs sm:text-sm min-w-0">
          <div className="flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300">
            <Clock className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
            <span className="text-zinc-500 dark:text-zinc-400">Agora:</span>
            <span className="font-mono font-semibold tabular-nums text-zinc-900 dark:text-white">
              {formatClockTime(new Date(nowMs))}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {forecast.status === 'late' ? (
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}
            <span className="text-zinc-500 dark:text-zinc-400">Previsão:</span>
            <span className="font-mono font-semibold tabular-nums text-zinc-900 dark:text-white">
              {forecast.estimatedEndTime}
            </span>
            <span
              className={`font-medium tabular-nums ${
                forecast.status === 'late'
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {forecast.status === 'late'
                ? `(+${forecast.deltaMinutes} min atrasada)`
                : forecast.status === 'ahead'
                  ? `(${Math.abs(forecast.deltaMinutes)} min adiantada)`
                  : '(No horário)'}
            </span>
          </div>
        </div>

        {/* Direita: Todos os botões da barra no canto direito */}
        <div className="flex items-center justify-end gap-2 flex-wrap ml-auto">
          <button
            type="button"
            onClick={() => setShowMeetingSelector(true)}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white hover:bg-zinc-100 dark:bg-[#1E1E22] dark:hover:bg-[#27272C] border border-zinc-200 dark:border-transparent text-zinc-800 dark:text-zinc-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Reuniões</span>
          </button>

          <div className="inline-flex items-center p-1 rounded-xl bg-white dark:bg-[#1A1A1D] border border-zinc-200 dark:border-white/[0.06]">
            <button
              type="button"
              onClick={() => selectMeeting('midweek')}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                activeMeetingType === 'midweek'
                  ? 'bg-zinc-900 text-white dark:bg-[#2C2C32] dark:text-white'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              Meio de Semana
            </button>
            <button
              type="button"
              onClick={() => selectMeeting('weekend')}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                activeMeetingType === 'weekend'
                  ? 'bg-zinc-900 text-white dark:bg-[#2C2C32] dark:text-white'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              Fim de Semana
            </button>
          </div>

          <button
            type="button"
            onClick={() => resetMeetingTimers(activeMeetingType)}
            title="Zerar todos os cronômetros mantendo os nomes dos designados"
            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white hover:bg-zinc-100 dark:bg-[#202026] dark:hover:bg-[#2B2B33] border border-zinc-200 dark:border-white/[0.08] text-zinc-800 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {weekSyncNotice && weekSyncNotice.status === 'missing' && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                Designações da semana pendentes
              </p>
              <p className="text-xs text-amber-800 dark:text-amber-100/80 leading-relaxed">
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
            className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 sm:ml-auto transition-colors"
          >
            <FileInput className="w-4 h-4" />
            <span>Baixar e Extrair</span>
          </button>
        </div>
      )}

      {weekSyncNotice && weekSyncNotice.status === 'auto_applied' && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-300 dark:border-emerald-500/25 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <p className="text-xs text-emerald-900 dark:text-emerald-200 leading-snug">
              {weekSyncNotice.message}
            </p>
          </div>
          <button
            type="button"
            onClick={dismissWeekSyncNotice}
            aria-label="Fechar aviso"
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-emerald-700 dark:text-emerald-300/80 hover:text-zinc-900 dark:hover:text-white hover:bg-emerald-500/10 dark:hover:bg-white/[0.06] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Lista de Partes: Cabeçalho amplo com data da reunião e texto/tema da semana */}
      <section className="rounded-2xl bg-white dark:bg-[#17171A] border border-zinc-200 dark:border-white/[0.08] shadow-xs dark:shadow-none p-3.5 sm:p-5 space-y-4">
        <div className="pb-3.5 border-b border-zinc-200/80 dark:border-white/[0.07] space-y-1.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Partes da Reunião
          </h3>
          {(() => {
            const rawLabel = meetings[activeMeetingType].dateLabel;
            const splitParts = rawLabel.split(/\s*\|\s*/);
            if (splitParts.length >= 2) {
              const meetingDate = splitParts[0];
              const weekText = splitParts.slice(1).join(' | ');
              return (
                <p className="font-display text-lg sm:text-2xl font-bold tracking-tight leading-snug break-words">
                  <span className="text-zinc-900 dark:text-white">
                    {meetingDate}
                  </span>
                  <span className="text-zinc-400 dark:text-zinc-500 mx-2 font-normal">
                    |
                  </span>
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {weekText}
                  </span>
                </p>
              );
            }
            return (
              <p className="font-display text-lg sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-white leading-snug break-words">
                {rawLabel}
              </p>
            );
          })()}
        </div>

        <div className="space-y-5">
          {groupedParts.map((group) => (
            <div key={group.section} className="space-y-2">
              <div className="px-1">
                <span
                  className={`text-xs font-semibold ${SECTION_ACCENTS[group.section]}`}
                >
                  {SECTION_LABELS[group.section]}
                </span>
              </div>

              <div className="divide-y divide-zinc-200/80 dark:divide-white/[0.06] rounded-xl bg-white dark:bg-[#131316] border border-zinc-200 dark:border-white/[0.06] overflow-hidden">
                {group.items.map((part) => {
                  const isActive = currentPart?.id === part.id;
                  const isRunningThis =
                    isActive && timer.phase === 'part_running';
                  const isEditing = editingPartId === part.id;

                  if (isEditing && editDraft) {
                    return (
                      <div
                        key={part.id}
                        className="p-3.5 sm:p-4 space-y-3.5 bg-zinc-50 dark:bg-[#1B1B20]"
                      >
                        {/* Controles individuais do cronômetro movidos para dentro da edição */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-200 dark:border-white/[0.07]">
                          <div className="text-xs text-zinc-600 dark:text-zinc-400">
                            Tempo decorrido:{' '}
                            <span className="font-mono font-semibold text-zinc-900 dark:text-white tabular-nums">
                              {formatElapsedForward(part.actualSeconds)}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-1.5 ml-auto">
                            <button
                              type="button"
                              onClick={() => togglePartPlayPause(part.id)}
                              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                                isRunningThis
                                  ? 'bg-amber-500 text-zinc-950 hover:bg-amber-400'
                                  : 'bg-zinc-200 text-emerald-700 hover:bg-zinc-300 dark:bg-[#26262E] dark:text-emerald-400 dark:hover:bg-[#30303A]'
                              }`}
                            >
                              {isRunningThis ? (
                                <>
                                  <Pause className="w-3.5 h-3.5 fill-current" />
                                  <span>Pausar parte</span>
                                </>
                              ) : (
                                <>
                                  <Play className="w-3.5 h-3.5 fill-current" />
                                  <span>Iniciar parte</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                adjustPartMinutes(part.id, -1);
                                setEditDraft((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        minutes: Math.max(1, prev.minutes - 1),
                                      }
                                    : prev
                                );
                              }}
                              aria-label="Subtrair 1 minuto"
                              className="min-h-[38px] px-2.5 rounded-lg bg-zinc-200 hover:bg-zinc-300 dark:bg-[#242429] dark:hover:bg-[#2F2F36] text-zinc-800 dark:text-zinc-200 text-xs font-medium inline-flex items-center gap-1"
                            >
                              <Minus className="w-3.5 h-3.5" />
                              <span>1 min</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                adjustPartMinutes(part.id, 1);
                                setEditDraft((prev) =>
                                  prev
                                    ? { ...prev, minutes: prev.minutes + 1 }
                                    : prev
                                );
                              }}
                              aria-label="Adicionar 1 minuto"
                              className="min-h-[38px] px-2.5 rounded-lg bg-zinc-200 hover:bg-zinc-300 dark:bg-[#242429] dark:hover:bg-[#2F2F36] text-zinc-800 dark:text-zinc-200 text-xs font-medium inline-flex items-center gap-1"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>1 min</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => resetPartTimer(part.id)}
                              aria-label={`Reiniciar cronômetro de ${part.title}`}
                              className="min-h-[38px] px-2.5 rounded-lg bg-zinc-200 hover:bg-zinc-300 dark:bg-[#242429] dark:hover:bg-[#2F2F36] text-amber-700 dark:text-amber-400 text-xs font-medium inline-flex items-center gap-1"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Zerar</span>
                            </button>
                          </div>
                        </div>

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
                            className="sm:col-span-2 min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#121214] border border-zinc-300 dark:border-white/10 text-sm text-zinc-900 dark:text-white"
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
                            placeholder="Designado"
                            className="min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#121214] border border-zinc-300 dark:border-white/10 text-sm text-zinc-900 dark:text-white"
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
                            placeholder="Ajudante / Leitor (opcional)"
                            className="min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#121214] border border-zinc-300 dark:border-white/10 text-sm text-zinc-900 dark:text-white"
                          />
                          <div className="flex items-center gap-2">
                            <label className="text-xs text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                              Minutos:
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={120}
                              value={editDraft.minutes}
                              onChange={(e) =>
                                setEditDraft({
                                  ...editDraft,
                                  minutes: Number(e.target.value) || 1,
                                })
                              }
                              className="w-20 min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#121214] border border-zinc-300 dark:border-white/10 text-sm text-zinc-900 dark:text-white font-mono tabular-nums"
                            />
                          </div>
                          <select
                            value={editDraft.section}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                section: e.target.value as MeetingSection,
                              })
                            }
                            className="min-h-[40px] px-3 rounded-lg bg-white dark:bg-[#121214] border border-zinc-300 dark:border-white/10 text-sm text-zinc-900 dark:text-white"
                          >
                            {sectionOptionsForType.map((sec) => (
                              <option key={sec} value={sec}>
                                {SECTION_LABELS[sec]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                movePart(activeMeetingType, part.id, 'up')
                              }
                              aria-label="Mover para cima"
                              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg bg-zinc-200 dark:bg-[#242429] text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white"
                            >
                              <ArrowUp className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                movePart(activeMeetingType, part.id, 'down')
                              }
                              aria-label="Mover para baixo"
                              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg bg-zinc-200 dark:bg-[#242429] text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white"
                            >
                              <ArrowDown className="w-4 h-4" />
                            </button>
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
                              className="min-h-[38px] px-3 rounded-lg bg-zinc-200 dark:bg-[#242429] text-zinc-800 dark:text-zinc-300 text-xs font-medium inline-flex items-center gap-1"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>Cancelar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => saveEditingPart(part.id)}
                              className="min-h-[38px] px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1"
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
                    />
                  );
                })}
              </div>

              {activeMeetingType === 'midweek' &&
                group.section === 'ministerio' &&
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
                        minutes: 5,
                        section: 'ministerio',
                        isChairmanPart: false,
                      });
                      setAddFormLocation('ministerio');
                    }}
                    className="w-full min-h-[44px] rounded-xl border border-dashed border-zinc-300 dark:border-white/[0.14] hover:border-zinc-400 dark:hover:border-white/[0.28] text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white text-xs font-medium flex items-center justify-center gap-2 transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Adicionar Parte Manualmente</span>
                  </button>
                ))}
            </div>
          ))}
        </div>

        {addFormLocation === 'bottom' ? (
          renderAddPartForm()
        ) : (
          <button
            type="button"
            onClick={() => {
              setNewPartDraft({
                title: '',
                assignee: '',
                assistant: '',
                minutes: 5,
                section:
                  activeMeetingType === 'midweek'
                    ? 'vida_crista'
                    : 'sentinela',
                isChairmanPart: false,
              });
              setAddFormLocation('bottom');
            }}
            className="w-full min-h-[44px] rounded-xl border border-dashed border-zinc-300 dark:border-white/[0.14] hover:border-zinc-400 dark:hover:border-white/[0.28] text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white text-xs font-medium flex items-center justify-center gap-2 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Adicionar Parte Manualmente</span>
          </button>
        )}
      </section>

      {/* Barra Fixa no Final da Página: Cronômetro Total da Reunião (indo para frente) + Botões de Fluxo à Direita */}
      <div className="fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-[#17171B]/95 backdrop-blur-md border-t border-zinc-200 dark:border-white/[0.1] px-4 sm:px-6 py-3 pb-safe">
        <div className="mx-auto max-w-6xl flex items-center justify-between gap-3">
          {/* Esquerda: Duração Total da Reunião (só pausa quando acionar Fim) */}
          <div className="flex flex-col min-w-0">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 leading-none mb-1">
              Duração Total
            </span>
            <span
              className={`font-mono font-bold tabular-nums text-xl sm:text-2xl leading-none ${
                timer.phase === 'idle'
                  ? 'text-zinc-500 dark:text-zinc-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {formatElapsedForward(timer.meetingElapsedSeconds, true)}
            </span>
          </div>

          {/* Direita: Botões conforme o estado da reunião */}
          <div className="flex items-center gap-2 flex-wrap justify-end">
            {timer.phase === 'idle' && (
              <button
                type="button"
                onClick={startWholeMeeting}
                className="min-h-[46px] px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-sm font-semibold inline-flex items-center gap-2 transition-all active:scale-[0.98] whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Começar Reunião</span>
              </button>
            )}

            {timer.phase === 'meeting_started' && (
              <>
                <button
                  type="button"
                  onClick={startTargetPart}
                  className="min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-all active:scale-[0.98] whitespace-nowrap"
                >
                  <Play className="w-4 h-4 fill-current shrink-0" />
                  <span>Começar parte: Discurso</span>
                </button>

                <button
                  type="button"
                  onClick={endWholeMeeting}
                  className="min-h-[46px] px-4 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-all active:scale-[0.98] whitespace-nowrap"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Parar (Fim)</span>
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
                    className="min-h-[46px] px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-all active:scale-[0.98] whitespace-nowrap"
                  >
                    <Pause className="w-4 h-4 fill-current" />
                    <span>Pausar</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={resumeCurrentPart}
                    className="min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-all active:scale-[0.98] whitespace-nowrap"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Retomar</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={nextPartAndStart}
                  disabled={timer.activePartIndex >= visibleParts.length - 1}
                  className="min-h-[46px] px-4 py-2.5 rounded-xl bg-zinc-200 hover:bg-zinc-300 dark:bg-[#27272F] dark:hover:bg-[#32323C] disabled:opacity-40 text-zinc-900 dark:text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-all active:scale-[0.98] whitespace-nowrap"
                >
                  <SkipForward className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Próximo</span>
                </button>

                <button
                  type="button"
                  onClick={endWholeMeeting}
                  className="min-h-[46px] px-4 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-all active:scale-[0.98] whitespace-nowrap"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Fim</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
