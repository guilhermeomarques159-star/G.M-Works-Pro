'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Music, Plus, Search, Trash2 } from 'lucide-react';
import { useMeeting } from './MeetingProvider';
import {
  DELETED_S99_SENTINEL,
  S99_TALK_THEMES,
  getMergedS99Themes,
  loadStoredS99Overrides,
  normalizeOutlineNumber,
  saveStoredS99Overrides,
} from '@/lib/s99-talk-themes';
import {
  DEFAULT_SONGS_CATALOG,
  DELETED_SONG_SENTINEL,
  getMergedSongsCatalog,
  loadStoredSongOverrides,
  normalizeSongNumber,
  saveStoredSongOverrides,
} from '@/lib/songs-catalog';

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const SWIPE_REVEAL_PX = 76;
const SWIPE_OPEN_THRESHOLD_PX = 34;

interface SwipeableCatalogRowProps {
  num: string;
  value: string;
  isOpen: boolean;
  onStartSwipe: (num: string) => void;
  onOpen: (num: string) => void;
  onClose: () => void;
  onChange: (value: string) => void;
  onBlur: (value: string) => void;
  onDelete: () => void;
  inputAriaLabel: string;
  deleteAriaLabel: string;
}

function SwipeableCatalogRow({
  num,
  value,
  isOpen,
  onStartSwipe,
  onOpen,
  onClose,
  onChange,
  onBlur,
  onDelete,
  inputAriaLabel,
  deleteAriaLabel,
}: SwipeableCatalogRowProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragOffset, setDragOffset] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const suppressClickRef = useRef(false);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    baseOffset: number;
    lockedHorizontal: boolean;
    cancelled: boolean;
  } | null>(null);

  const currentOffset =
    dragOffset !== null ? dragOffset : isOpen ? -SWIPE_REVEAL_PX : 0;
  const revealedPx = Math.max(0, -currentOffset);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;

    // Se o usuário já está editando o campo e seleciona texto dentro dele com mouse, não interceptar
    if (
      e.pointerType === 'mouse' &&
      document.activeElement === inputRef.current &&
      e.target === inputRef.current
    ) {
      return;
    }

    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseOffset: isOpen ? -SWIPE_REVEAL_PX : 0,
      lockedHorizontal: false,
      cancelled: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state || state.pointerId !== e.pointerId || state.cancelled) return;

    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;

    if (!state.lockedHorizontal) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        state.cancelled = true;
        return;
      }
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        if (dx > 0 && state.baseOffset === 0) {
          return;
        }
        state.lockedHorizontal = true;
        setDragging(true);
        if (document.activeElement === inputRef.current) {
          inputRef.current?.blur();
        }
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore pointer capture fallback
        }
        onStartSwipe(num);
      } else {
        return;
      }
    }

    const nextOffset = Math.max(
      -SWIPE_REVEAL_PX,
      Math.min(0, state.baseOffset + dx)
    );
    setDragOffset(nextOffset);
  };

  const finishSwipe = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;

    if (state.lockedHorizontal) {
      suppressClickRef.current = true;
      setTimeout(() => {
        suppressClickRef.current = false;
      }, 120);

      const dx = e.clientX - state.startX;
      const finalOffset = Math.max(
        -SWIPE_REVEAL_PX,
        Math.min(0, state.baseOffset + dx)
      );
      if (finalOffset <= -SWIPE_OPEN_THRESHOLD_PX) {
        onOpen(num);
      } else {
        onClose();
      }
    }

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    dragStateRef.current = null;
    setDragging(false);
    setDragOffset(null);
  };

  return (
    <div className="relative overflow-hidden rounded-xl min-w-0">
      {/* Botão de lixeira por trás revelado ao arrastar para a esquerda */}
      <div
        className={`absolute inset-y-0 right-0 w-[76px] flex items-center justify-end transition-opacity duration-150 ${
          revealedPx > 4 ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        aria-hidden={revealedPx <= 4}
      >
        <button
          type="button"
          onClick={onDelete}
          aria-label={deleteAriaLabel}
          title="Apagar da lista"
          tabIndex={isOpen ? 0 : -1}
          className="w-[70px] h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white flex items-center justify-center transition-colors shadow-xs"
        >
          <Trash2 className="w-5 h-5" />
        </button>
      </div>

      {/* Linha da frente uniforme: Número + Tema */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishSwipe}
        onPointerCancel={finishSwipe}
        style={{ transform: `translateX(${currentOffset}px)` }}
        className={`relative z-10 flex items-center gap-2 min-w-0 bg-white dark:bg-[#18171C] touch-pan-y select-none ${
          dragging ? '' : 'transition-transform duration-200 ease-out'
        }`}
      >
        <span className="min-w-[54px] sm:min-w-[60px] h-[44px] px-2.5 rounded-xl bg-[#2756CA]/10 dark:bg-[#7AA2FF]/15 text-[#2756CA] dark:text-[#7AA2FF] font-display font-bold text-sm tabular-nums flex items-center justify-center shrink-0 cursor-grab active:cursor-grabbing">
          {num}
        </span>
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={(e) => onBlur(e.target.value)}
          onClick={(e) => {
            if (suppressClickRef.current) {
              e.preventDefault();
              inputRef.current?.blur();
              return;
            }
            if (isOpen) {
              e.preventDefault();
              onClose();
              inputRef.current?.blur();
            }
          }}
          aria-label={inputAriaLabel}
          className="flex-1 min-w-0 h-[44px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08] focus:outline-none focus:ring-2 focus:ring-[#2756CA]/35 text-base text-[#18171C] dark:text-[#F4F4F6]"
        />
      </div>
    </div>
  );
}

export function OutlinesListPanel() {
  const { s99Overrides, refreshTalkThemesFromS99 } = useMeeting();
  const [searchQuery, setSearchQuery] = useState('');
  const [newNumber, setNewNumber] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [openSwipeNum, setOpenSwipeNum] = useState<string | null>(null);
  const commitTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>(
    {}
  );
  const pendingOutlinesFlushRef = useRef(false);

  useEffect(() => {
    const timers = commitTimersRef.current;
    return () => {
      Object.values(timers).forEach((t) => clearTimeout(t));
      if (pendingOutlinesFlushRef.current) {
        refreshTalkThemesFromS99(loadStoredS99Overrides());
      }
    };
  }, [refreshTalkThemesFromS99]);

  const mergedCatalog = useMemo(
    () => getMergedS99Themes(s99Overrides),
    [s99Overrides]
  );

  const sortedEntries = useMemo(() => {
    return Object.entries(mergedCatalog).sort(
      ([numA], [numB]) => Number(numA) - Number(numB)
    );
  }, [mergedCatalog]);

  const filteredEntries = useMemo(() => {
    const q = normalizeSearch(searchQuery);
    if (!q) return sortedEntries;
    return sortedEntries.filter(([num, title]) => {
      const currentTitle = drafts[num] ?? title;
      return num.includes(q) || normalizeSearch(currentTitle).includes(q);
    });
  }, [sortedEntries, searchQuery, drafts]);

  const commitOutlineTitle = (num: string, rawValue: string) => {
    if (commitTimersRef.current[num]) {
      clearTimeout(commitTimersRef.current[num]);
      delete commitTimersRef.current[num];
    }

    const trimmed = rawValue.trim();
    if (!trimmed) {
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[num];
        return copy;
      });
      return;
    }

    const nextOverrides = { ...loadStoredS99Overrides() };
    if (S99_TALK_THEMES[num] === trimmed) {
      delete nextOverrides[num];
    } else {
      nextOverrides[num] = trimmed;
    }

    saveStoredS99Overrides(nextOverrides);
    pendingOutlinesFlushRef.current = false;
    refreshTalkThemesFromS99(nextOverrides);
    setDrafts((prev) => {
      const copy = { ...prev };
      delete copy[num];
      return copy;
    });
  };

  const handleInlineChange = (num: string, value: string) => {
    setDrafts((prev) => ({ ...prev, [num]: value }));
    const trimmed = value.trim();
    if (trimmed) {
      const nextOverrides = { ...loadStoredS99Overrides() };
      if (S99_TALK_THEMES[num] === trimmed) {
        delete nextOverrides[num];
      } else {
        nextOverrides[num] = trimmed;
      }
      saveStoredS99Overrides(nextOverrides);
      pendingOutlinesFlushRef.current = true;
    }
    if (commitTimersRef.current[num]) {
      clearTimeout(commitTimersRef.current[num]);
    }
    commitTimersRef.current[num] = setTimeout(() => {
      commitOutlineTitle(num, value);
    }, 350);
  };

  const handleAddOutline = () => {
    const normNum = normalizeOutlineNumber(newNumber);
    const trimmedTitle = newTitle.trim();
    if (!normNum || !trimmedTitle) return;

    const nextOverrides = { ...loadStoredS99Overrides() };
    if (S99_TALK_THEMES[normNum] === trimmedTitle) {
      delete nextOverrides[normNum];
    } else {
      nextOverrides[normNum] = trimmedTitle;
    }

    saveStoredS99Overrides(nextOverrides);
    pendingOutlinesFlushRef.current = false;
    refreshTalkThemesFromS99(nextOverrides);
    setDrafts((prev) => {
      const copy = { ...prev };
      delete copy[normNum];
      return copy;
    });
    setOpenSwipeNum(null);
    setNewNumber('');
    setNewTitle('');
  };

  const handleDeleteOutline = (num: string) => {
    if (commitTimersRef.current[num]) {
      clearTimeout(commitTimersRef.current[num]);
      delete commitTimersRef.current[num];
    }
    const nextOverrides = { ...loadStoredS99Overrides() };
    if (num in S99_TALK_THEMES) {
      nextOverrides[num] = DELETED_S99_SENTINEL;
    } else {
      delete nextOverrides[num];
    }
    saveStoredS99Overrides(nextOverrides);
    pendingOutlinesFlushRef.current = false;
    refreshTalkThemesFromS99(nextOverrides);
    setDrafts((prev) => {
      const copy = { ...prev };
      delete copy[num];
      return copy;
    });
    setOpenSwipeNum(null);
  };

  const normNewNum = normalizeOutlineNumber(newNumber);
  const existsAlready = Boolean(normNewNum && normNewNum in mergedCatalog);

  return (
    <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#18171C]/10 dark:border-white/[0.07]">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-bold text-[#18171C] dark:text-[#F4F4F6] flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-[#2756CA] dark:text-[#7AA2FF] shrink-0" />
            <span>Esboços de Discursos</span>
          </h2>
          <p className="text-xs sm:text-sm text-[#18171C]/65 dark:text-[#F4F4F6]/65 mt-0.5">
            Escreva diretamente em qualquer tema para modificar ou adicione novos acima. Arraste para a esquerda para apagar.
          </p>
        </div>
        <span className="self-start sm:self-auto px-3 py-1 rounded-lg bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08] text-xs font-semibold tabular-nums text-[#18171C]/80 dark:text-[#F4F4F6]/80 shrink-0">
          {sortedEntries.length} esboços
        </span>
      </div>

      {/* Adicionar novo esboço escrevendo */}
      <div className="p-3 rounded-xl bg-[#F4F4F6]/80 dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08] space-y-2">
        <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#18171C]/65 dark:text-[#F4F4F6]/65">
          Adicionar novo esboço
        </span>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <input
            type="text"
            inputMode="numeric"
            value={newNumber}
            onChange={(e) => setNewNumber(e.target.value.replace(/\D/g, ''))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddOutline();
              }
            }}
            placeholder="Nº"
            aria-label="Número do novo esboço"
            className="w-full sm:w-24 h-[44px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-base font-display font-semibold tabular-nums text-[#18171C] dark:text-[#F4F4F6] box-border"
          />
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddOutline();
              }
            }}
            placeholder="Escreva o tema do esboço..."
            aria-label="Tema do novo esboço"
            className="flex-1 min-w-0 h-[44px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-base text-[#18171C] dark:text-[#F4F4F6] box-border"
          />
          <button
            type="button"
            onClick={handleAddOutline}
            disabled={!normNewNum || !newTitle.trim()}
            className="min-h-[44px] px-4 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] disabled:opacity-45 disabled:pointer-events-none text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors shrink-0 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{existsAlready ? 'Atualizar' : 'Adicionar'}</span>
          </button>
        </div>
      </div>

      {/* Busca */}
      <div className="relative min-w-0">
        <Search className="w-4 h-4 text-[#18171C]/45 dark:text-[#F4F4F6]/45 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Buscar por número ou tema do esboço..."
          aria-label="Buscar esboço"
          className="w-full min-w-0 h-[44px] pl-9 pr-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08] text-base text-[#18171C] dark:text-[#F4F4F6]"
        />
      </div>

      {/* Lista ordenada por número */}
      {filteredEntries.length === 0 ? (
        <div className="py-8 text-center text-sm text-[#18171C]/55 dark:text-[#F4F4F6]/55">
          {searchQuery.trim()
            ? `Nenhum esboço encontrado para "${searchQuery}".`
            : 'Nenhum esboço cadastrado na lista.'}
        </div>
      ) : (
        <div className="space-y-2">
          {filteredEntries.map(([num, savedTitle]) => (
            <SwipeableCatalogRow
              key={num}
              num={num}
              value={drafts[num] ?? savedTitle}
              isOpen={openSwipeNum === num}
              onStartSwipe={(targetNum) => {
                if (openSwipeNum && openSwipeNum !== targetNum) {
                  setOpenSwipeNum(null);
                }
              }}
              onOpen={(targetNum) => setOpenSwipeNum(targetNum)}
              onClose={() => setOpenSwipeNum(null)}
              onChange={(val) => handleInlineChange(num, val)}
              onBlur={(val) => commitOutlineTitle(num, val)}
              onDelete={() => handleDeleteOutline(num)}
              inputAriaLabel={`Tema do esboço ${num}`}
              deleteAriaLabel={`Apagar esboço ${num}`}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export function SongsListPanel() {
  const { songsOverrides, updateSongsCatalog } = useMeeting();
  const [searchQuery, setSearchQuery] = useState('');
  const [newNumber, setNewNumber] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [openSwipeNum, setOpenSwipeNum] = useState<string | null>(null);
  const commitTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>(
    {}
  );
  const pendingSongsFlushRef = useRef(false);

  useEffect(() => {
    const timers = commitTimersRef.current;
    return () => {
      Object.values(timers).forEach((t) => clearTimeout(t));
      if (pendingSongsFlushRef.current) {
        updateSongsCatalog(loadStoredSongOverrides());
      }
    };
  }, [updateSongsCatalog]);

  const mergedCatalog = useMemo(
    () => getMergedSongsCatalog(songsOverrides),
    [songsOverrides]
  );

  const sortedEntries = useMemo(() => {
    return Object.entries(mergedCatalog).sort(
      ([numA], [numB]) => Number(numA) - Number(numB)
    );
  }, [mergedCatalog]);

  const filteredEntries = useMemo(() => {
    const q = normalizeSearch(searchQuery);
    if (!q) return sortedEntries;
    return sortedEntries.filter(([num, title]) => {
      const currentTitle = drafts[num] ?? title;
      return num.includes(q) || normalizeSearch(currentTitle).includes(q);
    });
  }, [sortedEntries, searchQuery, drafts]);

  const commitSongTitle = (num: string, rawValue: string) => {
    if (commitTimersRef.current[num]) {
      clearTimeout(commitTimersRef.current[num]);
      delete commitTimersRef.current[num];
    }

    const trimmed = rawValue.trim();
    if (!trimmed) {
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[num];
        return copy;
      });
      return;
    }

    const nextOverrides = { ...loadStoredSongOverrides() };
    if (DEFAULT_SONGS_CATALOG[num] === trimmed) {
      delete nextOverrides[num];
    } else {
      nextOverrides[num] = trimmed;
    }

    saveStoredSongOverrides(nextOverrides);
    pendingSongsFlushRef.current = false;
    updateSongsCatalog(nextOverrides);
    setDrafts((prev) => {
      const copy = { ...prev };
      delete copy[num];
      return copy;
    });
  };

  const handleInlineChange = (num: string, value: string) => {
    setDrafts((prev) => ({ ...prev, [num]: value }));
    const trimmed = value.trim();
    if (trimmed) {
      const nextOverrides = { ...loadStoredSongOverrides() };
      if (DEFAULT_SONGS_CATALOG[num] === trimmed) {
        delete nextOverrides[num];
      } else {
        nextOverrides[num] = trimmed;
      }
      saveStoredSongOverrides(nextOverrides);
      pendingSongsFlushRef.current = true;
    }
    if (commitTimersRef.current[num]) {
      clearTimeout(commitTimersRef.current[num]);
    }
    commitTimersRef.current[num] = setTimeout(() => {
      commitSongTitle(num, value);
    }, 350);
  };

  const handleAddSong = () => {
    const normNum = normalizeSongNumber(newNumber);
    const trimmedTitle = newTitle.trim();
    if (!normNum || !trimmedTitle) return;

    const nextOverrides = { ...loadStoredSongOverrides() };
    if (DEFAULT_SONGS_CATALOG[normNum] === trimmedTitle) {
      delete nextOverrides[normNum];
    } else {
      nextOverrides[normNum] = trimmedTitle;
    }

    saveStoredSongOverrides(nextOverrides);
    pendingSongsFlushRef.current = false;
    updateSongsCatalog(nextOverrides);
    setDrafts((prev) => {
      const copy = { ...prev };
      delete copy[normNum];
      return copy;
    });
    setOpenSwipeNum(null);
    setNewNumber('');
    setNewTitle('');
  };

  const handleDeleteSong = (num: string) => {
    if (commitTimersRef.current[num]) {
      clearTimeout(commitTimersRef.current[num]);
      delete commitTimersRef.current[num];
    }
    const nextOverrides = { ...loadStoredSongOverrides() };
    if (num in DEFAULT_SONGS_CATALOG) {
      nextOverrides[num] = DELETED_SONG_SENTINEL;
    } else {
      delete nextOverrides[num];
    }
    saveStoredSongOverrides(nextOverrides);
    pendingSongsFlushRef.current = false;
    updateSongsCatalog(nextOverrides);
    setDrafts((prev) => {
      const copy = { ...prev };
      delete copy[num];
      return copy;
    });
    setOpenSwipeNum(null);
  };

  const normNewNum = normalizeSongNumber(newNumber);
  const existsAlready = Boolean(normNewNum && normNewNum in mergedCatalog);

  return (
    <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#18171C]/10 dark:border-white/[0.07]">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-bold text-[#18171C] dark:text-[#F4F4F6] flex items-center gap-2">
            <Music className="w-5 h-5 text-[#2756CA] dark:text-[#7AA2FF] shrink-0" />
            <span>Cânticos</span>
          </h2>
          <p className="text-xs sm:text-sm text-[#18171C]/65 dark:text-[#F4F4F6]/65 mt-0.5">
            Escreva diretamente em qualquer título para modificar ou adicione novos acima. Arraste para a esquerda para apagar.
          </p>
        </div>
        <span className="self-start sm:self-auto px-3 py-1 rounded-lg bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08] text-xs font-semibold tabular-nums text-[#18171C]/80 dark:text-[#F4F4F6]/80 shrink-0">
          {sortedEntries.length} cânticos
        </span>
      </div>

      {/* Adicionar novo cântico escrevendo */}
      <div className="p-3 rounded-xl bg-[#F4F4F6]/80 dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08] space-y-2">
        <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#18171C]/65 dark:text-[#F4F4F6]/65">
          Adicionar novo cântico
        </span>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <input
            type="text"
            inputMode="numeric"
            value={newNumber}
            onChange={(e) => setNewNumber(e.target.value.replace(/\D/g, ''))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddSong();
              }
            }}
            placeholder="Nº"
            aria-label="Número do novo cântico"
            className="w-full sm:w-24 h-[44px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-base font-display font-semibold tabular-nums text-[#18171C] dark:text-[#F4F4F6] box-border"
          />
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddSong();
              }
            }}
            placeholder="Escreva o tema do cântico..."
            aria-label="Tema do novo cântico"
            className="flex-1 min-w-0 h-[44px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-base text-[#18171C] dark:text-[#F4F4F6] box-border"
          />
          <button
            type="button"
            onClick={handleAddSong}
            disabled={!normNewNum || !newTitle.trim()}
            className="min-h-[44px] px-4 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] disabled:opacity-45 disabled:pointer-events-none text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors shrink-0 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{existsAlready ? 'Atualizar' : 'Adicionar'}</span>
          </button>
        </div>
      </div>

      {/* Busca */}
      <div className="relative min-w-0">
        <Search className="w-4 h-4 text-[#18171C]/45 dark:text-[#F4F4F6]/45 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Buscar por número ou tema do cântico..."
          aria-label="Buscar cântico"
          className="w-full min-w-0 h-[44px] pl-9 pr-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08] text-base text-[#18171C] dark:text-[#F4F4F6]"
        />
      </div>

      {/* Lista ordenada por número */}
      {filteredEntries.length === 0 ? (
        <div className="py-8 text-center text-sm text-[#18171C]/55 dark:text-[#F4F4F6]/55">
          {searchQuery.trim()
            ? `Nenhum cântico encontrado para "${searchQuery}".`
            : 'Nenhum cântico cadastrado na lista.'}
        </div>
      ) : (
        <div className="space-y-2">
          {filteredEntries.map(([num, savedTitle]) => (
            <SwipeableCatalogRow
              key={num}
              num={num}
              value={drafts[num] ?? savedTitle}
              isOpen={openSwipeNum === num}
              onStartSwipe={(targetNum) => {
                if (openSwipeNum && openSwipeNum !== targetNum) {
                  setOpenSwipeNum(null);
                }
              }}
              onOpen={(targetNum) => setOpenSwipeNum(targetNum)}
              onClose={() => setOpenSwipeNum(null)}
              onChange={(val) => handleInlineChange(num, val)}
              onBlur={(val) => commitSongTitle(num, val)}
              onDelete={() => handleDeleteSong(num)}
              inputAriaLabel={`Tema do cântico ${num}`}
              deleteAriaLabel={`Apagar cântico ${num}`}
            />
          ))}
        </div>
      )}
    </section>
  );
}
