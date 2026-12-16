'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus,
  Search,
  RefreshCw,
  FileDown,
  Pencil,
  Trash2,
  X,
  MessageSquareText,
  Award,
  Check,
  Sparkles,
  Users,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
} from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';
import { isSameTalkInSpreadsheet, useMeeting } from './MeetingProvider';
import {
  CoordinatorStatusColor,
  SpeakerPerformanceRating,
  SpeakerSpreadsheetRow,
  SpecialTalkType,
  SpreadsheetRowKind,
  TalkArrangementType,
} from '@/lib/types';
import {
  getWeekBoundsMondayToSunday,
  parseLocalISODate,
  toLocalISODate,
} from '@/lib/week-utils';
import {
  areSameCongregationFull,
  doesCongregationMatchQuery,
  findBestCongregationMatch,
  isCongregationOrCityMatch,
  normalizeCongregationText,
  pickMoreCompleteCongregationName,
} from '@/lib/congregation-utils';
import {
  findS99OutlineNumberByTitle,
  findS99TitleByOutlineNumber,
  loadStoredS99Overrides,
} from '@/lib/s99-talk-themes';
import {
  formatBrazilianPhoneDisplay,
  formatBrazilianPhoneInput,
} from '@/lib/phone-utils';
import { exportSpreadsheetToPdf } from '@/lib/spreadsheet-pdf';

const MONTH_ABBR_PT = [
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

const MONTH_FULL_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const SPEAKER_RATING_OPTIONS: {
  value: SpeakerPerformanceRating;
  label: string;
}[] = [
  { value: 'acima_media', label: 'Acima da Média' },
  { value: 'bom', label: 'Bom' },
  { value: 'medio', label: 'Médio' },
  { value: 'ruim', label: 'Ruim' },
];

const COORDINATOR_RATING_OPTIONS: {
  value: SpeakerPerformanceRating;
  label: string;
}[] = [
  { value: 'bom', label: 'Bom' },
  { value: 'medio', label: 'Médio' },
  { value: 'ruim', label: 'Ruim' },
];

const RATING_LABEL: Record<SpeakerPerformanceRating, string> = {
  acima_media: 'Acima da Média',
  bom: 'Bom',
  medio: 'Médio',
  ruim: 'Ruim',
};

const SPECIAL_TALK_OPTIONS: {
  value: SpecialTalkType;
  label: string;
}[] = [
  { value: 'public', label: 'Discurso Público' },
  { value: 'special_talk', label: 'Discurso Especial' },
  { value: 'special_meeting', label: 'Reunião Especial' },
];

function resolveSpecialTalkType(row: SpeakerSpreadsheetRow): SpecialTalkType {
  if (row.specialTalkType) return row.specialTalkType;
  return row.highlightRow ? 'special_talk' : 'public';
}

function formatExcelShortDate(dateISO: string, customDisplay?: string): string {
  if (customDisplay?.trim()) return customDisplay.trim();
  const dt = parseLocalISODate(dateISO);
  if (!dt) return dateISO;
  return `${dt.getDate()}-${MONTH_ABBR_PT[dt.getMonth()]}`;
}

function getMonthIndexFromISO(dateISO: string): number {
  const dt = parseLocalISODate(dateISO);
  if (!dt) return -1;
  return dt.getMonth();
}

function getThemeCellText(
  outlineNumber: string,
  themeTitle: string,
  fallbackDash = true
): string {
  const num = outlineNumber.trim();
  const title = themeTitle.trim();
  if (num && title) return `${num}. ${title}`;
  if (num) return `${num}.`;
  if (title) return title;
  return fallbackDash ? '—' : '';
}

function getCoordinatorCellClass(rating?: SpeakerPerformanceRating): string {
  switch (rating) {
    case 'acima_media':
    case 'bom':
      return 'bg-[#00B050] text-[#081C10] dark:bg-[#157F43] dark:text-white';
    case 'medio':
      return 'bg-[#FFF200] text-[#18171C] dark:bg-[#D4A710] dark:text-[#111015]';
    case 'ruim':
      return 'bg-[#FF2D2D] text-white dark:bg-[#B91C1C] dark:text-white';
    default:
      return 'bg-transparent text-[#18171C] dark:text-[#F4F4F6]';
  }
}

function getRatingColorBadgeClass(rating?: SpeakerPerformanceRating | ''): string {
  switch (rating) {
    case 'acima_media':
    case 'bom':
      return 'bg-[#00B050] text-[#081C10] dark:bg-[#157F43] dark:text-white';
    case 'medio':
      return 'bg-[#FFF200] text-[#18171C] dark:bg-[#D4A710] dark:text-[#111015]';
    case 'ruim':
      return 'bg-[#FF2D2D] text-white dark:bg-[#B91C1C] dark:text-white';
    default:
      return 'bg-[#E5E7EB] text-[#18171C]/75 dark:bg-white/10 dark:text-[#F4F4F6]/75';
  }
}

function getRatingTextTone(rating?: SpeakerPerformanceRating): string {
  switch (rating) {
    case 'acima_media':
      return 'font-semibold text-[#1A5D3A] dark:text-[#6EE7B7]';
    case 'bom':
      return 'font-medium text-[#18171C] dark:text-[#F4F4F6]';
    case 'medio':
      return 'font-medium text-[#8B5E1A] dark:text-[#FBBF24]';
    case 'ruim':
      return 'font-semibold text-[#B91C1C] dark:text-[#FCA5A5]';
    default:
      return 'text-[#18171C]/50 dark:text-[#F4F4F6]/45';
  }
}

function getSpeakerRatingTextTone(rating?: SpeakerPerformanceRating): string {
  switch (rating) {
    case 'acima_media':
      return 'font-semibold text-[#1A5D3A] dark:text-[#6EE7B7]';
    case 'bom':
      return 'font-semibold text-[#2756CA] dark:text-[#7AA2FF]';
    case 'medio':
      return 'font-medium text-[#8B5E1A] dark:text-[#FBBF24]';
    case 'ruim':
      return 'font-semibold text-[#B91C1C] dark:text-[#FCA5A5]';
    default:
      return 'text-[#18171C]/50 dark:text-[#F4F4F6]/45';
  }
}

function OratoriaRatingSelect({
  id,
  value,
  onChange,
  ariaLabel,
  variant = 'cell',
}: {
  id?: string;
  value?: SpeakerPerformanceRating | '';
  onChange: (next: SpeakerPerformanceRating | undefined) => void;
  ariaLabel?: string;
  variant?: 'cell' | 'modal';
}) {
  const [open, setOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState<{
    top: number;
    left: number;
    width: number;
    openUpward: boolean;
  } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const selectedLabel = value ? RATING_LABEL[value] : 'Avaliar';

  const updatePosition = () => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const estimatedHeight = 220;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward =
      spaceBelow < estimatedHeight && rect.top > estimatedHeight;
    const menuWidth = Math.max(rect.width, 168);
    const clampedLeft = Math.min(
      Math.max(8, rect.left + rect.width / 2 - menuWidth / 2),
      window.innerWidth - menuWidth - 8
    );

    setMenuPosition({
      top: openUpward ? rect.top - 4 : rect.bottom + 4,
      left: variant === 'modal' ? rect.left : clampedLeft,
      width: variant === 'modal' ? rect.width : menuWidth,
      openUpward,
    });
  };

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleScrollOrResize = (event: Event) => {
      const target = event.target as Node | null;
      if (target && menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [open]);

  const toggleOpen = () => {
    if (open) {
      setOpen(false);
      return;
    }
    updatePosition();
    setOpen(true);
  };

  const triggerClassName =
    variant === 'modal'
      ? `w-full min-h-[40px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 inline-flex items-center justify-between gap-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2756CA]/40 cursor-pointer transition-colors ${
          value
            ? getSpeakerRatingTextTone(value)
            : 'text-[#18171C]/65 dark:text-[#F4F4F6]/65'
        }`
      : `w-full min-h-[32px] px-1.5 rounded-md bg-transparent hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center justify-center gap-1 text-xs focus:outline-none focus:ring-2 focus:ring-[#2756CA]/40 cursor-pointer transition-colors ${getSpeakerRatingTextTone(
          value || undefined
        )}`;

  const allOptions: {
    value: SpeakerPerformanceRating | '';
    label: string;
  }[] = [{ value: '', label: 'Avaliar' }, ...SPEAKER_RATING_OPTIONS];

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={toggleOpen}
        className={triggerClassName}
      >
        <span className="truncate">{selectedLabel}</span>
        <ChevronDown className="w-3.5 h-3.5 opacity-60 shrink-0" />
      </button>

      {open &&
        menuPosition &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label={ariaLabel || 'Lista de avaliação de oratória'}
            style={{
              position: 'fixed',
              top: menuPosition.top,
              left: menuPosition.left,
              width: menuPosition.width,
              transform: menuPosition.openUpward
                ? 'translateY(-100%)'
                : undefined,
            }}
            className="z-[90] rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/15 shadow-xl p-1 space-y-0.5"
          >
            {allOptions.map((opt) => {
              const isSelected = (value || '') === opt.value;
              const isBom = opt.value === 'bom';
              return (
                <button
                  key={opt.value || 'empty'}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(opt.value ? opt.value : undefined);
                    setOpen(false);
                  }}
                  className={`w-full min-h-[34px] px-2.5 py-1.5 rounded-lg text-xs text-left inline-flex items-center justify-between gap-2 transition-colors ${
                    isSelected
                      ? isBom
                        ? 'bg-[#2756CA]/10 dark:bg-[#7AA2FF]/15'
                        : 'bg-black/[0.06] dark:bg-white/[0.1]'
                      : isBom
                        ? 'hover:bg-[#2756CA]/8 dark:hover:bg-[#7AA2FF]/12'
                        : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                  } ${
                    opt.value
                      ? getSpeakerRatingTextTone(opt.value)
                      : 'text-[#18171C]/65 dark:text-[#F4F4F6]/60'
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

type SpreadsheetScopeFilter = 'incoming_or_local' | 'outgoing';

const ARRANGEMENT_TYPE_SHORT: Record<TalkArrangementType, string> = {
  incoming: 'De Fora',
  outgoing: 'Saindo',
  local_home: 'Local',
};

export default function SpeakersSpreadsheetView() {
  const {
    speakerSpreadsheetRows,
    spreadsheetYears,
    talkArrangements,
    externalCoordinators,
    addExternalCoordinator,
    updateExternalCoordinator,
    deleteExternalCoordinator,
    clearAllExternalCoordinators,
    addSpreadsheetRow,
    updateSpreadsheetRow,
    updateSpreadsheetRowsByIds,
    deleteSpreadsheetRow,
    addSpreadsheetYear,
    deleteSpreadsheetYear,
    syncSpreadsheetFromArrangements,
    settings,
    nowMs,
  } = useMeeting();

  const currentYear = useMemo(() => {
    const baseYear = nowMs > 0 ? new Date(nowMs).getFullYear() : 2026;
    if (spreadsheetYears.includes(baseYear)) return baseYear;
    return spreadsheetYears[0] ?? 2026;
  }, [nowMs, spreadsheetYears]);

  const [selectedYear, setSelectedYear] = useState<number>(2026);
  const activeYear = spreadsheetYears.includes(selectedYear)
    ? selectedYear
    : currentYear;

  const [searchQuery, setSearchQuery] = useState('');
  const [speakerRatingFilter, setSpeakerRatingFilter] = useState<
    'all' | 'pending' | SpeakerPerformanceRating
  >('all');
  const [coordRatingFilter, setCoordRatingFilter] = useState<
    'all' | 'pending' | SpeakerPerformanceRating
  >('all');
  const [yearScopeFilters, setYearScopeFilters] = useState<
    Record<number, SpreadsheetScopeFilter>
  >({});
  const activeScopeFilter: SpreadsheetScopeFilter =
    yearScopeFilters[activeYear] ?? 'incoming_or_local';

  const setActiveYearScopeFilter = (scope: SpreadsheetScopeFilter) => {
    setYearScopeFilters((prev) => ({
      ...prev,
      [activeYear]: scope,
    }));
  };

  const [showCoordSummary, setShowCoordSummary] = useState(false);
  const [confirmClearAllCoords, setConfirmClearAllCoords] = useState(false);
  const [editingCoordKey, setEditingCoordKey] = useState<string | null>(null);
  const [coordEditCong, setCoordEditCong] = useState('');
  const [coordEditName, setCoordEditName] = useState('');
  const [coordEditPhone, setCoordEditPhone] = useState('');
  const [coordEditArrangementText, setCoordEditArrangementText] = useState('');
  const [coordEditRating, setCoordEditRating] = useState<
    SpeakerPerformanceRating | ''
  >('');
  const [coordEditNotes, setCoordEditNotes] = useState('');
  const [coordModalOpen, setCoordModalOpen] = useState(false);
  const [newCoordCong, setNewCoordCong] = useState('');
  const [newCoordName, setNewCoordName] = useState('');
  const [newCoordPhone, setNewCoordPhone] = useState('');
  const [newCoordArrangementText, setNewCoordArrangementText] = useState('');
  const [newCoordRating, setNewCoordRating] = useState<
    SpeakerPerformanceRating | ''
  >('');
  const [newCoordNotes, setNewCoordNotes] = useState('');
  const [newCoordError, setNewCoordError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  // Year creation & deletion + confirmation modal state
  const [addingYear, setAddingYear] = useState(false);
  const [newYearInput, setNewYearInput] = useState('2030');
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    description: string;
    confirmLabel?: string;
    onConfirm: () => void;
  } | null>(null);

  const isOutgoingScope = activeScopeFilter === 'outgoing';

  // Row editor modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [formKind, setFormKind] = useState<SpreadsheetRowKind>('talk');
  const [formArrangementType, setFormArrangementType] =
    useState<TalkArrangementType>('incoming');
  const [formYear, setFormYear] = useState<number>(2026);
  const [formDateISO, setFormDateISO] = useState('2026-08-02');
  const [formDateDisplay, setFormDateDisplay] = useState('');
  const [formCongregationCity, setFormCongregationCity] = useState('');
  const [formSpeakerName, setFormSpeakerName] = useState('');
  const [formOutlineNumber, setFormOutlineNumber] = useState('');
  const [formThemeTitle, setFormThemeTitle] = useState('');
  const [formSpeakerRating, setFormSpeakerRating] = useState<
    SpeakerPerformanceRating | ''
  >('');
  const [formTalkNotes, setFormTalkNotes] = useState('');
  const [formSpecialTalkType, setFormSpecialTalkType] =
    useState<SpecialTalkType>('public');
  const [formError, setFormError] = useState<string | null>(null);
  const [congDropdownOpen, setCongDropdownOpen] = useState(false);

  const arrangementById = useMemo(
    () => new Map(talkArrangements.map((a) => [a.id, a])),
    [talkArrangements]
  );

  const resolveRowType = React.useCallback(
    (row: SpeakerSpreadsheetRow): TalkArrangementType => {
      if (row.arrangementType) return row.arrangementType;
      if (row.linkedArrangementId) {
        const linked = arrangementById.get(row.linkedArrangementId);
        if (linked) return linked.type;
      }
      return 'incoming';
    },
    [arrangementById]
  );

  const yearRows = useMemo(() => {
    return [...speakerSpreadsheetRows]
      .filter((r) => r.year === activeYear)
      .sort((a, b) => a.dateISO.localeCompare(b.dateISO));
  }, [speakerSpreadsheetRows, activeYear]);

  const yearScopeCounts = useMemo(() => {
    let incomingOrLocal = 0;
    let outgoing = 0;
    for (const r of yearRows) {
      if (r.kind !== 'talk') continue;
      const t = resolveRowType(r);
      if (t === 'outgoing') outgoing++;
      else incomingOrLocal++;
    }
    return {
      incoming_or_local: incomingOrLocal,
      outgoing,
    };
  }, [yearRows, resolveRowType]);

  const filteredRows = useMemo(() => {
    const q = normalizeText(searchQuery);
    return yearRows.filter((row) => {
      if (row.kind === 'talk') {
        const rowType = resolveRowType(row);
        if (activeScopeFilter === 'incoming_or_local') {
          if (rowType === 'outgoing') return false;
        } else {
          if (rowType !== 'outgoing') return false;
        }
      }

      if (speakerRatingFilter !== 'all') {
        if (speakerRatingFilter === 'pending') {
          if (row.kind !== 'talk' || row.speakerRating) return false;
        } else if (row.speakerRating !== speakerRatingFilter) {
          return false;
        }
      }

      if (coordRatingFilter !== 'all') {
        if (coordRatingFilter === 'pending') {
          if (row.kind !== 'talk' || row.coordinatorRating) return false;
        } else if (row.coordinatorRating !== coordRatingFilter) {
          return false;
        }
      }

      if (!q) return true;
      const haystack = normalizeText(
        [
          row.dateDisplay ?? '',
          row.dateISO,
          row.congregationCity,
          row.speakerName,
          row.outlineNumber,
          row.themeTitle,
          row.talkNotes ?? '',
          row.coordinatorName ?? '',
          row.coordinatorPhone ?? '',
          row.coordinatorArrangementText ?? '',
          row.coordinatorNotes ?? '',
        ].join(' ')
      );
      return haystack.includes(q);
    });
  }, [
    yearRows,
    activeScopeFilter,
    resolveRowType,
    searchQuery,
    speakerRatingFilter,
    coordRatingFilter,
  ]);

  const isDefaultFilterState =
    !searchQuery.trim() &&
    speakerRatingFilter === 'all' &&
    coordRatingFilter === 'all';

  // Sempre que uma semana for pulada entre datas da planilha, cria uma linha em branco
  // com apenas a data da semana anterior para lembrar o usuário de preencher o orador.
  const skippedDateRows = useMemo(() => {
    if (!isDefaultFilterState) return [];

    const scopeTimelineRows = yearRows.filter((row) => {
      if (row.kind === 'event') return true;
      const rowType = resolveRowType(row);
      if (activeScopeFilter === 'incoming_or_local') {
        return rowType !== 'outgoing';
      }
      return rowType === 'outgoing';
    });

    if (scopeTimelineRows.length < 2) return [];

    let satCount = 0;
    let sunCount = 0;
    for (const row of scopeTimelineRows) {
      if (row.kind !== 'talk') continue;
      const dt = parseLocalISODate(row.dateISO);
      if (!dt) continue;
      if (dt.getDay() === 6) satCount++;
      else if (dt.getDay() === 0) sunCount++;
    }
    const defaultWeekendOffsetFromMonday =
      satCount > sunCount
        ? 5
        : sunCount > satCount
          ? 6
          : normalizeText(settings.weekendDay).includes('sab')
            ? 5
            : 6;

    const weekMap = new Map<
      string,
      {
        monday: Date;
        mondayMs: number;
        latestDate: Date;
        hasWeekendTalk: boolean;
      }
    >();

    for (const row of scopeTimelineRows) {
      const dt = parseLocalISODate(row.dateISO);
      if (!dt) continue;
      const bounds = getWeekBoundsMondayToSunday(dt);
      const isWeekendDay = dt.getDay() === 0 || dt.getDay() === 6;
      const existing = weekMap.get(bounds.mondayISO);
      if (!existing) {
        weekMap.set(bounds.mondayISO, {
          monday: bounds.monday,
          mondayMs: bounds.monday.getTime(),
          latestDate: dt,
          hasWeekendTalk: row.kind === 'talk' && isWeekendDay,
        });
      } else if (row.kind === 'talk' && isWeekendDay) {
        existing.latestDate = dt;
        existing.hasWeekendTalk = true;
      } else if (!existing.hasWeekendTalk && dt > existing.latestDate) {
        existing.latestDate = dt;
      }
    }

    const occupiedWeeks = Array.from(weekMap.values()).sort(
      (a, b) => a.mondayMs - b.mondayMs
    );
    if (occupiedWeeks.length < 2) return [];

    const placeholders: {
      id: string;
      dateISO: string;
      year: number;
    }[] = [];

    for (let i = 0; i < occupiedWeeks.length - 1; i++) {
      const prevW = occupiedWeeks[i];
      const nextW = occupiedWeeks[i + 1];
      const weekDiff = Math.round(
        (nextW.mondayMs - prevW.mondayMs) / (7 * 86400000)
      );
      if (weekDiff <= 1) continue;

      const nextDay = nextW.latestDate.getDay();
      const offsetFromMonday =
        nextDay === 6 ? 5 : nextDay === 0 ? 6 : defaultWeekendOffsetFromMonday;

      for (let step = 1; step < weekDiff; step++) {
        const skippedMidday = new Date(
          prevW.monday.getFullYear(),
          prevW.monday.getMonth(),
          prevW.monday.getDate() + step * 7,
          12,
          0,
          0,
          0
        );
        const skippedBounds = getWeekBoundsMondayToSunday(skippedMidday);
        if (weekMap.has(skippedBounds.mondayISO)) continue;

        const skippedDate = new Date(
          skippedBounds.monday.getFullYear(),
          skippedBounds.monday.getMonth(),
          skippedBounds.monday.getDate() + offsetFromMonday,
          12,
          0,
          0,
          0
        );
        if (skippedDate.getFullYear() !== activeYear) continue;

        const skippedISO = toLocalISODate(skippedDate);
        placeholders.push({
          id: `skipped-${activeYear}-${activeScopeFilter}-${skippedISO}`,
          dateISO: skippedISO,
          year: activeYear,
        });
      }
    }

    return placeholders;
  }, [
    isDefaultFilterState,
    yearRows,
    resolveRowType,
    activeScopeFilter,
    settings.weekendDay,
    activeYear,
  ]);

  // Group filtered rows + skipped-date reminder rows into Excel-like month blocks
  const groupedBlocks = useMemo(() => {
    type BlockEntry =
      | { kindType: 'real'; dateISO: string; row: SpeakerSpreadsheetRow }
      | {
          kindType: 'skipped';
          dateISO: string;
          placeholder: { id: string; dateISO: string; year: number };
        };

    const combined: BlockEntry[] = [
      ...filteredRows.map((row) => ({
        kindType: 'real' as const,
        dateISO: row.dateISO,
        row,
      })),
      ...skippedDateRows.map((placeholder) => ({
        kindType: 'skipped' as const,
        dateISO: placeholder.dateISO,
        placeholder,
      })),
    ].sort((a, b) => {
      const cmp = a.dateISO.localeCompare(b.dateISO);
      if (cmp !== 0) return cmp;
      if (a.kindType === b.kindType) return 0;
      return a.kindType === 'real' ? -1 : 1;
    });

    const blocks: {
      monthIdx: number;
      monthLabel: string;
      entries: BlockEntry[];
    }[] = [];

    for (const entry of combined) {
      const mIdx = getMonthIndexFromISO(entry.dateISO);
      const label = mIdx >= 0 ? MONTH_FULL_PT[mIdx] : 'Sem Mês';
      const last = blocks[blocks.length - 1];
      if (last && last.monthIdx === mIdx) {
        last.entries.push(entry);
      } else {
        blocks.push({ monthIdx: mIdx, monthLabel: label, entries: [entry] });
      }
    }
    return blocks;
  }, [filteredRows, skippedDateRows]);

  const pendingSyncCount = useMemo(() => {
    const matchedArrs: typeof talkArrangements = [];
    for (const arr of talkArrangements) {
      const y = Number(arr.dateISO.slice(0, 4));
      if (y !== activeYear) continue;
      const alreadyPresent =
        speakerSpreadsheetRows.some((r) => isSameTalkInSpreadsheet(r, arr)) ||
        matchedArrs.some((prevArr) =>
          isSameTalkInSpreadsheet(
            {
              linkedArrangementId: prevArr.id,
              dateISO: prevArr.dateISO,
              speakerName: prevArr.speakerName,
              congregationCity: prevArr.congregation,
              outlineNumber: prevArr.outlineNumber,
              themeTitle: prevArr.themeTitle,
            },
            arr
          )
        );
      if (!alreadyPresent) {
        matchedArrs.push(arr);
      }
    }
    return matchedArrs.length;
  }, [talkArrangements, speakerSpreadsheetRows, activeYear]);

  // Coordinator summary across all rows (directory + evaluations),
  // agrupando variações abreviadas e nomes completos da mesma congregação/cidade
  const coordinatorDirectory = useMemo(() => {
    const list: {
      key: string;
      externalId?: string;
      rowIds: string[];
      congregation: string;
      rawCongregation: string;
      coordinatorName: string;
      rawCoordinatorName: string;
      phone: string;
      arrangementText: string;
      latestRating?: SpeakerPerformanceRating;
      notesCount: number;
      talksCount: number;
      latestNotes: string;
    }[] = [];

    for (const ext of externalCoordinators) {
      const cong = ext.congregationCity.trim();
      const coord = ext.coordinatorName.trim();
      const phone = (ext.coordinatorPhone ?? '').trim();
      const arrText = (ext.coordinatorArrangementText ?? '').trim();
      const notes = (ext.coordinatorNotes ?? '').trim();
      list.push({
        key: `ext::${ext.id}`,
        externalId: ext.id,
        rowIds: [],
        congregation: cong || 'Congregação não informada',
        rawCongregation: cong,
        coordinatorName: coord || 'Sem nome registrado',
        rawCoordinatorName: coord,
        phone,
        arrangementText: arrText,
        latestRating: ext.coordinatorRating,
        notesCount: notes ? 1 : 0,
        talksCount: 0,
        latestNotes: notes,
      });
    }

    for (const row of speakerSpreadsheetRows) {
      if (row.kind !== 'talk') continue;
      const cong = row.congregationCity.trim();
      const coord = (row.coordinatorName ?? '').trim();
      const phone = (row.coordinatorPhone ?? '').trim();
      const arrText = (row.coordinatorArrangementText ?? '').trim();
      const notes = (row.coordinatorNotes ?? '').trim();
      const hasCoordData = Boolean(
        coord || phone || row.coordinatorRating || notes || arrText
      );
      if (!hasCoordData) continue;

      const normCoord = normalizeCongregationText(coord);
      const existing = list.find((item) => {
        const itemCoord = normalizeCongregationText(item.rawCoordinatorName);
        if (normCoord && itemCoord) {
          if (normCoord !== itemCoord) return false;
          return isCongregationOrCityMatch(item.rawCongregation, cong);
        }
        if (!normCoord && !itemCoord) {
          return areSameCongregationFull(item.rawCongregation, cong);
        }
        return false;
      });

      if (!existing) {
        list.push({
          key: `${normalizeText(cong)}::${normalizeText(coord)}`,
          rowIds: [row.id],
          congregation: cong || 'Congregação não informada',
          rawCongregation: cong,
          coordinatorName: coord || 'Sem nome registrado',
          rawCoordinatorName: coord,
          phone,
          arrangementText: arrText,
          latestRating: row.coordinatorRating,
          notesCount: notes ? 1 : 0,
          talksCount: 1,
          latestNotes: notes,
        });
      } else {
        existing.rowIds.push(row.id);
        existing.talksCount += 1;
        if (cong) {
          existing.rawCongregation = pickMoreCompleteCongregationName(
            existing.rawCongregation,
            cong
          );
          existing.congregation = existing.rawCongregation;
        }
        if (phone && !existing.phone) {
          existing.phone = phone;
        }
        if (arrText && !existing.arrangementText) {
          existing.arrangementText = arrText;
        }
        if (row.coordinatorRating && !existing.latestRating) {
          existing.latestRating = row.coordinatorRating;
        }
        if (notes) {
          existing.notesCount += 1;
          if (!existing.latestNotes) {
            existing.latestNotes = notes;
          }
        }
      }
    }

    return list.sort((a, b) => {
      const congCmp = a.congregation.localeCompare(b.congregation, 'pt-BR');
      if (congCmp !== 0) return congCmp;
      return a.coordinatorName.localeCompare(b.coordinatorName, 'pt-BR');
    });
  }, [externalCoordinators, speakerSpreadsheetRows]);

  const filteredCoordinatorDirectory = useMemo(() => {
    const q = normalizeText(searchQuery);
    return coordinatorDirectory.filter((item) => {
      if (coordRatingFilter !== 'all') {
        if (coordRatingFilter === 'pending') {
          if (item.latestRating) return false;
        } else if (item.latestRating !== coordRatingFilter) {
          return false;
        }
      }

      if (!q) return true;
      const haystack = normalizeText(
        [
          item.coordinatorName,
          item.congregation,
          item.phone,
          formatBrazilianPhoneDisplay(item.phone),
          item.arrangementText,
          item.latestNotes,
        ].join(' ')
      );
      return haystack.includes(q);
    });
  }, [coordinatorDirectory, searchQuery, coordRatingFilter]);

  const yearStats = useMemo(() => {
    const scopedTalks = yearRows.filter((r) => {
      if (r.kind !== 'talk') return false;
      const t = resolveRowType(r);
      if (activeScopeFilter === 'incoming_or_local') {
        return t !== 'outgoing';
      }
      return t === 'outgoing';
    });
    const events = yearRows.filter((r) => r.kind === 'event').length;
    const ratedSpeakers = scopedTalks.filter((r) =>
      Boolean(r.speakerRating)
    ).length;
    const ratedCoords = scopedTalks.filter((r) =>
      Boolean(r.coordinatorRating)
    ).length;
    return {
      totalTalks: scopedTalks.length,
      events,
      ratedSpeakers,
      ratedCoords,
    };
  }, [yearRows, activeScopeFilter, resolveRowType]);

  // Apenas congregações que possuem coordenador/informações cadastradas
  // (exclui congregações puxadas de PDF sem dados de coordenador e agrupa abreviações/nomes completos)
  const registeredCongregations = useMemo(() => {
    const list: {
      congregationCity: string;
      coordinatorName: string;
      coordinatorPhone: string;
      coordinatorArrangementText: string;
      coordinatorRating?: SpeakerPerformanceRating;
      coordinatorNotes: string;
      talksCount: number;
    }[] = [];

    for (const ext of externalCoordinators) {
      const name = ext.congregationCity.trim();
      if (!name) continue;
      list.push({
        congregationCity: name,
        coordinatorName: ext.coordinatorName.trim(),
        coordinatorPhone: ext.coordinatorPhone?.trim() || '',
        coordinatorArrangementText:
          ext.coordinatorArrangementText?.trim() || '',
        coordinatorRating: ext.coordinatorRating,
        coordinatorNotes: ext.coordinatorNotes?.trim() || '',
        talksCount: 0,
      });
    }

    for (const row of speakerSpreadsheetRows) {
      if (row.kind !== 'talk') continue;
      const name = row.congregationCity.trim();
      if (!name) continue;

      const coordName = row.coordinatorName?.trim() || '';
      const coordPhone = row.coordinatorPhone?.trim() || '';
      const coordNotes = row.coordinatorNotes?.trim() || '';
      const coordArrText = row.coordinatorArrangementText?.trim() || '';
      const hasCoordinatorInfo = Boolean(
        coordName || coordPhone || row.coordinatorRating || coordNotes || coordArrText
      );
      if (!hasCoordinatorInfo) continue;

      const normCoord = normalizeCongregationText(coordName);
      const existing = list.find((item) => {
        if (areSameCongregationFull(item.congregationCity, name)) {
          const itemCoord = normalizeCongregationText(item.coordinatorName);
          return !normCoord || !itemCoord || normCoord === itemCoord;
        }
        if (
          normCoord &&
          normalizeCongregationText(item.coordinatorName) === normCoord &&
          isCongregationOrCityMatch(item.congregationCity, name)
        ) {
          return true;
        }
        return false;
      });

      if (!existing) {
        list.push({
          congregationCity: name,
          coordinatorName: coordName,
          coordinatorPhone: coordPhone,
          coordinatorArrangementText: coordArrText,
          coordinatorRating: row.coordinatorRating,
          coordinatorNotes: coordNotes,
          talksCount: 1,
        });
      } else {
        existing.talksCount += 1;
        existing.congregationCity = pickMoreCompleteCongregationName(
          existing.congregationCity,
          name
        );
        if (!existing.coordinatorName && coordName) {
          existing.coordinatorName = coordName;
        }
        if (!existing.coordinatorPhone && coordPhone) {
          existing.coordinatorPhone = coordPhone;
        }
        if (!existing.coordinatorArrangementText && coordArrText) {
          existing.coordinatorArrangementText = coordArrText;
        }
        if (!existing.coordinatorRating && row.coordinatorRating) {
          existing.coordinatorRating = row.coordinatorRating;
        }
        if (!existing.coordinatorNotes && coordNotes) {
          existing.coordinatorNotes = coordNotes;
        }
      }
    }

    return list.sort((a, b) =>
      a.congregationCity.localeCompare(b.congregationCity, 'pt-BR')
    );
  }, [externalCoordinators, speakerSpreadsheetRows]);

  const matchingCongregations = useMemo(() => {
    if (!formCongregationCity.trim()) return registeredCongregations;
    return registeredCongregations.filter((c) =>
      doesCongregationMatchQuery(
        c.congregationCity,
        c.coordinatorName,
        formCongregationCity
      )
    );
  }, [registeredCongregations, formCongregationCity]);

  const matchedExactCongregation = useMemo(() => {
    if (!formCongregationCity.trim()) return null;
    return findBestCongregationMatch(
      formCongregationCity,
      registeredCongregations
    );
  }, [registeredCongregations, formCongregationCity]);

  const getTodayISO = () => {
    const refDate = nowMs > 0 ? new Date(nowMs) : new Date();
    const y = refDate.getFullYear();
    const m = String(refDate.getMonth() + 1).padStart(2, '0');
    const d = String(refDate.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const openNewRowModalForDate = (
    dateISO: string,
    kind: SpreadsheetRowKind = 'talk'
  ) => {
    const targetYear = Number(dateISO.slice(0, 4)) || activeYear;
    setEditingRowId(null);
    setFormKind(kind);
    setFormArrangementType(
      activeScopeFilter === 'outgoing' ? 'outgoing' : 'incoming'
    );
    setFormYear(targetYear);
    setFormDateISO(dateISO);
    setFormDateDisplay('');
    setFormCongregationCity('');
    setFormSpeakerName('');
    setFormOutlineNumber('');
    setFormThemeTitle('');
    setFormSpeakerRating('');
    setFormTalkNotes('');
    setFormSpecialTalkType('public');
    setFormError(null);
    setCongDropdownOpen(false);
    setModalOpen(true);
  };

  const openNewRowModal = (kind: SpreadsheetRowKind = 'talk') => {
    openNewRowModalForDate(getTodayISO(), kind);
  };

  const openEditRowModal = (row: SpeakerSpreadsheetRow) => {
    setEditingRowId(row.id);
    setFormKind(row.kind);
    setFormArrangementType(resolveRowType(row));
    setFormYear(row.year);
    setFormDateISO(row.dateISO);
    setFormDateDisplay(row.dateDisplay ?? '');
    setFormCongregationCity(row.congregationCity);
    setFormSpeakerName(row.speakerName);
    setFormOutlineNumber(row.outlineNumber);
    setFormThemeTitle(row.themeTitle);
    setFormSpeakerRating(row.speakerRating ?? '');
    setFormTalkNotes(row.talkNotes ?? '');
    setFormSpecialTalkType(resolveSpecialTalkType(row));
    setFormError(null);
    setCongDropdownOpen(false);
    setModalOpen(true);
  };

  const applyCongregationData = (item: { congregationCity: string }) => {
    setFormCongregationCity(item.congregationCity);
    setCongDropdownOpen(false);
  };

  const handleCongregationInputChange = (val: string) => {
    setFormCongregationCity(val);
    setCongDropdownOpen(true);
  };

  const handleOutlineChange = (val: string) => {
    setFormOutlineNumber(val);
    const trimmed = val.trim();
    if (!trimmed) return;
    const foundTitle = findS99TitleByOutlineNumber(
      trimmed,
      loadStoredS99Overrides()
    );
    if (foundTitle) {
      setFormThemeTitle(foundTitle);
    }
  };

  const handleThemeTitleBlur = () => {
    if (formOutlineNumber.trim() || !formThemeTitle.trim()) return;
    const foundNum = findS99OutlineNumberByTitle(
      formThemeTitle,
      loadStoredS99Overrides()
    );
    if (foundNum) {
      setFormOutlineNumber(foundNum);
    }
  };

  const handleSaveRow = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formDateISO) {
      setFormError('Informe a data para ordenar a linha na planilha.');
      return;
    }
    if (!formCongregationCity.trim()) {
      setFormError(
        formKind === 'event'
          ? 'Informe o nome do evento (ex: Congresso Regional).'
          : 'Informe a congregação e cidade.'
      );
      return;
    }

    const derivedYear = Number(formDateISO.slice(0, 4)) || formYear;
    const cleanCong = formCongregationCity.trim();
    const matchedCong =
      formKind === 'talk'
        ? findBestCongregationMatch(cleanCong, registeredCongregations)
        : null;
    const existingRow = editingRowId
      ? speakerSpreadsheetRows.find((r) => r.id === editingRowId)
      : undefined;
    const keptSameCong =
      Boolean(existingRow) &&
      areSameCongregationFull(existingRow!.congregationCity, cleanCong);

    const resolvedCoordName =
      formKind !== 'talk'
        ? undefined
        : keptSameCong && existingRow?.coordinatorName
          ? existingRow.coordinatorName
          : matchedCong?.coordinatorName || undefined;
    const resolvedCoordPhone =
      formKind !== 'talk'
        ? undefined
        : keptSameCong && existingRow?.coordinatorPhone
          ? existingRow.coordinatorPhone
          : matchedCong?.coordinatorPhone || undefined;
    const resolvedCoordArrangementText =
      formKind !== 'talk'
        ? undefined
        : keptSameCong && existingRow?.coordinatorArrangementText
          ? existingRow.coordinatorArrangementText
          : matchedCong?.coordinatorArrangementText || undefined;
    const resolvedCoordRating =
      formKind !== 'talk'
        ? undefined
        : keptSameCong && existingRow?.coordinatorRating
          ? existingRow.coordinatorRating
          : matchedCong?.coordinatorRating || undefined;
    const resolvedCoordNotes =
      formKind !== 'talk'
        ? undefined
        : keptSameCong && existingRow?.coordinatorNotes
          ? existingRow.coordinatorNotes
          : matchedCong?.coordinatorNotes || undefined;

    const derivedColorFromRating: CoordinatorStatusColor =
      formKind !== 'talk' || !resolvedCoordRating
        ? 'none'
        : resolvedCoordRating === 'ruim'
          ? 'red'
          : resolvedCoordRating === 'medio'
            ? 'yellow'
            : 'green';

    const isSpecialTalk =
      formKind === 'talk' && formSpecialTalkType !== 'public';

    const payload: Omit<SpeakerSpreadsheetRow, 'id'> = {
      year: derivedYear,
      kind: formKind,
      arrangementType: formKind === 'talk' ? formArrangementType : undefined,
      specialTalkType: formKind === 'talk' ? formSpecialTalkType : undefined,
      dateISO: formDateISO,
      dateDisplay: formDateDisplay.trim() || undefined,
      congregationCity: cleanCong,
      speakerName: formKind === 'talk' ? formSpeakerName.trim() : '',
      outlineNumber: formKind === 'talk' ? formOutlineNumber.trim() : '',
      themeTitle: formKind === 'talk' ? formThemeTitle.trim() : '',
      speakerRating:
        formKind === 'talk' && formSpeakerRating
          ? formSpeakerRating
          : undefined,
      talkNotes: formTalkNotes.trim() || undefined,
      coordinatorName: resolvedCoordName,
      coordinatorPhone: resolvedCoordPhone,
      coordinatorArrangementText: resolvedCoordArrangementText,
      coordinatorStatusColor: derivedColorFromRating,
      coordinatorRating: resolvedCoordRating,
      coordinatorNotes: resolvedCoordNotes,
      highlightRow: isSpecialTalk,
    };

    if (editingRowId) {
      updateSpreadsheetRow(editingRowId, payload);
    } else {
      addSpreadsheetRow(payload);
    }

    const isLocalHomeTalk =
      formKind === 'talk' && formArrangementType === 'local_home';

    if (isSpecialTalk) {
      const wasAlreadySpecial =
        Boolean(existingRow) &&
        resolveSpecialTalkType(existingRow!) !== 'public';
      const shouldMirror = !editingRowId || !wasAlreadySpecial;

      if (shouldMirror) {
        if (formArrangementType !== 'outgoing') {
          const hasOutgoingOnDate = speakerSpreadsheetRows.some(
            (r) =>
              r.id !== editingRowId &&
              r.kind === 'talk' &&
              resolveRowType(r) === 'outgoing' &&
              r.dateISO === formDateISO
          );
          if (!hasOutgoingOnDate) {
            addSpreadsheetRow({
              year: derivedYear,
              kind: 'talk',
              arrangementType: 'outgoing',
              specialTalkType: formSpecialTalkType,
              dateISO: formDateISO,
              dateDisplay: formDateDisplay.trim() || undefined,
              congregationCity: cleanCong,
              speakerName: '',
              outlineNumber: formOutlineNumber.trim(),
              themeTitle: formThemeTitle.trim(),
              speakerRating: formSpeakerRating || undefined,
              talkNotes: formTalkNotes.trim() || undefined,
              coordinatorStatusColor: 'none',
              highlightRow: true,
            });
          }
        } else if (!editingRowId) {
          const hasIncomingOrLocalOnDate = speakerSpreadsheetRows.some(
            (r) =>
              r.id !== editingRowId &&
              r.kind === 'talk' &&
              resolveRowType(r) !== 'outgoing' &&
              r.dateISO === formDateISO
          );
          if (!hasIncomingOrLocalOnDate) {
            addSpreadsheetRow({
              year: derivedYear,
              kind: 'talk',
              arrangementType: 'local_home',
              specialTalkType: formSpecialTalkType,
              dateISO: formDateISO,
              dateDisplay: formDateDisplay.trim() || undefined,
              congregationCity: cleanCong,
              speakerName: formSpeakerName.trim(),
              outlineNumber: formOutlineNumber.trim(),
              themeTitle: formThemeTitle.trim(),
              speakerRating: formSpeakerRating || undefined,
              talkNotes: formTalkNotes.trim() || undefined,
              coordinatorName: resolvedCoordName,
              coordinatorPhone: resolvedCoordPhone,
              coordinatorArrangementText: resolvedCoordArrangementText,
              coordinatorStatusColor: derivedColorFromRating,
              coordinatorRating: resolvedCoordRating,
              coordinatorNotes: resolvedCoordNotes,
              highlightRow: true,
            });
          }
        }
      }
    } else if (isLocalHomeTalk) {
      const wasAlreadyLocalHome =
        Boolean(existingRow) && resolveRowType(existingRow!) === 'local_home';
      const shouldMirrorLocal = !editingRowId || !wasAlreadyLocalHome;

      if (shouldMirrorLocal) {
        const hasOutgoingOnDate = speakerSpreadsheetRows.some(
          (r) =>
            r.id !== editingRowId &&
            r.kind === 'talk' &&
            resolveRowType(r) === 'outgoing' &&
            r.dateISO === formDateISO
        );
        if (!hasOutgoingOnDate) {
          addSpreadsheetRow({
            year: derivedYear,
            kind: 'talk',
            arrangementType: 'outgoing',
            specialTalkType: 'public',
            dateISO: formDateISO,
            dateDisplay: formDateDisplay.trim() || undefined,
            congregationCity: cleanCong,
            speakerName: '',
            outlineNumber: '',
            themeTitle: '',
            talkNotes: 'Feito arranjo local',
            coordinatorStatusColor: 'none',
            highlightRow: false,
          });
        }
      }
    }

    setSelectedYear(derivedYear);
    setModalOpen(false);
    setEditingRowId(null);
  };

  const handleDeleteEditingRow = () => {
    if (!editingRowId) return;
    const rowIdToDelete = editingRowId;
    setPendingConfirm({
      title: 'Excluir registro da planilha',
      description:
        'Tem certeza que deseja excluir este registro da planilha? Todas as informações desta linha serão removidas.',
      confirmLabel: 'Excluir',
      onConfirm: () => {
        deleteSpreadsheetRow(rowIdToDelete);
        setPendingConfirm(null);
        setModalOpen(false);
        setEditingRowId(null);
      },
    });
  };

  const handleSyncFromArrangements = () => {
    const countBefore = pendingSyncCount;
    syncSpreadsheetFromArrangements(activeYear);
    if (countBefore > 0) {
      setSyncNotice(
        `${countBefore} ${countBefore === 1 ? 'discurso sincronizado' : 'discursos sincronizados'} da agenda de ${activeYear}.`
      );
    } else {
      setSyncNotice(
        `Todos os discursos de ${activeYear} na agenda já estão na planilha.`
      );
    }
    setTimeout(() => setSyncNotice(null), 3500);
  };

  const handleExportPdf = () => {
    if (groupedBlocks.length === 0) return;
    exportSpreadsheetToPdf({
      year: activeYear,
      scope: activeScopeFilter,
      blocks: groupedBlocks,
      formatShortDate: formatExcelShortDate,
      resolveRowType,
    });
  };

  const handleAddYearSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(newYearInput);
    if (Number.isFinite(parsed) && parsed >= 2020 && parsed <= 2100) {
      addSpreadsheetYear(parsed);
      setSelectedYear(parsed);
      setAddingYear(false);
    }
  };

  const activeYearIndex = spreadsheetYears.indexOf(activeYear);
  const prevExistingYear =
    activeYearIndex > 0 ? spreadsheetYears[activeYearIndex - 1] : null;
  const nextExistingYear =
    activeYearIndex >= 0 && activeYearIndex < spreadsheetYears.length - 1
      ? spreadsheetYears[activeYearIndex + 1]
      : null;

  const handleStepYear = (delta: -1 | 1) => {
    const targetYear = delta === -1 ? prevExistingYear : nextExistingYear;
    if (targetYear === null) return;
    setSelectedYear(targetYear);
  };

  const handleConfirmDeleteYear = (yr: number) => {
    if (spreadsheetYears.length <= 1) return;
    if (yr === activeYear) {
      const nextYear =
        spreadsheetYears.find((y) => y > yr) ??
        spreadsheetYears.find((y) => y !== yr);
      if (nextYear !== undefined) {
        setSelectedYear(nextYear);
      }
    }
    deleteSpreadsheetYear(yr);
    setPendingConfirm(null);
  };

  const handleRequestDeleteYear = (yr: number) => {
    if (spreadsheetYears.length <= 1) return;
    const rowsInYearCount = speakerSpreadsheetRows.filter(
      (r) => r.year === yr
    ).length;
    setPendingConfirm({
      title: `Excluir ano ${yr}`,
      description:
        rowsInYearCount > 0
          ? `Tem certeza que deseja excluir o ano ${yr} e todos os seus ${rowsInYearCount} registro(s) da planilha?`
          : `Tem certeza que deseja excluir o ano ${yr} da planilha?`,
      confirmLabel: 'Excluir',
      onConfirm: () => handleConfirmDeleteYear(yr),
    });
  };

  const openNewCoordinatorModal = () => {
    setNewCoordCong('');
    setNewCoordName('');
    setNewCoordPhone('');
    setNewCoordArrangementText('');
    setNewCoordRating('');
    setNewCoordNotes('');
    setNewCoordError(null);
    setCoordModalOpen(true);
  };

  const handleSaveNewCoordinator = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCoordCong.trim()) {
      setNewCoordError('Informe a congregação e cidade.');
      return;
    }
    if (!newCoordName.trim()) {
      setNewCoordError('Informe o nome do coordenador.');
      return;
    }

    addExternalCoordinator({
      congregationCity: newCoordCong.trim(),
      coordinatorName: newCoordName.trim(),
      coordinatorPhone: newCoordPhone.trim() || undefined,
      coordinatorArrangementText: newCoordArrangementText.trim() || undefined,
      coordinatorRating: newCoordRating || undefined,
      coordinatorNotes: newCoordNotes.trim() || undefined,
    });

    setCoordModalOpen(false);
    setNewCoordError(null);
  };

  const handleStartEditCoordinator = (item: (typeof coordinatorDirectory)[number]) => {
    setEditingCoordKey(item.key);
    setCoordEditCong(item.rawCongregation);
    setCoordEditName(item.rawCoordinatorName);
    setCoordEditPhone(formatBrazilianPhoneDisplay(item.phone));
    setCoordEditArrangementText(item.arrangementText);
    setCoordEditRating(item.latestRating ?? '');
    setCoordEditNotes(item.latestNotes);
    setConfirmClearAllCoords(false);
  };

  const handleSaveCoordinatorEdit = (
    e: React.FormEvent,
    item: (typeof coordinatorDirectory)[number]
  ) => {
    e.preventDefault();
    const derivedColor: CoordinatorStatusColor = !coordEditRating
      ? 'none'
      : coordEditRating === 'ruim'
        ? 'red'
        : coordEditRating === 'medio'
          ? 'yellow'
          : 'green';

    const cleanCong = coordEditCong.trim() || item.rawCongregation;
    const cleanName = coordEditName.trim();
    const cleanPhone = coordEditPhone.trim() || undefined;
    const cleanArrText = coordEditArrangementText.trim() || undefined;
    const cleanRating = coordEditRating || undefined;
    const cleanNotes = coordEditNotes.trim() || undefined;

    if (item.externalId) {
      updateExternalCoordinator(item.externalId, {
        congregationCity: cleanCong,
        coordinatorName: cleanName,
        coordinatorPhone: cleanPhone,
        coordinatorArrangementText: cleanArrText,
        coordinatorRating: cleanRating,
        coordinatorNotes: cleanNotes,
      });
    } else if (cleanCong || cleanName) {
      addExternalCoordinator({
        congregationCity: cleanCong,
        coordinatorName: cleanName,
        coordinatorPhone: cleanPhone,
        coordinatorArrangementText: cleanArrText,
        coordinatorRating: cleanRating,
        coordinatorNotes: cleanNotes,
      });
    }

    if (item.rowIds.length > 0) {
      updateSpreadsheetRowsByIds(item.rowIds, {
        ...(coordEditCong.trim()
          ? { congregationCity: coordEditCong.trim() }
          : {}),
        coordinatorName: cleanName || undefined,
        coordinatorPhone: cleanPhone,
        coordinatorArrangementText: cleanArrText,
        coordinatorRating: cleanRating,
        coordinatorStatusColor: derivedColor,
        coordinatorNotes: cleanNotes,
      });
    }
    setEditingCoordKey(null);
  };

  const handleDeleteCoordinatorCard = (
    item: (typeof coordinatorDirectory)[number]
  ) => {
    setPendingConfirm({
      title: 'Excluir avaliação de coordenador',
      description: `Tem certeza que deseja apagar os dados e a avaliação de ${item.coordinatorName}?`,
      confirmLabel: 'Excluir',
      onConfirm: () => {
        if (item.externalId) {
          deleteExternalCoordinator(item.externalId);
        }
        if (item.rowIds.length > 0) {
          updateSpreadsheetRowsByIds(item.rowIds, {
            coordinatorName: undefined,
            coordinatorPhone: undefined,
            coordinatorArrangementText: undefined,
            coordinatorStatusColor: 'none',
            coordinatorRating: undefined,
            coordinatorNotes: undefined,
          });
        }
        if (editingCoordKey === item.key) {
          setEditingCoordKey(null);
        }
        setConfirmClearAllCoords(false);
        setPendingConfirm(null);
      },
    });
  };

  const handleDeleteAllCoordinators = () => {
    clearAllExternalCoordinators();
    const allRowIds = Array.from(
      new Set(coordinatorDirectory.flatMap((item) => item.rowIds))
    );
    if (allRowIds.length > 0) {
      updateSpreadsheetRowsByIds(allRowIds, {
        coordinatorName: undefined,
        coordinatorPhone: undefined,
        coordinatorArrangementText: undefined,
        coordinatorStatusColor: 'none',
        coordinatorRating: undefined,
        coordinatorNotes: undefined,
      });
    }
    setEditingCoordKey(null);
    setConfirmClearAllCoords(false);
  };

  return (
    <div className="space-y-4 min-w-0">
      {/* Barra superior de ações e filtros */}
      <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold text-[#18171C] dark:text-[#F4F4F6]">
              {showCoordSummary
                ? 'Coordenadores de Outras Congregações'
                : `Planilha de Arranjo e Avaliações (${activeYear})`}
            </h2>
            <p className="text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65 mt-0.5 tabular-nums">
              {showCoordSummary ? (
                <>
                  {coordinatorDirectory.length}{' '}
                  {coordinatorDirectory.length === 1
                    ? 'coordenador cadastrado'
                    : 'coordenadores cadastrados'}{' '}
                  para consulta e edição rápida
                </>
              ) : (
                <>
                  {yearStats.totalTalks} discursos · {yearStats.ratedSpeakers}{' '}
                  oradores avaliados
                  {!isOutgoingScope
                    ? ` · ${yearStats.ratedCoords} avaliações de coordenadores`
                    : ''}
                  {yearStats.events > 0
                    ? ` · ${yearStats.events} eventos especiais`
                    : ''}
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSyncFromArrangements}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0 text-[#2756CA] dark:text-[#7AA2FF]" />
              <span>
                Puxar da Agenda
                {pendingSyncCount > 0 ? ` (${pendingSyncCount})` : ''}
              </span>
            </button>

            {!showCoordSummary && groupedBlocks.length > 0 && (
              <button
                type="button"
                onClick={handleExportPdf}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <FileDown className="w-3.5 h-3.5 shrink-0 text-[#2756CA] dark:text-[#7AA2FF]" />
                <span>Baixar PDF</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => openNewRowModal('talk')}
              aria-label="+ Discurso/ Eventos"
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Discurso/ Eventos</span>
            </button>
          </div>
        </div>

        {/* Botões de visualização: Oradores de Fora/ Local, Oradores Saindo e Coordenadores */}
        <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08]">
          {(
            [
              {
                id: 'incoming_or_local',
                label: `Oradores de Fora/ Local (${yearScopeCounts.incoming_or_local})`,
              },
              {
                id: 'outgoing',
                label: `Oradores Saindo (${yearScopeCounts.outgoing})`,
              },
            ] as const
          ).map((btn) => {
            const isActive = !showCoordSummary && activeScopeFilter === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => {
                  setShowCoordSummary(false);
                  setConfirmClearAllCoords(false);
                  setEditingCoordKey(null);
                  setActiveYearScopeFilter(btn.id);
                }}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold tabular-nums transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#2756CA] text-white shadow-xs'
                    : 'text-[#18171C]/75 dark:text-[#F4F4F6]/75 hover:text-[#18171C] dark:hover:text-[#F4F4F6] hover:bg-white/80 dark:hover:bg-white/[0.06]'
                }`}
              >
                {btn.label}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => {
              setShowCoordSummary(true);
              setConfirmClearAllCoords(false);
            }}
            className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold tabular-nums inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              showCoordSummary
                ? 'bg-[#2756CA] text-white shadow-xs'
                : 'text-[#18171C]/75 dark:text-[#F4F4F6]/75 hover:text-[#18171C] dark:hover:text-[#F4F4F6] hover:bg-white/80 dark:hover:bg-white/[0.06]'
            }`}
          >
            <Users
              className={`w-3.5 h-3.5 shrink-0 ${
                showCoordSummary
                  ? 'text-white'
                  : 'text-[#2756CA] dark:text-[#7AA2FF]'
              }`}
            />
            <span>Coordenadores ({coordinatorDirectory.length})</span>
          </button>
        </div>

        {/* Busca e Filtros */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div
            className={`${showCoordSummary ? 'md:col-span-8' : 'md:col-span-6'} relative`}
          >
            <Search className="w-4 h-4 text-[#18171C]/45 dark:text-[#F4F4F6]/45 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                showCoordSummary
                  ? 'Buscar coordenador, congregação, telefone ou observação...'
                  : 'Buscar orador, congregação, tema, coordenador ou anotação...'
              }
              className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08] text-xs sm:text-sm text-[#18171C] dark:text-[#F4F4F6]"
            />
          </div>

          {!showCoordSummary && (
            <div className="md:col-span-3">
              <select
                aria-label="Filtrar por nota do orador"
                value={speakerRatingFilter}
                onChange={(e) =>
                  setSpeakerRatingFilter(
                    e.target.value as 'all' | 'pending' | SpeakerPerformanceRating
                  )
                }
                className={`w-full min-h-[40px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08] text-xs ${
                  speakerRatingFilter === 'bom'
                    ? 'font-semibold text-[#2756CA] dark:text-[#7AA2FF]'
                    : 'text-[#18171C] dark:text-[#F4F4F6]'
                }`}
              >
                <option value="all">Oratória: Todas as notas</option>
                <option
                  value="acima_media"
                  className="font-semibold text-[#1A5D3A] dark:text-[#6EE7B7]"
                >
                  Orador: Acima da Média
                </option>
                <option
                  value="bom"
                  className="font-semibold text-[#2756CA] dark:text-[#7AA2FF]"
                >
                  Orador: Bom
                </option>
                <option
                  value="medio"
                  className="font-medium text-[#8B5E1A] dark:text-[#FBBF24]"
                >
                  Orador: Médio
                </option>
                <option
                  value="ruim"
                  className="font-semibold text-[#B91C1C] dark:text-[#FCA5A5]"
                >
                  Orador: Ruim
                </option>
                <option value="pending">Orador: Futuros / Sem nota</option>
              </select>
            </div>
          )}

          <div className={showCoordSummary ? 'md:col-span-4' : 'md:col-span-3'}>
            <select
              aria-label="Filtrar por nota do coordenador"
              value={coordRatingFilter}
              onChange={(e) =>
                setCoordRatingFilter(
                  e.target.value as 'all' | 'pending' | SpeakerPerformanceRating
                )
              }
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08] text-xs text-[#18171C] dark:text-[#F4F4F6]"
            >
              <option value="all">Coordenador: Todas as notas</option>
              <option value="bom">Coordenador: Bom</option>
              <option value="medio">Coordenador: Médio</option>
              <option value="ruim">Coordenador: Ruim</option>
              <option value="pending">Coordenador: Sem Nota</option>
            </select>
          </div>
        </div>

        {syncNotice && (
          <div className="rounded-xl px-3.5 py-2 text-xs font-medium bg-[#244437]/10 dark:bg-[#244437]/30 text-[#1E3B2F] dark:text-[#86E0B7] border border-[#244437]/20 dark:border-[#5EC498]/25 flex items-center justify-between gap-2">
            <span>{syncNotice}</span>
            <button
              type="button"
              onClick={() => setSyncNotice(null)}
              aria-label="Fechar aviso"
              className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </section>

      {/* Painel exclusivo de Coordenadores de outras congregações (oculta a planilha quando ativo) */}
      {showCoordSummary && (
        <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-sm sm:text-base font-bold text-[#18171C] dark:text-[#F4F4F6]">
                Avaliação de Coordenadores de Outras Congregações
              </h3>
              <p className="text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65">
                Cadastre coordenadores, consulte contatos e edite avaliações diretamente nos cartões abaixo.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {coordinatorDirectory.length > 0 &&
                (confirmClearAllCoords ? (
                  <div className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500/10 dark:bg-rose-500/15 border border-rose-500/25 px-2 py-1">
                    <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                      Apagar todos?
                    </span>
                    <button
                      type="button"
                      onClick={handleDeleteAllCoordinators}
                      className="px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold transition-colors"
                    >
                      Confirmar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearAllCoords(false)}
                      className="px-2 py-1 rounded-md bg-black/10 hover:bg-black/15 dark:bg-white/10 dark:hover:bg-white/15 text-[#18171C] dark:text-[#F4F4F6] text-[11px] font-semibold transition-colors"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearAllCoords(true)}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/18 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Apagar todos</span>
                  </button>
                ))}

              <button
                type="button"
                onClick={openNewCoordinatorModal}
                aria-label="+ Coordenador de Oradores"
                className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Coordenador de Oradores</span>
              </button>
            </div>
          </div>

          {filteredCoordinatorDirectory.length === 0 ? (
            <p className="text-xs text-[#18171C]/60 dark:text-[#F4F4F6]/60 py-4 text-center">
              {coordinatorDirectory.length === 0
                ? 'Nenhum coordenador cadastrado ainda. Clique em "+ Coordenador de Oradores" para cadastrar o primeiro coordenador.'
                : 'Nenhum coordenador encontrado com os filtros atuais.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {filteredCoordinatorDirectory.map((item) => {
                const isEditing = editingCoordKey === item.key;

                if (isEditing) {
                  return (
                    <form
                      key={item.key}
                      onSubmit={(e) => handleSaveCoordinatorEdit(e, item)}
                      className="p-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#2756CA]/40 dark:border-[#7AA2FF]/40 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wide text-[#2756CA] dark:text-[#7AA2FF]">
                          Editar Coordenador
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditingCoordKey(null)}
                          aria-label="Cancelar edição do coordenador"
                          className="p-1 rounded-md text-[#18171C]/60 dark:text-[#F4F4F6]/60 hover:bg-black/5 dark:hover:bg-white/10"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="space-y-1.5">
                        <input
                          type="text"
                          value={coordEditName}
                          onChange={(e) => setCoordEditName(e.target.value)}
                          placeholder="Nome do coordenador"
                          aria-label="Nome do coordenador"
                          className="w-full min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/12 text-xs text-[#18171C] dark:text-[#F4F4F6]"
                        />
                        <input
                          type="text"
                          value={coordEditCong}
                          onChange={(e) => setCoordEditCong(e.target.value)}
                          placeholder="Congregação e cidade"
                          aria-label="Congregação e cidade"
                          className="w-full min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/12 text-xs text-[#18171C] dark:text-[#F4F4F6]"
                        />
                        <div className="space-y-1.5">
                          <input
                            type="tel"
                            inputMode="tel"
                            maxLength={15}
                            value={coordEditPhone}
                            onChange={(e) =>
                              setCoordEditPhone(
                                formatBrazilianPhoneInput(e.target.value)
                              )
                            }
                            placeholder="(00) 00000-0000"
                            aria-label="Telefone do coordenador"
                            className="w-full min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/12 text-xs tabular-nums text-[#18171C] dark:text-[#F4F4F6]"
                          />
                          <div className="flex items-center gap-1.5">
                            <select
                              aria-label="Nota do coordenador"
                              value={
                                coordEditRating === 'acima_media'
                                  ? 'bom'
                                  : coordEditRating
                              }
                              onChange={(e) =>
                                setCoordEditRating(
                                  e.target.value as SpeakerPerformanceRating | ''
                                )
                              }
                              className="w-full min-h-[34px] px-2 rounded-lg bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/12 text-xs text-[#18171C] dark:text-[#F4F4F6]"
                            >
                              <option value="">Sem Nota</option>
                              {COORDINATOR_RATING_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <span
                              className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center shrink-0 ${getRatingColorBadgeClass(coordEditRating)}`}
                            >
                              {coordEditRating
                                ? RATING_LABEL[coordEditRating]
                                : 'Padrão'}
                            </span>
                          </div>
                        </div>
                        <input
                          type="text"
                          value={coordEditArrangementText}
                          onChange={(e) =>
                            setCoordEditArrangementText(e.target.value)
                          }
                          placeholder="Texto de arranjo / status (opcional)"
                          aria-label="Texto de arranjo do coordenador"
                          className="w-full min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/12 text-xs text-[#18171C] dark:text-[#F4F4F6]"
                        />
                        <textarea
                          rows={2}
                          value={coordEditNotes}
                          onChange={(e) => setCoordEditNotes(e.target.value)}
                          placeholder="Observações sobre o coordenador..."
                          aria-label="Observações sobre o coordenador"
                          className="w-full p-2 rounded-lg bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/12 text-xs text-[#18171C] dark:text-[#F4F4F6]"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => handleDeleteCoordinatorCard(item)}
                          className="min-h-[32px] px-2.5 rounded-lg bg-rose-500/12 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Apagar</span>
                        </button>
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingCoordKey(null)}
                            className="min-h-[32px] px-2.5 rounded-lg bg-black/8 hover:bg-black/12 dark:bg-white/10 dark:hover:bg-white/15 text-[#18171C] dark:text-[#F4F4F6] text-[11px] font-semibold"
                          >
                            Cancelar
                          </button>
                          <button
                            type="submit"
                            className="min-h-[32px] px-3 rounded-lg bg-[#2756CA] hover:bg-[#1E46AD] text-white text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <Check className="w-3 h-3" />
                            <span>Salvar</span>
                          </button>
                        </div>
                      </div>
                    </form>
                  );
                }

                return (
                  <div
                    key={item.key}
                    className="p-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08] space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <p className="text-xs font-bold text-[#18171C] dark:text-[#F4F4F6] truncate">
                          {item.coordinatorName}
                        </p>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-block ${getRatingColorBadgeClass(item.latestRating)}`}
                        >
                          {item.latestRating
                            ? RATING_LABEL[item.latestRating]
                            : 'Sem Nota'}
                        </span>
                      </div>

                      <div className="inline-flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEditCoordinator(item)}
                          aria-label={`Editar coordenador ${item.coordinatorName}`}
                          title="Editar Coordenador"
                          className="min-h-[30px] px-2 py-1 rounded-md bg-[#2756CA]/10 hover:bg-[#2756CA]/18 text-[#2756CA] dark:text-[#7AA2FF] text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                        >
                          <Pencil className="w-3 h-3 shrink-0" />
                          <span>Editar Coordenador</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCoordinatorCard(item)}
                          aria-label={`Apagar coordenador ${item.coordinatorName}`}
                          title="Apagar coordenador"
                          className="min-h-[30px] min-w-[30px] p-1.5 rounded-md hover:bg-rose-500/15 text-rose-600 dark:text-rose-400 inline-flex items-center justify-center transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <p className="text-[11px] text-[#18171C]/70 dark:text-[#F4F4F6]/70 truncate">
                      {item.congregation}
                      {item.phone
                        ? ` · ${formatBrazilianPhoneDisplay(item.phone)}`
                        : ''}
                    </p>
                    {item.arrangementText && (
                      <p className="text-[11px] font-medium text-[#18171C]/75 dark:text-[#F4F4F6]/75 truncate">
                        {item.arrangementText}
                      </p>
                    )}
                    {item.latestNotes && (
                      <p className="text-[11px] text-[#18171C]/60 dark:text-[#F4F4F6]/60 line-clamp-2 pt-0.5">
                        {item.latestNotes}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Planilha estilo Excel (oculta quando Coordenadores está selecionado) */}
      {!showCoordSummary && (
      <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/[0.12] shadow-xs dark:shadow-none overflow-hidden">
        <div className="overflow-x-auto lg:landscape:overflow-x-visible xl:overflow-x-visible">
          <div className="w-full min-w-[820px] lg:landscape:min-w-0 xl:min-w-0">
            {/* Cabeçalho principal idêntico ao banner do Excel: "Arranjo de Oradores" | "2026" */}
            <div className="grid grid-cols-12 border-b-2 border-[#18171C]/25 dark:border-white/20 bg-white dark:bg-[#18171C]">
              <div className="col-span-8 px-4 py-3 sm:py-4 flex items-center justify-center border-r border-[#18171C]/15 dark:border-white/15">
                <span className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#2B579A] dark:text-[#6DA2F5]">
                  Arranjo de Oradores
                </span>
              </div>
              <div className="col-span-4 px-4 py-3 sm:py-4 flex items-center justify-center gap-2 sm:gap-4">
                <button
                  type="button"
                  onClick={() => handleStepYear(-1)}
                  disabled={prevExistingYear === null}
                  aria-label="Ano anterior"
                  title={
                    prevExistingYear !== null
                      ? `Ir para ${prevExistingYear}`
                      : 'Não há ano anterior cadastrado'
                  }
                  className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-[#2B579A] dark:text-[#6DA2F5] hover:bg-[#2B579A]/10 dark:hover:bg-[#6DA2F5]/15 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>
                <span className="font-display text-2xl sm:text-3xl font-bold tracking-tight tabular-nums text-[#2B579A] dark:text-[#6DA2F5] min-w-[72px] text-center select-none">
                  {activeYear}
                </span>
                <button
                  type="button"
                  onClick={() => handleStepYear(1)}
                  disabled={nextExistingYear === null}
                  aria-label="Próximo ano"
                  title={
                    nextExistingYear !== null
                      ? `Ir para ${nextExistingYear}`
                      : 'Use "+ Ano" para adicionar novos anos'
                  }
                  className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-[#2B579A] dark:text-[#6DA2F5] hover:bg-[#2B579A]/10 dark:hover:bg-[#6DA2F5]/15 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
              </div>
            </div>

            {filteredRows.length === 0 ? (
              <div className="min-h-[420px] flex flex-col bg-[#F4F4F6]/50 dark:bg-[#111015]/50">
                <table className="w-full table-fixed border-collapse text-xs">
                  <colgroup>
                    <col className="w-[88px] lg:landscape:w-[9%] xl:w-[9%]" />
                    <col className="w-[175px] lg:landscape:w-[20%] xl:w-[20%]" />
                    <col className="w-[135px] lg:landscape:w-[15%] xl:w-[15%]" />
                    <col className="lg:landscape:w-[27%] xl:w-[27%]" />
                    <col className="w-[125px] lg:landscape:w-[13%] xl:w-[13%]" />
                    <col className="w-[162px] lg:landscape:w-[16%] xl:w-[16%]" />
                  </colgroup>
                  <thead>
                    <tr className="bg-[#232730] dark:bg-[#0D0D12] text-white border-b border-[#18171C]/25 dark:border-white/15">
                      <th
                        scope="col"
                        className="px-2 py-1.5 text-center text-[11px] font-bold tracking-wide text-white/95 border-r border-white/15 whitespace-nowrap"
                      >
                        {activeYear}
                      </th>
                      <th
                        scope="col"
                        className="px-2 py-1.5 text-center text-[11px] font-bold border-r border-white/15"
                      >
                        Congregação e Cidade
                      </th>
                      <th
                        scope="col"
                        className="px-2 py-1.5 text-center text-[11px] font-bold border-r border-white/15"
                      >
                        Orador
                      </th>
                      <th
                        scope="col"
                        className="px-2.5 py-1.5 text-center text-[11px] font-bold border-r border-white/15"
                      >
                        Tema do Discurso
                      </th>
                      <th
                        scope="col"
                        className="px-2 py-1.5 text-center text-[11px] font-bold border-r border-white/15"
                      >
                        Oratória
                      </th>
                      <th
                        scope="col"
                        className="px-2 py-1.5 text-center text-[11px] font-bold"
                      >
                        {isOutgoingScope ? '' : 'Coordenador e Arranjo'}
                      </th>
                    </tr>
                  </thead>
                </table>

                <div className="flex-1 p-8 sm:p-10 flex flex-col items-center justify-center text-center space-y-3">
                  <p className="text-sm font-semibold text-[#18171C] dark:text-[#F4F4F6]">
                    {yearRows.length === 0
                      ? `A planilha de ${activeYear} ainda está vazia.`
                      : 'Nenhuma linha encontrada com os filtros atuais.'}
                  </p>
                  <p className="text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65 max-w-md mx-auto">
                    {yearRows.length === 0
                      ? 'Adicione discursos atuais ou futuros, eventos como Congresso ou Visita do Superintendente, ou clique em "Puxar da Agenda" para importar dos seus arranjos.'
                      : 'Limpe a busca ou altere o filtro de notas para visualizar todas as linhas.'}
                  </p>
                  {yearRows.length === 0 && (
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openNewRowModal('talk')}
                        className="min-h-[40px] px-4 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Adicionar Primeiro Discurso</span>
                      </button>
                      {pendingSyncCount > 0 && (
                        <button
                          type="button"
                          onClick={handleSyncFromArrangements}
                          className="min-h-[40px] px-4 rounded-xl bg-[#244437] hover:bg-[#1D372C] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Puxar {pendingSyncCount} da Agenda</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="min-h-[420px]">
                <table className="w-full table-fixed border-collapse text-xs">
                  <colgroup>
                    <col className="w-[88px] lg:landscape:w-[9%] xl:w-[9%]" />
                    <col className="w-[175px] lg:landscape:w-[20%] xl:w-[20%]" />
                    <col className="w-[135px] lg:landscape:w-[15%] xl:w-[15%]" />
                    <col className="lg:landscape:w-[27%] xl:w-[27%]" />
                    <col className="w-[125px] lg:landscape:w-[13%] xl:w-[13%]" />
                    <col className="w-[162px] lg:landscape:w-[16%] xl:w-[16%]" />
                  </colgroup>

                  <tbody>
                    {groupedBlocks.map((block) => (
                      <React.Fragment key={`${activeYear}-${block.monthIdx}`}>
                        {/* Faixa divisória escura entre meses igual ao Excel */}
                        <tr className="bg-[#232730] dark:bg-[#0D0D12] text-white border-b border-[#18171C]/25 dark:border-white/15">
                          <th
                            scope="col"
                            className="px-2 py-1.5 text-center text-[11px] font-bold tracking-wide text-white/95 border-r border-white/15 whitespace-nowrap"
                          >
                            {block.monthLabel}
                          </th>
                          <th
                            scope="col"
                            className="px-2 py-1.5 text-center text-[11px] font-bold border-r border-white/15"
                          >
                            Congregação e Cidade
                          </th>
                          <th
                            scope="col"
                            className="px-2 py-1.5 text-center text-[11px] font-bold border-r border-white/15"
                          >
                            Orador
                          </th>
                          <th
                            scope="col"
                            className="px-2.5 py-1.5 text-center text-[11px] font-bold border-r border-white/15"
                          >
                            Tema do Discurso
                          </th>
                          <th
                            scope="col"
                            className="px-2 py-1.5 text-center text-[11px] font-bold border-r border-white/15"
                          >
                            Oratória
                          </th>
                          <th
                            scope="col"
                            className="px-2 py-1.5 text-center text-[11px] font-bold"
                          >
                            {isOutgoingScope ? '' : 'Coordenador e Arranjo'}
                          </th>
                        </tr>

                      {block.entries.map((entry) => {
                        if (entry.kindType === 'skipped') {
                          const { placeholder } = entry;
                          const shortDate = formatExcelShortDate(
                            placeholder.dateISO
                          );
                          return (
                            <tr
                              key={placeholder.id}
                              role="button"
                              tabIndex={0}
                              onClick={() =>
                                openNewRowModalForDate(placeholder.dateISO)
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  openNewRowModalForDate(placeholder.dateISO);
                                }
                              }}
                              title={`Semana sem orador preenchido (${shortDate}) — clique para criar um novo registro`}
                              className="bg-white dark:bg-[#18171C] hover:bg-[#2756CA]/[0.05] dark:hover:bg-[#7AA2FF]/[0.08] border-b border-[#18171C]/15 dark:border-white/12 transition-colors cursor-pointer align-middle"
                            >
                              <td className="px-2 py-2.5 text-center font-medium tabular-nums text-[#18171C] dark:text-[#F4F4F6] border-r border-[#18171C]/15 dark:border-white/12 whitespace-nowrap">
                                {shortDate}
                              </td>
                              <td className="px-2 py-2.5 border-r border-[#18171C]/15 dark:border-white/12" />
                              <td className="px-2 py-2.5 border-r border-[#18171C]/15 dark:border-white/12" />
                              <td className="px-2.5 py-2.5 border-r border-[#18171C]/15 dark:border-white/12" />
                              <td className="px-1.5 py-2.5 border-r border-[#18171C]/15 dark:border-white/12" />
                              <td className="px-2 py-2.5" />
                            </tr>
                          );
                        }

                        const { row } = entry;
                        if (row.kind === 'event') {
                          return (
                            <tr
                              key={row.id}
                              className="bg-[#EAF1FF] hover:bg-[#DCE7FE] dark:bg-[#2756CA]/18 dark:hover:bg-[#2756CA]/26 border-b border-[#2756CA]/20 dark:border-[#6DA2F5]/25 transition-colors"
                            >
                              <td className="px-2 py-2 text-center font-bold tabular-nums text-[#1E3F96] dark:text-[#A9C4FF] border-r border-[#2756CA]/15 dark:border-[#6DA2F5]/20 whitespace-nowrap">
                                {formatExcelShortDate(row.dateISO, row.dateDisplay)}
                              </td>
                              <td
                                colSpan={5}
                                onClick={() => openEditRowModal(row)}
                                title="Clique para editar ou excluir este evento"
                                className="px-3 py-2 text-center font-bold text-[#1E3F96] dark:text-[#D5E3FF] cursor-pointer"
                              >
                                <span>{row.congregationCity}</span>
                                {row.talkNotes && (
                                  <span className="ml-2 font-normal text-[11px] text-[#1E3F96]/75 dark:text-[#D5E3FF]/75">
                                    · {row.talkNotes}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        }

                        const specialType = resolveSpecialTalkType(row);
                        const isSpecialRow = specialType !== 'public';
                        const rowBgClass = isSpecialRow
                          ? 'bg-[#E6F4EA] hover:bg-[#D8EED1] dark:bg-[#1F3A2E]/50 dark:hover:bg-[#1F3A2E]/65'
                          : 'bg-white dark:bg-[#18171C] hover:bg-[#F8F9FB] dark:hover:bg-[#1E1D24]';

                        const coordColorClass = isOutgoingScope
                          ? ''
                          : getCoordinatorCellClass(row.coordinatorRating);

                        return (
                          <tr
                            key={row.id}
                            className={`${rowBgClass} border-b border-[#18171C]/15 dark:border-white/12 transition-colors align-middle`}
                          >
                            {/* Data */}
                            <td className="px-2 py-2 text-center font-medium tabular-nums text-[#18171C] dark:text-[#F4F4F6] border-r border-[#18171C]/15 dark:border-white/12 whitespace-nowrap">
                              {formatExcelShortDate(row.dateISO, row.dateDisplay)}
                            </td>

                            {/* Congregação e Cidade */}
                            <td className="px-2 py-2 text-center break-words text-[#18171C] dark:text-[#F4F4F6] border-r border-[#18171C]/15 dark:border-white/12">
                              {row.congregationCity}
                            </td>

                            {/* Orador */}
                            <td className="px-2 py-2 text-center break-words font-medium text-[#18171C] dark:text-[#F4F4F6] border-r border-[#18171C]/15 dark:border-white/12">
                              {row.speakerName.trim() ? (
                                <>
                                  <div>{row.speakerName}</div>
                                  <div className="text-[10px] font-normal text-[#18171C]/60 dark:text-[#F4F4F6]/55 mt-0.5">
                                    {ARRANGEMENT_TYPE_SHORT[resolveRowType(row)]}
                                  </div>
                                </>
                              ) : resolveRowType(row) !== 'outgoing' ? (
                                <>
                                  <div>—</div>
                                  <div className="text-[10px] font-normal text-[#18171C]/60 dark:text-[#F4F4F6]/55 mt-0.5">
                                    {ARRANGEMENT_TYPE_SHORT[resolveRowType(row)]}
                                  </div>
                                </>
                              ) : null}
                            </td>

                            {/* Tema do Discurso + Anotações atuais/futuras (único ponto de clique para editar) */}
                            <td
                              role="button"
                              tabIndex={0}
                              onClick={() => openEditRowModal(row)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  openEditRowModal(row);
                                }
                              }}
                              title="Clique para editar ou excluir este registro"
                              className="px-2.5 py-2 text-left break-words text-[#18171C] dark:text-[#F4F4F6] border-r border-[#18171C]/15 dark:border-white/12 cursor-pointer hover:bg-[#2756CA]/[0.06] dark:hover:bg-[#7AA2FF]/[0.08] transition-colors"
                            >
                              {(() => {
                                const themeText = getThemeCellText(
                                  row.outlineNumber,
                                  row.themeTitle,
                                  !row.talkNotes && !isSpecialRow
                                );
                                return (
                                  <>
                                    {(isSpecialRow || themeText) && (
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        {isSpecialRow && (
                                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#244437]/12 dark:bg-[#5EC498]/20 text-[#1E4631] dark:text-[#86E0B7] text-[10px] font-bold uppercase tracking-wide shrink-0">
                                            <Sparkles className="w-2.5 h-2.5" />
                                            <span>
                                              {specialType === 'special_meeting'
                                                ? 'Reunião Especial'
                                                : 'Discurso Especial'}
                                            </span>
                                          </span>
                                        )}
                                        {themeText && <span>{themeText}</span>}
                                      </div>
                                    )}
                                    {row.talkNotes && (
                                      <p
                                        className={`${isSpecialRow || themeText ? 'mt-0.5 ' : ''}text-[11px] text-[#2756CA] dark:text-[#8FB2FF] flex items-start gap-1 leading-snug`}
                                      >
                                        <MessageSquareText className="w-3 h-3 shrink-0 mt-0.5" />
                                        <span>{row.talkNotes}</span>
                                      </p>
                                    )}
                                  </>
                                );
                              })()}
                            </td>

                            {/* Oratória (Nota do Orador) */}
                            <td className="px-1.5 py-1.5 text-center border-r border-[#18171C]/15 dark:border-white/12">
                              <OratoriaRatingSelect
                                ariaLabel={`Nota de oratória para ${row.speakerName || 'orador'}`}
                                value={row.speakerRating ?? ''}
                                onChange={(nextRating) =>
                                  updateSpreadsheetRow(row.id, {
                                    speakerRating: nextRating,
                                  })
                                }
                              />
                            </td>

                            {/* Coordenador e Arranjo (apenas cor indicativa Bom=verde, Médio=amarelo, Ruim=vermelho; nota editada apenas em Editar Coordenador) */}
                            {isOutgoingScope ? (
                              <td className="px-2 py-2" />
                            ) : (
                              <td
                                className={`px-2 py-2 text-center break-words ${coordColorClass}`}
                              >
                                {(row.coordinatorName ||
                                  row.coordinatorPhone ||
                                  row.coordinatorArrangementText ||
                                  row.coordinatorNotes) && (
                                  <div className="space-y-0.5">
                                    {row.coordinatorName && (
                                      <div className="font-semibold leading-tight">
                                        {row.coordinatorName}
                                      </div>
                                    )}
                                    {row.coordinatorPhone && (
                                      <div className="text-[11px] tabular-nums leading-tight opacity-90">
                                        {formatBrazilianPhoneDisplay(
                                          row.coordinatorPhone
                                        )}
                                      </div>
                                    )}
                                    {row.coordinatorArrangementText && (
                                      <div className="text-[11px] font-medium leading-tight">
                                        {row.coordinatorArrangementText}
                                      </div>
                                    )}
                                    {row.coordinatorNotes && (
                                      <p className="text-[10px] leading-snug opacity-90 line-clamp-2">
                                        {row.coordinatorNotes}
                                      </p>
                                    )}
                                  </div>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Barra inferior de abas de anos estilo Excel: sem totais e com opção de apagar */}
        <div className="px-3 py-2 bg-[#ECEEF2] dark:bg-[#121116] border-t border-[#18171C]/15 dark:border-white/[0.1] flex flex-wrap items-center gap-1.5">
          {spreadsheetYears.map((yr) => {
            const isActive = yr === activeYear;
            const canDelete = spreadsheetYears.length > 1;
            return (
              <div
                key={yr}
                className={`min-h-[34px] rounded-t-lg rounded-b-md text-xs font-bold tabular-nums transition-colors inline-flex items-center overflow-hidden ${
                  isActive
                    ? 'bg-white dark:bg-[#1E5266] text-[#1E5266] dark:text-white border border-[#18171C]/15 dark:border-white/20 shadow-xs'
                    : 'bg-[#1E5266] hover:bg-[#25657D] text-white/90 dark:bg-[#23222A] dark:hover:bg-[#2E2D37] dark:text-[#F4F4F6]/80'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedYear(yr);
                  }}
                  className={`min-h-[34px] py-1 text-left ${
                    canDelete ? 'pl-3.5 pr-1.5' : 'px-3.5'
                  }`}
                >
                  {yr}
                </button>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => handleRequestDeleteYear(yr)}
                    aria-label={`Apagar ano ${yr}`}
                    title={`Apagar ano ${yr}`}
                    className={`min-h-[34px] px-1.5 inline-flex items-center justify-center transition-colors ${
                      isActive
                        ? 'text-[#1E5266]/60 hover:text-rose-600 hover:bg-rose-500/10 dark:text-white/65 dark:hover:text-rose-300'
                        : 'text-white/65 hover:text-rose-200 hover:bg-black/15 dark:text-[#F4F4F6]/55 dark:hover:text-rose-300'
                    }`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}

          {addingYear ? (
            <form
              onSubmit={handleAddYearSubmit}
              className="inline-flex items-center gap-1"
            >
              <input
                type="number"
                min={2020}
                max={2100}
                value={newYearInput}
                onChange={(e) => setNewYearInput(e.target.value)}
                aria-label="Novo ano da planilha"
                className="w-[74px] h-[34px] px-2 rounded-md bg-white dark:bg-[#18171C] border border-[#18171C]/20 dark:border-white/20 text-xs font-bold tabular-nums text-[#18171C] dark:text-[#F4F4F6]"
              />
              <button
                type="submit"
                aria-label="Confirmar ano"
                className="h-[34px] px-2 rounded-md bg-[#2756CA] text-white text-xs font-semibold"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setAddingYear(false)}
                aria-label="Cancelar"
                className="h-[34px] px-2 rounded-md bg-black/10 dark:bg-white/10 text-xs"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                const maxYear =
                  spreadsheetYears[spreadsheetYears.length - 1] ?? 2029;
                setNewYearInput(String(maxYear + 1));
                setAddingYear(true);
              }}
              aria-label="Adicionar ano à planilha"
              className="min-h-[34px] px-2.5 rounded-md bg-white/80 hover:bg-white dark:bg-[#23222A] dark:hover:bg-[#2E2D37] border border-[#18171C]/15 dark:border-white/10 text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Ano</span>
            </button>
          )}
        </div>
      </section>
      )}

      {/* Modal de Adição / Edição de Linha, Anotações Atuais/Futuras e Notas */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4">
          <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/12 p-4 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#18171C]/10 dark:border-white/10">
              <h3 className="font-display text-base sm:text-lg font-bold text-[#18171C] dark:text-[#F4F4F6]">
                {editingRowId
                  ? 'Editar Registro e Avaliações'
                  : 'Novo Registro na Planilha'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fechar janela"
                className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-[#18171C]/65 dark:text-[#F4F4F6]/65 hover:bg-black/5 dark:hover:bg-white/[0.08]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveRow} className="space-y-4">
              {/* Tipo de linha: Discurso ou Evento Especial */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setFormKind('talk')}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                    formKind === 'talk'
                      ? 'bg-[#2756CA] text-white'
                      : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70'
                  }`}
                >
                  Discurso Público
                </button>
                <button
                  type="button"
                  onClick={() => setFormKind('event')}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                    formKind === 'event'
                      ? 'bg-[#765528] text-white'
                      : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70'
                  }`}
                >
                  Evento (Congresso / Visita)
                </button>
              </div>

              {formKind === 'talk' && (
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80">
                    Origem / Tipo do Orador
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08]">
                    {(
                      [
                        { value: 'incoming', label: 'Orador de Fora' },
                        { value: 'outgoing', label: 'Saindo' },
                        { value: 'local_home', label: 'Local (Na congregação)' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setFormArrangementType(opt.value)}
                        className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold transition-colors ${
                          formArrangementType === opt.value
                            ? 'bg-[#2756CA] text-white'
                            : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:bg-white/70 dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="spr-date"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    Data (para ordenação e ano) *
                  </label>
                  <input
                    id="spr-date"
                    type="date"
                    required
                    value={formDateISO}
                    onChange={(e) => setFormDateISO(e.target.value)}
                    className="w-[300px] max-w-full min-h-[40px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm tabular-nums text-[#18171C] dark:text-[#F4F4F6]"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="spr-date-display"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    Texto exibido na Data (opcional)
                  </label>
                  <input
                    id="spr-date-display"
                    type="text"
                    value={formDateDisplay}
                    onChange={(e) => setFormDateDisplay(e.target.value)}
                    placeholder={
                      formKind === 'event'
                        ? 'Ex: 28-30/08/2026 ou 10 à 15 nov'
                        : 'Ex: 2-ago (automático se vazio)'
                    }
                    className="w-[300px] max-w-full min-h-[40px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                  />
                </div>

                <div
                  className={
                    formKind === 'event' ? 'sm:col-span-2 space-y-1' : 'sm:col-span-2 space-y-1.5 relative'
                  }
                >
                  <label
                    htmlFor="spr-cong"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    {formKind === 'event'
                      ? 'Nome do Evento Especial *'
                      : 'Congregação e Cidade *'}
                  </label>
                  <input
                    id="spr-cong"
                    type="text"
                    required
                    value={formCongregationCity}
                    onChange={(e) =>
                      formKind === 'talk'
                        ? handleCongregationInputChange(e.target.value)
                        : setFormCongregationCity(e.target.value)
                    }
                    onFocus={() => {
                      if (formKind === 'talk' && registeredCongregations.length > 0) {
                        setCongDropdownOpen(true);
                      }
                    }}
                    placeholder={
                      formKind === 'event'
                        ? 'Ex: Congresso Regional / Visita do Superintendente'
                        : 'Digite ou escolha uma congregação cadastrada (ex: Altinópolis - SP)'
                    }
                    className="w-full min-h-[40px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                  />

                  {formKind === 'talk' &&
                    congDropdownOpen &&
                    matchingCongregations.length > 0 && (
                      <div className="rounded-xl border border-[#18171C]/15 dark:border-white/15 bg-white dark:bg-[#1E1D24] shadow-lg max-h-48 overflow-y-auto divide-y divide-[#18171C]/8 dark:divide-white/8">
                        <div className="px-3 py-1.5 flex items-center justify-between text-[11px] font-semibold text-[#18171C]/65 dark:text-[#F4F4F6]/65 bg-[#F4F4F6]/70 dark:bg-[#141318]">
                          <span>Congregações cadastradas ({matchingCongregations.length})</span>
                          <button
                            type="button"
                            onClick={() => setCongDropdownOpen(false)}
                            className="text-[#2756CA] dark:text-[#89A8FF] hover:underline"
                          >
                            Fechar
                          </button>
                        </div>
                        {matchingCongregations.map((c) => (
                          <button
                            key={c.congregationCity}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              applyCongregationData(c);
                            }}
                            className="w-full px-3 py-2 text-left hover:bg-[#2756CA]/8 dark:hover:bg-[#2756CA]/20 transition-colors flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#18171C] dark:text-[#F4F4F6]">
                                {c.congregationCity}
                              </div>
                              <div className="text-[11px] text-[#18171C]/65 dark:text-[#F4F4F6]/65 truncate">
                                {c.coordinatorName
                                  ? `Coord.: ${c.coordinatorName}${c.coordinatorPhone ? ` · ${c.coordinatorPhone}` : ''}`
                                  : 'Sem coordenador cadastrado ainda'}
                              </div>
                            </div>
                            {c.coordinatorRating && (
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${getRatingColorBadgeClass(c.coordinatorRating)}`}
                              >
                                {RATING_LABEL[c.coordinatorRating]}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}

                  {formKind === 'talk' && matchedExactCongregation && (
                    <div className="rounded-xl px-3 py-2 bg-[#2756CA]/8 dark:bg-[#2756CA]/18 border border-[#2756CA]/20 text-[11px] text-[#18171C] dark:text-[#F4F4F6] space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-semibold text-[#2756CA] dark:text-[#89A8FF]">
                          Coordenador já cadastrado ·{' '}
                          {matchedExactCongregation.congregationCity}
                          {matchedExactCongregation.talksCount > 0
                            ? ` (${matchedExactCongregation.talksCount} ${
                                matchedExactCongregation.talksCount === 1
                                  ? 'registro'
                                  : 'registros'
                              })`
                            : ''}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            applyCongregationData(matchedExactCongregation)
                          }
                          className="text-[11px] font-semibold text-[#2756CA] dark:text-[#89A8FF] hover:underline"
                        >
                          Aplicar dados
                        </button>
                      </div>
                      <div className="text-[#18171C]/80 dark:text-[#F4F4F6]/80">
                        Coordenador:{' '}
                        <strong>
                          {matchedExactCongregation.coordinatorName || 'Não informado'}
                        </strong>
                        {matchedExactCongregation.coordinatorPhone
                          ? ` · Tel: ${matchedExactCongregation.coordinatorPhone}`
                          : ''}
                        {matchedExactCongregation.coordinatorRating
                          ? ` · Nota: ${RATING_LABEL[matchedExactCongregation.coordinatorRating]}`
                          : ''}
                      </div>
                      {matchedExactCongregation.coordinatorNotes && (
                        <div className="text-[#18171C]/65 dark:text-[#F4F4F6]/65">
                          Obs.: {matchedExactCongregation.coordinatorNotes}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {formKind === 'talk' && (
                  <>
                    <div className="space-y-1">
                      <label
                        htmlFor="spr-speaker"
                        className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                      >
                        Orador
                      </label>
                      <input
                        id="spr-speaker"
                        type="text"
                        value={formSpeakerName}
                        onChange={(e) => setFormSpeakerName(e.target.value)}
                        placeholder="Ex: Miguel Patachi"
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="spr-outline"
                        className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                      >
                        Nº do Esboço (S-99)
                      </label>
                      <input
                        id="spr-outline"
                        type="text"
                        value={formOutlineNumber}
                        onChange={(e) => handleOutlineChange(e.target.value)}
                        placeholder="Ex: 111"
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm tabular-nums text-[#18171C] dark:text-[#F4F4F6]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="spr-speaker-rating"
                        className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                      >
                        Oratória (Nota do Orador)
                      </label>
                      <OratoriaRatingSelect
                        id="spr-speaker-rating"
                        variant="modal"
                        ariaLabel="Oratória (Nota do Orador)"
                        value={formSpeakerRating}
                        onChange={(nextRating) =>
                          setFormSpeakerRating(nextRating ?? '')
                        }
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="spr-special-type"
                        className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                      >
                        Tipo de Discurso
                      </label>
                      <select
                        id="spr-special-type"
                        value={formSpecialTalkType}
                        onChange={(e) =>
                          setFormSpecialTalkType(
                            e.target.value as SpecialTalkType
                          )
                        }
                        className={`w-full min-h-[40px] px-3 rounded-xl border text-sm transition-colors ${
                          formSpecialTalkType !== 'public'
                            ? 'bg-[#E6F4EA] dark:bg-[#1F3A2E]/55 border-[#244437]/30 dark:border-[#5EC498]/35 font-semibold text-[#1E4631] dark:text-[#86E0B7]'
                            : 'bg-[#F4F4F6] dark:bg-[#111015] border-[#18171C]/15 dark:border-white/10 text-[#18171C] dark:text-[#F4F4F6]'
                        }`}
                      >
                        {SPECIAL_TALK_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-2 space-y-1">
                      <label
                        htmlFor="spr-theme"
                        className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                      >
                        Tema do Discurso
                      </label>
                      <input
                        id="spr-theme"
                        type="text"
                        value={formThemeTitle}
                        onChange={(e) => setFormThemeTitle(e.target.value)}
                        onBlur={handleThemeTitleBlur}
                        placeholder="Preenchido automaticamente pelo número do S-99"
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                      />
                    </div>
                  </>
                )}

                {/* Anotações atuais e futuras sobre o discurso */}
                <div className="sm:col-span-2 space-y-1">
                  <label
                    htmlFor="spr-talk-notes"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    Anotações atuais e futuras do discurso / orador
                  </label>
                  <textarea
                    id="spr-talk-notes"
                    rows={2}
                    value={formTalkNotes}
                    onChange={(e) => setFormTalkNotes(e.target.value)}
                    placeholder="Observações sobre entrega, pontos fortes, lembretes futuros, hospedagem ou substituição..."
                    className="w-full p-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-xs sm:text-sm text-[#18171C] dark:text-[#F4F4F6]"
                  />
                </div>
              </div>

              {formError && (
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                  {formError}
                </p>
              )}

              <div
                className={`flex flex-wrap items-center gap-2 pt-2 border-t border-[#18171C]/10 dark:border-white/10 ${
                  editingRowId ? 'justify-between' : 'justify-end'
                }`}
              >
                {editingRowId && (
                  <button
                    type="button"
                    onClick={handleDeleteEditingRow}
                    className="min-h-[42px] px-4 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 border border-rose-500/25 text-rose-700 dark:text-rose-300 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                    <span>Excluir</span>
                  </button>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="min-h-[42px] px-4 rounded-xl bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] text-xs sm:text-sm font-semibold"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="min-h-[42px] px-5 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs sm:text-sm font-semibold"
                  >
                    {editingRowId ? 'Salvar Alterações' : 'Adicionar à Planilha'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Cadastro de Coordenador de Oradores & Arranjo (Outra Congregação) */}
      {coordModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4">
          <div className="w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/12 p-4 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#18171C]/10 dark:border-white/10">
              <div className="flex items-center gap-2 min-w-0">
                <Award className="w-4 h-4 shrink-0 text-[#2756CA] dark:text-[#7AA2FF]" />
                <h3 className="font-display text-base sm:text-lg font-bold text-[#18171C] dark:text-[#F4F4F6] truncate">
                  Coordenador de Oradores &amp; Arranjo (Outra Congregação)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCoordModalOpen(false)}
                aria-label="Fechar janela"
                className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-[#18171C]/65 dark:text-[#F4F4F6]/65 hover:bg-black/5 dark:hover:bg-white/[0.08]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNewCoordinator} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2 space-y-1">
                  <label
                    htmlFor="new-coord-cong"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    Congregação e Cidade *
                  </label>
                  <input
                    id="new-coord-cong"
                    type="text"
                    required
                    value={newCoordCong}
                    onChange={(e) => setNewCoordCong(e.target.value)}
                    placeholder="Ex: Altinópolis - SP"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="new-coord-name"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    Nome do Coordenador *
                  </label>
                  <input
                    id="new-coord-name"
                    type="text"
                    required
                    value={newCoordName}
                    onChange={(e) => setNewCoordName(e.target.value)}
                    placeholder="Ex: Igor Gomes"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="new-coord-phone"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    Telefone / Contato
                  </label>
                  <input
                    id="new-coord-phone"
                    type="tel"
                    inputMode="tel"
                    maxLength={15}
                    value={newCoordPhone}
                    onChange={(e) =>
                      setNewCoordPhone(
                        formatBrazilianPhoneInput(e.target.value)
                      )
                    }
                    placeholder="(00) 00000-0000"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm tabular-nums text-[#18171C] dark:text-[#F4F4F6]"
                  />
                </div>

                <div className="sm:col-span-2 space-y-1">
                  <label
                    htmlFor="new-coord-rating"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    Nota do Coordenador
                  </label>
                  <div className="flex items-center gap-2">
                    <select
                      id="new-coord-rating"
                      value={newCoordRating}
                      onChange={(e) =>
                        setNewCoordRating(
                          e.target.value as SpeakerPerformanceRating | ''
                        )
                      }
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                    >
                      <option value="">Sem Nota</option>
                      {COORDINATOR_RATING_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <span
                      className={`min-h-[40px] px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center shrink-0 ${getRatingColorBadgeClass(newCoordRating)}`}
                    >
                      {newCoordRating ? RATING_LABEL[newCoordRating] : 'Sem Nota'}
                    </span>
                  </div>
                </div>

                <div className="sm:col-span-2 space-y-1">
                  <label
                    htmlFor="new-coord-arrangement"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    Texto do Arranjo / Status
                  </label>
                  <input
                    id="new-coord-arrangement"
                    type="text"
                    value={newCoordArrangementText}
                    onChange={(e) => setNewCoordArrangementText(e.target.value)}
                    placeholder="Ex: Substituição para... / (Falta o Contato)"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-sm text-[#18171C] dark:text-[#F4F4F6]"
                  />
                </div>

                <div className="sm:col-span-2 space-y-1">
                  <label
                    htmlFor="new-coord-notes"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    Anotações sobre o coordenador (comunicação, pontualidade, troca)
                  </label>
                  <textarea
                    id="new-coord-notes"
                    rows={2}
                    value={newCoordNotes}
                    onChange={(e) => setNewCoordNotes(e.target.value)}
                    placeholder="Notas sobre o coordenador dessa congregação..."
                    className="w-full p-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-xs sm:text-sm text-[#18171C] dark:text-[#F4F4F6]"
                  />
                </div>
              </div>

              {newCoordError && (
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                  {newCoordError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#18171C]/10 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setCoordModalOpen(false)}
                  className="min-h-[42px] px-4 rounded-xl bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] text-xs sm:text-sm font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-5 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs sm:text-sm font-semibold"
                >
                  Cadastrar Coordenador
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title}
        description={pendingConfirm?.description || ''}
        confirmLabel={pendingConfirm?.confirmLabel || 'Excluir'}
        onConfirm={() => pendingConfirm?.onConfirm()}
        onCancel={() => setPendingConfirm(null)}
      />
    </div>
  );
}
