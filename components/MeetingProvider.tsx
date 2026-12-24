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
  CoordinatorStatusColor,
  ExternalCoordinator,
  ExtractedMeetingBlock,
  LocalSpeaker,
  MeetingData,
  MeetingPart,
  MeetingType,
  PastoreioFamily,
  PastoreioMemberNote,
  PastoreioPerson,
  PastoreioSubTab,
  PastoreioVisit,
  SavedExtraction,
  SettingsSubSection,
  SidebarTab,
  SpeakerSpreadsheetRow,
  SpeakersCoordinatorSubTab,
  TalkArrangement,
  TimerSettings,
  WeekSyncNotice,
} from '@/lib/types';
import {
  doWeekRangesOverlap,
  getWeekBoundsMondayToSunday,
  isDateWithinWeek,
  parseLocalISODate,
  WeekBounds,
} from '@/lib/week-utils';
import {
  areSameCongregationFull,
  findBestCongregationMatch,
  isCongregationOrCityMatch,
} from '@/lib/congregation-utils';
import {
  createBlankMeetingParts,
  createDefaultMidweekParts,
  createPart,
  DEFAULT_SETTINGS,
} from '@/lib/meeting-templates';
import {
  findS99OutlineNumberByTitle,
  findS99TitleByOutlineNumber,
  loadStoredS99Overrides,
  saveStoredS99Overrides,
} from '@/lib/s99-talk-themes';
import {
  loadStoredSongOverrides,
  saveStoredSongOverrides,
} from '@/lib/songs-catalog';
import {
  isWeekendEventAlreadyCreated,
  ParsedWeekendEvent,
} from '@/lib/hourglass-weekend-parser';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  logOutFromGoogle,
  OperationType,
  signInWithGoogle,
} from '@/lib/firebase';
import {
  buildSectionPayloads,
  computeSectionSignatures,
  ensureUserProfileDoc,
  fetchRemoteSyncSections,
  getSerializedByteLength,
  hasMeaningfulLocalData,
  mergeSectionPayloads,
  normalizeSectionPayload,
  stableStringify,
  SYNC_SECTION_IDS,
  type SyncSectionId,
  type SyncStateSlice,
  writeRemoteSyncSection,
} from '@/lib/cloud-sync';
import {
  getMidweekScheduleStatus,
  isMatchingChairmanName,
} from '@/lib/timer-utils';
import { formatCleanMeetingHeader } from '@/lib/hourglass-parser';
import type { CloudSyncStatus, CloudUserInfo } from '@/lib/types';

function enrichArrangementWithS99<
  T extends { outlineNumber: string; themeTitle: string },
>(item: T, s99Overrides?: Record<string, string>): T {
  const num = item.outlineNumber.trim();
  const title = item.themeTitle.trim();
  const resolvedTitle = title || (num ? findS99TitleByOutlineNumber(num, s99Overrides) : '');
  const resolvedNum = num || (resolvedTitle ? findS99OutlineNumberByTitle(resolvedTitle, s99Overrides) : '');
  if (resolvedNum === item.outlineNumber && resolvedTitle === item.themeTitle) {
    return item;
  }
  return {
    ...item,
    outlineNumber: resolvedNum,
    themeTitle: resolvedTitle,
  };
}

function enrichSpeakerWithS99(
  speaker: LocalSpeaker,
  s99Overrides?: Record<string, string>
): LocalSpeaker {
  let changed = false;
  const themes = speaker.themes.map((t) => {
    const num = t.outlineNumber.trim();
    const title = t.title.trim();
    const resolvedTitle = title || (num ? findS99TitleByOutlineNumber(num, s99Overrides) : '');
    const resolvedNum = num || (resolvedTitle ? findS99OutlineNumberByTitle(resolvedTitle, s99Overrides) : '');
    if (resolvedNum !== t.outlineNumber || resolvedTitle !== t.title) {
      changed = true;
      return { ...t, outlineNumber: resolvedNum, title: resolvedTitle };
    }
    return t;
  });
  return changed ? { ...speaker, themes } : speaker;
}

const STORAGE_KEY = 'gm_works_pro_state_v2';
const AV_CUSTOM_TEXTS_KEY = 'gm_works_pro_av_custom_texts_v1';
const AV_MEETING_TIME_KEY = 'gm_works_pro_av_meeting_time_v1';
const ANNOUNCEMENTS_STORAGE_KEY = 'gm-works-pro-congregation-announcements-v1';
const ANNOUNCEMENTS_LOCKED_STORAGE_KEY =
  'gm-works-pro-congregation-announcements-locked-v1';
const LAST_SYNCED_UID_KEY = 'gm_works_pro_last_uid_v1';
const DISMISSED_SYNC_ARR_KEY = 'gm_works_pro_dismissed_sync_arr_v1';

function loadDismissedSyncedArrangementIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(DISMISSED_SYNC_ARR_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((item): item is string => typeof item === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

function saveDismissedSyncedArrangementIds(ids: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      DISMISSED_SYNC_ARR_KEY,
      JSON.stringify(Array.from(ids))
    );
  } catch {
    // ignore storage errors
  }
}

export function getWeekBlockKey(block: ExtractedMeetingBlock): string {
  return `${block.meetingType}::${block.meetingDateISO || block.weekStartISO || block.dateLabel}`;
}

export function isSameTalkInSpreadsheet(
  row: Pick<
    SpeakerSpreadsheetRow,
    | 'linkedArrangementId'
    | 'dateISO'
    | 'speakerName'
    | 'congregationCity'
    | 'outlineNumber'
    | 'themeTitle'
  >,
  arr: Pick<
    TalkArrangement,
    | 'id'
    | 'dateISO'
    | 'speakerName'
    | 'congregation'
    | 'outlineNumber'
    | 'themeTitle'
  >
): boolean {
  if (row.linkedArrangementId && row.linkedArrangementId === arr.id) {
    return true;
  }

  const normalize = (val: string) =>
    val
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

  if (row.dateISO.trim() !== arr.dateISO.trim()) return false;

  const rowSpeaker = normalize(row.speakerName);
  const arrSpeaker = normalize(arr.speakerName);
  if (!rowSpeaker || !arrSpeaker || rowSpeaker !== arrSpeaker) return false;

  const rowOutline = row.outlineNumber.trim().replace(/^0+/, '');
  const arrOutline = arr.outlineNumber.trim().replace(/^0+/, '');
  const rowTheme = normalize(row.themeTitle);
  const arrTheme = normalize(arr.themeTitle);
  const rowCong = normalize(row.congregationCity);
  const arrCong = normalize(arr.congregation);

  const sameOutline = Boolean(
    rowOutline && arrOutline && rowOutline === arrOutline
  );
  const sameTheme = Boolean(rowTheme && arrTheme && rowTheme === arrTheme);
  const sameCong = Boolean(
    rowCong &&
      arrCong &&
      (rowCong === arrCong ||
        rowCong.includes(arrCong) ||
        arrCong.includes(rowCong))
  );

  return (
    sameOutline ||
    sameTheme ||
    sameCong ||
    (!rowOutline && !rowTheme) ||
    (!arrOutline && !arrTheme)
  );
}

function applyArrangementsSyncToState(params: {
  speakerSpreadsheetRows: SpeakerSpreadsheetRow[];
  spreadsheetYears: number[];
  talkArrangements: TalkArrangement[];
  externalCoordinators: ExternalCoordinator[];
  s99Overrides: Record<string, string>;
  targetYear?: number;
  dismissedIds?: Set<string>;
}): {
  changed: boolean;
  addedCount: number;
  spreadsheetYears: number[];
  speakerSpreadsheetRows: SpeakerSpreadsheetRow[];
} {
  let updatedAnyExisting = false;
  const arrById = new Map(params.talkArrangements.map((a) => [a.id, a]));
  const refreshedExistingRows = params.speakerSpreadsheetRows.map((row) => {
    if (!row.arrangementType && row.linkedArrangementId) {
      const linked = arrById.get(row.linkedArrangementId);
      if (linked) {
        updatedAnyExisting = true;
        return { ...row, arrangementType: linked.type };
      }
    }
    return row;
  });

  const coordPoolFromCoords = params.externalCoordinators.map((c) => ({
    congregationCity: c.congregationCity,
    coordinatorName: c.coordinatorName,
    coordinatorPhone: c.coordinatorPhone,
    coordinatorArrangementText: c.coordinatorArrangementText,
    coordinatorRating: c.coordinatorRating,
    coordinatorStatusColor: (!c.coordinatorRating
      ? 'none'
      : c.coordinatorRating === 'ruim'
        ? 'red'
        : c.coordinatorRating === 'medio'
          ? 'yellow'
          : 'green') as CoordinatorStatusColor,
    coordinatorNotes: c.coordinatorNotes,
  }));

  const coordRowsWithData = [
    ...coordPoolFromCoords,
    ...refreshedExistingRows.filter(
      (r) =>
        r.kind === 'talk' &&
        Boolean(
          r.coordinatorName?.trim() ||
            r.coordinatorPhone?.trim() ||
            r.coordinatorRating ||
            r.coordinatorNotes?.trim() ||
            r.coordinatorArrangementText?.trim()
        )
    ),
  ];

  const additions: SpeakerSpreadsheetRow[] = [];
  for (const arr of params.talkArrangements) {
    if (params.dismissedIds?.has(arr.id)) continue;

    const parsedYear = Number(arr.dateISO.slice(0, 4));
    if (!Number.isFinite(parsedYear)) continue;
    if (params.targetYear && parsedYear !== params.targetYear) continue;

    const alreadyPresent =
      refreshedExistingRows.some((r) => isSameTalkInSpreadsheet(r, arr)) ||
      additions.some((r) => isSameTalkInSpreadsheet(r, arr));

    if (alreadyPresent) continue;

    const knownCoordRow = findBestCongregationMatch(
      arr.congregation,
      coordRowsWithData
    );

    const enriched = enrichArrangementWithS99(
      {
        outlineNumber: arr.outlineNumber,
        themeTitle: arr.themeTitle,
      },
      params.s99Overrides
    );

    additions.push({
      id: `spr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      year: parsedYear,
      kind: 'talk',
      arrangementType: arr.type,
      dateISO: arr.dateISO,
      congregationCity: arr.congregation,
      speakerName: arr.speakerName,
      outlineNumber: enriched.outlineNumber,
      themeTitle: enriched.themeTitle,
      talkNotes: arr.scheduleNote || undefined,
      coordinatorName: knownCoordRow?.coordinatorName,
      coordinatorPhone: knownCoordRow?.coordinatorPhone,
      coordinatorArrangementText: knownCoordRow?.coordinatorArrangementText,
      coordinatorStatusColor: knownCoordRow?.coordinatorStatusColor ?? 'none',
      coordinatorRating: knownCoordRow?.coordinatorRating,
      coordinatorNotes: knownCoordRow?.coordinatorNotes,
      linkedArrangementId: arr.id,
    });
  }

  const addedCount = additions.length;
  if (addedCount === 0 && !updatedAnyExisting) {
    return {
      changed: false,
      addedCount: 0,
      spreadsheetYears: params.spreadsheetYears,
      speakerSpreadsheetRows: params.speakerSpreadsheetRows,
    };
  }

  const yearSet = new Set(params.spreadsheetYears);
  for (const a of additions) yearSet.add(a.year);

  return {
    changed: true,
    addedCount,
    spreadsheetYears: Array.from(yearSet).sort((a, b) => a - b),
    speakerSpreadsheetRows: [...refreshedExistingRows, ...additions].sort(
      (a, b) => a.dateISO.localeCompare(b.dateISO)
    ),
  };
}

function findClosestWeekBlock(
  weeks: ExtractedMeetingBlock[],
  referenceDate: Date
): ExtractedMeetingBlock | null {
  if (weeks.length === 0) return null;

  const currentWeek = getWeekBoundsMondayToSunday(referenceDate);
  const exactCurrent = weeks.find(
    (b) =>
      isDateWithinWeek(b.meetingDateISO, currentWeek) ||
      doWeekRangesOverlap(b.weekStartISO, b.weekEndISO, currentWeek)
  );
  if (exactCurrent) return exactCurrent;

  const refMidday = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    12,
    0,
    0,
    0
  ).getTime();

  let best: ExtractedMeetingBlock | null = null;
  let bestDiff = Number.POSITIVE_INFINITY;

  for (const w of weeks) {
    const iso = w.meetingDateISO || w.weekStartISO;
    const dt = iso ? parseLocalISODate(iso) : null;
    if (!dt) continue;
    const diff = Math.abs(dt.getTime() - refMidday);
    if (
      diff < bestDiff ||
      (diff === bestDiff && dt.getTime() >= refMidday)
    ) {
      bestDiff = diff;
      best = w;
    }
  }

  return best ?? weeks[0];
}

interface PersistedState {
  meetings: MeetingData;
  settings: TimerSettings;
  timer: ActiveTimerState;
  reports: CompletedMeetingReport[];
  savedExtractions: SavedExtraction[];
  savedWeeks: ExtractedMeetingBlock[];
  selectedWeekKey: string | null;
  lastAutoAppliedWeekMondayISO: string | null;
  lastCheckedWeekMondayISO: string | null;
  lastAutoStartedScheduleKey: string | null;
  weekSyncNotice: WeekSyncNotice | null;
  homeCongregation: string;
  localSpeakers: LocalSpeaker[];
  talkArrangements: TalkArrangement[];
  speakerSpreadsheetRows: SpeakerSpreadsheetRow[];
  spreadsheetYears: number[];
  arrangementYears: number[];
  externalCoordinators: ExternalCoordinator[];
  pastoreioFamilies: PastoreioFamily[];
  pastoreioPeople: PastoreioPerson[];
  pastoreioVisits: PastoreioVisit[];
}

interface MeetingContextValue {
  activeSidebarTab: SidebarTab;
  setActiveSidebarTab: (tab: SidebarTab) => void;
  chairmanSubTab: ChairmanSubTab;
  setChairmanSubTab: (tab: ChairmanSubTab) => void;
  settingsSubSection: SettingsSubSection;
  setSettingsSubSection: (section: SettingsSubSection) => void;
  speakersSubTab: SpeakersCoordinatorSubTab;
  setSpeakersSubTab: (tab: SpeakersCoordinatorSubTab) => void;
  pastoreioSubTab: PastoreioSubTab;
  setPastoreioSubTab: (tab: PastoreioSubTab) => void;
  selectedArrangementForAV: string | null;
  setSelectedArrangementForAV: (arrangementId: string | null) => void;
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
  setPresidentFloatingTimerEnabled: (enabled: boolean) => void;
  clearMeetingForNextWeek: (type: MeetingType) => void;
  deleteReport: (reportId: string) => void;
  savedExtractions: SavedExtraction[];
  savedWeeks: ExtractedMeetingBlock[];
  selectedWeekKey: string | null;
  saveExtractedWeeks: (weeks: ExtractedMeetingBlock[]) => ExtractedMeetingBlock | null;
  selectSavedWeek: (weekKey: string) => void;
  deleteSavedWeek: (weekKey: string) => void;
  deleteAllSavedWeeks: () => void;
  saveExtraction: (name: string, meetings: ExtractedMeetingBlock[]) => string;
  deleteSavedExtraction: (extractionId: string) => void;
  weekSyncNotice: WeekSyncNotice | null;
  dismissWeekSyncNotice: () => void;
  homeCongregation: string;
  localSpeakers: LocalSpeaker[];
  addLocalSpeaker: (speaker: Omit<LocalSpeaker, 'id'>) => void;
  updateLocalSpeaker: (id: string, speaker: Omit<LocalSpeaker, 'id'>) => void;
  deleteLocalSpeaker: (id: string) => void;
  talkArrangements: TalkArrangement[];
  addTalkArrangement: (arrangement: Omit<TalkArrangement, 'id'>) => void;
  updateTalkArrangement: (id: string, patch: Partial<TalkArrangement>) => void;
  deleteTalkArrangement: (id: string) => void;
  importWeekendCoordinatorData: (payload: {
    homeCongregation?: string;
    localSpeakers: Omit<LocalSpeaker, 'id'>[];
    arrangements: Omit<TalkArrangement, 'id'>[];
    events?: ParsedWeekendEvent[];
  }) => void;
  refreshTalkThemesFromS99: (overrides?: Record<string, string>) => void;
  speakerSpreadsheetRows: SpeakerSpreadsheetRow[];
  spreadsheetYears: number[];
  arrangementYears: number[];
  externalCoordinators: ExternalCoordinator[];
  addExternalCoordinator: (coord: Omit<ExternalCoordinator, 'id'>) => string;
  updateExternalCoordinator: (
    id: string,
    patch: Partial<ExternalCoordinator>
  ) => void;
  deleteExternalCoordinator: (id: string) => void;
  clearAllExternalCoordinators: () => void;
  addSpreadsheetRow: (row: Omit<SpeakerSpreadsheetRow, 'id'>) => string;
  updateSpreadsheetRow: (
    id: string,
    patch: Partial<SpeakerSpreadsheetRow>
  ) => void;
  updateSpreadsheetRowsByIds: (
    ids: string[],
    patch: Partial<SpeakerSpreadsheetRow>
  ) => void;
  deleteSpreadsheetRow: (id: string) => void;
  addSpreadsheetYear: (year: number) => void;
  deleteSpreadsheetYear: (year: number) => void;
  addArrangementYear: (year: number) => void;
  deleteArrangementYear: (year: number) => void;
  syncSpreadsheetFromArrangements: (targetYear?: number) => number;
  pastoreioFamilies: PastoreioFamily[];
  pastoreioPeople: PastoreioPerson[];
  pastoreioVisits: PastoreioVisit[];
  addPastoreioFamily: (family: Omit<PastoreioFamily, 'id' | 'createdAt'>) => string;
  updatePastoreioFamily: (id: string, patch: Partial<PastoreioFamily>) => void;
  deletePastoreioFamily: (id: string) => void;
  addPastoreioPerson: (person: Omit<PastoreioPerson, 'id' | 'createdAt'>) => string;
  updatePastoreioPerson: (id: string, patch: Partial<PastoreioPerson>) => void;
  deletePastoreioPerson: (id: string) => void;
  setPersonFamily: (personId: string, familyId?: string) => void;
  addPastoreioVisit: (visit: Omit<PastoreioVisit, 'id' | 'createdAt'>) => string;
  updatePastoreioVisit: (id: string, patch: Partial<PastoreioVisit>) => void;
  completePastoreioVisit: (
    id: string,
    payload: {
      completedAt: string;
      personIds: string[];
      generalNotes: string;
      memberNotes: PastoreioMemberNote[];
    }
  ) => void;
  deletePastoreioVisit: (id: string) => void;
  avCustomTexts: Record<string, string>;
  setAvCustomTexts: (next: Record<string, string>) => void;
  avMeetingTime: string | null;
  setAvMeetingTime: (nextTime: string) => void;
  announcementsHtml: string;
  announcementsLocked: boolean;
  setAnnouncementsContent: (html: string, locked?: boolean) => void;
  setAnnouncementsLockedState: (locked: boolean) => void;
  s99Overrides: Record<string, string>;
  songsOverrides: Record<string, string>;
  updateSongsCatalog: (overrides: Record<string, string>) => void;
  cloudUser: CloudUserInfo | null;
  authReady: boolean;
  authLoading: boolean;
  authError: string | null;
  syncStatus: CloudSyncStatus;
  lastSyncedAt: number | null;
  lastSavedAt: number | null;
  syncError: string | null;
  connectGoogleAccount: () => Promise<void>;
  disconnectGoogleAccount: () => Promise<void>;
  syncNow: () => Promise<void>;
  hydrated: boolean;
  nowMs: number;
  preStartSecondsRemaining: number | null;
}

const MeetingContext = createContext<MeetingContextValue | null>(null);

function getInitialState(): PersistedState {
  return {
    meetings: {
      midweek: {
        dateLabel: '',
        parts: [],
      },
      weekend: {
        dateLabel: '',
        parts: [],
      },
    },
    settings: DEFAULT_SETTINGS,
    timer: {
      selectedMeeting: 'midweek',
      activePartIndex: 0,
      phase: 'idle',
      meetingElapsedSeconds: 0,
      lastMeetingTickAt: null,
      lastPartTickAt: null,
      meetingStartedAt: null,
    },
    reports: [],
    savedExtractions: [],
    savedWeeks: [],
    selectedWeekKey: null,
    lastAutoAppliedWeekMondayISO: null,
    lastCheckedWeekMondayISO: null,
    lastAutoStartedScheduleKey: null,
    weekSyncNotice: null,
    homeCongregation: '',
    localSpeakers: [],
    talkArrangements: [],
    speakerSpreadsheetRows: [],
    spreadsheetYears: [2026, 2027, 2028, 2029],
    arrangementYears: [2026, 2027, 2028, 2029],
    externalCoordinators: [],
    pastoreioFamilies: [],
    pastoreioPeople: [],
    pastoreioVisits: [],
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

  // Nova semana (Segunda 00:00) ou primeira verificação: buscar primeiro nas semanas salvas ou na extração guardada
  let matchedMidweek: ExtractedMeetingBlock | undefined;
  let sourceName = '';

  const savedCurrentMatches = prev.savedWeeks.filter(
    (b) =>
      b.meetingType === 'midweek' &&
      (b.noTimedParts || (Array.isArray(b.parts) && b.parts.length > 0)) &&
      (isDateWithinWeek(b.meetingDateISO, currentWeek) ||
        doWeekRangesOverlap(b.weekStartISO, b.weekEndISO, currentWeek))
  );
  if (savedCurrentMatches.length > 0) {
    matchedMidweek = savedCurrentMatches[0];
    sourceName = 'PDF Local';
  }

  for (const ext of prev.savedExtractions) {
    if (matchedMidweek) break;
    const weekBlocks = ext.meetings.filter(
      (b) =>
        b.meetingType === 'midweek' &&
        (b.noTimedParts || (Array.isArray(b.parts) && b.parts.length > 0)) &&
        (isDateWithinWeek(b.meetingDateISO, currentWeek) ||
          doWeekRangesOverlap(b.weekStartISO, b.weekEndISO, currentWeek))
    );

    if (weekBlocks.length === 0) continue;

    matchedMidweek = weekBlocks[0];
    if (!sourceName && matchedMidweek) {
      sourceName = ext.name;
    }
  }

  const matchedBlocks = matchedMidweek ? [matchedMidweek] : [];

  if (matchedBlocks.length > 0) {
    const nextMeetings = { ...prev.meetings };
    for (const block of matchedBlocks) {
      nextMeetings[block.meetingType] = {
        dateLabel: block.dateLabel || currentWeek.formattedRange,
        weekText: block.weekText,
        chairmanName: block.chairmanName,
        openingPrayerAssignee: block.openingPrayerAssignee,
        closingPrayerAssignee: block.closingPrayerAssignee,
        noTimedParts: block.noTimedParts,
        specialEventLabel: block.specialEventLabel,
        parts: block.parts.map((p) => createPart(p)),
      };
    }

    const primaryBlock = matchedMidweek ?? matchedBlocks[0];

    return {
      ...prev,
      meetings: nextMeetings,
      selectedWeekKey: primaryBlock
        ? getWeekBlockKey(primaryBlock)
        : prev.selectedWeekKey,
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
        message: `Programação da semana (${currentWeek.formattedRange}) aplicada automaticamente (${sourceName}).`,
      },
    };
  }

  // Nada guardado ou resultado zero para a semana atual
  if (prev.savedWeeks.length === 0 && prev.savedExtractions.length === 0) {
    return {
      ...prev,
      lastCheckedWeekMondayISO: currentWeek.mondayISO,
      weekSyncNotice: null,
    };
  }

  const missingMessage = `Nenhuma programação para a semana atual (${currentWeek.formattedRange}) foi encontrada nas semanas salvas. Envie o PDF atualizado do Hourglass.`;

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

function applyTimerCatchup(
  baseState: PersistedState,
  now: number
): PersistedState {
  const { timer } = baseState;
  if (timer.phase === 'idle' || !timer.selectedMeeting) {
    return baseState;
  }

  const meetingDelta = timer.lastMeetingTickAt
    ? Math.max(0, Math.floor((now - timer.lastMeetingTickAt) / 1000))
    : 0;
  const partDelta =
    timer.phase === 'part_running' && timer.lastPartTickAt
      ? Math.max(0, Math.floor((now - timer.lastPartTickAt) / 1000))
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
  if (partDelta >= 1 && active && !active.isInfoOnly) {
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
}

export function MeetingProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [activeSidebarTab, setActiveSidebarTab] =
    useState<SidebarTab>('presidente');
  const [chairmanSubTab, setChairmanSubTab] =
    useState<ChairmanSubTab>('cronometro');
  const [settingsSubSection, setSettingsSubSection] =
    useState<SettingsSubSection>('preferencias');
  const [speakersSubTab, setSpeakersSubTab] =
    useState<SpeakersCoordinatorSubTab>('planilha');
  const [pastoreioSubTab, setPastoreioSubTab] =
    useState<PastoreioSubTab>('pessoas');
  const [selectedArrangementForAV, setSelectedArrangementForAV] = useState<
    string | null
  >(null);
  const [showMeetingSelector, setShowMeetingSelector] = useState(false);
  const [state, setState] = useState<PersistedState>(getInitialState);
  const [nowMs, setNowMs] = useState<number>(0);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [wakeLockSupported, setWakeLockSupported] = useState(false);
  const [avCustomTexts, setAvCustomTextsState] = useState<
    Record<string, string>
  >({});
  const [avMeetingTime, setAvMeetingTimeState] = useState<string | null>(null);
  const [announcementsHtml, setAnnouncementsHtmlState] = useState<string>('');
  const [announcementsLocked, setAnnouncementsLockedInternal] =
    useState<boolean>(false);
  const [s99Overrides, setS99OverridesState] = useState<
    Record<string, string>
  >({});
  const [songsOverrides, setSongsOverridesState] = useState<
    Record<string, string>
  >({});
  const [cloudUser, setCloudUser] = useState<CloudUserInfo | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [profileReady, setProfileReady] = useState(false);
  const [fatalSyncError, setFatalSyncError] = useState<Error | null>(null);

  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const expiredChimedPartRef = useRef<string | null>(null);
  const initializedLocalSigsRef = useRef(false);
  const lastLocalSigsRef = useRef<Record<SyncSectionId, string> | null>(null);
  const lastRemoteSigsRef = useRef<Record<SyncSectionId, string> | null>(null);
  const knownRemoteSectionsRef = useRef<Set<SyncSectionId>>(new Set());
  const clientRevRef = useRef<number>(1);
  const syncDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isPushingRef = useRef(false);
  const inFlightPushSectionsRef = useRef<Set<SyncSectionId>>(new Set());
  const pendingRepushRef = useRef(false);
  const pendingForceAllRef = useRef(false);
  const pendingRemoteCommitSigsRef = useRef<Map<SyncSectionId, string>>(
    new Map()
  );
  const quotaExceededRef = useRef(false);
  const activeUidRef = useRef<string | null>(null);
  const hydratedRef = useRef(false);

  if (fatalSyncError) {
    throw fatalSyncError;
  }

  // Hydrate from localStorage on mount without stopping any active timer
  useEffect(() => {
    const id = setTimeout(() => {
      const now = Date.now();
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<PersistedState>;
          setState((prev) => {
            const savedPhase = parsed.timer?.phase ?? 'idle';
            const parsedWeeks = Array.isArray(parsed.savedWeeks)
              ? parsed.savedWeeks.filter((w) => w.meetingType === 'midweek')
              : [];
            const parsedExtractions = Array.isArray(parsed.savedExtractions)
              ? parsed.savedExtractions
              : [];
            const rawMeetings = parsed.meetings ?? prev.meetings;
            const isLegacyDefaultSeed =
              parsedWeeks.length === 0 &&
              parsedExtractions.length === 0 &&
              savedPhase === 'idle' &&
              (rawMeetings.midweek?.dateLabel === 'Semana Atual' ||
                rawMeetings.midweek?.dateLabel === 'Fim de Semana Atual');

            const merged: PersistedState = {
              meetings: isLegacyDefaultSeed
                ? {
                    midweek: { dateLabel: '', parts: [] },
                    weekend: { dateLabel: '', parts: [] },
                  }
                : rawMeetings,
              settings: {
                ...DEFAULT_SETTINGS,
                ...(parsed.settings ?? {}),
                warningThresholdSeconds: 10,
              },
              timer: {
                ...prev.timer,
                ...(parsed.timer ?? {}),
                selectedMeeting: 'midweek',
                phase: savedPhase,
                lastMeetingTickAt:
                  savedPhase !== 'idle'
                    ? parsed.timer?.lastMeetingTickAt ?? now
                    : null,
                lastPartTickAt:
                  savedPhase === 'part_running'
                    ? parsed.timer?.lastPartTickAt ?? now
                    : null,
              },
              reports: Array.isArray(parsed.reports) ? parsed.reports : [],
              savedExtractions: parsedExtractions,
              savedWeeks: parsedWeeks,
              selectedWeekKey: parsed.selectedWeekKey ?? null,
              lastAutoAppliedWeekMondayISO:
                parsed.lastAutoAppliedWeekMondayISO ?? null,
              lastCheckedWeekMondayISO: parsed.lastCheckedWeekMondayISO ?? null,
              lastAutoStartedScheduleKey:
                typeof parsed.lastAutoStartedScheduleKey === 'string'
                  ? parsed.lastAutoStartedScheduleKey
                  : null,
              weekSyncNotice: parsed.weekSyncNotice ?? null,
              homeCongregation:
                typeof parsed.homeCongregation === 'string'
                  ? parsed.homeCongregation
                  : '',
              localSpeakers: Array.isArray(parsed.localSpeakers)
                ? parsed.localSpeakers.map((s) => enrichSpeakerWithS99(s))
                : [],
              talkArrangements: Array.isArray(parsed.talkArrangements)
                ? parsed.talkArrangements.map((a) => enrichArrangementWithS99(a))
                : [],
              speakerSpreadsheetRows: Array.isArray(parsed.speakerSpreadsheetRows)
                ? parsed.speakerSpreadsheetRows.map((row) => {
                    const enrichedRow = enrichArrangementWithS99(row);
                    if (
                      !enrichedRow.arrangementType &&
                      enrichedRow.linkedArrangementId &&
                      Array.isArray(parsed.talkArrangements)
                    ) {
                      const matchedArr = parsed.talkArrangements.find(
                        (a) => a.id === enrichedRow.linkedArrangementId
                      );
                      if (matchedArr) {
                        return {
                          ...enrichedRow,
                          arrangementType: matchedArr.type,
                        };
                      }
                    }
                    return enrichedRow;
                  })
                : [],
              spreadsheetYears:
                Array.isArray(parsed.spreadsheetYears) &&
                parsed.spreadsheetYears.length > 0
                  ? Array.from(
                      new Set(
                        parsed.spreadsheetYears.filter(
                          (y) => typeof y === 'number' && y >= 2020 && y <= 2100
                        )
                      )
                    ).sort((a, b) => a - b)
                  : [2026, 2027, 2028, 2029],
              arrangementYears: (() => {
                const baseYears =
                  Array.isArray(parsed.arrangementYears) &&
                  parsed.arrangementYears.length > 0
                    ? parsed.arrangementYears.filter(
                        (y) => typeof y === 'number' && y >= 2020 && y <= 2100
                      )
                    : [2026, 2027, 2028, 2029];
                const arrYearSet = new Set<number>(baseYears);
                if (Array.isArray(parsed.talkArrangements)) {
                  for (const arr of parsed.talkArrangements) {
                    const y = Number(arr?.dateISO?.slice(0, 4));
                    if (Number.isFinite(y) && y >= 2020 && y <= 2100) {
                      arrYearSet.add(y);
                    }
                  }
                }
                const sortedYears = Array.from(arrYearSet).sort((a, b) => a - b);
                return sortedYears.length > 0
                  ? sortedYears
                  : [2026, 2027, 2028, 2029];
              })(),
              externalCoordinators: Array.isArray(parsed.externalCoordinators)
                ? parsed.externalCoordinators
                : [],
              pastoreioFamilies: Array.isArray(parsed.pastoreioFamilies)
                ? parsed.pastoreioFamilies
                : [],
              pastoreioPeople: Array.isArray(parsed.pastoreioPeople)
                ? parsed.pastoreioPeople
                : [],
              pastoreioVisits: Array.isArray(parsed.pastoreioVisits)
                ? parsed.pastoreioVisits
                : [],
            };

            const caughtUp = applyTimerCatchup(merged, now);
            const synced = applyWeekSync(caughtUp, new Date(now));

            // Ao abrir o app pela primeira vez (ou se a semana selecionada não existir mais), selecionar a mais próxima da data atual
            const hasValidSelection =
              Boolean(synced.selectedWeekKey) &&
              synced.savedWeeks.some(
                (w) => getWeekBlockKey(w) === synced.selectedWeekKey
              );

            if (
              synced.savedWeeks.length > 0 &&
              synced.timer.phase === 'idle' &&
              !hasValidSelection
            ) {
              const closest = findClosestWeekBlock(synced.savedWeeks, new Date(now));
              if (closest) {
                const closestKey = getWeekBlockKey(closest);
                return {
                  ...synced,
                  selectedWeekKey: closestKey,
                  meetings: {
                    ...synced.meetings,
                    [closest.meetingType]: {
                      dateLabel: closest.dateLabel,
                      weekText: closest.weekText,
                      chairmanName: closest.chairmanName,
                      openingPrayerAssignee: closest.openingPrayerAssignee,
                      closingPrayerAssignee: closest.closingPrayerAssignee,
                      noTimedParts: closest.noTimedParts,
                      specialEventLabel: closest.specialEventLabel,
                      parts: closest.parts.map((p) => createPart(p)),
                    },
                  },
                };
              }
            }

            return synced;
          });
        } else {
          setState((prev) => applyWeekSync(prev, new Date(now)));
        }
      } catch {
        // ignore corrupted storage
      }
      try {
        const rawAv = localStorage.getItem(AV_CUSTOM_TEXTS_KEY);
        if (rawAv) {
          const parsedAv = JSON.parse(rawAv);
          if (parsedAv && typeof parsedAv === 'object') {
            setAvCustomTextsState(parsedAv as Record<string, string>);
          }
        }
      } catch {
        // ignore AV text storage error
      }
      try {
        const savedAvTime = localStorage.getItem(AV_MEETING_TIME_KEY);
        if (savedAvTime !== null) {
          setAvMeetingTimeState(savedAvTime);
        }
      } catch {
        // ignore AV time storage error
      }
      try {
        const savedAnnouncementsHtml = localStorage.getItem(
          ANNOUNCEMENTS_STORAGE_KEY
        );
        if (savedAnnouncementsHtml) {
          setAnnouncementsHtmlState(savedAnnouncementsHtml);
        }
        const savedAnnouncementsLocked =
          localStorage.getItem(ANNOUNCEMENTS_LOCKED_STORAGE_KEY) === 'true';
        setAnnouncementsLockedInternal(savedAnnouncementsLocked);
      } catch {
        // ignore announcements storage error
      }
      setS99OverridesState(loadStoredS99Overrides());
      setSongsOverridesState(loadStoredSongOverrides());
      setWakeLockSupported(
        typeof navigator !== 'undefined' && 'wakeLock' in navigator
      );
      setNowMs(now);
      hydratedRef.current = true;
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

  const setAvCustomTexts = useCallback((next: Record<string, string>) => {
    setAvCustomTextsState(next);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(AV_CUSTOM_TEXTS_KEY, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
    }
  }, []);

  const setAvMeetingTime = useCallback((nextTime: string) => {
    setAvMeetingTimeState(nextTime);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(AV_MEETING_TIME_KEY, nextTime);
      } catch {
        // ignore quota errors
      }
    }
  }, []);

  const setAnnouncementsContent = useCallback(
    (html: string, locked?: boolean) => {
      const normalized = html.slice(0, 100_000);
      setAnnouncementsHtmlState(normalized);
      if (typeof window !== 'undefined') {
        try {
          if (normalized) {
            localStorage.setItem(ANNOUNCEMENTS_STORAGE_KEY, normalized);
          } else {
            localStorage.removeItem(ANNOUNCEMENTS_STORAGE_KEY);
          }
        } catch {
          // ignore quota errors
        }
      }
      if (locked !== undefined) {
        setAnnouncementsLockedInternal(locked);
        if (typeof window !== 'undefined') {
          try {
            if (locked) {
              localStorage.setItem(ANNOUNCEMENTS_LOCKED_STORAGE_KEY, 'true');
            } else {
              localStorage.removeItem(ANNOUNCEMENTS_LOCKED_STORAGE_KEY);
            }
          } catch {
            // ignore quota errors
          }
        }
      }
    },
    []
  );

  const setAnnouncementsLockedState = useCallback((locked: boolean) => {
    setAnnouncementsLockedInternal(locked);
    if (typeof window !== 'undefined') {
      try {
        if (locked) {
          localStorage.setItem(ANNOUNCEMENTS_LOCKED_STORAGE_KEY, 'true');
        } else {
          localStorage.removeItem(ANNOUNCEMENTS_LOCKED_STORAGE_KEY);
        }
      } catch {
        // ignore quota errors
      }
    }
  }, []);

  const currentSyncSlice = useMemo<SyncStateSlice>(
    () => ({
      meetings: state.meetings,
      reports: state.reports,
      selectedWeekKey: state.selectedWeekKey,
      lastAutoAppliedWeekMondayISO: state.lastAutoAppliedWeekMondayISO,
      lastCheckedWeekMondayISO: state.lastCheckedWeekMondayISO,
      savedWeeks: state.savedWeeks,
      savedExtractions: state.savedExtractions,
      homeCongregation: state.homeCongregation,
      localSpeakers: state.localSpeakers,
      talkArrangements: state.talkArrangements,
      speakerSpreadsheetRows: state.speakerSpreadsheetRows,
      spreadsheetYears: state.spreadsheetYears,
      arrangementYears: state.arrangementYears,
      externalCoordinators: state.externalCoordinators,
      pastoreioFamilies: state.pastoreioFamilies,
      pastoreioPeople: state.pastoreioPeople,
      pastoreioVisits: state.pastoreioVisits,
      settings: state.settings,
      avCustomTexts,
      avMeetingTime,
      announcementsHtml,
      announcementsLocked,
      s99Overrides,
      songsOverrides,
    }),
    [
      state.meetings,
      state.reports,
      state.selectedWeekKey,
      state.lastAutoAppliedWeekMondayISO,
      state.lastCheckedWeekMondayISO,
      state.savedWeeks,
      state.savedExtractions,
      state.homeCongregation,
      state.localSpeakers,
      state.talkArrangements,
      state.speakerSpreadsheetRows,
      state.spreadsheetYears,
      state.arrangementYears,
      state.externalCoordinators,
      state.pastoreioFamilies,
      state.pastoreioPeople,
      state.pastoreioVisits,
      state.settings,
      avCustomTexts,
      avMeetingTime,
      announcementsHtml,
      announcementsLocked,
      s99Overrides,
      songsOverrides,
    ]
  );

  const sectionPayloads = useMemo(() => {
    const raw = buildSectionPayloads(currentSyncSlice);
    return {
      presidente: normalizeSectionPayload(
        'presidente',
        raw.presidente,
        DEFAULT_SETTINGS
      ),
      programacoes: normalizeSectionPayload(
        'programacoes',
        raw.programacoes,
        DEFAULT_SETTINGS
      ),
      oradores: normalizeSectionPayload(
        'oradores',
        raw.oradores,
        DEFAULT_SETTINGS
      ),
      pastoreio: normalizeSectionPayload(
        'pastoreio',
        raw.pastoreio,
        DEFAULT_SETTINGS
      ),
      preferencias: normalizeSectionPayload(
        'preferencias',
        raw.preferencias,
        DEFAULT_SETTINGS
      ),
    };
  }, [currentSyncSlice]);

  const sectionSignatures = useMemo(
    () => computeSectionSignatures(sectionPayloads),
    [sectionPayloads]
  );

  const sectionPayloadsRef = useRef(sectionPayloads);
  const sectionSignaturesRef = useRef(sectionSignatures);
  useEffect(() => {
    sectionPayloadsRef.current = sectionPayloads;
    sectionSignaturesRef.current = sectionSignatures;
  }, [sectionPayloads, sectionSignatures]);

  const applySectionPayloadsToLocal = useCallback(
    (incomingSections: Partial<Record<SyncSectionId, Record<string, unknown>>>) => {
      const nextRemoteSigs = {
        ...(lastRemoteSigsRef.current ?? sectionSignaturesRef.current),
      };

      for (const sec of SYNC_SECTION_IDS) {
        const p = incomingSections[sec];
        if (p) {
          const normalized = normalizeSectionPayload(sec, p, DEFAULT_SETTINGS);
          const sig = stableStringify(normalized);
          nextRemoteSigs[sec] = sig;
          if (sectionSignaturesRef.current[sec] !== sig) {
            pendingRemoteCommitSigsRef.current.set(sec, sig);
          } else {
            pendingRemoteCommitSigsRef.current.delete(sec);
          }
        }
      }
      lastRemoteSigsRef.current = nextRemoteSigs;
      lastLocalSigsRef.current = nextRemoteSigs;

      const prefPayload = incomingSections.preferencias;
      if (prefPayload) {
        if (
          prefPayload.avCustomTexts &&
          typeof prefPayload.avCustomTexts === 'object'
        ) {
          const texts = prefPayload.avCustomTexts as Record<string, string>;
          setAvCustomTextsState(texts);
          try {
            localStorage.setItem(AV_CUSTOM_TEXTS_KEY, JSON.stringify(texts));
          } catch {
            // ignore
          }
        }
        if (
          prefPayload.avMeetingTime === null ||
          typeof prefPayload.avMeetingTime === 'string'
        ) {
          const mt = prefPayload.avMeetingTime as string | null;
          setAvMeetingTimeState(mt);
          try {
            if (mt !== null) {
              localStorage.setItem(AV_MEETING_TIME_KEY, mt);
            } else {
              localStorage.removeItem(AV_MEETING_TIME_KEY);
            }
          } catch {
            // ignore
          }
        }
        if (
          prefPayload.s99Overrides &&
          typeof prefPayload.s99Overrides === 'object'
        ) {
          const s99 = prefPayload.s99Overrides as Record<string, string>;
          setS99OverridesState(s99);
          saveStoredS99Overrides(s99);
        }
        if (
          prefPayload.songsOverrides &&
          typeof prefPayload.songsOverrides === 'object'
        ) {
          const songs = prefPayload.songsOverrides as Record<string, string>;
          setSongsOverridesState(songs);
          saveStoredSongOverrides(songs);
        }
        if (typeof prefPayload.announcementsHtml === 'string') {
          const html = prefPayload.announcementsHtml.slice(0, 100_000);
          setAnnouncementsHtmlState(html);
          try {
            if (html) {
              localStorage.setItem(ANNOUNCEMENTS_STORAGE_KEY, html);
            } else {
              localStorage.removeItem(ANNOUNCEMENTS_STORAGE_KEY);
            }
          } catch {
            // ignore
          }
        }
        if (typeof prefPayload.announcementsLocked === 'boolean') {
          setAnnouncementsLockedInternal(prefPayload.announcementsLocked);
          try {
            if (prefPayload.announcementsLocked) {
              localStorage.setItem(ANNOUNCEMENTS_LOCKED_STORAGE_KEY, 'true');
            } else {
              localStorage.removeItem(ANNOUNCEMENTS_LOCKED_STORAGE_KEY);
            }
          } catch {
            // ignore
          }
        }
      }

      setState((prev) => {
        let next = prev;
        const pres = incomingSections.presidente;
        if (pres) {
          next = {
            ...next,
            meetings: (pres.meetings as MeetingData) ?? next.meetings,
            reports: Array.isArray(pres.reports)
              ? (pres.reports as CompletedMeetingReport[])
              : next.reports,
            selectedWeekKey:
              pres.selectedWeekKey !== undefined
                ? (pres.selectedWeekKey as string | null)
                : next.selectedWeekKey,
            lastAutoAppliedWeekMondayISO:
              pres.lastAutoAppliedWeekMondayISO !== undefined
                ? (pres.lastAutoAppliedWeekMondayISO as string | null)
                : next.lastAutoAppliedWeekMondayISO,
            lastCheckedWeekMondayISO:
              pres.lastCheckedWeekMondayISO !== undefined
                ? (pres.lastCheckedWeekMondayISO as string | null)
                : next.lastCheckedWeekMondayISO,
          };
        }

        const prog = incomingSections.programacoes;
        if (prog) {
          next = {
            ...next,
            savedWeeks: Array.isArray(prog.savedWeeks)
              ? (prog.savedWeeks as ExtractedMeetingBlock[])
              : next.savedWeeks,
            savedExtractions: Array.isArray(prog.savedExtractions)
              ? (prog.savedExtractions as SavedExtraction[])
              : next.savedExtractions,
          };
        }

        const orad = incomingSections.oradores;
        if (orad) {
          next = {
            ...next,
            homeCongregation:
              typeof orad.homeCongregation === 'string'
                ? orad.homeCongregation
                : next.homeCongregation,
            localSpeakers: Array.isArray(orad.localSpeakers)
              ? (orad.localSpeakers as LocalSpeaker[])
              : next.localSpeakers,
            talkArrangements: Array.isArray(orad.talkArrangements)
              ? (orad.talkArrangements as TalkArrangement[])
              : next.talkArrangements,
            speakerSpreadsheetRows: Array.isArray(orad.speakerSpreadsheetRows)
              ? (orad.speakerSpreadsheetRows as SpeakerSpreadsheetRow[])
              : next.speakerSpreadsheetRows,
            spreadsheetYears:
              Array.isArray(orad.spreadsheetYears) &&
              orad.spreadsheetYears.length > 0
                ? (orad.spreadsheetYears as number[])
                : next.spreadsheetYears,
            arrangementYears:
              Array.isArray(orad.arrangementYears) &&
              orad.arrangementYears.length > 0
                ? (orad.arrangementYears as number[])
                : next.arrangementYears,
            externalCoordinators: Array.isArray(orad.externalCoordinators)
              ? (orad.externalCoordinators as ExternalCoordinator[])
              : next.externalCoordinators,
          };
        }

        const past = incomingSections.pastoreio;
        if (past) {
          next = {
            ...next,
            pastoreioFamilies: Array.isArray(past.pastoreioFamilies)
              ? (past.pastoreioFamilies as PastoreioFamily[])
              : next.pastoreioFamilies,
            pastoreioPeople: Array.isArray(past.pastoreioPeople)
              ? (past.pastoreioPeople as PastoreioPerson[])
              : next.pastoreioPeople,
            pastoreioVisits: Array.isArray(past.pastoreioVisits)
              ? (past.pastoreioVisits as PastoreioVisit[])
              : next.pastoreioVisits,
          };
        }

        if (prefPayload && prefPayload.settings) {
          next = {
            ...next,
            settings: {
              ...DEFAULT_SETTINGS,
              ...(prefPayload.settings as Partial<TimerSettings>),
              warningThresholdSeconds: 10,
            },
          };
        }

        return next;
      });
    },
    []
  );

  const handleSyncFailure = useCallback((err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    const isQuotaError =
      msg.includes('Quota exceeded') ||
      msg.includes('RESOURCE_EXHAUSTED') ||
      msg.includes('resource-exhausted') ||
      msg.includes('429');
    if (isQuotaError) {
      quotaExceededRef.current = true;
      setSyncStatus('error');
      setSyncError(
        'Limite diário gratuito de gravações do Firebase atingido hoje (renova à meia-noite no horário do Pacífico). Seus dados locais estão salvos.'
      );
      return;
    }
    if (
      msg.includes('Missing or insufficient permissions') ||
      msg.includes('PERMISSION_DENIED')
    ) {
      setSyncStatus('error');
      setSyncError('Permissão negada na nuvem. Verifique sua conta Google.');
      setFatalSyncError(err instanceof Error ? err : new Error(msg));
      return;
    }
    if (msg.includes('Tempo esgotado')) {
      setSyncStatus('error');
      setSyncError(
        'A conexão demorou para responder. Toque em Sincronizar para tentar novamente.'
      );
      return;
    }
    if (msg.includes('offline') || msg.includes('unavailable')) {
      setSyncStatus('error');
      setSyncError(
        'Sem conexão com a nuvem. Verifique a internet e tente novamente.'
      );
      return;
    }
    setSyncStatus('error');
    setSyncError(
      'Não foi possível concluir a sincronização. Toque em Sincronizar.'
    );
  }, []);

  const pushChangedSections = useCallback(
    async (
      forceAll = false,
      explicitSections?: SyncSectionId[]
    ): Promise<boolean> => {
      const uid = activeUidRef.current;
      if (!uid || !profileReady) return false;

      if (isPushingRef.current) {
        pendingRepushRef.current = true;
        if (forceAll) pendingForceAllRef.current = true;
        return true;
      }

      isPushingRef.current = true;
      let runForceAll = forceAll;
      let runExplicit = explicitSections;

      try {
        while (activeUidRef.current === uid) {
          pendingRepushRef.current = false;
          pendingForceAllRef.current = false;

          const currentPayloads = sectionPayloadsRef.current;
          const currentSigs = sectionSignaturesRef.current;
          const remoteSigs = lastRemoteSigsRef.current;

          const changedSections = SYNC_SECTION_IDS.filter((sec) => {
            if (pendingRemoteCommitSigsRef.current.has(sec)) return false;
            if (runExplicit?.includes(sec)) return true;
            return (
              runForceAll || !remoteSigs || remoteSigs[sec] !== currentSigs[sec]
            );
          });
          runExplicit = undefined;

          if (changedSections.length === 0) {
            setSyncStatus('synced');
            return true;
          }

          setSyncStatus('syncing');
          setSyncError(null);

          for (const sec of changedSections) {
            const payloadBytes = getSerializedByteLength(currentPayloads[sec]);
            if (payloadBytes > 950_000) {
              setSyncStatus('error');
              setSyncError(
                `Os dados de "${sec}" excedem o limite de 1 MB da nuvem.`
              );
              return false;
            }
          }

          clientRevRef.current += 1;
          const nextRev = clientRevRef.current;

          const updatedRemoteEntries: [SyncSectionId, string][] =
            changedSections.map((sec) => [sec, currentSigs[sec]]);

          changedSections.forEach((sec) =>
            inFlightPushSectionsRef.current.add(sec)
          );
          try {
            await Promise.all(
              changedSections.map((sec) =>
                writeRemoteSyncSection(
                  uid,
                  sec,
                  currentPayloads[sec],
                  nextRev,
                  knownRemoteSectionsRef.current.has(sec)
                ).then(() => {
                  knownRemoteSectionsRef.current.add(sec);
                })
              )
            );
          } finally {
            changedSections.forEach((sec) =>
              inFlightPushSectionsRef.current.delete(sec)
            );
          }

          if (activeUidRef.current !== uid) return false;

          lastRemoteSigsRef.current = {
            ...(lastRemoteSigsRef.current ?? currentSigs),
            ...Object.fromEntries(updatedRemoteEntries),
          } as Record<SyncSectionId, string>;

          setLastSyncedAt(Date.now());

          if (!pendingRepushRef.current) {
            quotaExceededRef.current = false;
            setSyncStatus('synced');
            return true;
          }
          runForceAll = pendingForceAllRef.current;
        }
        return false;
      } catch (err) {
        handleSyncFailure(err);
        return false;
      } finally {
        isPushingRef.current = false;
      }
    },
    [profileReady, handleSyncFailure]
  );

  // Firebase Auth listener + initial bidirectional reconciliation
  useEffect(() => {
    if (!hydrated) return;

    let cancelled = false;
    const unsubscribeAuth = onAuthStateChanged(
      auth,
      async (firebaseUser: User | null) => {
        if (cancelled) return;

        if (!firebaseUser) {
          activeUidRef.current = null;
          profileReadyRefReset();
          setCloudUser(null);
          setProfileReady(false);
          setSyncStatus('idle');
          setSyncError(null);
          setAuthReady(true);
          return;
        }

        const userInfo: CloudUserInfo = {
          uid: firebaseUser.uid,
          email: firebaseUser.email || '',
          displayName:
            firebaseUser.displayName ||
            (firebaseUser.email ? firebaseUser.email.split('@')[0] : 'Conta Google'),
          photoURL: firebaseUser.photoURL || '',
        };

        activeUidRef.current = firebaseUser.uid;
        setCloudUser(userInfo);
        setAuthReady(true);
        setSyncStatus('syncing');
        setSyncError(null);

        try {
          await ensureUserProfileDoc(firebaseUser);
          if (cancelled || activeUidRef.current !== firebaseUser.uid) return;

          const remoteMap = await fetchRemoteSyncSections(firebaseUser.uid);
          if (cancelled || activeUidRef.current !== firebaseUser.uid) return;

          knownRemoteSectionsRef.current = new Set(remoteMap.keys());

          let maxRemoteRev = 1;
          remoteMap.forEach((rec) => {
            if (rec.clientRev > maxRemoteRev) maxRemoteRev = rec.clientRev;
          });
          clientRevRef.current = maxRemoteRev;

          let lastSyncedUid: string | null = null;
          try {
            lastSyncedUid = localStorage.getItem(LAST_SYNCED_UID_KEY);
          } catch {
            // ignore
          }
          const isSameUid = lastSyncedUid === firebaseUser.uid;

          const localPayloads = sectionPayloadsRef.current;
          const sectionsToApplyLocally: Partial<
            Record<SyncSectionId, Record<string, unknown>>
          > = {};
          const sectionsToPushRemotely: SyncSectionId[] = [];
          const nextRemoteSigs = { ...sectionSignaturesRef.current };

          for (const sec of SYNC_SECTION_IDS) {
            const remoteRec = remoteMap.get(sec);
            const localPayload = localPayloads[sec];
            const localSig = sectionSignaturesRef.current[sec];
            const localHasData = hasMeaningfulLocalData(
              sec,
              localPayload,
              DEFAULT_SETTINGS
            );

            if (remoteRec) {
              const normalizedRemote = normalizeSectionPayload(
                sec,
                remoteRec.payload,
                DEFAULT_SETTINGS
              );
              const remoteSig = stableStringify(normalizedRemote);
              nextRemoteSigs[sec] = remoteSig;

              if (isSameUid || !localHasData) {
                if (remoteSig !== localSig) {
                  sectionsToApplyLocally[sec] = normalizedRemote;
                }
              } else {
                const merged = normalizeSectionPayload(
                  sec,
                  mergeSectionPayloads(sec, localPayload, normalizedRemote, false),
                  DEFAULT_SETTINGS
                );
                const mergedSig = stableStringify(merged);
                if (mergedSig !== localSig) {
                  sectionsToApplyLocally[sec] = merged;
                }
                if (mergedSig !== remoteSig) {
                  sectionsToPushRemotely.push(sec);
                }
              }
            } else if (localHasData) {
              sectionsToPushRemotely.push(sec);
            } else {
              nextRemoteSigs[sec] = localSig;
            }
          }

          if (Object.keys(sectionsToApplyLocally).length > 0) {
            lastRemoteSigsRef.current = nextRemoteSigs;
            applySectionPayloadsToLocal(sectionsToApplyLocally);
          } else {
            lastRemoteSigsRef.current = nextRemoteSigs;
            lastLocalSigsRef.current = sectionSignaturesRef.current;
          }

          if (sectionsToPushRemotely.length > 0) {
            const oversized = sectionsToPushRemotely.find(
              (sec) =>
                getSerializedByteLength(
                  sectionsToApplyLocally[sec] ?? localPayloads[sec]
                ) > 950_000
            );
            if (oversized) {
              setSyncStatus('error');
              setSyncError(
                `Os dados de "${oversized}" excedem o limite de 1 MB da nuvem.`
              );
            } else {
              clientRevRef.current += 1;
              const pushRev = clientRevRef.current;
              await Promise.all(
                sectionsToPushRemotely.map((sec) => {
                  const payloadToPush = normalizeSectionPayload(
                    sec,
                    sectionsToApplyLocally[sec] ?? localPayloads[sec],
                    DEFAULT_SETTINGS
                  );
                  return writeRemoteSyncSection(
                    firebaseUser.uid,
                    sec,
                    payloadToPush,
                    pushRev,
                    knownRemoteSectionsRef.current.has(sec)
                  ).then(() => {
                    knownRemoteSectionsRef.current.add(sec);
                    if (lastRemoteSigsRef.current) {
                      lastRemoteSigsRef.current[sec] =
                        stableStringify(payloadToPush);
                    }
                  });
                })
              );
            }
          }

          try {
            localStorage.setItem(LAST_SYNCED_UID_KEY, firebaseUser.uid);
          } catch {
            // ignore
          }

          if (!cancelled && activeUidRef.current === firebaseUser.uid) {
            setProfileReady(true);
            setSyncStatus('synced');
            setLastSyncedAt(Date.now());
          }
        } catch (err) {
          if (!cancelled) {
            handleSyncFailure(err);
          }
        }
      }
    );

    function profileReadyRefReset() {
      if (syncDebounceRef.current) {
        clearTimeout(syncDebounceRef.current);
        syncDebounceRef.current = null;
      }
      isPushingRef.current = false;
      inFlightPushSectionsRef.current.clear();
      pendingRepushRef.current = false;
      pendingForceAllRef.current = false;
      pendingRemoteCommitSigsRef.current.clear();
      quotaExceededRef.current = false;
      knownRemoteSectionsRef.current = new Set();
      lastRemoteSigsRef.current = null;
    }

    return () => {
      cancelled = true;
      unsubscribeAuth();
    };
  }, [hydrated, applySectionPayloadsToLocal, handleSyncFailure]);

  // Real-time cross-device onSnapshot listener (only when authReady && cloudUser && profileReady)
  useEffect(() => {
    const uid = cloudUser?.uid;
    if (!authReady || !uid || !profileReady) return;

    const colPath = `users/${uid}/syncSections`;
    const liveQuery = query(
      collection(db, 'users', uid, 'syncSections'),
      where('ownerId', '==', uid),
      limit(10)
    );

    const unsubscribe = onSnapshot(
      liveQuery,
      (snapshot) => {
        if (snapshot.metadata.hasPendingWrites) return;

        const updatesToApply: Partial<
          Record<SyncSectionId, Record<string, unknown>>
        > = {};
        let foundRemoteUpdate = false;

        snapshot.forEach((docSnap) => {
          const sec = docSnap.id as SyncSectionId;
          if (!SYNC_SECTION_IDS.includes(sec)) return;
          knownRemoteSectionsRef.current.add(sec);

          const data = docSnap.data();
          if (!data || typeof data.payload !== 'object' || data.payload === null) {
            return;
          }
          const remoteRev =
            typeof data.clientRev === 'number' ? data.clientRev : 0;
          if (remoteRev > clientRevRef.current) {
            clientRevRef.current = remoteRev;
          }

          const normalizedRemote = normalizeSectionPayload(
            sec,
            data.payload as Record<string, unknown>,
            DEFAULT_SETTINGS
          );
          const remoteSig = stableStringify(normalizedRemote);
          const knownRemoteSig = lastRemoteSigsRef.current?.[sec];
          const currentLocalSig = sectionSignaturesRef.current[sec];

          // Ignore unchanged remote snapshots or echoes of our own writes
          if (remoteSig === knownRemoteSig) {
            return;
          }
          if (remoteSig === currentLocalSig) {
            if (lastRemoteSigsRef.current) {
              lastRemoteSigsRef.current[sec] = remoteSig;
            }
            return;
          }
          // Do not clobber an active in-flight local upload for this specific section
          if (inFlightPushSectionsRef.current.has(sec)) {
            return;
          }

          updatesToApply[sec] = normalizedRemote;
          foundRemoteUpdate = true;
        });

        if (foundRemoteUpdate) {
          applySectionPayloadsToLocal(updatesToApply);
          if (!isPushingRef.current && !syncDebounceRef.current) {
            setSyncStatus('synced');
          }
          setLastSyncedAt(Date.now());
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, colPath);
        } catch (wrappedErr) {
          handleSyncFailure(wrappedErr);
        }
      }
    );

    return unsubscribe;
  }, [
    authReady,
    cloudUser?.uid,
    profileReady,
    applySectionPayloadsToLocal,
    handleSyncFailure,
  ]);

  // Detect meaningful local edits across ALL pages -> fast debounced Firestore sync
  useEffect(() => {
    if (!hydrated) return;

    if (!initializedLocalSigsRef.current) {
      initializedLocalSigsRef.current = true;
      lastLocalSigsRef.current = sectionSignatures;
      return;
    }

    const pendingRemoteMap = pendingRemoteCommitSigsRef.current;
    const isCloudReady = Boolean(cloudUser?.uid && profileReady);
    const prevSigs = lastLocalSigsRef.current;
    const remoteSigs = lastRemoteSigsRef.current;

    const changedSections: SyncSectionId[] = [];
    const dirtyRemoteSections: SyncSectionId[] = [];

    for (const sec of SYNC_SECTION_IDS) {
      const currentSig = sectionSignatures[sec];
      const pendingRemoteSig = pendingRemoteMap.get(sec);

      if (pendingRemoteSig !== undefined) {
        if (currentSig === pendingRemoteSig) {
          pendingRemoteMap.delete(sec);
          if (lastLocalSigsRef.current) {
            lastLocalSigsRef.current[sec] = currentSig;
          }
          continue;
        }
        // Still waiting for React to commit the applied remote state for this section
        if (prevSigs && prevSigs[sec] === currentSig) {
          continue;
        }
        // Otherwise the user actively modified this section after remote apply
        pendingRemoteMap.delete(sec);
      }

      if (!prevSigs || prevSigs[sec] !== currentSig) {
        changedSections.push(sec);
      }
      if (isCloudReady && (!remoteSigs || remoteSigs[sec] !== currentSig)) {
        dirtyRemoteSections.push(sec);
      }
    }

    const anyLocalChanged = changedSections.length > 0;
    const anyDiffFromRemote = dirtyRemoteSections.length > 0;

    if (!anyLocalChanged && !anyDiffFromRemote) {
      if (isCloudReady && !isPushingRef.current && !syncDebounceRef.current) {
        const settleId = setTimeout(() => {
          setSyncStatus((prev) => (prev === 'syncing' ? 'synced' : prev));
        }, 0);
        return () => {
          clearTimeout(settleId);
        };
      }
      return;
    }

    lastLocalSigsRef.current = sectionSignatures;

    if (!isCloudReady) {
      if (anyLocalChanged) {
        const notifyId = setTimeout(() => {
          setLastSavedAt(Date.now());
        }, 0);
        return () => {
          clearTimeout(notifyId);
        };
      }
      return;
    }

    // Already matches cloud -> never show spinner or upload
    if (!anyDiffFromRemote) {
      if (!isPushingRef.current) {
        const settleId = setTimeout(() => {
          setSyncStatus((prev) => (prev === 'syncing' ? 'synced' : prev));
        }, 0);
        return () => {
          clearTimeout(settleId);
        };
      }
      return;
    }

    // While a meeting part stopwatch is actively ticking, avoid spamming Firestore
    // every 1 second with live actualSeconds ticks; it will sync on pause/next/end/tab-switch.
    if (
      state.timer.phase === 'part_running' &&
      dirtyRemoteSections.length === 1 &&
      dirtyRemoteSections[0] === 'presidente' &&
      remoteSigs?.presidente
    ) {
      const stripActual = (rawSig: string) =>
        rawSig.replace(/"actualSeconds":\d+/g, '"actualSeconds":0');
      if (
        stripActual(sectionSignatures.presidente) ===
        stripActual(remoteSigs.presidente)
      ) {
        return;
      }
    }

    // Do not spam Firestore while daily write quota is exhausted; user can retry manually
    if (quotaExceededRef.current) {
      const notifyId = setTimeout(() => {
        if (anyLocalChanged) {
          setLastSavedAt(Date.now());
        }
      }, 0);
      return () => {
        clearTimeout(notifyId);
      };
    }

    const notifyId = setTimeout(() => {
      if (anyLocalChanged) {
        setLastSavedAt(Date.now());
      }
      setSyncStatus('syncing');
    }, 0);

    if (syncDebounceRef.current) {
      clearTimeout(syncDebounceRef.current);
    }
    syncDebounceRef.current = setTimeout(() => {
      syncDebounceRef.current = null;
      void pushChangedSections(false);
    }, 1200);

    return () => {
      clearTimeout(notifyId);
    };
  }, [
    hydrated,
    sectionSignatures,
    cloudUser?.uid,
    profileReady,
    pushChangedSections,
    state.timer.phase,
  ]);

  const connectGoogleAccount = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? '';
      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request'
      ) {
        setAuthError(null);
      } else {
        console.error('Google sign-in failed:', code || err);
        if (code === 'auth/popup-blocked') {
          setAuthError(
            'O navegador bloqueou a janela de login. Permita pop-ups e tente novamente.'
          );
        } else if (code === 'auth/unauthorized-domain') {
          const host =
            typeof window !== 'undefined' ? window.location.hostname : '';
          setAuthError(
            host
              ? `Este domínio (${host}) ainda não está autorizado no login Google do Firebase.`
              : 'Este domínio ainda não está autorizado no login Google do Firebase.'
          );
        } else if (code === 'auth/operation-not-allowed') {
          setAuthError(
            'O login com Google não está ativado neste projeto Firebase.'
          );
        } else if (code === 'auth/network-request-failed') {
          setAuthError(
            'Sem conexão para abrir o login Google. Verifique sua internet e tente novamente.'
          );
        } else if (code === 'auth/web-storage-unsupported') {
          setAuthError(
            'O navegador bloqueou o armazenamento necessário para o login. Permita cookies e tente novamente.'
          );
        } else {
          setAuthError(
            code
              ? `Não foi possível conectar a conta Google (${code}). Tente novamente.`
              : 'Não foi possível conectar a conta Google. Tente novamente.'
          );
        }
      }
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const disconnectGoogleAccount = useCallback(async () => {
    if (syncDebounceRef.current) {
      clearTimeout(syncDebounceRef.current);
      syncDebounceRef.current = null;
    }
    setAuthLoading(true);
    setAuthError(null);
    try {
      await logOutFromGoogle();
      try {
        localStorage.removeItem(LAST_SYNCED_UID_KEY);
      } catch {
        // ignore
      }
    } catch {
      setAuthError('Erro ao sair da conta Google.');
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const lastNavSyncKeyRef = useRef<string | null>(null);
  const navSyncKey = `${activeSidebarTab}|${chairmanSubTab}|${speakersSubTab}|${settingsSubSection}|${pastoreioSubTab}`;

  const performBidirectionalSync = useCallback(
    async (showSpinner: boolean) => {
      const uid = cloudUser?.uid;
      if (!uid || !profileReady) return;
      if (syncDebounceRef.current) {
        clearTimeout(syncDebounceRef.current);
        syncDebounceRef.current = null;
      }
      if (isPushingRef.current) {
        pendingRepushRef.current = true;
        return;
      }

      if (showSpinner) {
        quotaExceededRef.current = false;
      }

      const preRemoteSigs = lastRemoteSigsRef.current;
      const localDirtySections = SYNC_SECTION_IDS.filter(
        (sec) =>
          !pendingRemoteCommitSigsRef.current.has(sec) &&
          (!preRemoteSigs || sectionSignaturesRef.current[sec] !== preRemoteSigs[sec])
      );
      const hasLocalDiffs = localDirtySections.length > 0;

      if (showSpinner || (hasLocalDiffs && !quotaExceededRef.current)) {
        setSyncStatus('syncing');
        setSyncError(null);
      }

      try {
        // 1. Push any unsynced local edits FIRST so they immediately reach the cloud and never get overwritten
        if (hasLocalDiffs && (showSpinner || !quotaExceededRef.current)) {
          const pushedOk = await pushChangedSections(false);
          if (!pushedOk || activeUidRef.current !== uid) return;
        }

        // 2. Pull the latest state from Firestore and apply any changes made on another device
        const remoteMap = await fetchRemoteSyncSections(uid);
        if (activeUidRef.current !== uid) return;

        const updatesToApply: Partial<
          Record<SyncSectionId, Record<string, unknown>>
        > = {};
        const missingRemoteToPush: SyncSectionId[] = [];
        const nextRemoteSigs = {
          ...(lastRemoteSigsRef.current ?? sectionSignaturesRef.current),
        };

        for (const sec of SYNC_SECTION_IDS) {
          const remoteRec = remoteMap.get(sec);
          const currentLocalSig = sectionSignaturesRef.current[sec];

          if (!remoteRec) {
            if (
              hasMeaningfulLocalData(
                sec,
                sectionPayloadsRef.current[sec],
                DEFAULT_SETTINGS
              )
            ) {
              missingRemoteToPush.push(sec);
            } else {
              nextRemoteSigs[sec] = currentLocalSig;
            }
            continue;
          }

          knownRemoteSectionsRef.current.add(sec);
          if (remoteRec.clientRev > clientRevRef.current) {
            clientRevRef.current = remoteRec.clientRev;
          }
          const normalizedRemote = normalizeSectionPayload(
            sec,
            remoteRec.payload,
            DEFAULT_SETTINGS
          );
          const remoteSig = stableStringify(normalizedRemote);

          const knownSig = lastRemoteSigsRef.current?.[sec];
          nextRemoteSigs[sec] = remoteSig;

          const hasNewerLocalEdit =
            knownSig !== undefined && currentLocalSig !== knownSig;
          if (hasNewerLocalEdit && !pendingRemoteCommitSigsRef.current.has(sec)) {
            missingRemoteToPush.push(sec);
          } else if (remoteSig !== currentLocalSig) {
            updatesToApply[sec] = normalizedRemote;
          }
        }

        const hasRemoteUpdates = Object.keys(updatesToApply).length > 0;
        if (hasRemoteUpdates) {
          lastRemoteSigsRef.current = nextRemoteSigs;
          applySectionPayloadsToLocal(updatesToApply);
        } else if (lastRemoteSigsRef.current) {
          lastRemoteSigsRef.current = nextRemoteSigs;
        }

        if (missingRemoteToPush.length > 0) {
          const pushedOk = await pushChangedSections(false, missingRemoteToPush);
          if (!pushedOk || activeUidRef.current !== uid) return;
        }

        if (showSpinner || hasRemoteUpdates || hasLocalDiffs || missingRemoteToPush.length > 0) {
          setSyncStatus('synced');
          setLastSyncedAt(Date.now());
        } else {
          setSyncStatus((prev) =>
            prev === 'syncing' || prev === 'error' ? 'synced' : prev
          );
        }
      } catch (err) {
        handleSyncFailure(err);
      }
    },
    [
      cloudUser?.uid,
      profileReady,
      applySectionPayloadsToLocal,
      handleSyncFailure,
      pushChangedSections,
    ]
  );

  const syncNow = useCallback(async () => {
    await performBidirectionalSync(true);
  }, [performBidirectionalSync]);

  // Automatically sync silently whenever user switches pages or sub-tabs
  useEffect(() => {
    if (!hydrated || !cloudUser?.uid || !profileReady) {
      lastNavSyncKeyRef.current = null;
      return;
    }
    if (lastNavSyncKeyRef.current === null) {
      lastNavSyncKeyRef.current = navSyncKey;
      return;
    }
    if (lastNavSyncKeyRef.current === navSyncKey) {
      return;
    }
    lastNavSyncKeyRef.current = navSyncKey;
    const navSyncTimer = setTimeout(() => {
      void performBidirectionalSync(false);
    }, 0);
    return () => {
      clearTimeout(navSyncTimer);
    };
  }, [
    hydrated,
    cloudUser?.uid,
    profileReady,
    navSyncKey,
    performBidirectionalSync,
  ]);

  // Continuous total meeting stopwatch + active part stopwatch tick (never stops unless Pausar, Próximo, or Fim)
  useEffect(() => {
    const syncTick = () => {
      const now = Date.now();
      setNowMs(now);

      setState((prev) => {
        const currentWeek = getWeekBoundsMondayToSunday(new Date(now));
        let baseState = prev;
        if (baseState.lastCheckedWeekMondayISO !== currentWeek.mondayISO) {
          baseState = applyWeekSync(baseState, new Date(now));
        }
        let nextState = applyTimerCatchup(baseState, now);

        const midweekDataForAutoStart = nextState.meetings.midweek;
        const resolvedChairmanForAutoStart = formatCleanMeetingHeader(
          midweekDataForAutoStart.dateLabel,
          midweekDataForAutoStart.chairmanName,
          midweekDataForAutoStart.weekText
        ).chairmanName;
        const isUserChairmanForAutoStart = isMatchingChairmanName(
          nextState.settings.chairmanUserName,
          resolvedChairmanForAutoStart
        );

        if (
          hydratedRef.current &&
          nextState.settings.autoStartWhenUserIsChairman !== false &&
          isUserChairmanForAutoStart &&
          (nextState.timer.selectedMeeting ?? 'midweek') === 'midweek' &&
          nextState.timer.phase === 'idle'
        ) {
          const midweekData = midweekDataForAutoStart;
          const filtered = nextState.settings.autoTimeChairmanParts
            ? midweekData.parts
            : midweekData.parts.filter((p) => !p.isChairmanPart);
          const firstTimed = filtered.findIndex((p) => !p.isInfoOnly);
          const firstNonOpeningTimed = filtered.findIndex(
            (p) => !p.isInfoOnly && p.section !== 'abertura'
          );
          const initialPartIdx =
            firstNonOpeningTimed >= 0
              ? firstNonOpeningTimed
              : firstTimed >= 0
                ? firstTimed
                : 0;
          const hasTimed = !midweekData.noTimedParts && firstTimed >= 0;

          if (hasTimed) {
            const scheduleStatus = getMidweekScheduleStatus(
              now,
              nextState.settings.midweekDay,
              nextState.settings.midweekStartTime
            );
            if (
              scheduleStatus?.isWithinAutoStartWindow &&
              nextState.lastAutoStartedScheduleKey !==
                scheduleStatus.scheduleKey
            ) {
              nextState = {
                ...nextState,
                lastAutoStartedScheduleKey: scheduleStatus.scheduleKey,
                timer: {
                  ...nextState.timer,
                  selectedMeeting: 'midweek',
                  activePartIndex: initialPartIdx,
                  phase: 'meeting_started',
                  meetingElapsedSeconds: 0,
                  lastMeetingTickAt: now,
                  lastPartTickAt: null,
                  meetingStartedAt: now,
                },
              };
            }
          }
        }

        return nextState;
      });
    };

    const interval = setInterval(syncTick, 250);
    const onResume = () => {
      syncTick();
    };
    window.addEventListener('focus', onResume);
    window.addEventListener('pageshow', onResume);
    document.addEventListener('visibilitychange', onResume);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onResume);
      window.removeEventListener('pageshow', onResume);
      document.removeEventListener('visibilitychange', onResume);
    };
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

  const resolvedActiveIndex = useMemo(() => {
    if (visibleParts.length === 0) return 0;
    const clamped = Math.min(
      state.timer.activePartIndex,
      Math.max(0, visibleParts.length - 1)
    );
    if (!visibleParts[clamped]?.isInfoOnly) return clamped;
    const firstTimed = visibleParts.findIndex((p) => !p.isInfoOnly);
    return firstTimed >= 0 ? firstTimed : clamped;
  }, [visibleParts, state.timer.activePartIndex]);

  const currentPart =
    visibleParts[resolvedActiveIndex] &&
    !visibleParts[resolvedActiveIndex].isInfoOnly
      ? visibleParts[resolvedActiveIndex]
      : null;

  // Determine which part will start when clicking "Começar parte: ..." in meeting_started phase
  const targetStartPartIndex = useMemo(() => {
    if (visibleParts.length === 0) return 0;
    if (state.timer.phase === 'meeting_started') {
      const currentTarget = visibleParts[resolvedActiveIndex];
      if (
        !currentTarget ||
        currentTarget.isInfoOnly ||
        (resolvedActiveIndex === 0 && currentTarget.section === 'abertura')
      ) {
        const firstNonOpeningTimed = visibleParts.findIndex(
          (p) => !p.isInfoOnly && p.section !== 'abertura'
        );
        if (firstNonOpeningTimed >= 0) return firstNonOpeningTimed;
      }
    }
    if (visibleParts[resolvedActiveIndex]?.isInfoOnly) {
      const firstTimed = visibleParts.findIndex((p) => !p.isInfoOnly);
      if (firstTimed >= 0) return firstTimed;
    }
    return resolvedActiveIndex;
  }, [visibleParts, state.timer.phase, resolvedActiveIndex]);

  const nextPartToStartLabel =
    visibleParts[targetStartPartIndex]?.title ?? 'Parte';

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
        phase: prev.timer.phase,
        meetingElapsedSeconds: prev.timer.meetingElapsedSeconds,
        lastMeetingTickAt: prev.timer.lastMeetingTickAt,
        lastPartTickAt: prev.timer.lastPartTickAt,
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
      const mType = prev.timer.selectedMeeting;
      if (!mType) return prev;
      const allParts = prev.meetings[mType].parts;
      const filtered = prev.settings.autoTimeChairmanParts
        ? allParts
        : allParts.filter((p) => !p.isChairmanPart);
      const firstTimed = filtered.findIndex((p) => !p.isInfoOnly);
      const firstNonOpeningTimed = filtered.findIndex(
        (p) => !p.isInfoOnly && p.section !== 'abertura'
      );
      const initialPartIdx =
        firstNonOpeningTimed >= 0
          ? firstNonOpeningTimed
          : firstTimed >= 0
            ? firstTimed
            : 0;
      const scheduleStatus =
        mType === 'midweek'
          ? getMidweekScheduleStatus(
              now,
              prev.settings.midweekDay,
              prev.settings.midweekStartTime
            )
          : null;
      const shouldMarkScheduleHandled = Boolean(
        scheduleStatus &&
          scheduleStatus.diffMs <= 120_000 &&
          scheduleStatus.diffMs >= -15_000
      );
      return {
        ...prev,
        lastAutoStartedScheduleKey: shouldMarkScheduleHandled
          ? scheduleStatus!.scheduleKey
          : prev.lastAutoStartedScheduleKey,
        timer: {
          ...prev.timer,
          activePartIndex: initialPartIdx,
          phase: 'meeting_started',
          meetingElapsedSeconds: 0,
          lastMeetingTickAt: now,
          lastPartTickAt: null,
          meetingStartedAt: now,
        },
      };
    });
  }, []);

  // 2. Botão Play ("Começar parte") -> inicia cronômetro da parte selecionada (ou primeira parte cronometrada)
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

      const firstTimedIdx = filtered.findIndex((p) => !p.isInfoOnly);
      if (firstTimedIdx < 0) return prev;

      const firstNonOpeningTimedIdx = filtered.findIndex(
        (p) => !p.isInfoOnly && p.section !== 'abertura'
      );

      const currentAtIdx = filtered[prev.timer.activePartIndex];
      const hasValidSelectedTimed =
        Boolean(currentAtIdx) &&
        !currentAtIdx.isInfoOnly &&
        !(
          prev.timer.activePartIndex === 0 &&
          currentAtIdx.section === 'abertura' &&
          firstNonOpeningTimedIdx >= 0
        );

      const startIdx = hasValidSelectedTimed
        ? prev.timer.activePartIndex
        : firstNonOpeningTimedIdx >= 0
          ? firstNonOpeningTimedIdx
          : firstTimedIdx;

      // Mark abertura completed if skipped into first non-abertura part
      const openingPart = filtered[0];
      const updatedAll =
        openingPart?.section === 'abertura' &&
        !openingPart.isInfoOnly &&
        startIdx !== 0
          ? allParts.map((p) =>
              p.id === openingPart.id ? { ...p, completed: true } : p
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

      const clampedIdx = Math.min(
        prev.timer.activePartIndex,
        Math.max(0, filtered.length - 1)
      );
      const idx =
        filtered[clampedIdx] && !filtered[clampedIdx].isInfoOnly
          ? clampedIdx
          : filtered.findIndex((p) => !p.isInfoOnly);
      if (idx < 0) return prev;
      const active = filtered[idx];
      if (!active) return prev;

      const updatedAll = allParts.map((p) =>
        p.id === active.id ? { ...p, completed: true } : p
      );

      const nextTimedOffset = filtered
        .slice(idx + 1)
        .findIndex((p) => !p.isInfoOnly);
      const hasNext = nextTimedOffset >= 0;
      const nextIndex = hasNext ? idx + 1 + nextTimedOffset : idx;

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

      const finalizedParts = filtered
        .filter((p) => !p.isInfoOnly)
        .map((p) => ({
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
        meetingDay:
          mType === 'midweek'
            ? prev.settings.midweekDay
            : prev.settings.weekendDay,
        meetingStartTime:
          mType === 'midweek'
            ? prev.settings.midweekStartTime
            : prev.settings.weekendStartTime,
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

      const now = Date.now();
      const scheduleStatus =
        mType === 'midweek'
          ? getMidweekScheduleStatus(
              now,
              prev.settings.midweekDay,
              prev.settings.midweekStartTime
            )
          : null;

      return {
        ...prev,
        lastAutoStartedScheduleKey: scheduleStatus?.isWithinAutoStartWindow
          ? scheduleStatus.scheduleKey
          : prev.lastAutoStartedScheduleKey,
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
      if (targetIdx < 0 || filtered[targetIdx]?.isInfoOnly) return prev;

      const isCurrentlyActive = prev.timer.activePartIndex === targetIdx;
      // Bloqueia iniciar partes fora da sequência (sempre de cima para baixo)
      if (!isCurrentlyActive) return prev;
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
    // Mantém a sequência estrita de cima para baixo; impede pular para partes fora de ordem
    void partId;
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
      const created = createPart({
        ...part,
        id: `part-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      });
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
            weekText: block.weekText,
            chairmanName: block.chairmanName,
            openingPrayerAssignee: block.openingPrayerAssignee,
            closingPrayerAssignee: block.closingPrayerAssignee,
            noTimedParts: block.noTimedParts,
            specialEventLabel: block.specialEventLabel,
            parts: block.parts.map((p) => createPart(p)),
          };
        }
        return {
          ...prev,
          meetings: nextMeetings,
          selectedWeekKey: blocks[0]
            ? getWeekBlockKey(blocks[0])
            : prev.selectedWeekKey,
          timer:
            prev.timer.phase === 'idle'
              ? {
                  ...prev.timer,
                  selectedMeeting:
                    prev.timer.selectedMeeting ?? blocks[0].meetingType,
                  activePartIndex: 0,
                  phase: 'idle',
                  meetingElapsedSeconds: 0,
                  lastMeetingTickAt: null,
                  lastPartTickAt: null,
                  meetingStartedAt: null,
                }
              : prev.timer,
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
      selectedWeekKey: null,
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
    const targetType: MeetingType = type === 'midweek' ? 'midweek' : 'midweek';
    setState((prev) => ({
      ...prev,
      selectedWeekKey: null,
      meetings: {
        ...prev.meetings,
        [targetType]: {
          dateLabel: 'Semana Atual',
          parts: createDefaultMidweekParts(),
        },
      },
      timer:
        prev.timer.selectedMeeting === targetType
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
      lastAutoStartedScheduleKey:
        patch.midweekDay !== undefined || patch.midweekStartTime !== undefined
          ? null
          : prev.lastAutoStartedScheduleKey,
      settings: { ...prev.settings, ...patch },
    }));
  }, []);

  const setPresidentFloatingTimerEnabled = useCallback((enabled: boolean) => {
    expiredChimedPartRef.current = null;
    setState((prev) => {
      if (enabled) {
        return {
          ...prev,
          settings: {
            ...prev.settings,
            autoTimeChairmanParts: true,
          },
        };
      }

      const mType = prev.timer.selectedMeeting;
      const nextMeetings = mType
        ? {
            ...prev.meetings,
            [mType]: {
              ...prev.meetings[mType],
              parts: prev.meetings[mType].parts.map((p) => ({
                ...p,
                durationSeconds: p.originalDurationSeconds,
                actualSeconds: 0,
                completed: false,
              })),
            },
          }
        : prev.meetings;

      return {
        ...prev,
        meetings: nextMeetings,
        settings: {
          ...prev.settings,
          autoTimeChairmanParts: false,
        },
        timer: {
          ...prev.timer,
          activePartIndex: 0,
          phase: 'idle',
          meetingElapsedSeconds: 0,
          lastMeetingTickAt: null,
          lastPartTickAt: null,
          meetingStartedAt: null,
        },
      };
    });
  }, []);

  const resetMeetingTimers = useCallback((type: MeetingType) => {
    expiredChimedPartRef.current = null;
    const now = Date.now();
    setState((prev) => {
      const scheduleStatus =
        type === 'midweek'
          ? getMidweekScheduleStatus(
              now,
              prev.settings.midweekDay,
              prev.settings.midweekStartTime
            )
          : null;
      return {
        ...prev,
        lastAutoStartedScheduleKey: scheduleStatus?.isWithinAutoStartWindow
          ? scheduleStatus.scheduleKey
          : prev.lastAutoStartedScheduleKey,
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
      };
    });
  }, []);

  const clearMeetingForNextWeek = useCallback((type: MeetingType) => {
    setState((prev) => ({
      ...prev,
      selectedWeekKey: null,
      meetings: {
        ...prev.meetings,
        [type]: {
          dateLabel: 'Próxima Semana',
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

  const saveExtractedWeeks = useCallback(
    (weeks: ExtractedMeetingBlock[]): ExtractedMeetingBlock | null => {
      if (weeks.length === 0) return null;
      expiredChimedPartRef.current = null;
      const nowDate = new Date();
      const closest = findClosestWeekBlock(weeks, nowDate);
      const currentWeek = getWeekBoundsMondayToSunday(nowDate);

      setState((prev) => {
        const weekMap = new Map<string, ExtractedMeetingBlock>();
        for (const existing of prev.savedWeeks) {
          weekMap.set(getWeekBlockKey(existing), existing);
        }
        for (const incoming of weeks) {
          weekMap.set(getWeekBlockKey(incoming), incoming);
        }

        const mergedWeeks = Array.from(weekMap.values()).sort((a, b) => {
          const da = a.meetingDateISO || a.weekStartISO || a.dateLabel;
          const db = b.meetingDateISO || b.weekStartISO || b.dateLabel;
          return da.localeCompare(db);
        });

        const nextMeetings = { ...prev.meetings };
        if (closest) {
          nextMeetings[closest.meetingType] = {
            dateLabel: closest.dateLabel,
            weekText: closest.weekText,
            chairmanName: closest.chairmanName,
            openingPrayerAssignee: closest.openingPrayerAssignee,
            closingPrayerAssignee: closest.closingPrayerAssignee,
            noTimedParts: closest.noTimedParts,
            specialEventLabel: closest.specialEventLabel,
            parts: closest.parts.map((p) => createPart(p)),
          };
        }

        return {
          ...prev,
          savedWeeks: mergedWeeks,
          selectedWeekKey: closest
            ? getWeekBlockKey(closest)
            : prev.selectedWeekKey,
          meetings: nextMeetings,
          timer:
            prev.timer.phase === 'idle' && closest
              ? {
                  ...prev.timer,
                  selectedMeeting: closest.meetingType,
                  activePartIndex: 0,
                  phase: 'idle',
                  meetingElapsedSeconds: 0,
                  lastMeetingTickAt: null,
                  lastPartTickAt: null,
                  meetingStartedAt: null,
                }
              : prev.timer,
          lastAutoAppliedWeekMondayISO: currentWeek.mondayISO,
          lastCheckedWeekMondayISO: currentWeek.mondayISO,
          weekSyncNotice: null,
        };
      });

      return closest;
    },
    []
  );

  const selectSavedWeek = useCallback((weekKey: string) => {
    expiredChimedPartRef.current = null;
    setState((prev) => {
      const target = prev.savedWeeks.find(
        (w) => getWeekBlockKey(w) === weekKey
      );
      if (!target) return prev;

      return {
        ...prev,
        selectedWeekKey: weekKey,
        meetings: {
          ...prev.meetings,
          [target.meetingType]: {
            dateLabel: target.dateLabel,
            weekText: target.weekText,
            chairmanName: target.chairmanName,
            openingPrayerAssignee: target.openingPrayerAssignee,
            closingPrayerAssignee: target.closingPrayerAssignee,
            noTimedParts: target.noTimedParts,
            specialEventLabel: target.specialEventLabel,
            parts: target.parts.map((p) => createPart(p)),
          },
        },
        timer:
          prev.timer.phase === 'idle'
            ? {
                ...prev.timer,
                selectedMeeting: target.meetingType,
                activePartIndex: 0,
                phase: 'idle',
                meetingElapsedSeconds: 0,
                lastMeetingTickAt: null,
                lastPartTickAt: null,
                meetingStartedAt: null,
              }
            : prev.timer,
      };
    });
  }, []);

  const deleteSavedWeek = useCallback((weekKey: string) => {
    expiredChimedPartRef.current = null;
    setState((prev) => {
      const remaining = prev.savedWeeks.filter(
        (w) => getWeekBlockKey(w) !== weekKey
      );

      if (remaining.length === 0) {
        return {
          ...prev,
          savedWeeks: [],
          savedExtractions: [],
          selectedWeekKey: null,
          lastAutoAppliedWeekMondayISO: null,
          weekSyncNotice: null,
          meetings: {
            midweek: {
              dateLabel: '',
              weekText: undefined,
              chairmanName: undefined,
              openingPrayerAssignee: undefined,
              closingPrayerAssignee: undefined,
              noTimedParts: false,
              specialEventLabel: undefined,
              parts: [],
            },
            weekend: {
              dateLabel: '',
              weekText: undefined,
              chairmanName: undefined,
              openingPrayerAssignee: undefined,
              closingPrayerAssignee: undefined,
              noTimedParts: false,
              specialEventLabel: undefined,
              parts: [],
            },
          },
          timer: {
            ...prev.timer,
            activePartIndex: 0,
            phase: 'idle',
            meetingElapsedSeconds: 0,
            lastMeetingTickAt: null,
            lastPartTickAt: null,
            meetingStartedAt: null,
          },
        };
      }

      if (prev.selectedWeekKey === weekKey) {
        const nextWeek =
          findClosestWeekBlock(remaining, new Date()) ?? remaining[0];
        return {
          ...prev,
          savedWeeks: remaining,
          selectedWeekKey: getWeekBlockKey(nextWeek),
          meetings: {
            ...prev.meetings,
            [nextWeek.meetingType]: {
              dateLabel: nextWeek.dateLabel,
              weekText: nextWeek.weekText,
              chairmanName: nextWeek.chairmanName,
              openingPrayerAssignee: nextWeek.openingPrayerAssignee,
              closingPrayerAssignee: nextWeek.closingPrayerAssignee,
              noTimedParts: nextWeek.noTimedParts,
              specialEventLabel: nextWeek.specialEventLabel,
              parts: nextWeek.parts.map((p) => createPart(p)),
            },
          },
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
        };
      }

      return {
        ...prev,
        savedWeeks: remaining,
      };
    });
  }, []);

  const deleteAllSavedWeeks = useCallback(() => {
    expiredChimedPartRef.current = null;
    setState((prev) => ({
      ...prev,
      savedWeeks: [],
      savedExtractions: [],
      selectedWeekKey: null,
      lastAutoAppliedWeekMondayISO: null,
      weekSyncNotice: null,
      meetings: {
        midweek: {
          dateLabel: '',
          weekText: undefined,
          chairmanName: undefined,
          openingPrayerAssignee: undefined,
          closingPrayerAssignee: undefined,
          noTimedParts: false,
          specialEventLabel: undefined,
          parts: [],
        },
        weekend: {
          dateLabel: '',
          weekText: undefined,
          chairmanName: undefined,
          openingPrayerAssignee: undefined,
          closingPrayerAssignee: undefined,
          noTimedParts: false,
          specialEventLabel: undefined,
          parts: [],
        },
      },
      timer: {
        ...prev.timer,
        activePartIndex: 0,
        phase: 'idle',
        meetingElapsedSeconds: 0,
        lastMeetingTickAt: null,
        lastPartTickAt: null,
        meetingStartedAt: null,
      },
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

  const addLocalSpeaker = useCallback((speaker: Omit<LocalSpeaker, 'id'>) => {
    const id = `spk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setState((prev) => ({
      ...prev,
      localSpeakers: [...prev.localSpeakers, { ...speaker, id }],
    }));
  }, []);

  const updateLocalSpeaker = useCallback(
    (id: string, speaker: Omit<LocalSpeaker, 'id'>) => {
      setState((prev) => ({
        ...prev,
        localSpeakers: prev.localSpeakers.map((s) =>
          s.id === id ? { ...speaker, id } : s
        ),
      }));
    },
    []
  );

  const deleteLocalSpeaker = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      localSpeakers: prev.localSpeakers.filter((s) => s.id !== id),
    }));
  }, []);

  const addTalkArrangement = useCallback(
    (arrangement: Omit<TalkArrangement, 'id'>) => {
      const id = `arr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const s99Overrides = loadStoredS99Overrides();
      const enriched = enrichArrangementWithS99(arrangement, s99Overrides);
      const newArr: TalkArrangement = { ...enriched, id };
      setState((prev) => {
        const nextArrangements = [...prev.talkArrangements, newArr].sort(
          (a, b) => a.dateISO.localeCompare(b.dateISO)
        );
        const synced = applyArrangementsSyncToState({
          speakerSpreadsheetRows: prev.speakerSpreadsheetRows,
          spreadsheetYears: prev.spreadsheetYears,
          talkArrangements: nextArrangements,
          externalCoordinators: prev.externalCoordinators,
          s99Overrides,
          dismissedIds: loadDismissedSyncedArrangementIds(),
        });
        const arrYear = Number(newArr.dateISO.slice(0, 4));
        const nextArrYears =
          Number.isFinite(arrYear) &&
          arrYear >= 2020 &&
          arrYear <= 2100 &&
          !prev.arrangementYears.includes(arrYear)
            ? [...prev.arrangementYears, arrYear].sort((a, b) => a - b)
            : prev.arrangementYears;
        return {
          ...prev,
          talkArrangements: nextArrangements,
          arrangementYears: nextArrYears,
          spreadsheetYears: synced.spreadsheetYears,
          speakerSpreadsheetRows: synced.speakerSpreadsheetRows,
        };
      });
    },
    []
  );

  const updateTalkArrangement = useCallback(
    (id: string, patch: Partial<TalkArrangement>) => {
      const s99Overrides = loadStoredS99Overrides();
      const dismissedIds = loadDismissedSyncedArrangementIds();
      if (dismissedIds.delete(id)) {
        saveDismissedSyncedArrangementIds(dismissedIds);
      }
      setState((prev) => {
        let updatedArr: TalkArrangement | null = null;
        const nextArrangements = prev.talkArrangements
          .map((a) => {
            if (a.id !== id) return a;
            updatedArr = enrichArrangementWithS99(
              { ...a, ...patch },
              s99Overrides
            );
            return updatedArr;
          })
          .sort((a, b) => a.dateISO.localeCompare(b.dateISO));

        const updatedRows = prev.speakerSpreadsheetRows.map((row) => {
          if (row.linkedArrangementId !== id || !updatedArr) return row;
          const parsedYear = Number(updatedArr.dateISO.slice(0, 4));
          return {
            ...row,
            year: Number.isFinite(parsedYear) ? parsedYear : row.year,
            dateISO: updatedArr.dateISO,
            arrangementType: updatedArr.type,
            congregationCity: updatedArr.congregation,
            speakerName: updatedArr.speakerName,
            outlineNumber: updatedArr.outlineNumber,
            themeTitle: updatedArr.themeTitle,
            talkNotes:
              patch.scheduleNote !== undefined
                ? updatedArr.scheduleNote || undefined
                : row.talkNotes,
          };
        });

        const baseYears = new Set(prev.spreadsheetYears);
        const arrYearSet = new Set(prev.arrangementYears);
        if (updatedArr) {
          const parsedYear = Number(
            (updatedArr as TalkArrangement).dateISO.slice(0, 4)
          );
          if (Number.isFinite(parsedYear)) {
            baseYears.add(parsedYear);
            if (parsedYear >= 2020 && parsedYear <= 2100) {
              arrYearSet.add(parsedYear);
            }
          }
        }

        const synced = applyArrangementsSyncToState({
          speakerSpreadsheetRows: updatedRows,
          spreadsheetYears: Array.from(baseYears).sort((a, b) => a - b),
          talkArrangements: nextArrangements,
          externalCoordinators: prev.externalCoordinators,
          s99Overrides,
          dismissedIds,
        });

        return {
          ...prev,
          talkArrangements: nextArrangements,
          arrangementYears: Array.from(arrYearSet).sort((a, b) => a - b),
          spreadsheetYears: synced.spreadsheetYears,
          speakerSpreadsheetRows: synced.speakerSpreadsheetRows,
        };
      });
    },
    []
  );

  const deleteTalkArrangement = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      talkArrangements: prev.talkArrangements.filter((a) => a.id !== id),
    }));
  }, []);

  const addArrangementYear = useCallback((year: number) => {
    if (!Number.isFinite(year) || year < 2020 || year > 2100) return;
    setState((prev) => {
      if (prev.arrangementYears.includes(year)) return prev;
      return {
        ...prev,
        arrangementYears: [...prev.arrangementYears, year].sort(
          (a, b) => a - b
        ),
      };
    });
  }, []);

  const deleteArrangementYear = useCallback((year: number) => {
    setState((prev) => {
      if (prev.arrangementYears.length <= 1) return prev;
      return {
        ...prev,
        arrangementYears: prev.arrangementYears.filter((y) => y !== year),
        talkArrangements: prev.talkArrangements.filter(
          (a) => !a.dateISO.startsWith(`${year}-`)
        ),
      };
    });
  }, []);

  const refreshTalkThemesFromS99 = useCallback(
    (overrides?: Record<string, string>) => {
      const activeOverrides = overrides ?? loadStoredS99Overrides();
      setS99OverridesState(activeOverrides);
      setState((prev) => ({
        ...prev,
        localSpeakers: prev.localSpeakers.map((s) =>
          enrichSpeakerWithS99(s, activeOverrides)
        ),
        talkArrangements: prev.talkArrangements.map((a) =>
          enrichArrangementWithS99(a, activeOverrides)
        ),
      }));
    },
    []
  );

  const updateSongsCatalog = useCallback((overrides: Record<string, string>) => {
    saveStoredSongOverrides(overrides);
    setSongsOverridesState(overrides);
  }, []);

  const importWeekendCoordinatorData = useCallback(
    (payload: {
      homeCongregation?: string;
      localSpeakers: Omit<LocalSpeaker, 'id'>[];
      arrangements: Omit<TalkArrangement, 'id'>[];
      events?: ParsedWeekendEvent[];
    }) => {
      const normalizeKey = (val: string) =>
        val
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/\s+/g, ' ')
          .trim()
          .toLowerCase();

      setState((prev) => {
        const nextSpeakers = prev.localSpeakers.map((s) => ({
          ...s,
          themes: s.themes.map((t) => ({ ...t })),
        }));

        for (const incomingSpk of payload.localSpeakers) {
          const key = normalizeKey(incomingSpk.name);
          if (!key) continue;
          const existingIdx = nextSpeakers.findIndex(
            (s) => normalizeKey(s.name) === key
          );

          if (existingIdx < 0) {
            nextSpeakers.push({
              ...incomingSpk,
              id: `spk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              themes: incomingSpk.themes.map((t) => ({
                ...t,
                id:
                  t.id ||
                  `thm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              })),
            });
          } else {
            const target = nextSpeakers[existingIdx];
            for (const incTheme of incomingSpk.themes) {
              const incNum = incTheme.outlineNumber.trim();
              const incTitleNorm = normalizeKey(incTheme.title);
              const existingTheme = target.themes.find(
                (t) =>
                  (incNum && t.outlineNumber.trim() === incNum) ||
                  (incTitleNorm && normalizeKey(t.title) === incTitleNorm)
              );

              if (!existingTheme) {
                target.themes.push({
                  ...incTheme,
                  id:
                    incTheme.id ||
                    `thm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                });
              } else {
                if (!existingTheme.outlineNumber && incNum) {
                  existingTheme.outlineNumber = incNum;
                }
                if (!existingTheme.title && incTheme.title.trim()) {
                  existingTheme.title = incTheme.title.trim();
                }
              }
            }
          }
        }

        nextSpeakers.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

        const nextArrangements = [...prev.talkArrangements];
        for (const incArr of payload.arrangements) {
          const arrKey = `${incArr.dateISO}::${incArr.type}::${normalizeKey(incArr.speakerName)}`;
          const existingIdx = nextArrangements.findIndex(
            (a) =>
              `${a.dateISO}::${a.type}::${normalizeKey(a.speakerName)}` ===
              arrKey
          );

          if (existingIdx < 0) {
            nextArrangements.push({
              ...incArr,
              id: `arr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            });
          } else {
            const cur = nextArrangements[existingIdx];
            nextArrangements[existingIdx] = {
              ...cur,
              congregation: incArr.congregation || cur.congregation,
              outlineNumber: incArr.outlineNumber || cur.outlineNumber,
              themeTitle: incArr.themeTitle || cur.themeTitle,
              openingSong: incArr.openingSong || cur.openingSong,
              scheduleNote: incArr.scheduleNote ?? cur.scheduleNote,
            };
          }
        }

        nextArrangements.sort((a, b) => a.dateISO.localeCompare(b.dateISO));

        const synced = applyArrangementsSyncToState({
          speakerSpreadsheetRows: prev.speakerSpreadsheetRows,
          spreadsheetYears: prev.spreadsheetYears,
          talkArrangements: nextArrangements,
          externalCoordinators: prev.externalCoordinators,
          s99Overrides: loadStoredS99Overrides(),
          dismissedIds: loadDismissedSyncedArrangementIds(),
        });

        let nextSpreadsheetYears = synced.spreadsheetYears;
        let nextSpreadsheetRows = synced.speakerSpreadsheetRows;

        if (payload.events && payload.events.length > 0) {
          const yearSet = new Set(nextSpreadsheetYears);
          const addedEventRows: SpeakerSpreadsheetRow[] = [];

          for (const incEvent of payload.events) {
            const existingPlusAdded = [
              ...nextSpreadsheetRows,
              ...addedEventRows,
            ];
            if (isWeekendEventAlreadyCreated(existingPlusAdded, incEvent)) {
              continue;
            }
            const parsedYear = Number(incEvent.dateISO.slice(0, 4));
            if (!Number.isFinite(parsedYear)) continue;
            yearSet.add(parsedYear);
            addedEventRows.push({
              id: `spr-evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              year: parsedYear,
              kind: 'event',
              dateISO: incEvent.dateISO,
              congregationCity: incEvent.title,
              speakerName: '',
              outlineNumber: '',
              themeTitle: '',
              talkNotes: incEvent.notes || undefined,
              coordinatorStatusColor: 'none',
              highlightRow: false,
            });
          }

          if (addedEventRows.length > 0) {
            nextSpreadsheetYears = Array.from(yearSet).sort((a, b) => a - b);
            nextSpreadsheetRows = [...nextSpreadsheetRows, ...addedEventRows].sort(
              (a, b) => a.dateISO.localeCompare(b.dateISO)
            );
          }
        }

        const arrYearSet = new Set(prev.arrangementYears);
        for (const incArr of payload.arrangements) {
          const parsedYear = Number(incArr.dateISO?.slice(0, 4));
          if (Number.isFinite(parsedYear) && parsedYear >= 2020 && parsedYear <= 2100) {
            arrYearSet.add(parsedYear);
          }
        }

        return {
          ...prev,
          homeCongregation: payload.homeCongregation?.trim()
            ? payload.homeCongregation.trim()
            : prev.homeCongregation,
          localSpeakers: nextSpeakers,
          talkArrangements: nextArrangements,
          arrangementYears: Array.from(arrYearSet).sort((a, b) => a - b),
          spreadsheetYears: nextSpreadsheetYears,
          speakerSpreadsheetRows: nextSpreadsheetRows,
        };
      });
    },
    []
  );

  const addSpreadsheetRow = useCallback(
    (row: Omit<SpeakerSpreadsheetRow, 'id'>): string => {
      const id = `spr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const s99Overrides = loadStoredS99Overrides();
      const enriched = enrichArrangementWithS99(row, s99Overrides);
      const isBlankLocalPlaceholder =
        enriched.kind === 'talk' &&
        enriched.arrangementType === 'outgoing' &&
        !enriched.speakerName.trim() &&
        !enriched.outlineNumber.trim() &&
        !enriched.themeTitle.trim() &&
        enriched.talkNotes?.trim() === 'Feito arranjo local';

      setState((prev) => {
        const nextYears = prev.spreadsheetYears.includes(enriched.year)
          ? prev.spreadsheetYears
          : [...prev.spreadsheetYears, enriched.year].sort((a, b) => a - b);

        const nextArrYears =
          Number.isFinite(enriched.year) &&
          enriched.year >= 2020 &&
          enriched.year <= 2100 &&
          !prev.arrangementYears.includes(enriched.year)
            ? [...prev.arrangementYears, enriched.year].sort((a, b) => a - b)
            : prev.arrangementYears;

        let nextArrangements = prev.talkArrangements;
        let linkedArrangementId = enriched.linkedArrangementId;

        if (
          enriched.kind === 'talk' &&
          !isBlankLocalPlaceholder &&
          !linkedArrangementId
        ) {
          const newRowCandidate: SpeakerSpreadsheetRow = { ...enriched, id };
          const existingArr = prev.talkArrangements.find((a) =>
            isSameTalkInSpreadsheet(newRowCandidate, a)
          );
          if (existingArr) {
            linkedArrangementId = existingArr.id;
            nextArrangements = prev.talkArrangements
              .map((a) =>
                a.id === existingArr.id
                  ? enrichArrangementWithS99(
                      {
                        ...a,
                        type: enriched.arrangementType ?? a.type,
                        dateISO: enriched.dateISO,
                        speakerName: enriched.speakerName,
                        congregation: enriched.congregationCity,
                        outlineNumber: enriched.outlineNumber,
                        themeTitle: enriched.themeTitle,
                        scheduleNote:
                          enriched.talkNotes !== undefined
                            ? enriched.talkNotes || undefined
                            : a.scheduleNote,
                      },
                      s99Overrides
                    )
                  : a
              )
              .sort((a, b) => a.dateISO.localeCompare(b.dateISO));
          } else {
            const arrId = `arr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            const newArr: TalkArrangement = enrichArrangementWithS99(
              {
                id: arrId,
                type: enriched.arrangementType ?? 'incoming',
                dateISO: enriched.dateISO,
                speakerName: enriched.speakerName,
                congregation: enriched.congregationCity,
                outlineNumber: enriched.outlineNumber,
                themeTitle: enriched.themeTitle,
                scheduleNote: enriched.talkNotes || undefined,
                hasMedia: false,
              },
              s99Overrides
            );
            linkedArrangementId = arrId;
            nextArrangements = [...prev.talkArrangements, newArr].sort((a, b) =>
              a.dateISO.localeCompare(b.dateISO)
            );
          }
        }

        const nextRows = [
          ...prev.speakerSpreadsheetRows,
          { ...enriched, id, linkedArrangementId },
        ].sort((a, b) => a.dateISO.localeCompare(b.dateISO));

        return {
          ...prev,
          spreadsheetYears: nextYears,
          arrangementYears: nextArrYears,
          talkArrangements: nextArrangements,
          speakerSpreadsheetRows: nextRows,
        };
      });
      return id;
    },
    []
  );

  const updateSpreadsheetRow = useCallback(
    (id: string, patch: Partial<SpeakerSpreadsheetRow>) => {
      const s99Overrides = loadStoredS99Overrides();
      setState((prev) => {
        let originalTargetRow: SpeakerSpreadsheetRow | null = null;
        let updatedTargetRow: SpeakerSpreadsheetRow | null = null;
        let removedLinkedArrId: string | null = null;

        let nextRows = prev.speakerSpreadsheetRows.map((r) => {
          if (r.id !== id) return r;
          originalTargetRow = r;
          const merged = enrichArrangementWithS99({ ...r, ...patch }, s99Overrides);
          if (merged.kind !== 'talk' && merged.linkedArrangementId) {
            removedLinkedArrId = merged.linkedArrangementId;
            merged.linkedArrangementId = undefined;
          }
          updatedTargetRow = merged;
          return merged;
        });

        let nextArrangements = prev.talkArrangements;
        if (removedLinkedArrId) {
          nextArrangements = nextArrangements.filter(
            (a) => a.id !== removedLinkedArrId
          );
        }

        if (updatedTargetRow) {
          const target: SpeakerSpreadsheetRow = updatedTargetRow;
          const original: SpeakerSpreadsheetRow = originalTargetRow ?? target;
          const isBlankLocalPlaceholder =
            target.kind === 'talk' &&
            target.arrangementType === 'outgoing' &&
            !target.speakerName.trim() &&
            !target.outlineNumber.trim() &&
            !target.themeTitle.trim() &&
            target.talkNotes?.trim() === 'Feito arranjo local';

          if (target.kind === 'talk' && !isBlankLocalPlaceholder) {
            if (
              target.linkedArrangementId &&
              nextArrangements.some((a) => a.id === target.linkedArrangementId)
            ) {
              nextArrangements = nextArrangements
                .map((a) =>
                  a.id === target.linkedArrangementId
                    ? enrichArrangementWithS99(
                        {
                          ...a,
                          type: target.arrangementType ?? a.type,
                          dateISO: target.dateISO,
                          speakerName: target.speakerName,
                          congregation: target.congregationCity,
                          outlineNumber: target.outlineNumber,
                          themeTitle: target.themeTitle,
                          scheduleNote:
                            patch.talkNotes !== undefined
                              ? target.talkNotes || undefined
                              : a.scheduleNote,
                        },
                        s99Overrides
                      )
                    : a
                )
                .sort((a, b) => a.dateISO.localeCompare(b.dateISO));
            } else {
              const matchedExisting = nextArrangements.find(
                (a) =>
                  isSameTalkInSpreadsheet(original, a) ||
                  isSameTalkInSpreadsheet(target, a)
              );
              const linkedId =
                matchedExisting?.id ??
                `arr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

              if (matchedExisting) {
                nextArrangements = nextArrangements
                  .map((a) =>
                    a.id === matchedExisting.id
                      ? enrichArrangementWithS99(
                          {
                            ...a,
                            type: target.arrangementType ?? a.type,
                            dateISO: target.dateISO,
                            speakerName: target.speakerName,
                            congregation: target.congregationCity,
                            outlineNumber: target.outlineNumber,
                            themeTitle: target.themeTitle,
                            scheduleNote:
                              patch.talkNotes !== undefined
                                ? target.talkNotes || undefined
                                : a.scheduleNote,
                          },
                          s99Overrides
                        )
                      : a
                  )
                  .sort((a, b) => a.dateISO.localeCompare(b.dateISO));
              } else {
                const createdArr: TalkArrangement = enrichArrangementWithS99(
                  {
                    id: linkedId,
                    type: target.arrangementType ?? 'incoming',
                    dateISO: target.dateISO,
                    speakerName: target.speakerName,
                    congregation: target.congregationCity,
                    outlineNumber: target.outlineNumber,
                    themeTitle: target.themeTitle,
                    scheduleNote: target.talkNotes || undefined,
                    hasMedia: false,
                  },
                  s99Overrides
                );
                nextArrangements = [...nextArrangements, createdArr].sort(
                  (a, b) => a.dateISO.localeCompare(b.dateISO)
                );
              }
              nextRows = nextRows.map((r) =>
                r.id === id ? { ...r, linkedArrangementId: linkedId } : r
              );
            }
          }
        }

        nextRows = [...nextRows].sort((a, b) =>
          a.dateISO.localeCompare(b.dateISO)
        );

        const patchedYear = updatedTargetRow
          ? (updatedTargetRow as SpeakerSpreadsheetRow).year
          : patch.year;
        const nextYears =
          typeof patchedYear === 'number' &&
          !prev.spreadsheetYears.includes(patchedYear)
            ? [...prev.spreadsheetYears, patchedYear].sort((a, b) => a - b)
            : prev.spreadsheetYears;

        const nextArrYears =
          typeof patchedYear === 'number' &&
          Number.isFinite(patchedYear) &&
          patchedYear >= 2020 &&
          patchedYear <= 2100 &&
          !prev.arrangementYears.includes(patchedYear)
            ? [...prev.arrangementYears, patchedYear].sort((a, b) => a - b)
            : prev.arrangementYears;

        return {
          ...prev,
          spreadsheetYears: nextYears,
          arrangementYears: nextArrYears,
          talkArrangements: nextArrangements,
          speakerSpreadsheetRows: nextRows,
        };
      });
    },
    []
  );

  const updateSpreadsheetRowsByIds = useCallback(
    (ids: string[], patch: Partial<SpeakerSpreadsheetRow>) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const s99Overrides = loadStoredS99Overrides();
      setState((prev) => {
        let changed = false;
        const nextRows = prev.speakerSpreadsheetRows
          .map((r) => {
            if (!idSet.has(r.id)) return r;
            changed = true;
            return enrichArrangementWithS99({ ...r, ...patch }, s99Overrides);
          })
          .sort((a, b) => a.dateISO.localeCompare(b.dateISO));
        if (!changed) return prev;
        const patchedYear = patch.year;
        const nextYears =
          typeof patchedYear === 'number' &&
          !prev.spreadsheetYears.includes(patchedYear)
            ? [...prev.spreadsheetYears, patchedYear].sort((a, b) => a - b)
            : prev.spreadsheetYears;
        return {
          ...prev,
          spreadsheetYears: nextYears,
          speakerSpreadsheetRows: nextRows,
        };
      });
    },
    []
  );

  const deleteSpreadsheetRow = useCallback((id: string) => {
    setState((prev) => {
      const targetRow = prev.speakerSpreadsheetRows.find((r) => r.id === id);
      if (!targetRow) return prev;

      const remainingRows = prev.speakerSpreadsheetRows.filter(
        (r) => r.id !== id
      );

      if (targetRow.linkedArrangementId) {
        const dismissedIds = loadDismissedSyncedArrangementIds();
        dismissedIds.add(targetRow.linkedArrangementId);
        saveDismissedSyncedArrangementIds(dismissedIds);
      }

      const nextArrangements = prev.talkArrangements.filter((arr) => {
        const belongedToTarget =
          (targetRow.linkedArrangementId &&
            arr.id === targetRow.linkedArrangementId) ||
          (targetRow.kind === 'talk' &&
            isSameTalkInSpreadsheet(targetRow, arr));
        if (!belongedToTarget) return true;

        const stillReferenced = remainingRows.some(
          (r) =>
            r.linkedArrangementId === arr.id ||
            (r.kind === 'talk' && isSameTalkInSpreadsheet(r, arr))
        );
        return stillReferenced;
      });

      return {
        ...prev,
        talkArrangements: nextArrangements,
        speakerSpreadsheetRows: remainingRows,
      };
    });
  }, []);

  const addSpreadsheetYear = useCallback((year: number) => {
    if (!Number.isFinite(year) || year < 2020 || year > 2100) return;
    setState((prev) => {
      if (prev.spreadsheetYears.includes(year)) return prev;
      return {
        ...prev,
        spreadsheetYears: [...prev.spreadsheetYears, year].sort(
          (a, b) => a - b
        ),
      };
    });
  }, []);

  const deleteSpreadsheetYear = useCallback((year: number) => {
    setState((prev) => {
      if (prev.spreadsheetYears.length <= 1) return prev;
      const removedRows = prev.speakerSpreadsheetRows.filter(
        (r) => r.year === year
      );
      const remainingRows = prev.speakerSpreadsheetRows.filter(
        (r) => r.year !== year
      );

      const dismissedIds = loadDismissedSyncedArrangementIds();
      let addedDismissed = false;
      for (const row of removedRows) {
        if (row.linkedArrangementId) {
          dismissedIds.add(row.linkedArrangementId);
          addedDismissed = true;
        }
      }
      if (addedDismissed) {
        saveDismissedSyncedArrangementIds(dismissedIds);
      }

      const nextArrangements = prev.talkArrangements.filter((arr) => {
        const belongedToRemoved = removedRows.some(
          (row) =>
            (row.linkedArrangementId && arr.id === row.linkedArrangementId) ||
            (row.kind === 'talk' && isSameTalkInSpreadsheet(row, arr))
        );
        if (!belongedToRemoved) return true;

        const stillReferenced = remainingRows.some(
          (r) =>
            r.linkedArrangementId === arr.id ||
            (r.kind === 'talk' && isSameTalkInSpreadsheet(r, arr))
        );
        return stillReferenced;
      });

      return {
        ...prev,
        spreadsheetYears: prev.spreadsheetYears.filter((y) => y !== year),
        talkArrangements: nextArrangements,
        speakerSpreadsheetRows: remainingRows,
      };
    });
  }, []);

  const syncSpreadsheetFromArrangements = useCallback(
    (targetYear?: number): number => {
      let addedCount = 0;
      const s99Overrides = loadStoredS99Overrides();
      const dismissedIds = loadDismissedSyncedArrangementIds();

      setState((prev) => {
        const synced = applyArrangementsSyncToState({
          speakerSpreadsheetRows: prev.speakerSpreadsheetRows,
          spreadsheetYears: prev.spreadsheetYears,
          talkArrangements: prev.talkArrangements,
          externalCoordinators: prev.externalCoordinators,
          s99Overrides,
          targetYear,
          dismissedIds,
        });

        addedCount = synced.addedCount;
        if (!synced.changed) return prev;

        return {
          ...prev,
          spreadsheetYears: synced.spreadsheetYears,
          speakerSpreadsheetRows: synced.speakerSpreadsheetRows,
        };
      });

      return addedCount;
    },
    []
  );

  const addExternalCoordinator = useCallback(
    (coord: Omit<ExternalCoordinator, 'id'>): string => {
      const id = `coord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const cleanCoord: ExternalCoordinator = {
        id,
        congregationCity: coord.congregationCity.trim(),
        coordinatorName: coord.coordinatorName.trim(),
        coordinatorPhone: coord.coordinatorPhone?.trim() || undefined,
        coordinatorArrangementText:
          coord.coordinatorArrangementText?.trim() || undefined,
        coordinatorRating: coord.coordinatorRating || undefined,
        coordinatorNotes: coord.coordinatorNotes?.trim() || undefined,
      };
      const derivedColor: CoordinatorStatusColor = !cleanCoord.coordinatorRating
        ? 'none'
        : cleanCoord.coordinatorRating === 'ruim'
          ? 'red'
          : cleanCoord.coordinatorRating === 'medio'
            ? 'yellow'
            : 'green';

      setState((prev) => {
        const nextRows = prev.speakerSpreadsheetRows.map((row) => {
          if (row.kind !== 'talk') return row;
          const matchesCong =
            areSameCongregationFull(
              row.congregationCity,
              cleanCoord.congregationCity
            ) ||
            isCongregationOrCityMatch(
              row.congregationCity,
              cleanCoord.congregationCity
            );
          if (!matchesCong) return row;
          const rowHasCoord = Boolean(row.coordinatorName?.trim());
          if (rowHasCoord) return row;
          return {
            ...row,
            coordinatorName: cleanCoord.coordinatorName || row.coordinatorName,
            coordinatorPhone: cleanCoord.coordinatorPhone || row.coordinatorPhone,
            coordinatorArrangementText:
              cleanCoord.coordinatorArrangementText ||
              row.coordinatorArrangementText,
            coordinatorRating:
              cleanCoord.coordinatorRating || row.coordinatorRating,
            coordinatorStatusColor: cleanCoord.coordinatorRating
              ? derivedColor
              : row.coordinatorStatusColor,
            coordinatorNotes: cleanCoord.coordinatorNotes || row.coordinatorNotes,
          };
        });

        return {
          ...prev,
          externalCoordinators: [...prev.externalCoordinators, cleanCoord].sort(
            (a, b) =>
              a.congregationCity.localeCompare(b.congregationCity, 'pt-BR')
          ),
          speakerSpreadsheetRows: nextRows,
        };
      });
      return id;
    },
    []
  );

  const updateExternalCoordinator = useCallback(
    (id: string, patch: Partial<ExternalCoordinator>) => {
      setState((prev) => ({
        ...prev,
        externalCoordinators: prev.externalCoordinators
          .map((c) => (c.id === id ? { ...c, ...patch } : c))
          .sort((a, b) =>
            a.congregationCity.localeCompare(b.congregationCity, 'pt-BR')
          ),
      }));
    },
    []
  );

  const deleteExternalCoordinator = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      externalCoordinators: prev.externalCoordinators.filter((c) => c.id !== id),
    }));
  }, []);

  const clearAllExternalCoordinators = useCallback(() => {
    setState((prev) => ({
      ...prev,
      externalCoordinators: [],
    }));
  }, []);

  const addPastoreioFamily = useCallback(
    (family: Omit<PastoreioFamily, 'id' | 'createdAt'>): string => {
      const id = `pfam-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const createdAt = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        pastoreioFamilies: [
          ...prev.pastoreioFamilies,
          { ...family, id, createdAt },
        ].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
      }));
      return id;
    },
    []
  );

  const updatePastoreioFamily = useCallback(
    (id: string, patch: Partial<PastoreioFamily>) => {
      setState((prev) => ({
        ...prev,
        pastoreioFamilies: prev.pastoreioFamilies
          .map((f) => (f.id === id ? { ...f, ...patch } : f))
          .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
        pastoreioVisits: patch.name
          ? prev.pastoreioVisits.map((v) =>
              v.familyId === id ? { ...v, familyName: patch.name } : v
            )
          : prev.pastoreioVisits,
      }));
    },
    []
  );

  const deletePastoreioFamily = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      pastoreioFamilies: prev.pastoreioFamilies.filter((f) => f.id !== id),
      pastoreioPeople: prev.pastoreioPeople.map((p) =>
        p.familyId === id ? { ...p, familyId: undefined } : p
      ),
    }));
  }, []);

  const addPastoreioPerson = useCallback(
    (person: Omit<PastoreioPerson, 'id' | 'createdAt'>): string => {
      const id = `pper-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const createdAt = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        pastoreioPeople: [
          ...prev.pastoreioPeople,
          { ...person, id, createdAt },
        ].sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt-BR')),
      }));
      return id;
    },
    []
  );

  const updatePastoreioPerson = useCallback(
    (id: string, patch: Partial<PastoreioPerson>) => {
      setState((prev) => ({
        ...prev,
        pastoreioPeople: prev.pastoreioPeople
          .map((p) => (p.id === id ? { ...p, ...patch } : p))
          .sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt-BR')),
      }));
    },
    []
  );

  const deletePastoreioPerson = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      pastoreioPeople: prev.pastoreioPeople.filter((p) => p.id !== id),
      pastoreioVisits: prev.pastoreioVisits.map((v) => ({
        ...v,
        personIds: v.personIds.filter((pid) => pid !== id),
      })),
    }));
  }, []);

  const setPersonFamily = useCallback((personId: string, familyId?: string) => {
    setState((prev) => ({
      ...prev,
      pastoreioPeople: prev.pastoreioPeople.map((p) =>
        p.id === personId ? { ...p, familyId: familyId || undefined } : p
      ),
    }));
  }, []);

  const addPastoreioVisit = useCallback(
    (visit: Omit<PastoreioVisit, 'id' | 'createdAt'>): string => {
      const id = `pvis-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const createdAt = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        pastoreioVisits: [
          ...prev.pastoreioVisits,
          { ...visit, id, createdAt },
        ],
      }));
      return id;
    },
    []
  );

  const updatePastoreioVisit = useCallback(
    (id: string, patch: Partial<PastoreioVisit>) => {
      setState((prev) => ({
        ...prev,
        pastoreioVisits: prev.pastoreioVisits.map((v) =>
          v.id === id ? { ...v, ...patch } : v
        ),
      }));
    },
    []
  );

  const completePastoreioVisit = useCallback(
    (
      id: string,
      payload: {
        completedAt: string;
        personIds: string[];
        generalNotes: string;
        memberNotes: PastoreioMemberNote[];
      }
    ) => {
      setState((prev) => ({
        ...prev,
        pastoreioVisits: prev.pastoreioVisits.map((v) =>
          v.id === id
            ? {
                ...v,
                status: 'completed',
                completedAt: payload.completedAt,
                personIds: payload.personIds,
                generalNotes: payload.generalNotes,
                memberNotes: payload.memberNotes,
              }
            : v
        ),
      }));
    },
    []
  );

  const deletePastoreioVisit = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      pastoreioVisits: prev.pastoreioVisits.filter((v) => v.id !== id),
    }));
  }, []);

  const preStartSecondsRemaining = useMemo(() => {
    if (!hydrated || nowMs <= 0) return null;
    if ((state.timer.selectedMeeting ?? 'midweek') !== 'midweek') return null;
    if (state.timer.phase !== 'idle') return null;
    const midweekData = state.meetings.midweek;
    if (midweekData.noTimedParts) return null;
    const hasTimed = midweekData.parts.some(
      (p) =>
        !p.isInfoOnly &&
        (state.settings.autoTimeChairmanParts || !p.isChairmanPart)
    );
    if (!hasTimed) return null;

    const resolvedChairman = formatCleanMeetingHeader(
      midweekData.dateLabel,
      midweekData.chairmanName,
      midweekData.weekText
    ).chairmanName;
    const isUserChairman = isMatchingChairmanName(
      state.settings.chairmanUserName,
      resolvedChairman
    );
    const shouldAutoStart =
      state.settings.autoStartWhenUserIsChairman !== false && isUserChairman;
    const shouldBlinkWhenNotChairman =
      state.settings.autoStartMeetingOnSchedule !== false;

    if (!shouldAutoStart && !shouldBlinkWhenNotChairman) return null;

    const scheduleStatus = getMidweekScheduleStatus(
      nowMs,
      state.settings.midweekDay,
      state.settings.midweekStartTime
    );
    if (!scheduleStatus) return null;
    if (state.lastAutoStartedScheduleKey === scheduleStatus.scheduleKey) {
      return null;
    }
    return scheduleStatus.preStartSecondsRemaining;
  }, [
    hydrated,
    nowMs,
    state.timer.selectedMeeting,
    state.timer.phase,
    state.meetings.midweek,
    state.settings.autoStartMeetingOnSchedule,
    state.settings.autoStartWhenUserIsChairman,
    state.settings.chairmanUserName,
    state.settings.autoTimeChairmanParts,
    state.settings.midweekDay,
    state.settings.midweekStartTime,
    state.lastAutoStartedScheduleKey,
  ]);

  const value: MeetingContextValue = {
    activeSidebarTab,
    setActiveSidebarTab,
    chairmanSubTab,
    setChairmanSubTab,
    settingsSubSection,
    setSettingsSubSection,
    speakersSubTab,
    setSpeakersSubTab,
    pastoreioSubTab,
    setPastoreioSubTab,
    selectedArrangementForAV,
    setSelectedArrangementForAV,
    showMeetingSelector,
    setShowMeetingSelector,
    meetings: state.meetings,
    settings: state.settings,
    timer: state.timer,
    reports: state.reports,
    savedExtractions: state.savedExtractions,
    savedWeeks: state.savedWeeks,
    selectedWeekKey: state.selectedWeekKey,
    saveExtractedWeeks,
    selectSavedWeek,
    deleteSavedWeek,
    deleteAllSavedWeeks,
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
    setPresidentFloatingTimerEnabled,
    clearMeetingForNextWeek,
    deleteReport,
    saveExtraction,
    deleteSavedExtraction,
    weekSyncNotice: state.weekSyncNotice,
    dismissWeekSyncNotice,
    homeCongregation: state.homeCongregation,
    localSpeakers: state.localSpeakers,
    addLocalSpeaker,
    updateLocalSpeaker,
    deleteLocalSpeaker,
    talkArrangements: state.talkArrangements,
    addTalkArrangement,
    updateTalkArrangement,
    deleteTalkArrangement,
    importWeekendCoordinatorData,
    refreshTalkThemesFromS99,
    speakerSpreadsheetRows: state.speakerSpreadsheetRows,
    spreadsheetYears: state.spreadsheetYears,
    arrangementYears: state.arrangementYears,
    externalCoordinators: state.externalCoordinators,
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
    addArrangementYear,
    deleteArrangementYear,
    syncSpreadsheetFromArrangements,
    pastoreioFamilies: state.pastoreioFamilies,
    pastoreioPeople: state.pastoreioPeople,
    pastoreioVisits: state.pastoreioVisits,
    addPastoreioFamily,
    updatePastoreioFamily,
    deletePastoreioFamily,
    addPastoreioPerson,
    updatePastoreioPerson,
    deletePastoreioPerson,
    setPersonFamily,
    addPastoreioVisit,
    updatePastoreioVisit,
    completePastoreioVisit,
    deletePastoreioVisit,
    avCustomTexts,
    setAvCustomTexts,
    avMeetingTime,
    setAvMeetingTime,
    announcementsHtml,
    announcementsLocked,
    setAnnouncementsContent,
    setAnnouncementsLockedState,
    s99Overrides,
    songsOverrides,
    updateSongsCatalog,
    cloudUser,
    authReady,
    authLoading,
    authError,
    syncStatus,
    lastSyncedAt,
    lastSavedAt,
    syncError,
    connectGoogleAccount,
    disconnectGoogleAccount,
    syncNow,
    hydrated,
    nowMs,
    preStartSecondsRemaining,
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
