'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Check,
  CalendarRange,
  Radio,
  ArrowDownLeft,
  ArrowUpRight,
  Image as ImageIcon,
  Music,
  Send,
  X,
  FileUp,
  Loader2,
  Home,
  Clock,
  FolderOpen,
  FileArchive,
  Download,
  Save,
  RotateCcw,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  MessageSquareText,
} from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';
import { useMeeting } from './MeetingProvider';
import SpeakersSpreadsheetView from './SpeakersSpreadsheetView';
import TalkOrEventModal from './TalkOrEventModal';
import { OutlinesListPanel, SongsListPanel } from './OutlinesAndSongsViews';
import CatalogLookupInput from './CatalogLookupInput';
import {
  SpeakerSpreadsheetRow,
  TalkArrangement,
  TalkArrangementType,
} from '@/lib/types';
import {
  getWeekBoundsMondayToSunday,
  parseLocalISODate,
} from '@/lib/week-utils';
import { extractTextFromPdf } from '@/lib/pdf-extractor';
import {
  isWeekendEventAlreadyCreated,
  parseHourglassWeekendPdfText,
} from '@/lib/hourglass-weekend-parser';
import {
  findS99OutlineNumberByTitle,
  findS99TitleByOutlineNumber,
  getMergedS99Themes,
  isS99CatalogPdfText,
  loadStoredS99Overrides,
  parseS99PdfText,
  saveStoredS99Overrides,
} from '@/lib/s99-talk-themes';
import { getMergedSongsCatalog } from '@/lib/songs-catalog';
import {
  convertFileListToPlaylists,
  findBestMatchingPlaylist,
  loadSavedPlaylistFolder,
  pickPlaylistDirectoryWithNativeApi,
  savePlaylistFolderFiles,
  searchSavedPlaylistFolderOnDemand,
  StoredPlaylistFile,
} from '@/lib/playlist-folder-store';

function formatBrazilianDateWithWeekday(dateISO: string): string {
  if (!dateISO) return '';
  const dt = parseLocalISODate(dateISO);
  if (!dt) return dateISO;
  const formatted = dt.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const weekday = dt.toLocaleDateString('pt-BR', { weekday: 'long' });
  const capitalizedWeekday =
    weekday.charAt(0).toLocaleUpperCase('pt-BR') + weekday.slice(1);
  return `${formatted} (${capitalizedWeekday})`;
}

function formatLongDateBRWithWeekday(dateISO: string): string {
  if (!dateISO) return '';
  const dt = parseLocalISODate(dateISO);
  if (!dt) return dateISO;
  const day = String(dt.getDate()).padStart(2, '0');
  const month = dt
    .toLocaleDateString('pt-BR', { month: 'long' })
    .toLocaleLowerCase('pt-BR');
  const year = dt.getFullYear();
  const weekday = dt.toLocaleDateString('pt-BR', { weekday: 'long' });
  const capitalizedWeekday =
    weekday.charAt(0).toLocaleUpperCase('pt-BR') + weekday.slice(1);
  return `${day}/${month}/${year} (${capitalizedWeekday})`;
}

function getGreetingByHour(baseMs?: number): string {
  const now = baseMs && baseMs > 0 ? new Date(baseMs) : new Date();
  const hour = now.getHours();
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

function looksLikeScheduleTime(note: string): boolean {
  return /^\d{1,2}(?:[:h]\d{0,2})\b/i.test(note.trim());
}


const MONTH_NAMES_PT = [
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

function getDefaultWeekendISODate(baseMs?: number): string {
  const now = baseMs && baseMs > 0 ? new Date(baseMs) : new Date();
  const day = now.getDay();
  const daysUntilSunday = day === 0 ? 0 : 7 - day;
  const sunday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + daysUntilSunday
  );
  const y = sunday.getFullYear();
  const m = String(sunday.getMonth() + 1).padStart(2, '0');
  const d = String(sunday.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function SpeakersCoordinatorView() {
  const {
    speakersSubTab,
    selectedArrangementForAV,
    setSelectedArrangementForAV,
    homeCongregation,
    localSpeakers,
    talkArrangements,
    updateTalkArrangement,
    deleteTalkArrangement,
    importWeekendCoordinatorData,
    speakerSpreadsheetRows,
    deleteSpreadsheetRow,
    arrangementYears,
    addArrangementYear,
    deleteArrangementYear,
    refreshTalkThemesFromS99,
    s99Overrides,
    songsOverrides,
    avCustomTexts: savedCustomAVTexts,
    setAvCustomTexts,
    avMeetingTime: savedAVMeetingTime,
    settings,
    hydrated,
    nowMs,
  } = useMeeting();

  const outlinesCatalog = useMemo(
    () => getMergedS99Themes(s99Overrides),
    [s99Overrides]
  );
  const songsCatalog = useMemo(
    () => getMergedSongsCatalog(songsOverrides),
    [songsOverrides]
  );

  const [avPageTab, setAvPageTab] = useState<'esbocos' | 'canticos'>(
    'esbocos'
  );
  const [avPreviewArrangementId, setAvPreviewArrangementId] = useState<
    string | null
  >(null);
  const [importingPdf, setImportingPdf] = useState(false);
  const [talkOrEventModalOpen, setTalkOrEventModalOpen] = useState(false);
  const [editingEventRow, setEditingEventRow] =
    useState<SpeakerSpreadsheetRow | null>(null);
  const [confirmDeleteEventRow, setConfirmDeleteEventRow] = useState<{
    id: string;
    label: string;
    isTalkRow?: boolean;
  } | null>(null);
  const [confirmDeleteArrangement, setConfirmDeleteArrangement] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const [pdfFeedback, setPdfFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
    detail?: string;
  } | null>(null);

  const handleImportWeekendPdf = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImportingPdf(true);
    setPdfFeedback(null);
    try {
      const { text } = await extractTextFromPdf(file);

      if (isS99CatalogPdfText(text)) {
        const parsedCatalog = parseS99PdfText(text);
        const count = Object.keys(parsedCatalog).length;
        if (count === 0) {
          setPdfFeedback({
            kind: 'error',
            message: 'Não foi possível identificar os números e temas neste S-99.',
          });
          return;
        }
        const mergedCatalog = {
          ...loadStoredS99Overrides(),
          ...parsedCatalog,
        };
        saveStoredS99Overrides(mergedCatalog);
        refreshTalkThemesFromS99(mergedCatalog);
        setPdfFeedback({
          kind: 'success',
          message: `Catálogo S-99 atualizado: ${count} temas carregados no banco de dados.`,
          detail:
            'Todos os números de esboço e temas existentes foram sincronizados automaticamente.',
        });
        return;
      }

      const parsed = parseHourglassWeekendPdfText(
        text,
        loadStoredS99Overrides()
      );

      if (
        parsed.arrangements.length === 0 &&
        parsed.localSpeakers.length === 0 &&
        parsed.events.length === 0
      ) {
        setPdfFeedback({
          kind: 'error',
          message:
            'Nenhum discurso ou orador foi identificado neste PDF. Verifique se é o formulário "Reunião do fim de semana" do Hourglass.',
        });
        return;
      }

      let addedEventsCount = 0;
      let existingEventsCount = 0;
      for (const evt of parsed.events) {
        if (isWeekendEventAlreadyCreated(speakerSpreadsheetRows, evt)) {
          existingEventsCount++;
        } else {
          addedEventsCount++;
        }
      }

      importWeekendCoordinatorData({
        homeCongregation: parsed.homeCongregation,
        localSpeakers: parsed.localSpeakers,
        arrangements: parsed.arrangements,
        events: parsed.events,
      });

      const congInfo = parsed.homeCongregation
        ? ` (${parsed.homeCongregation})`
        : '';
      const eventParts: string[] = [];
      if (addedEventsCount > 0) {
        eventParts.push(
          `${addedEventsCount} evento(s) de Visita do Superintendente criado(s) na planilha.`
        );
      }
      if (existingEventsCount > 0) {
        eventParts.push(
          `${existingEventsCount} evento(s) de Visita do Superintendente já existente(s) não foi(ram) repetido(s).`
        );
      }
      const eventsText =
        eventParts.length > 0 ? ` ${eventParts.join(' ')}` : '';
      const skippedText =
        parsed.skippedEvents.length > 0
          ? ` Eventos ignorados: ${parsed.skippedEvents.join(', ')}.`
          : '';

      setPdfFeedback({
        kind: 'success',
        message: `Formulário importado${congInfo}: ${parsed.arrangements.length} discursos/arranjos e ${parsed.localSpeakers.length} oradores locais preenchidos.${eventsText}`,
        detail: `Temas e números do S-99 aplicados automaticamente. Presidente, Dirigente de A Sentinela, Leitor de A Sentinela e Oração Final não foram copiados.${skippedText}`,
      });
    } catch {
      setPdfFeedback({
        kind: 'error',
        message: 'Não foi possível ler o arquivo PDF selecionado.',
      });
    } finally {
      setImportingPdf(false);
    }
  };

  // ---------------- PASTA .JWLPLAYLIST PARA ÁUDIO E VÍDEO ----------------
  const dirInputRef = useRef<HTMLInputElement | null>(null);
  const [playlistFolderName, setPlaylistFolderName] = useState<string>('');
  const [playlistFiles, setPlaylistFiles] = useState<StoredPlaylistFile[]>([]);
  const [selectedPlaylistPath, setSelectedPlaylistPath] = useState<string | null>(
    null
  );
  const [selectingPlaylistFolder, setSelectingPlaylistFolder] = useState(false);
  const [playlistFolderFeedback, setPlaylistFolderFeedback] = useState<{
    kind: 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);
  const [sharePlaylistFeedback, setSharePlaylistFeedback] = useState<
    string | null
  >(null);

  useEffect(() => {
    let active = true;
    loadSavedPlaylistFolder().then((saved) => {
      if (!active || !saved) return;
      setPlaylistFolderName(saved.folderName);
      setPlaylistFiles(saved.files);
    });
    return () => {
      active = false;
    };
  }, []);


  // ---------------- SEÇÃO 2: AGENDA DE ARRANJOS ----------------
  const currentYearFromNow = useMemo(
    () => (nowMs > 0 ? new Date(nowMs).getFullYear() : new Date().getFullYear()),
    [nowMs]
  );

  const currentWeek = useMemo(
    () =>
      getWeekBoundsMondayToSunday(
        nowMs > 0 ? new Date(nowMs) : new Date()
      ),
    [nowMs]
  );

  const [selectedAgendaYear, setSelectedAgendaYear] = useState<number>(() =>
    new Date().getFullYear()
  );
  const [addingAgendaYear, setAddingAgendaYear] = useState(false);
  const [newAgendaYearInput, setNewAgendaYearInput] = useState('');
  const [confirmDeleteAgendaYear, setConfirmDeleteAgendaYear] = useState<
    number | null
  >(null);

  const activeAgendaYear = useMemo(() => {
    if (arrangementYears.includes(selectedAgendaYear)) {
      return selectedAgendaYear;
    }
    if (arrangementYears.includes(currentYearFromNow)) {
      return currentYearFromNow;
    }
    return arrangementYears[0] ?? currentYearFromNow;
  }, [arrangementYears, selectedAgendaYear, currentYearFromNow]);

  const activeAgendaYearIndex = arrangementYears.indexOf(activeAgendaYear);
  const prevAgendaYear =
    activeAgendaYearIndex > 0
      ? arrangementYears[activeAgendaYearIndex - 1]
      : null;
  const nextAgendaYear =
    activeAgendaYearIndex >= 0 &&
    activeAgendaYearIndex < arrangementYears.length - 1
      ? arrangementYears[activeAgendaYearIndex + 1]
      : null;

  const [expandedMonthOverrides, setExpandedMonthOverrides] = useState<
    Record<string, boolean>
  >({});
  const [arrangementFormOpen, setArrangementFormOpen] = useState(false);
  const [editingArrangementId, setEditingArrangementId] = useState<
    string | null
  >(null);
  const [arrType, setArrType] = useState<TalkArrangementType>('incoming');
  const [arrDateISO, setArrDateISO] = useState(getDefaultWeekendISODate);
  const [arrSpeakerName, setArrSpeakerName] = useState('');
  const [arrCongregation, setArrCongregation] = useState('');
  const [arrOutlineNumber, setArrOutlineNumber] = useState('');
  const [arrThemeTitle, setArrThemeTitle] = useState('');
  const [arrOpeningSong, setArrOpeningSong] = useState('');
  const [arrScheduleNote, setArrScheduleNote] = useState('');
  const [arrHasMedia, setArrHasMedia] = useState(false);
  const [arrError, setArrError] = useState<string | null>(null);
  const [editingSongId, setEditingSongId] = useState<string | null>(null);
  const [inlineSongValue, setInlineSongValue] = useState('');
  const currentWeekRef = useRef<HTMLDivElement | null>(null);
  const focusedAgendaCycleRef = useRef(false);
  const stickyAgendaControlsRef = useRef<HTMLDivElement | null>(null);
  const [stickyAgendaNeedsMenuClearance, setStickyAgendaNeedsMenuClearance] =
    useState(false);

  const saveInlineSong = (arrangementId: string) => {
    updateTalkArrangement(arrangementId, {
      openingSong: inlineSongValue.trim() || undefined,
    });
    if (arrangementId in savedCustomAVTexts) {
      const next = { ...savedCustomAVTexts };
      delete next[arrangementId];
      persistCustomAVTexts(next);
    }
    setAvDraftEdit((prev) => (prev?.sourceId === arrangementId ? null : prev));
    setEditingSongId(null);
  };

  const selectedLocalSpeakerForArr = useMemo(() => {
    if (arrType === 'incoming') return null;
    const target = arrSpeakerName.trim().toLowerCase();
    if (!target) return null;
    return (
      localSpeakers.find((s) => s.name.trim().toLowerCase() === target) ?? null
    );
  }, [arrType, arrSpeakerName, localSpeakers]);

  const openNewTalkOrEventModal = () => {
    setAvPreviewArrangementId(null);
    setArrangementFormOpen(false);
    setEditingArrangementId(null);
    setEditingEventRow(null);
    setTalkOrEventModalOpen(true);
  };

  const openEditArrangementForm = (item: TalkArrangement) => {
    const monthKey = item.dateISO.slice(0, 7) || 'sem-data';
    setAvPreviewArrangementId(null);
    setExpandedMonthOverrides((prev) => ({ ...prev, [monthKey]: true }));
    setEditingArrangementId(item.id);
    setArrType(item.type);
    setArrDateISO(item.dateISO);
    setArrSpeakerName(item.speakerName);
    setArrCongregation(item.congregation);
    setArrOutlineNumber(item.outlineNumber);
    setArrThemeTitle(item.themeTitle);
    setArrOpeningSong(item.openingSong ?? '');
    setArrScheduleNote(item.scheduleNote ?? '');
    setArrHasMedia(item.hasMedia);
    setArrError(null);
    setArrangementFormOpen(true);
  };

  const handleSaveArrangement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!arrDateISO) {
      setArrError('Informe a data do discurso.');
      return;
    }
    if (!arrSpeakerName.trim()) {
      setArrError('Informe o nome do orador.');
      return;
    }
    if (!arrCongregation.trim()) {
      setArrError('Informe a congregação.');
      return;
    }
    if (!arrOutlineNumber.trim() && !arrThemeTitle.trim()) {
      setArrError('Informe o número ou título do tema.');
      return;
    }

    const payload: Omit<TalkArrangement, 'id'> = {
      type: arrType,
      dateISO: arrDateISO,
      speakerName: arrSpeakerName.trim(),
      congregation: arrCongregation.trim(),
      outlineNumber: arrOutlineNumber.trim(),
      themeTitle: arrThemeTitle.trim(),
      openingSong: arrOpeningSong.trim() || undefined,
      scheduleNote: arrScheduleNote.trim() || undefined,
      hasMedia: arrHasMedia,
    };

    if (!editingArrangementId) return;

    updateTalkArrangement(editingArrangementId, payload);
    if (editingArrangementId in savedCustomAVTexts) {
      const next = { ...savedCustomAVTexts };
      delete next[editingArrangementId];
      persistCustomAVTexts(next);
    }
    setAvDraftEdit((prev) =>
      prev?.sourceId === editingArrangementId ? null : prev
    );

    const savedYear = Number(arrDateISO.slice(0, 4));
    if (Number.isFinite(savedYear) && savedYear >= 2020 && savedYear <= 2100) {
      setSelectedAgendaYear(savedYear);
    }
    const savedMonthKey = arrDateISO.slice(0, 7) || 'sem-data';
    setExpandedMonthOverrides((prev) => ({ ...prev, [savedMonthKey]: true }));
    setArrangementFormOpen(false);
    setEditingArrangementId(null);
    setArrError(null);
  };

  const yearArrangements = useMemo(() => {
    const sorted = [...talkArrangements].sort((a, b) =>
      a.dateISO.localeCompare(b.dateISO)
    );
    return sorted.filter((item) => {
      if (!item.dateISO) return activeAgendaYear === currentYearFromNow;
      return item.dateISO.startsWith(`${activeAgendaYear}-`);
    });
  }, [talkArrangements, activeAgendaYear, currentYearFromNow]);

  const yearEvents = useMemo(() => {
    const sorted = speakerSpreadsheetRows
      .filter((r) => r.kind === 'event')
      .sort((a, b) => a.dateISO.localeCompare(b.dateISO));
    return sorted.filter((evt) => {
      if (!evt.dateISO) return activeAgendaYear === currentYearFromNow;
      return evt.dateISO.startsWith(`${activeAgendaYear}-`);
    });
  }, [speakerSpreadsheetRows, activeAgendaYear, currentYearFromNow]);

  const spreadsheetRowByArrangementId = useMemo(() => {
    const map = new Map<string, SpeakerSpreadsheetRow>();
    for (const row of speakerSpreadsheetRows) {
      if (row.linkedArrangementId) {
        map.set(row.linkedArrangementId, row);
      }
    }
    return map;
  }, [speakerSpreadsheetRows]);

  const unlinkedYearTalkRows = useMemo(() => {
    const existingKeys = new Set<string>();
    for (const arr of yearArrangements) {
      const normalizedSpeaker = arr.speakerName.trim().toLowerCase();
      if (!normalizedSpeaker) continue;
      existingKeys.add(`${arr.dateISO}::${arr.type}::${normalizedSpeaker}`);
    }

    return speakerSpreadsheetRows
      .filter((row) => {
        if (row.kind !== 'talk') return false;
        if (row.linkedArrangementId) return false;
        const matchesYear = row.dateISO
          ? row.dateISO.startsWith(`${activeAgendaYear}-`)
          : activeAgendaYear === currentYearFromNow;
        if (!matchesYear) return false;

        const hasEmptySpeaker = !row.speakerName.trim();
        const hasNote = Boolean(row.talkNotes?.trim());
        if (!hasEmptySpeaker && !hasNote) return false;

        const resolvedType: TalkArrangementType =
          row.arrangementType ?? 'incoming';
        const normalizedSpeaker = row.speakerName.trim().toLowerCase();
        if (
          normalizedSpeaker &&
          existingKeys.has(
            `${row.dateISO}::${resolvedType}::${normalizedSpeaker}`
          )
        ) {
          return false;
        }

        return true;
      })
      .sort((a, b) => a.dateISO.localeCompare(b.dateISO));
  }, [
    speakerSpreadsheetRows,
    yearArrangements,
    activeAgendaYear,
    currentYearFromNow,
  ]);

  type AgendaDisplayItem =
    | {
        source: 'arrangement';
        id: string;
        dateISO: string;
        type: TalkArrangementType;
        item: TalkArrangement;
      }
    | {
        source: 'spreadsheet_row';
        id: string;
        dateISO: string;
        type: TalkArrangementType;
        row: SpeakerSpreadsheetRow;
      };

  interface WeekArrangementGroup {
    weekKey: string;
    mondayISO: string;
    sundayISO: string;
    rangeLabel: string;
    isCurrentWeek: boolean;
    incomingItems: AgendaDisplayItem[];
    localItems: AgendaDisplayItem[];
    eventItems: SpeakerSpreadsheetRow[];
    totalCount: number;
  }

  interface MonthArrangementGroup {
    monthKey: string;
    monthLabel: string;
    weeks: WeekArrangementGroup[];
    totalCount: number;
    hasCurrentWeek: boolean;
  }

  const groupedArrangements = useMemo<MonthArrangementGroup[]>(() => {
    const monthBuckets = new Map<
      string,
      {
        monthKey: string;
        monthLabel: string;
        weekMap: Map<
          string,
          { talks: AgendaDisplayItem[]; events: SpeakerSpreadsheetRow[] }
        >;
      }
    >();

    const ensureWeekEntry = (dateISO: string) => {
      const dt = parseLocalISODate(dateISO);
      const monthKey = dt ? dateISO.slice(0, 7) : 'sem-data';
      const monthLabel = dt
        ? `${MONTH_NAMES_PT[dt.getMonth()]} de ${dt.getFullYear()}`
        : 'Sem data definida';

      let bucket = monthBuckets.get(monthKey);
      if (!bucket) {
        bucket = {
          monthKey,
          monthLabel,
          weekMap: new Map(),
        };
        monthBuckets.set(monthKey, bucket);
      }

      const wb = dt ? getWeekBoundsMondayToSunday(dt) : null;
      const weekKey = wb ? wb.mondayISO : 'sem-semana';
      let entry = bucket.weekMap.get(weekKey);
      if (!entry) {
        entry = { talks: [], events: [] };
        bucket.weekMap.set(weekKey, entry);
      }
      return entry;
    };

    for (const item of yearArrangements) {
      ensureWeekEntry(item.dateISO).talks.push({
        source: 'arrangement',
        id: item.id,
        dateISO: item.dateISO,
        type: item.type,
        item,
      });
    }

    for (const row of unlinkedYearTalkRows) {
      ensureWeekEntry(row.dateISO).talks.push({
        source: 'spreadsheet_row',
        id: `row:${row.id}`,
        dateISO: row.dateISO,
        type: row.arrangementType ?? 'incoming',
        row,
      });
    }

    for (const evt of yearEvents) {
      ensureWeekEntry(evt.dateISO).events.push(evt);
    }

    const currentDate = nowMs > 0 ? new Date(nowMs) : new Date();
    const currentMonthKey = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}`;
    if (
      activeAgendaYear === currentYearFromNow &&
      (yearArrangements.length > 0 ||
        unlinkedYearTalkRows.length > 0 ||
        yearEvents.length > 0)
    ) {
      let currentMonthBucket = monthBuckets.get(currentMonthKey);
      if (!currentMonthBucket) {
        currentMonthBucket = {
          monthKey: currentMonthKey,
          monthLabel: `${MONTH_NAMES_PT[currentDate.getMonth()]} de ${currentDate.getFullYear()}`,
          weekMap: new Map(),
        };
        monthBuckets.set(currentMonthKey, currentMonthBucket);
      }
      if (!currentMonthBucket.weekMap.has(currentWeek.mondayISO)) {
        currentMonthBucket.weekMap.set(currentWeek.mondayISO, {
          talks: [],
          events: [],
        });
      }
    }

    const formatWeekRange = (monday: Date, sunday: Date) => {
      const fmt = (d: Date) =>
        d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
      return `Segunda ${fmt(monday)} a Domingo ${fmt(sunday)}`;
    };

    const result: MonthArrangementGroup[] = [];
    const sortedMonthKeys = Array.from(monthBuckets.keys()).sort((a, b) =>
      a.localeCompare(b)
    );

    for (const mKey of sortedMonthKeys) {
      const bucket = monthBuckets.get(mKey)!;
      const sortedWeekKeys = Array.from(bucket.weekMap.keys()).sort((a, b) =>
        a.localeCompare(b)
      );

      const weeks: WeekArrangementGroup[] = [];
      let totalCount = 0;
      let hasCurrentWeek = false;

      for (const wKey of sortedWeekKeys) {
        const entry = bucket.weekMap.get(wKey)!;
        const sortedTalks = [...entry.talks].sort((a, b) =>
          a.dateISO.localeCompare(b.dateISO)
        );
        const incomingItems = sortedTalks.filter((i) => i.type === 'incoming');
        const localItems = sortedTalks.filter((i) => i.type !== 'incoming');
        const eventItems = entry.events;
        const isCurrentWeek = wKey === currentWeek.mondayISO;
        if (isCurrentWeek) hasCurrentWeek = true;
        const weekCount = entry.talks.length + eventItems.length;
        totalCount += weekCount;

        let sundayISO = wKey;
        let rangeLabel = 'Sem semana definida';
        if (wKey !== 'sem-semana') {
          const mondayDt = parseLocalISODate(wKey);
          if (mondayDt) {
            const wb = getWeekBoundsMondayToSunday(mondayDt);
            sundayISO = wb.sundayISO;
            rangeLabel = formatWeekRange(wb.monday, wb.sunday);
          }
        }

        weeks.push({
          weekKey: wKey,
          mondayISO: wKey,
          sundayISO,
          rangeLabel,
          isCurrentWeek,
          incomingItems,
          localItems,
          eventItems,
          totalCount: weekCount,
        });
      }

      result.push({
        monthKey: bucket.monthKey,
        monthLabel: bucket.monthLabel,
        weeks,
        totalCount,
        hasCurrentWeek,
      });
    }

    return result;
  }, [
    yearArrangements,
    unlinkedYearTalkRows,
    yearEvents,
    activeAgendaYear,
    currentYearFromNow,
    currentWeek,
    nowMs,
  ]);

  useEffect(() => {
    if (speakersSubTab !== 'agenda') {
      focusedAgendaCycleRef.current = false;
      return;
    }
    if (!hydrated || focusedAgendaCycleRef.current) return;
    focusedAgendaCycleRef.current = true;

    const targetYear = arrangementYears.includes(currentYearFromNow)
      ? currentYearFromNow
      : (arrangementYears[0] ?? currentYearFromNow);
    setSelectedAgendaYear(targetYear);
    setExpandedMonthOverrides({});

    const timerId = window.setTimeout(() => {
      window.requestAnimationFrame(() => {
        currentWeekRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      });
    }, 80);

    return () => window.clearTimeout(timerId);
  }, [speakersSubTab, hydrated, arrangementYears, currentYearFromNow]);

  useEffect(() => {
    if (speakersSubTab !== 'agenda') {
      return;
    }

    const updateClearance = () => {
      const bar = stickyAgendaControlsRef.current;
      const main = bar?.closest('main');
      if (!bar || !main) {
        setStickyAgendaNeedsMenuClearance(false);
        return;
      }
      const barRect = bar.getBoundingClientRect();
      const mainRect = main.getBoundingClientRect();
      const isPinned =
        main.scrollTop > 12 && barRect.top <= mainRect.top + 8;
      const overlapsCorner = barRect.left < 76;
      setStickyAgendaNeedsMenuClearance(isPinned && overlapsCorner);
    };

    const bar = stickyAgendaControlsRef.current;
    const main = bar?.closest('main');
    updateClearance();
    main?.addEventListener('scroll', updateClearance, { passive: true });
    window.addEventListener('resize', updateClearance);

    return () => {
      main?.removeEventListener('scroll', updateClearance);
      window.removeEventListener('resize', updateClearance);
    };
  }, [speakersSubTab, groupedArrangements.length, activeAgendaYear]);

  // ---------------- SEÇÃO 3: RESUMO PARA ÁUDIO E VÍDEO ----------------
  const sortedArrangementsForAV = useMemo(
    () =>
      [...talkArrangements].sort((a, b) => a.dateISO.localeCompare(b.dateISO)),
    [talkArrangements]
  );

  const todayISO = useMemo(() => {
    if (!nowMs || nowMs <= 0) return '';
    const d = new Date(nowMs);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }, [nowMs]);

  const defaultWeekendISO = useMemo(
    () => (nowMs > 0 ? getDefaultWeekendISODate(nowMs) : ''),
    [nowMs]
  );

  const [avDraftEdit, setAvDraftEdit] = useState<{
    sourceId: string;
    text: string;
  } | null>(null);
  const [justSavedAVText, setJustSavedAVText] = useState(false);

  const persistCustomAVTexts = (next: Record<string, string>) => {
    setAvCustomTexts(next);
  };

  const activeAVFields = useMemo(() => {
    const targetId = avPreviewArrangementId ?? selectedArrangementForAV ?? 'manual';
    const matched = sortedArrangementsForAV.find((a) => a.id === targetId);
    if (matched) {
      const originLabel =
        matched.type === 'incoming' ? 'Orador de Fora' : 'Orador Local';
      const themeParts = [
        matched.outlineNumber ? `Nº ${matched.outlineNumber}` : '',
        matched.themeTitle,
      ]
        .filter(Boolean)
        .join(' — ');

      return {
        sourceId: matched.id,
        dateISO: matched.dateISO,
        meetingTime:
          savedAVMeetingTime !== null
            ? savedAVMeetingTime
            : matched.scheduleNote?.trim() || settings.weekendStartTime || '',
        speakerLabel: `${matched.speakerName} (${originLabel})`,
        themeLabel: themeParts,
        openingSong: matched.openingSong ?? '',
        hasMedia: matched.hasMedia,
      };
    }

    return {
      sourceId: 'manual',
      dateISO: defaultWeekendISO,
      meetingTime:
        savedAVMeetingTime !== null
          ? savedAVMeetingTime
          : settings.weekendStartTime || '',
      speakerLabel: '',
      themeLabel: '',
      openingSong: '',
      hasMedia: false,
    };
  }, [
    avPreviewArrangementId,
    selectedArrangementForAV,
    sortedArrangementsForAV,
    defaultWeekendISO,
    settings.weekendStartTime,
    savedAVMeetingTime,
  ]);

  const resolvedPlaylistMatch = useMemo(() => {
    if (!activeAVFields.hasMedia || playlistFiles.length === 0) {
      return { file: null as StoredPlaylistFile | null, confident: false };
    }
    if (selectedPlaylistPath) {
      const manual = playlistFiles.find(
        (f) => f.relativePath === selectedPlaylistPath
      );
      if (manual) {
        return { file: manual, confident: true };
      }
    }
    const auto = findBestMatchingPlaylist(playlistFiles, {
      dateISO: activeAVFields.dateISO,
      speakerLabel: activeAVFields.speakerLabel,
      themeLabel: activeAVFields.themeLabel,
    });
    return { file: auto.match, confident: auto.confident };
  }, [activeAVFields, playlistFiles, selectedPlaylistPath]);

  const resolvedPlaylistFile = resolvedPlaylistMatch.file;

  const applyScannedPlaylistFolder = (
    folderName: string,
    files: StoredPlaylistFile[],
    fromMediaButton = false
  ) => {
    setPlaylistFolderName(folderName);
    setPlaylistFiles(files);

    if (files.length === 0) {
      setSelectedPlaylistPath(null);
      setPlaylistFolderFeedback({
        kind: 'warning',
        message: `Pasta "${folderName}" selecionada, mas nenhum arquivo .jwlplaylist foi encontrado nela.`,
      });
      return;
    }

    const best = findBestMatchingPlaylist(files, {
      dateISO: activeAVFields.dateISO,
      speakerLabel: activeAVFields.speakerLabel,
      themeLabel: activeAVFields.themeLabel,
    });

    setSelectedPlaylistPath(best.match ? best.match.relativePath : null);

    setPlaylistFolderFeedback({
      kind: 'success',
      message:
        fromMediaButton && best.match
          ? `Arquivo .jwlplaylist carregado da pasta "${folderName}": ${best.match.name}`
          : files.length === 1
            ? `Pasta "${folderName}" selecionada · Arquivo carregado automaticamente: ${files[0].name}`
            : `Pasta "${folderName}" carregada com ${files.length} arquivos .jwlplaylist.`,
    });
  };

  const handleChoosePlaylistFolder = async () => {
    setSelectingPlaylistFolder(true);
    setPlaylistFolderFeedback(null);
    try {
      const result = await pickPlaylistDirectoryWithNativeApi();
      if (result.status === 'cancelled') {
        return;
      }
      if (result.status === 'picked') {
        applyScannedPlaylistFolder(
          result.folderName,
          result.files,
          activeAVFields.hasMedia
        );
        return;
      }
      // Fallback para navegador/iframe que não permite showDirectoryPicker
      dirInputRef.current?.click();
    } finally {
      setSelectingPlaylistFolder(false);
    }
  };

  const handleFallbackDirectoryPick = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = e.target.files;
    if (!files || files.length === 0) {
      e.target.value = '';
      return;
    }
    const { folderName, files: playlists } = convertFileListToPlaylists(files);
    e.target.value = '';
    await savePlaylistFolderFiles(folderName, playlists);
    applyScannedPlaylistFolder(folderName, playlists, activeAVFields.hasMedia);
  };

  const handleOpenAVPreviewForItem = async (item: TalkArrangement) => {
    if (avPreviewArrangementId === item.id) {
      setAvPreviewArrangementId(null);
      return;
    }
    setArrangementFormOpen(false);
    setEditingArrangementId(null);
    setSelectedArrangementForAV(item.id);
    setAvPreviewArrangementId(item.id);
    setAvDraftEdit(null);
    setJustSavedAVText(false);
    setSelectedPlaylistPath(null);
    setSharePlaylistFeedback(null);
    setPlaylistFolderFeedback(null);

    if (item.hasMedia && playlistFiles.length === 0) {
      const found = await searchSavedPlaylistFolderOnDemand();
      if (found && found.files.length > 0) {
        setPlaylistFolderName(found.folderName);
        setPlaylistFiles(found.files);
        const best = findBestMatchingPlaylist(found.files, {
          dateISO: item.dateISO,
          speakerLabel: item.speakerName,
          themeLabel: item.themeTitle,
        });
        setSelectedPlaylistPath(best.match ? best.match.relativePath : null);
      }
    }
  };

  const handleDownloadPlaylistFile = (item: StoredPlaylistFile) => {
    const url = URL.createObjectURL(item.file);
    const link = document.createElement('a');
    link.href = url;
    link.download = item.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const avFormattedMessage = useMemo(() => {
    const greeting = getGreetingByHour(nowMs);
    const dateDisplay = activeAVFields.dateISO
      ? formatLongDateBRWithWeekday(activeAVFields.dateISO)
      : 'A definir';
    const timeDisplay = activeAVFields.meetingTime.trim() || 'A definir';
    const speakerDisplay = activeAVFields.speakerLabel.trim() || 'A definir';
    const themeDisplay = activeAVFields.themeLabel.trim() || 'A definir';
    const songDisplay = activeAVFields.openingSong.trim() || 'A definir';
    const mediaDisplay = activeAVFields.hasMedia ? 'Sim' : 'Não';

    const lines = [
      '*EQUIPE DE ÁUDIO E VÍDEO*',
      '',
      `${greeting}, meus irmãos!`,
      '',
      '✅ Segue algumas informações do discurso público desse fim de semana',
      '',
      `*Orador:* ${speakerDisplay}`,
      `*Tema:* ${themeDisplay}`,
      `📆 ${dateDisplay}`,
      `🕘 ${timeDisplay}`,
      '_____',
      `🎶 *Cântico:* ${songDisplay}`,
      '',
      '⚠️ *Lembrete para o Presidente*',
      '- O cântico escolhido pelo orador e as informações da congregação dele, já estão no aplicativo Hourglass.',
      '_____',
      `📁 *Mídia/Imagens (JW Library):* ${mediaDisplay}`,
    ];

    if (activeAVFields.hasMedia) {
      lines.push(
        '',
        '⚠️ *Lembrete para o Áudio e Vídeo*',
        '- Verifique com o orador o momento em que as imagens ou vídeo devem aparecer na tv e por quanto tempo.'
      );
    }

    lines.push(
      '_____',
      'Desde já, muito obrigado pelo bom trabalho de todos.'
    );

    return lines.join('\n');
  }, [activeAVFields, nowMs]);

  const currentSavedCustomText =
    savedCustomAVTexts[activeAVFields.sourceId] ?? null;
  const activeDraftForSource =
    avDraftEdit && avDraftEdit.sourceId === activeAVFields.sourceId
      ? avDraftEdit.text
      : null;

  const displayedAVText =
    activeDraftForSource !== null
      ? activeDraftForSource
      : currentSavedCustomText !== null
        ? currentSavedCustomText
        : avFormattedMessage;

  const hasUnsavedAVChanges =
    activeDraftForSource !== null &&
    activeDraftForSource !== (currentSavedCustomText ?? avFormattedMessage);
  const canRestoreAVText =
    currentSavedCustomText !== null ||
    (activeDraftForSource !== null &&
      activeDraftForSource !== avFormattedMessage);

  const handleSaveCustomAVText = () => {
    const next = {
      ...savedCustomAVTexts,
      [activeAVFields.sourceId]: displayedAVText,
    };
    persistCustomAVTexts(next);
    setAvDraftEdit(null);
    setJustSavedAVText(true);
    setTimeout(() => setJustSavedAVText(false), 2400);
  };

  const handleRestoreAVText = () => {
    if (activeAVFields.sourceId in savedCustomAVTexts) {
      const next = { ...savedCustomAVTexts };
      delete next[activeAVFields.sourceId];
      persistCustomAVTexts(next);
    }
    setAvDraftEdit(null);
    setJustSavedAVText(false);
  };

  const openWhatsAppWithText = () => {
    const link = document.createElement('a');
    link.href = `https://wa.me/?text=${encodeURIComponent(displayedAVText)}`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleSendTextAndPlaylist = async () => {
    setSharePlaylistFeedback(null);

    if (!resolvedPlaylistFile) {
      setSharePlaylistFeedback(
        'Selecione a pasta com o arquivo .jwlplaylist em "Escolher Pasta" para enviar o texto junto com o arquivo.'
      );
      return;
    }

    const nav = navigator as Navigator & {
      canShare?: (data?: ShareData) => boolean;
    };

    if (
      typeof nav.share === 'function' &&
      (!nav.canShare || nav.canShare({ files: [resolvedPlaylistFile.file] }))
    ) {
      try {
        await nav.share({
          title: 'Equipe de Áudio e Vídeo',
          text: displayedAVText,
          files: [resolvedPlaylistFile.file],
        });
        setSharePlaylistFeedback(
          `Texto e arquivo "${resolvedPlaylistFile.name}" enviados para compartilhamento no WhatsApp.`
        );
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }

    // Fallback para desktop/iframe sem Web Share com arquivos: copia texto, baixa .jwlplaylist e abre WhatsApp
    try {
      await navigator.clipboard.writeText(displayedAVText);
    } catch {
      // ignora erro de clipboard
    }
    handleDownloadPlaylistFile(resolvedPlaylistFile);
    openWhatsAppWithText();
    setSharePlaylistFeedback(
      `WhatsApp aberto com o texto e arquivo "${resolvedPlaylistFile.name}" baixado para anexar na conversa.`
    );
  };

  const whatsappShareHref = useMemo(
    () => `https://wa.me/?text=${encodeURIComponent(displayedAVText)}`,
    [displayedAVText]
  );

  const importBanner = (
    <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none p-4 sm:px-5 sm:py-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <h2 className="font-display text-sm sm:text-base font-bold text-[#18171C] dark:text-[#F4F4F6]">
              Preencher com Formulário do Fim de Semana (PDF)
            </h2>
            {homeCongregation && (
              <span className="text-xs font-medium text-[#2756CA] dark:text-[#7AA2FF]">
                · {homeCongregation}
              </span>
            )}
          </div>
          <p className="text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65 mt-0.5">
            Importa automaticamente discursos, discursos fora e oradores locais, ignorando Presidente, Dirigente de A Sentinela, Leitor de A Sentinela e Oração Final.
          </p>
        </div>

        <label
          className={`min-h-[44px] px-4 py-2 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            importingPdf ? 'opacity-70 pointer-events-none' : ''
          }`}
        >
          {importingPdf ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>Importando PDF...</span>
            </>
          ) : (
            <>
              <FileUp className="w-4 h-4 shrink-0" />
              <span>Importar Formulário PDF</span>
            </>
          )}
          <input
            type="file"
            accept="application/pdf,.pdf"
            onChange={handleImportWeekendPdf}
            disabled={importingPdf}
            className="sr-only"
          />
        </label>
      </div>

      {pdfFeedback && (
        <div
          className={`rounded-xl px-3.5 py-2.5 text-xs flex items-start justify-between gap-3 ${
            pdfFeedback.kind === 'success'
              ? 'bg-[#244437]/10 dark:bg-[#244437]/30 text-[#1E3B2F] dark:text-[#86E0B7] border border-[#244437]/20 dark:border-[#5EC498]/25'
              : 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/20'
          }`}
        >
          <div className="space-y-0.5 min-w-0">
            <p className="font-semibold">{pdfFeedback.message}</p>
            {pdfFeedback.detail && (
              <p className="opacity-80">{pdfFeedback.detail}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setPdfFeedback(null)}
            aria-label="Fechar aviso"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </section>
  );

  // ---------------- RENDERIZAÇÃO POR SEÇÃO ----------------
  if (speakersSubTab === 'planilha') {
    return <SpeakersSpreadsheetView />;
  }

  if (speakersSubTab === 'agenda') {
    const currentMonthKey = todayISO ? todayISO.slice(0, 7) : '';
    const defaultExpandedMonthKey =
      groupedArrangements.find((g) => g.hasCurrentWeek)?.monthKey ??
      groupedArrangements.find(
        (g) => !currentMonthKey || g.monthKey >= currentMonthKey
      )?.monthKey ??
      groupedArrangements[0]?.monthKey ??
      null;

    const isMonthGroupExpanded = (monthKey: string) =>
      expandedMonthOverrides[monthKey] ?? monthKey === defaultExpandedMonthKey;

    const allMonthsExpanded =
      groupedArrangements.length > 0 &&
      groupedArrangements.every((g) => isMonthGroupExpanded(g.monthKey));

    const handleToggleAllMonths = () => {
      const target = !allMonthsExpanded;
      const next: Record<string, boolean> = {};
      for (const g of groupedArrangements) {
        next[g.monthKey] = target;
      }
      setExpandedMonthOverrides((prev) => ({ ...prev, ...next }));
    };

    const handleStepAgendaYear = (delta: -1 | 1) => {
      const target = delta < 0 ? prevAgendaYear : nextAgendaYear;
      if (target !== null) {
        setSelectedAgendaYear(target);
      }
    };

    const handleAddAgendaYearSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      const parsed = Number(newAgendaYearInput.trim());
      if (!Number.isFinite(parsed) || parsed < 2020 || parsed > 2100) return;
      addArrangementYear(parsed);
      setSelectedAgendaYear(parsed);
      setAddingAgendaYear(false);
      setNewAgendaYearInput('');
    };

    const renderArrangementForm = (inlineEditing = false) => (
      <form
        onSubmit={handleSaveArrangement}
        className={`p-4 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border ${
          inlineEditing
            ? 'border-[#2756CA]/35 dark:border-[#7AA2FF]/30'
            : 'border-[#18171C]/10 dark:border-white/[0.08]'
        } space-y-4`}
      >
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#18171C]/10 dark:border-white/[0.08]">
          <h3 className="font-display text-sm sm:text-base font-bold text-[#18171C] dark:text-[#F4F4F6]">
            {editingArrangementId
              ? 'Editar Arranjo de Discurso'
              : 'Novo Arranjo de Discurso'}
          </h3>
          <button
            type="button"
            onClick={() => {
              setArrangementFormOpen(false);
              setEditingArrangementId(null);
            }}
            aria-label="Fechar formulário de arranjo"
            className="min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center text-[#18171C]/60 dark:text-[#F4F4F6]/60 hover:bg-black/5 dark:hover:bg-white/[0.06]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tipo de Arranjo */}
        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80">
            Tipo de Arranjo
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => setArrType('incoming')}
              className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                arrType === 'incoming'
                  ? 'bg-[#2756CA] text-white'
                  : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:bg-[#F4F4F6] dark:hover:bg-white/[0.06]'
              }`}
            >
              <ArrowDownLeft className="w-4 h-4 shrink-0" />
              <span>Orador de Fora</span>
            </button>
            <button
              type="button"
              onClick={() => setArrType('outgoing')}
              className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                arrType === 'outgoing'
                  ? 'bg-[#244437] text-white'
                  : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:bg-[#F4F4F6] dark:hover:bg-white/[0.06]'
              }`}
            >
              <ArrowUpRight className="w-4 h-4 shrink-0" />
              <span>Local (Vai visitar)</span>
            </button>
            <button
              type="button"
              onClick={() => setArrType('local_home')}
              className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                arrType === 'local_home'
                  ? 'bg-[#244437] text-white'
                  : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:bg-[#F4F4F6] dark:hover:bg-white/[0.06]'
              }`}
            >
              <Home className="w-4 h-4 shrink-0" />
              <span>Local (Na congregação)</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5 min-w-0">
            <label
              htmlFor="arr-date"
              className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
            >
              Data do Discurso *
            </label>
            <input
              id="arr-date"
              type="date"
              required
              value={arrDateISO}
              onChange={(e) => setArrDateISO(e.target.value)}
              className="w-full min-w-0 h-[44px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-base font-display tabular-nums text-[#18171C] dark:text-[#F4F4F6]"
            />
          </div>

          <div className="space-y-1.5 min-w-0">
            <label
              htmlFor="arr-congregation"
              className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
            >
              {arrType === 'incoming'
                ? 'Congregação de Origem *'
                : arrType === 'outgoing'
                  ? 'Congregação de Destino *'
                  : 'Congregação *'}
            </label>
            <input
              id="arr-congregation"
              type="text"
              required
              value={arrCongregation}
              onChange={(e) => setArrCongregation(e.target.value)}
              placeholder="Ex: Congregação Jardim Paulista"
              className="w-full min-w-0 h-[44px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-base text-[#18171C] dark:text-[#F4F4F6]"
            />
          </div>

          <div className="space-y-1.5 min-w-0">
            <label
              htmlFor="arr-speaker"
              className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
            >
              Nome do Orador *
            </label>
            {arrType !== 'incoming' && localSpeakers.length > 0 ? (
              <div className="space-y-1.5">
                <select
                  value={
                    selectedLocalSpeakerForArr
                      ? selectedLocalSpeakerForArr.id
                      : ''
                  }
                  onChange={(e) => {
                    const found = localSpeakers.find(
                      (s) => s.id === e.target.value
                    );
                    if (found) {
                      setArrSpeakerName(found.name);
                      if (found.themes.length === 1) {
                        setArrOutlineNumber(found.themes[0].outlineNumber);
                        setArrThemeTitle(found.themes[0].title);
                      }
                    }
                  }}
                  aria-label="Selecionar orador local cadastrado"
                  className="w-full min-w-0 h-[44px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-base text-[#18171C] dark:text-[#F4F4F6]"
                >
                  <option value="">
                    Selecionar orador cadastrado (opcional)...
                  </option>
                  {localSpeakers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <input
                  id="arr-speaker"
                  type="text"
                  required
                  value={arrSpeakerName}
                  onChange={(e) => setArrSpeakerName(e.target.value)}
                  placeholder="Nome completo do orador"
                  className="w-full min-w-0 h-[44px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-base text-[#18171C] dark:text-[#F4F4F6]"
                />
              </div>
            ) : (
              <input
                id="arr-speaker"
                type="text"
                required
                value={arrSpeakerName}
                onChange={(e) => setArrSpeakerName(e.target.value)}
                placeholder="Ex: Marcos Antônio Ferreira"
                className="w-full min-w-0 h-[44px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-base text-[#18171C] dark:text-[#F4F4F6]"
              />
            )}
          </div>

          <div className="space-y-1.5 min-w-0">
            <label
              htmlFor="arr-song"
              className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
            >
              Cântico Inicial Escolhido (opcional)
            </label>
            <CatalogLookupInput
              id="arr-song"
              value={arrOpeningSong}
              onChange={(nextVal) => setArrOpeningSong(nextVal)}
              onSelectEntry={(num, title) =>
                setArrOpeningSong(`${num} — ${title}`)
              }
              catalog={songsCatalog}
              kindLabel="Cânticos"
              placeholder="Ex: 118 ou parte do tema"
              className="w-full min-w-0 h-[44px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-base text-[#18171C] dark:text-[#F4F4F6]"
            />
          </div>

          {selectedLocalSpeakerForArr &&
            selectedLocalSpeakerForArr.themes.length > 0 && (
              <div className="sm:col-span-2 space-y-1.5">
                <label
                  htmlFor="arr-quick-theme"
                  className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                >
                  Puxar tema cadastrado de {selectedLocalSpeakerForArr.name}
                </label>
                <select
                  id="arr-quick-theme"
                  value=""
                  onChange={(e) => {
                    const t = selectedLocalSpeakerForArr.themes.find(
                      (x) => x.id === e.target.value
                    );
                    if (t) {
                      setArrOutlineNumber(t.outlineNumber);
                      setArrThemeTitle(t.title);
                    }
                  }}
                  className="w-full min-w-0 h-[44px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-base text-[#18171C] dark:text-[#F4F4F6]"
                >
                  <option value="">Escolher esboço do orador...</option>
                  {selectedLocalSpeakerForArr.themes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.outlineNumber ? `Nº ${t.outlineNumber} — ` : ''}
                      {t.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

          <div className="space-y-1.5 min-w-0">
            <label
              htmlFor="arr-outline"
              className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
            >
              Número do Esboço (S-99)
            </label>
            <CatalogLookupInput
              id="arr-outline"
              inputMode="numeric"
              value={arrOutlineNumber}
              onChange={(nextRaw) => {
                const nextNum = nextRaw.replace(/\D/g, '');
                const prevAutoTitle = findS99TitleByOutlineNumber(
                  arrOutlineNumber,
                  s99Overrides
                );
                setArrOutlineNumber(nextNum);
                const matchedTitle = findS99TitleByOutlineNumber(
                  nextNum,
                  s99Overrides
                );
                if (
                  matchedTitle &&
                  (!arrThemeTitle.trim() || arrThemeTitle === prevAutoTitle)
                ) {
                  setArrThemeTitle(matchedTitle);
                } else if (!nextNum && arrThemeTitle === prevAutoTitle) {
                  setArrThemeTitle('');
                }
              }}
              onSelectEntry={(num, title) => {
                setArrOutlineNumber(num);
                setArrThemeTitle(title);
              }}
              catalog={outlinesCatalog}
              formatBadge={(n) => `Nº ${n}`}
              autoResolveExactNumberOnBlur={false}
              kindLabel="Esboços"
              placeholder="Ex: 62"
              className="w-full min-w-0 h-[44px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-base font-display tabular-nums text-[#18171C] dark:text-[#F4F4F6]"
            />
          </div>

          <div className="space-y-1.5 min-w-0">
            <label
              htmlFor="arr-theme"
              className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
            >
              Título do Tema *
            </label>
            <CatalogLookupInput
              id="arr-theme"
              value={arrThemeTitle}
              onChange={(nextTitle) => {
                setArrThemeTitle(nextTitle);
                if (!arrOutlineNumber.trim()) {
                  const matchedNum = findS99OutlineNumberByTitle(
                    nextTitle,
                    s99Overrides
                  );
                  if (matchedNum) {
                    setArrOutlineNumber(matchedNum);
                  }
                }
              }}
              onSelectEntry={(num, title) => {
                setArrOutlineNumber(num);
                setArrThemeTitle(title);
              }}
              catalog={outlinesCatalog}
              formatBadge={(n) => `Nº ${n}`}
              kindLabel="Esboços"
              placeholder="Digite o nº ou parte do tema..."
              className="w-full min-w-0 h-[44px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-base text-[#18171C] dark:text-[#F4F4F6]"
            />
          </div>

          <div className="sm:col-span-2 space-y-1.5">
            <label
              htmlFor="arr-schedule"
              className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
            >
              Horário da Reunião na Congregação (opcional)
            </label>
            <input
              id="arr-schedule"
              type="text"
              value={arrScheduleNote}
              onChange={(e) => setArrScheduleNote(e.target.value)}
              placeholder="Ex: 9:00 domingo ou 18:00 domingo"
              className="w-full min-w-0 h-[44px] px-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 text-base text-[#18171C] dark:text-[#F4F4F6]"
            />
          </div>
        </div>

        <label className="min-h-[44px] flex items-center justify-between gap-3 p-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] cursor-pointer">
          <div className="min-w-0">
            <span className="block text-xs sm:text-sm font-semibold text-[#18171C] dark:text-[#F4F4F6]">
              Possui imagens ou mídia para playlist do JW Library?
            </span>
            <span className="block text-xs text-[#18171C]/60 dark:text-[#F4F4F6]/60">
              {arrHasMedia
                ? 'Sim — será indicado para Áudio e Vídeo.'
                : 'Não possui imagens anexadas.'}
            </span>
          </div>
          <input
            type="checkbox"
            checked={arrHasMedia}
            onChange={(e) => setArrHasMedia(e.target.checked)}
            className="sr-only peer"
          />
          <span className="block w-11 h-6 bg-zinc-300 dark:bg-zinc-700 rounded-full peer peer-checked:bg-[#2756CA] relative transition-colors shrink-0 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-5 after:h-5 after:bg-white after:rounded-full after:transition-all peer-checked:after:translate-x-5" />
        </label>

        {arrError && (
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
            {arrError}
          </p>
        )}

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setArrangementFormOpen(false);
              setEditingArrangementId(null);
            }}
            className="min-h-[44px] px-4 rounded-xl bg-white dark:bg-[#23222A] border border-[#18171C]/10 dark:border-transparent text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="min-h-[44px] px-4 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs font-semibold"
          >
            {editingArrangementId ? 'Salvar Alterações' : 'Salvar Arranjo'}
          </button>
        </div>
      </form>
    );

    const renderAVPreviewWindow = (item: TalkArrangement) => (
      <div className="p-4 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#2756CA]/35 dark:border-[#7AA2FF]/30 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#18171C]/10 dark:border-white/[0.08]">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
            <label
              htmlFor={`av-preview-editor-${item.id}`}
              className="font-display text-sm sm:text-base font-bold text-[#18171C] dark:text-[#F4F4F6] cursor-pointer"
            >
              Pré-visualização do Texto
            </label>
            {justSavedAVText ? (
              <span className="text-[11px] font-semibold text-[#244437] dark:text-[#5EC498]">
                · Salvo
              </span>
            ) : hasUnsavedAVChanges ? (
              <span className="text-[11px] font-semibold text-[#765528] dark:text-[#E2B475]">
                · Alterações não salvas
              </span>
            ) : currentSavedCustomText !== null ? (
              <span className="text-[11px] font-medium text-[#2756CA] dark:text-[#7AA2FF]">
                · Texto personalizado salvo
              </span>
            ) : null}
            {playlistFolderName && (
              <span className="text-[11px] font-medium text-[#18171C]/60 dark:text-[#F4F4F6]/60 truncate">
                · Pasta: {playlistFolderName}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleChoosePlaylistFolder}
              disabled={selectingPlaylistFolder}
              className="min-h-[44px] px-3 rounded-lg bg-[#2756CA] hover:bg-[#1E46AD] disabled:opacity-70 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {selectingPlaylistFolder ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>Abrindo...</span>
                </>
              ) : (
                <>
                  <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                  <span>Escolher Pasta</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSaveCustomAVText}
              disabled={!hasUnsavedAVChanges}
              className="min-h-[44px] px-3 rounded-lg bg-[#244437] hover:bg-[#1D372C] disabled:opacity-45 disabled:pointer-events-none text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5 shrink-0" />
              <span>Salvar</span>
            </button>

            <button
              type="button"
              onClick={handleRestoreAVText}
              disabled={!canRestoreAVText}
              className="min-h-[44px] px-3 rounded-lg bg-white hover:bg-[#E7E9F0] dark:bg-[#18171C] dark:hover:bg-[#23222A] border border-[#18171C]/10 dark:border-white/[0.08] disabled:opacity-45 disabled:pointer-events-none text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#2756CA] dark:text-[#7AA2FF] shrink-0" />
              <span>Restaurar</span>
            </button>

            <button
              type="button"
              onClick={() => setAvPreviewArrangementId(null)}
              aria-label="Fechar pré-visualização do texto"
              className="min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center text-[#18171C]/60 dark:text-[#F4F4F6]/60 hover:bg-black/5 dark:hover:bg-white/[0.06]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {playlistFolderFeedback && (
          <div
            className={`rounded-xl px-3.5 py-2.5 text-xs flex items-start justify-between gap-3 ${
              playlistFolderFeedback.kind === 'success'
                ? 'bg-[#244437]/10 dark:bg-[#244437]/30 text-[#1E3B2F] dark:text-[#86E0B7] border border-[#244437]/20 dark:border-[#5EC498]/25'
                : playlistFolderFeedback.kind === 'warning'
                  ? 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-500/20'
                  : 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/20'
            }`}
          >
            <p className="font-semibold min-w-0">
              {playlistFolderFeedback.message}
            </p>
            <button
              type="button"
              onClick={() => setPlaylistFolderFeedback(null)}
              aria-label="Fechar aviso"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <textarea
          id={`av-preview-editor-${item.id}`}
          rows={14}
          value={displayedAVText}
          onChange={(e) => {
            setJustSavedAVText(false);
            setAvDraftEdit({
              sourceId: activeAVFields.sourceId,
              text: e.target.value,
            });
          }}
          aria-label="Texto editável para Áudio e Vídeo"
          className="w-full p-4 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-[#2756CA]/40 text-base font-sans leading-relaxed text-[#18171C] dark:text-[#F4F4F6] resize-y"
        />

        {item.hasMedia && playlistFiles.length > 0 && (
          <div className="p-3 rounded-xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#244437] dark:text-[#5EC498] min-w-0">
                <FileArchive className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {resolvedPlaylistFile
                    ? resolvedPlaylistFile.name
                    : 'Selecionar arquivo .jwlplaylist'}
                </span>
              </span>
              {resolvedPlaylistFile && (
                <button
                  type="button"
                  onClick={() =>
                    handleDownloadPlaylistFile(resolvedPlaylistFile)
                  }
                  className="min-h-[44px] px-3 rounded-lg bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/10 text-[#18171C] dark:text-[#F4F4F6] font-medium inline-flex items-center gap-1.5 shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-[#2756CA] dark:text-[#7AA2FF]" />
                  <span>Baixar</span>
                </button>
              )}
            </div>

            {playlistFiles.length > 1 && (
              <div className="space-y-1">
                <label
                  htmlFor={`av-playlist-file-select-${item.id}`}
                  className="block text-[11px] font-medium text-[#18171C]/65 dark:text-[#F4F4F6]/65"
                >
                  Arquivo da pasta ({playlistFolderName})
                </label>
                <select
                  id={`av-playlist-file-select-${item.id}`}
                  value={resolvedPlaylistFile?.relativePath ?? ''}
                  onChange={(e) => setSelectedPlaylistPath(e.target.value)}
                  className="w-full min-w-0 h-[44px] px-3 rounded-lg bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-base text-[#18171C] dark:text-[#F4F4F6]"
                >
                  {playlistFiles.map((pf) => (
                    <option key={pf.relativePath} value={pf.relativePath}>
                      {pf.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {sharePlaylistFeedback && (
          <p className="text-xs font-medium text-[#244437] dark:text-[#5EC498] bg-[#244437]/10 dark:bg-[#244437]/25 border border-[#244437]/20 dark:border-[#5EC498]/25 rounded-xl px-3 py-2">
            {sharePlaylistFeedback}
          </p>
        )}

        <div className="flex">
          {item.hasMedia ? (
            <button
              type="button"
              onClick={handleSendTextAndPlaylist}
              className="w-full min-h-[46px] px-4 rounded-xl bg-[#244437] hover:bg-[#1D372C] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>Enviar no WhatsApp</span>
            </button>
          ) : (
            <a
              href={whatsappShareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[46px] px-4 rounded-xl bg-[#244437] hover:bg-[#1D372C] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>Enviar no WhatsApp</span>
            </a>
          )}
        </div>
      </div>
    );

    const renderAgendaItem = (entry: AgendaDisplayItem) => {
      if (entry.source === 'spreadsheet_row') {
        const row = entry.row;
        const noteText = row.talkNotes?.trim() || '';
        const roleLabel =
          entry.type === 'incoming'
            ? 'Orador Visitante'
            : entry.type === 'outgoing'
              ? 'Discurso Fora'
              : 'Orador Local';
        const dateLabel =
          row.dateDisplay?.trim() || formatBrazilianDateWithWeekday(row.dateISO);
        const deleteLabel =
          row.speakerName.trim() ||
          noteText ||
          row.congregationCity.trim() ||
          dateLabel;

        return (
          <div
            key={entry.id}
            className="py-3 flex flex-col md:landscape:flex-row md:landscape:items-center lg:flex-row lg:items-center justify-between gap-3"
          >
            <div className="min-w-0 flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2.5 sm:gap-4 items-start">
              <div className="sm:col-span-4 lg:col-span-3 min-w-0 space-y-0.5">
                <p className="font-display text-xs sm:text-sm font-bold tabular-nums text-[#18171C] dark:text-[#F4F4F6]">
                  {dateLabel}
                </p>
                <p
                  className={`inline-flex items-center gap-1 text-xs font-semibold ${
                    entry.type === 'incoming'
                      ? 'text-[#2756CA] dark:text-[#7AA2FF]'
                      : 'text-[#244437] dark:text-[#5EC498]'
                  }`}
                >
                  {entry.type === 'incoming' ? (
                    <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                  ) : entry.type === 'outgoing' ? (
                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Home className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{roleLabel}</span>
                </p>
              </div>

              <div className="sm:col-span-8 lg:col-span-9 min-w-0 space-y-1">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <p
                    className={`font-display text-sm sm:text-base font-bold break-words ${
                      row.speakerName.trim()
                        ? 'text-[#18171C] dark:text-[#F4F4F6]'
                        : 'italic font-medium text-[#18171C]/50 dark:text-[#F4F4F6]/50'
                    }`}
                  >
                    {row.speakerName.trim() || 'Sem orador definido'}
                  </p>
                  {row.congregationCity.trim() && (
                    <>
                      <span className="text-xs text-[#18171C]/35 dark:text-[#F4F4F6]/35">
                        ·
                      </span>
                      <p className="text-xs text-[#18171C]/70 dark:text-[#F4F4F6]/70 break-words">
                        {row.congregationCity}
                      </p>
                    </>
                  )}
                </div>

                {(row.outlineNumber.trim() || row.themeTitle.trim()) && (
                  <p className="text-xs sm:text-sm text-[#18171C]/90 dark:text-[#F4F4F6]/90 break-words">
                    {row.outlineNumber.trim() && (
                      <span className="font-display font-semibold tabular-nums text-[#2756CA] dark:text-[#7AA2FF] mr-1.5">
                        {row.themeTitle.trim()
                          ? `Nº ${row.outlineNumber} —`
                          : `Esboço nº ${row.outlineNumber}`}
                      </span>
                    )}
                    {row.themeTitle}
                  </p>
                )}

                {noteText && (
                  <p className="inline-flex items-start gap-1.5 text-xs sm:text-sm font-medium text-[#765528] dark:text-[#E2B475] break-words">
                    <MessageSquareText className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{noteText}</span>
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0 self-end md:landscape:self-center lg:self-center">
              <button
                type="button"
                disabled
                aria-disabled="true"
                title="Preencha o orador e o discurso para habilitar o Aviso A/V"
                className="min-h-[44px] px-3 rounded-lg bg-[#18171C]/[0.04] dark:bg-white/[0.04] border border-[#18171C]/10 dark:border-white/[0.08] text-[#18171C]/35 dark:text-[#F4F4F6]/35 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap opacity-60 cursor-not-allowed"
              >
                <Radio className="w-3.5 h-3.5 shrink-0" />
                <span>Aviso A/V</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setAvPreviewArrangementId(null);
                  setArrangementFormOpen(false);
                  setEditingArrangementId(null);
                  setEditingEventRow(row);
                  setTalkOrEventModalOpen(true);
                }}
                aria-label={`Editar registro de ${deleteLabel}`}
                className="min-h-[44px] px-3 rounded-lg bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5 shrink-0 text-[#2756CA] dark:text-[#7AA2FF]" />
                <span>Editar</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setConfirmDeleteEventRow({
                    id: row.id,
                    label: deleteLabel,
                    isTalkRow: true,
                  })
                }
                aria-label={`Excluir registro de ${deleteLabel}`}
                className="min-h-[44px] min-w-[44px] rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 inline-flex items-center justify-center"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        );
      }

      const item = entry.item;
      const linkedRow = spreadsheetRowByArrangementId.get(item.id);
      const rawScheduleNote = item.scheduleNote?.trim() || '';
      const rawLinkedNote = linkedRow?.talkNotes?.trim() || '';
      const scheduleTimeNote =
        rawScheduleNote && looksLikeScheduleTime(rawScheduleNote)
          ? rawScheduleNote
          : '';
      const observationNote =
        rawLinkedNote && !looksLikeScheduleTime(rawLinkedNote)
          ? rawLinkedNote
          : rawScheduleNote && !looksLikeScheduleTime(rawScheduleNote)
            ? rawScheduleNote
            : '';
      const avDisabled =
        !item.speakerName.trim() ||
        (Boolean(observationNote) &&
          !item.outlineNumber.trim() &&
          !item.themeTitle.trim());

      const isEditingThis =
        arrangementFormOpen && editingArrangementId === item.id;
      const isAVPreviewThis = avPreviewArrangementId === item.id;

      if (isEditingThis) {
        return (
          <div key={item.id} className="py-3.5">
            {renderArrangementForm(true)}
          </div>
        );
      }

      if (isAVPreviewThis && !avDisabled) {
        return (
          <div key={item.id} className="py-3.5">
            {renderAVPreviewWindow(item)}
          </div>
        );
      }

      return (
        <div
          key={item.id}
          className="py-3 flex flex-col md:landscape:flex-row md:landscape:items-center lg:flex-row lg:items-center justify-between gap-3"
        >
          <div className="min-w-0 flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2.5 sm:gap-4 items-start">
            <div className="sm:col-span-4 lg:col-span-3 min-w-0 space-y-0.5">
              <p className="font-display text-xs sm:text-sm font-bold tabular-nums text-[#18171C] dark:text-[#F4F4F6]">
                {formatBrazilianDateWithWeekday(item.dateISO)}
              </p>
              <p
                className={`inline-flex items-center gap-1 text-xs font-semibold ${
                  item.type === 'incoming'
                    ? 'text-[#2756CA] dark:text-[#7AA2FF]'
                    : 'text-[#244437] dark:text-[#5EC498]'
                }`}
              >
                {item.type === 'incoming' ? (
                  <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                ) : item.type === 'outgoing' ? (
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Home className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {item.type === 'incoming'
                    ? 'Orador Visitante'
                    : item.type === 'outgoing'
                      ? 'Discurso Fora'
                      : 'Orador Local'}
                </span>
              </p>
            </div>

            <div className="sm:col-span-8 lg:col-span-9 min-w-0 space-y-1">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <p
                  className={`font-display text-sm sm:text-base font-bold break-words ${
                    item.speakerName.trim()
                      ? 'text-[#18171C] dark:text-[#F4F4F6]'
                      : 'italic font-medium text-[#18171C]/50 dark:text-[#F4F4F6]/50'
                  }`}
                >
                  {item.speakerName.trim() || 'Sem orador definido'}
                </p>
                {item.congregation.trim() && (
                  <>
                    <span className="text-xs text-[#18171C]/35 dark:text-[#F4F4F6]/35">
                      ·
                    </span>
                    <p className="text-xs text-[#18171C]/70 dark:text-[#F4F4F6]/70 break-words">
                      {item.congregation}
                    </p>
                  </>
                )}
              </div>

              {(item.outlineNumber.trim() || item.themeTitle.trim()) && (
                <p className="text-xs sm:text-sm text-[#18171C]/90 dark:text-[#F4F4F6]/90 break-words">
                  {item.outlineNumber && (
                    <span className="font-display font-semibold tabular-nums text-[#2756CA] dark:text-[#7AA2FF] mr-1.5">
                      {item.themeTitle
                        ? `Nº ${item.outlineNumber} —`
                        : `Esboço nº ${item.outlineNumber}`}
                    </span>
                  )}
                  {item.themeTitle}
                </p>
              )}

              {observationNote && (
                <p className="inline-flex items-start gap-1.5 text-xs sm:text-sm font-medium text-[#765528] dark:text-[#E2B475] break-words">
                  <MessageSquareText className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{observationNote}</span>
                </p>
              )}

              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#18171C]/65 dark:text-[#F4F4F6]/65 pt-0.5">
                {scheduleTimeNote && (
                  <>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>Horário: {scheduleTimeNote}</span>
                    </span>
                    <span className="text-[#18171C]/35 dark:text-[#F4F4F6]/35">
                      ·
                    </span>
                  </>
                )}
                <div className="inline-flex items-center gap-1 flex-wrap">
                  <Music className="w-3.5 h-3.5 shrink-0" />
                  {editingSongId === item.id ? (
                    <div className="inline-flex items-center gap-1 flex-wrap">
                      <span>Cântico:</span>
                      <CatalogLookupInput
                        value={inlineSongValue}
                        onChange={(nextVal) => setInlineSongValue(nextVal)}
                        onSelectEntry={(num, title) =>
                          setInlineSongValue(`${num} — ${title}`)
                        }
                        catalog={songsCatalog}
                        kindLabel="Cânticos"
                        autoFocus
                        ariaLabel="Definir cântico manualmente"
                        placeholder="Ex: 118 ou tema"
                        onEscape={() => setEditingSongId(null)}
                        onCustomEnter={() => saveInlineSong(item.id)}
                        className="w-44 sm:w-56 h-[44px] px-2.5 rounded-lg bg-[#F4F4F6] dark:bg-[#111015] border border-[#2756CA]/40 text-base text-[#18171C] dark:text-[#F4F4F6]"
                      />
                      <button
                        type="button"
                        onClick={() => saveInlineSong(item.id)}
                        aria-label="Salvar cântico"
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#244437] dark:text-[#5EC498] hover:bg-black/5 dark:hover:bg-white/10"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingSongId(null)}
                        aria-label="Cancelar edição do cântico"
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#18171C]/50 dark:text-[#F4F4F6]/50 hover:bg-black/5 dark:hover:bg-white/10"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        setEditingSongId(item.id);
                        setInlineSongValue(item.openingSong ?? '');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setEditingSongId(item.id);
                          setInlineSongValue(item.openingSong ?? '');
                        }
                      }}
                      title="Clique para definir ou editar o cântico manualmente"
                      className="min-h-[44px] inline-flex items-center cursor-pointer hover:text-[#2756CA] dark:hover:text-[#7AA2FF] transition-colors"
                    >
                      Cântico: {item.openingSong || 'A definir'}
                    </span>
                  )}
                </div>
                <span className="text-[#18171C]/35 dark:text-[#F4F4F6]/35">
                  ·
                </span>
                <span className="inline-flex items-center gap-1">
                  <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Imagens JW Library: {item.hasMedia ? 'Sim' : 'Não'}
                  </span>
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0 self-end md:landscape:self-center lg:self-center">
            <button
              type="button"
              disabled={avDisabled}
              aria-disabled={avDisabled || undefined}
              title={
                avDisabled
                  ? 'Preencha o orador e o discurso para habilitar o Aviso A/V'
                  : undefined
              }
              onClick={() => {
                if (avDisabled) return;
                void handleOpenAVPreviewForItem(item);
              }}
              className={
                avDisabled
                  ? 'min-h-[44px] px-3 rounded-lg bg-[#18171C]/[0.04] dark:bg-white/[0.04] border border-[#18171C]/10 dark:border-white/[0.08] text-[#18171C]/35 dark:text-[#F4F4F6]/35 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap opacity-60 cursor-not-allowed'
                  : 'min-h-[44px] px-3 rounded-lg bg-[#244437]/12 hover:bg-[#244437]/20 dark:bg-[#244437]/35 dark:hover:bg-[#244437]/50 text-[#244437] dark:text-[#5EC498] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap'
              }
            >
              <Radio className="w-3.5 h-3.5 shrink-0" />
              <span>Aviso A/V</span>
            </button>

            <button
              type="button"
              onClick={() => openEditArrangementForm(item)}
              aria-label={`Editar arranjo de ${item.speakerName || item.congregation}`}
              className="min-h-[44px] px-3 rounded-lg bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Pencil className="w-3.5 h-3.5 shrink-0 text-[#2756CA] dark:text-[#7AA2FF]" />
              <span>Editar</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setConfirmDeleteArrangement({
                  id: item.id,
                  label:
                    item.speakerName || observationNote || item.congregation,
                })
              }
              aria-label={`Excluir arranjo de ${item.speakerName || item.congregation}`}
              className="min-h-[44px] min-w-[44px] rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 inline-flex items-center justify-center"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      );
    };

    return (
      <div className="space-y-5 min-w-0">
        <input
          ref={dirInputRef}
          type="file"
          multiple
          onChange={handleFallbackDirectoryPick}
          className="sr-only"
          {...({
            webkitdirectory: '',
            directory: '',
          } as React.InputHTMLAttributes<HTMLInputElement>)}
        />
        {importBanner}
        <section className="rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none">
          <div>
            {/* Barra fixa ao rolar: Título Arranjo de Discursos (ano) à esquerda + Ano com setas e + Discurso/ Eventos no canto direito na mesma linha */}
            <div
              ref={stickyAgendaControlsRef}
              className={`sticky top-0 z-30 rounded-t-2xl py-2.5 sm:py-3 pr-3 sm:pr-5 bg-white/95 dark:bg-[#18171C]/95 backdrop-blur-md border-b border-[#18171C]/12 dark:border-white/[0.08] shadow-xs transition-[padding] duration-150 ${
                stickyAgendaNeedsMenuClearance
                  ? 'pl-[62px] sm:pl-[68px]'
                  : 'pl-3 sm:pl-5'
              }`}
            >
              <div className="flex flex-wrap min-[540px]:flex-nowrap items-center justify-between gap-2">
                <h2 className="font-display text-base sm:text-lg font-bold text-[#18171C] dark:text-[#F4F4F6] flex items-center gap-2 min-w-0">
                  <CalendarRange className="w-5 h-5 text-[#2756CA] dark:text-[#7AA2FF] shrink-0" />
                  <span className="truncate">
                    Arranjo de Discursos ({activeAgendaYear})
                  </span>
                </h2>

                <div className="flex flex-nowrap items-center justify-end gap-1.5 sm:gap-2.5 ml-auto shrink-0">
                  <div className="h-[44px] flex flex-nowrap items-center justify-center gap-0.5 sm:gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleStepAgendaYear(-1)}
                      disabled={prevAgendaYear === null}
                      aria-label="Ano anterior"
                      title={
                        prevAgendaYear !== null
                          ? `Ir para ${prevAgendaYear}`
                          : 'Não há ano anterior cadastrado'
                      }
                      className="min-h-[44px] min-w-[40px] sm:min-w-[44px] rounded-xl flex items-center justify-center text-[#2B579A] dark:text-[#6DA2F5] hover:bg-[#2B579A]/10 dark:hover:bg-[#6DA2F5]/15 disabled:opacity-30 disabled:pointer-events-none transition-colors shrink-0"
                    >
                      <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
                    </button>
                    <span className="font-display text-lg sm:text-2xl font-bold tracking-tight tabular-nums text-[#2B579A] dark:text-[#6DA2F5] min-w-[46px] sm:min-w-[58px] text-center select-none whitespace-nowrap">
                      {activeAgendaYear}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleStepAgendaYear(1)}
                      disabled={nextAgendaYear === null}
                      aria-label="Próximo ano"
                      title={
                        nextAgendaYear !== null
                          ? `Ir para ${nextAgendaYear}`
                          : 'Use "+ Ano" para adicionar novos anos'
                      }
                      className="min-h-[44px] min-w-[40px] sm:min-w-[44px] rounded-xl flex items-center justify-center text-[#2B579A] dark:text-[#6DA2F5] hover:bg-[#2B579A]/10 dark:hover:bg-[#6DA2F5]/15 disabled:opacity-30 disabled:pointer-events-none transition-colors shrink-0"
                    >
                      <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={openNewTalkOrEventModal}
                    aria-label="+ Discurso/ Eventos"
                    className="min-h-[44px] px-3 sm:px-3.5 py-2 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>Discurso/ Eventos</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs sm:text-sm text-[#18171C]/65 dark:text-[#F4F4F6]/65">
                  Agenda mensal de oradores recebidos e enviados para outras congregações.
                </p>

                {groupedArrangements.length > 1 && (
                  <button
                    type="button"
                    onClick={handleToggleAllMonths}
                    className="min-h-[44px] px-3 rounded-lg text-xs font-semibold text-[#2756CA] dark:text-[#7AA2FF] hover:bg-[#2756CA]/8 dark:hover:bg-[#7AA2FF]/10 transition-colors whitespace-nowrap ml-auto shrink-0"
                  >
                    {allMonthsExpanded ? 'Minimizar todos' : 'Expandir todos'}
                  </button>
                )}
              </div>
            {groupedArrangements.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-3">
                <CalendarRange className="w-9 h-9 text-[#18171C]/30 dark:text-[#F4F4F6]/30 mx-auto" />
                <div className="space-y-1">
                  <p className="font-display text-base font-semibold text-[#18171C] dark:text-[#F4F4F6]">
                    Nenhum arranjo registrado em {activeAgendaYear}
                  </p>
                  <p className="text-xs sm:text-sm text-[#18171C]/60 dark:text-[#F4F4F6]/60 max-w-md mx-auto">
                    Adicione discursos ou eventos pelo botão abaixo, ou importe o formulário PDF do Hourglass.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openNewTalkOrEventModal}
                  aria-label="+ Discurso/ Eventos"
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Discurso/ Eventos</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {groupedArrangements.map((group) => {
                  const isExpanded = isMonthGroupExpanded(group.monthKey);
                  return (
                    <div
                      key={group.monthKey}
                      className="rounded-xl border border-[#18171C]/10 dark:border-white/[0.08] overflow-hidden bg-white dark:bg-[#18171C]"
                    >
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() =>
                          setExpandedMonthOverrides((prev) => ({
                            ...prev,
                            [group.monthKey]: !isExpanded,
                          }))
                        }
                        className="w-full min-h-[46px] px-3.5 sm:px-4 py-2.5 bg-[#F4F4F6]/85 hover:bg-[#ECEEF3] dark:bg-[#111015] dark:hover:bg-[#1A1921] flex items-center justify-between gap-3 text-left transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4 text-[#2756CA] dark:text-[#7AA2FF] shrink-0" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-[#18171C]/55 dark:text-[#F4F4F6]/55 shrink-0" />
                          )}
                          <span className="font-display text-sm sm:text-base font-bold text-[#18171C] dark:text-[#F4F4F6] truncate">
                            {group.monthLabel}
                          </span>
                        </div>

                        <span className="text-xs font-medium tabular-nums text-[#18171C]/65 dark:text-[#F4F4F6]/65 whitespace-nowrap shrink-0">
                          {group.totalCount}{' '}
                          {group.totalCount === 1 ? 'discurso' : 'discursos'}
                        </span>
                      </button>

                      {isExpanded && (
                        <div className="p-2.5 sm:p-3.5 space-y-3">
                          {group.weeks.map((week) => (
                            <div
                              key={`${group.monthKey}::${week.weekKey}`}
                              ref={week.isCurrentWeek ? currentWeekRef : null}
                              className={`rounded-xl p-3 sm:p-3.5 space-y-2.5 transition-colors ${
                                week.isCurrentWeek
                                  ? 'bg-[#EAF7EF] dark:bg-[#142C21] border border-[#244437]/20 dark:border-[#5EC498]/25'
                                  : 'bg-[#F8F9FB]/65 dark:bg-white/[0.02] border border-[#18171C]/10 dark:border-white/[0.07]'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#18171C]/10 dark:border-white/[0.08]">
                                <span
                                  className={`text-xs font-semibold tabular-nums ${
                                    week.isCurrentWeek
                                      ? 'text-[#1F4A37] dark:text-[#7CE0B0]'
                                      : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70'
                                  }`}
                                >
                                  {week.rangeLabel}
                                </span>
                                {week.isCurrentWeek && (
                                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#244437] dark:text-[#6EE7B7]">
                                    Semana atual
                                  </span>
                                )}
                              </div>

                              {week.totalCount === 0 ? (
                                <p className="text-xs text-[#1F4A37]/75 dark:text-[#A7E6C6]/75 py-1">
                                  Nenhum arranjo registrado para esta semana.
                                </p>
                              ) : (
                                <div className="space-y-3">
                                  {week.eventItems.length > 0 && (
                                    <div className="space-y-1.5">
                                      <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#765528] dark:text-[#E2B475]">
                                        Eventos Especiais
                                      </h4>
                                      <div className="divide-y divide-[#18171C]/10 dark:divide-white/[0.07]">
                                        {week.eventItems.map((evt) => (
                                          <div
                                            key={evt.id}
                                            className="py-2.5 flex flex-col md:landscape:flex-row md:landscape:items-center lg:flex-row lg:items-center justify-between gap-2.5"
                                          >
                                            <div className="min-w-0 flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start">
                                              <div className="sm:col-span-4 lg:col-span-3 min-w-0 space-y-0.5">
                                                <p className="font-display text-xs sm:text-sm font-bold tabular-nums text-[#18171C] dark:text-[#F4F4F6]">
                                                  {evt.dateDisplay?.trim() ||
                                                    formatBrazilianDateWithWeekday(
                                                      evt.dateISO
                                                    )}
                                                </p>
                                                <p className="text-xs font-semibold text-[#765528] dark:text-[#E2B475]">
                                                  Evento Especial
                                                </p>
                                              </div>
                                              <div className="sm:col-span-8 lg:col-span-9 min-w-0 space-y-0.5">
                                                <p className="font-display text-sm sm:text-base font-bold text-[#765528] dark:text-[#E2B475] break-words">
                                                  {evt.congregationCity}
                                                </p>
                                                {evt.talkNotes && (
                                                  <p className="text-xs text-[#18171C]/70 dark:text-[#F4F4F6]/70 break-words">
                                                    {evt.talkNotes}
                                                  </p>
                                                )}
                                              </div>
                                            </div>

                                            <div className="flex flex-wrap items-center gap-1.5 shrink-0 self-end md:landscape:self-center lg:self-center">
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setAvPreviewArrangementId(null);
                                                  setArrangementFormOpen(false);
                                                  setEditingArrangementId(null);
                                                  setEditingEventRow(evt);
                                                  setTalkOrEventModalOpen(true);
                                                }}
                                                aria-label={`Editar evento ${evt.congregationCity}`}
                                                className="min-h-[44px] px-3 rounded-lg bg-[#F4F4F6] hover:bg-[#E7E9F0] dark:bg-[#23222A] dark:hover:bg-[#2E2D37] text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                                              >
                                                <Pencil className="w-3.5 h-3.5 shrink-0 text-[#2756CA] dark:text-[#7AA2FF]" />
                                                <span>Editar</span>
                                              </button>

                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setConfirmDeleteEventRow({
                                                    id: evt.id,
                                                    label: evt.congregationCity,
                                                  })
                                                }
                                                aria-label={`Excluir evento ${evt.congregationCity}`}
                                                className="min-h-[44px] min-w-[44px] rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 inline-flex items-center justify-center"
                                              >
                                                <Trash2 className="w-4 h-4" />
                                              </button>
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  )}

                                  {week.incomingItems.length > 0 && (
                                    <div className="space-y-0.5">
                                      <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#2756CA] dark:text-[#7AA2FF]">
                                        De Fora
                                      </h4>
                                      <div className="divide-y divide-[#18171C]/10 dark:divide-white/[0.07]">
                                        {week.incomingItems.map((entry) =>
                                          renderAgendaItem(entry)
                                        )}
                                      </div>
                                    </div>
                                  )}

                                  {week.localItems.length > 0 && (
                                    <div className="space-y-0.5">
                                      <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#244437] dark:text-[#5EC498]">
                                        Local
                                      </h4>
                                      <div className="divide-y divide-[#18171C]/10 dark:divide-white/[0.07]">
                                        {week.localItems.map((entry) =>
                                          renderAgendaItem(entry)
                                        )}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            </div>
          </div>

          {/* Barra inferior de abas de anos estilo Excel: com opção de excluir e adicionar */}
          <div className="px-3 py-2 bg-[#ECEEF2] dark:bg-[#121116] border-t border-[#18171C]/15 dark:border-white/[0.1] flex flex-wrap items-center gap-1.5 rounded-b-2xl">
            {arrangementYears.map((yr) => {
              const isActive = yr === activeAgendaYear;
              const canDelete = arrangementYears.length > 1;
              return (
                <div
                  key={yr}
                  className={`min-h-[44px] rounded-t-lg rounded-b-md text-xs font-bold tabular-nums transition-colors inline-flex items-center overflow-hidden ${
                    isActive
                      ? 'bg-white dark:bg-[#1E5266] text-[#1E5266] dark:text-white border border-[#18171C]/15 dark:border-white/20 shadow-xs'
                      : 'bg-[#1E5266] hover:bg-[#25657D] text-white/90 dark:bg-[#23222A] dark:hover:bg-[#2E2D37] dark:text-[#F4F4F6]/80'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedAgendaYear(yr)}
                    className={`min-h-[44px] py-1 text-left ${
                      canDelete ? 'pl-3.5 pr-1.5' : 'px-3.5'
                    }`}
                  >
                    {yr}
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAgendaYear(yr)}
                      aria-label={`Apagar ano ${yr}`}
                      title={`Apagar ano ${yr}`}
                      className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center transition-colors ${
                        isActive
                          ? 'text-[#1E5266]/60 hover:text-rose-600 hover:bg-rose-500/10 dark:text-white/65 dark:hover:text-rose-300'
                          : 'text-white/65 hover:text-rose-200 hover:bg-black/15 dark:text-[#F4F4F6]/55 dark:hover:text-rose-300'
                      }`}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}

            {addingAgendaYear ? (
              <form
                onSubmit={handleAddAgendaYearSubmit}
                className="inline-flex items-center gap-1.5"
              >
                <input
                  type="number"
                  min={2020}
                  max={2100}
                  value={newAgendaYearInput}
                  onChange={(e) => setNewAgendaYearInput(e.target.value)}
                  aria-label="Novo ano da agenda"
                  className="w-[84px] h-[44px] px-2.5 rounded-md bg-white dark:bg-[#18171C] border border-[#18171C]/20 dark:border-white/20 text-base font-bold tabular-nums text-[#18171C] dark:text-[#F4F4F6]"
                />
                <button
                  type="submit"
                  aria-label="Confirmar ano"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-md bg-[#2756CA] text-white text-xs font-semibold"
                >
                  <Check className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setAddingAgendaYear(false)}
                  aria-label="Cancelar"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-md bg-black/10 dark:bg-white/10 text-xs"
                >
                  <X className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const maxYear =
                    arrangementYears[arrangementYears.length - 1] ?? 2029;
                  setNewAgendaYearInput(String(maxYear + 1));
                  setAddingAgendaYear(true);
                }}
                aria-label="Adicionar ano ao arranjo"
                className="min-h-[44px] px-3 rounded-md bg-white/80 hover:bg-white dark:bg-[#23222A] dark:hover:bg-[#2E2D37] border border-[#18171C]/15 dark:border-white/10 text-[#18171C] dark:text-[#F4F4F6] text-xs font-semibold inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ano</span>
              </button>
            )}
          </div>
        </section>

        <ConfirmDialog
          open={Boolean(confirmDeleteArrangement)}
          title="Excluir arranjo"
          description={
            confirmDeleteArrangement
              ? `Tem certeza que deseja excluir o arranjo de "${confirmDeleteArrangement.label}"?`
              : ''
          }
          onConfirm={() => {
            if (confirmDeleteArrangement) {
              deleteTalkArrangement(confirmDeleteArrangement.id);
              setConfirmDeleteArrangement(null);
            }
          }}
          onCancel={() => setConfirmDeleteArrangement(null)}
        />

        <ConfirmDialog
          open={confirmDeleteAgendaYear !== null}
          title={
            confirmDeleteAgendaYear !== null
              ? `Apagar ano ${confirmDeleteAgendaYear}?`
              : 'Apagar ano?'
          }
          description={
            confirmDeleteAgendaYear !== null
              ? `Tem certeza que deseja apagar o ano ${confirmDeleteAgendaYear} e todos os arranjos de discursos registrados nele?`
              : ''
          }
          onConfirm={() => {
            if (confirmDeleteAgendaYear !== null) {
              const target = confirmDeleteAgendaYear;
              deleteArrangementYear(target);
              if (activeAgendaYear === target) {
                const fallback =
                  arrangementYears.find((y) => y !== target) ??
                  currentYearFromNow;
                setSelectedAgendaYear(fallback);
              }
              setConfirmDeleteAgendaYear(null);
            }
          }}
          onCancel={() => setConfirmDeleteAgendaYear(null)}
        />
        <TalkOrEventModal
          open={talkOrEventModalOpen}
          editingRow={editingEventRow}
          initialDateISO={getDefaultWeekendISODate(nowMs)}
          initialKind="talk"
          initialArrangementType="incoming"
          defaultYear={activeAgendaYear}
          onSaved={(savedYear, savedDateISO) => {
            if (savedYear >= 2020 && savedYear <= 2100) {
              setSelectedAgendaYear(savedYear);
            }
            const monthKey = savedDateISO.slice(0, 7) || 'sem-data';
            setExpandedMonthOverrides((prev) => ({
              ...prev,
              [monthKey]: true,
            }));
          }}
          onClose={() => {
            setTalkOrEventModalOpen(false);
            setEditingEventRow(null);
          }}
        />

        <ConfirmDialog
          open={Boolean(confirmDeleteEventRow)}
          title={
            confirmDeleteEventRow?.isTalkRow
              ? 'Excluir registro'
              : 'Excluir evento'
          }
          description={
            confirmDeleteEventRow
              ? confirmDeleteEventRow.isTalkRow
                ? `Tem certeza que deseja excluir o registro "${confirmDeleteEventRow.label}"?`
                : `Tem certeza que deseja excluir o evento "${confirmDeleteEventRow.label}"?`
              : ''
          }
          confirmLabel="Excluir"
          onConfirm={() => {
            if (confirmDeleteEventRow) {
              deleteSpreadsheetRow(confirmDeleteEventRow.id);
              setConfirmDeleteEventRow(null);
            }
          }}
          onCancel={() => setConfirmDeleteEventRow(null)}
        />
      </div>
    );
  }

  // ---------------- SEÇÃO 3: CONFIGURAÇÕES (ESBOÇOS E CÂNTICOS) ----------------
  return (
    <div className="space-y-5 min-w-0">
      <div className="flex justify-end w-full min-w-0">
        <div className="inline-flex flex-nowrap items-center gap-1 sm:gap-1.5 p-1.5 rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] shadow-xs dark:shadow-none max-w-full overflow-x-auto">
          {(
            [
              { id: 'esbocos', label: 'Esboços', icon: BookOpen },
              { id: 'canticos', label: 'Cânticos', icon: Music },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = avPageTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAvPageTab(tab.id)}
                className={`min-h-[44px] px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-colors text-center whitespace-nowrap shrink-0 ${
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
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {avPageTab === 'esbocos' ? <OutlinesListPanel /> : <SongsListPanel />}
    </div>
  );
}
