'use client';

import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  stripUndefinedForFirestore,
} from './firebase';
import type {
  CompletedMeetingReport,
  ExternalCoordinator,
  ExtractedMeetingBlock,
  LocalSpeaker,
  MeetingData,
  PastoreioFamily,
  PastoreioPerson,
  PastoreioVisit,
  SavedExtraction,
  SpeakerSpreadsheetRow,
  TalkArrangement,
  TimerSettings,
} from './types';

export type SyncSectionId =
  | 'presidente'
  | 'programacoes'
  | 'oradores'
  | 'pastoreio'
  | 'preferencias';

export const SYNC_SECTION_IDS: SyncSectionId[] = [
  'presidente',
  'programacoes',
  'oradores',
  'pastoreio',
  'preferencias',
];

export interface SyncStateSlice {
  meetings: MeetingData;
  reports: CompletedMeetingReport[];
  selectedWeekKey: string | null;
  lastAutoAppliedWeekMondayISO: string | null;
  lastCheckedWeekMondayISO: string | null;
  savedWeeks: ExtractedMeetingBlock[];
  savedExtractions: SavedExtraction[];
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
  settings: TimerSettings;
  avCustomTexts: Record<string, string>;
  avMeetingTime: string | null;
  s99Overrides: Record<string, string>;
  songsOverrides: Record<string, string>;
  announcementsHtml: string;
  announcementsLocked: boolean;
}

export interface RemoteSectionRecord {
  payload: Record<string, unknown>;
  clientRev: number;
}

export function buildSectionPayloads(
  slice: SyncStateSlice
): Record<SyncSectionId, Record<string, unknown>> {
  const safeExtractions = [...slice.savedExtractions];
  let programacoesPayload = stripUndefinedForFirestore({
    savedWeeks: slice.savedWeeks,
    savedExtractions: safeExtractions,
  });

  // Garante respeito ao limite de 1MB por documento no Firestore
  while (
    safeExtractions.length > 0 &&
    JSON.stringify(programacoesPayload).length > 820_000
  ) {
    safeExtractions.pop();
    programacoesPayload = stripUndefinedForFirestore({
      savedWeeks: slice.savedWeeks,
      savedExtractions: safeExtractions,
    });
  }

  return {
    presidente: stripUndefinedForFirestore({
      meetings: slice.meetings,
      reports: slice.reports,
      selectedWeekKey: slice.selectedWeekKey,
      lastAutoAppliedWeekMondayISO: slice.lastAutoAppliedWeekMondayISO,
      lastCheckedWeekMondayISO: slice.lastCheckedWeekMondayISO,
    }),
    programacoes: programacoesPayload,
    oradores: stripUndefinedForFirestore({
      homeCongregation: slice.homeCongregation,
      localSpeakers: slice.localSpeakers,
      talkArrangements: slice.talkArrangements,
      speakerSpreadsheetRows: slice.speakerSpreadsheetRows,
      spreadsheetYears: slice.spreadsheetYears,
      arrangementYears: slice.arrangementYears,
      externalCoordinators: slice.externalCoordinators,
    }),
    pastoreio: stripUndefinedForFirestore({
      pastoreioFamilies: slice.pastoreioFamilies,
      pastoreioPeople: slice.pastoreioPeople,
      pastoreioVisits: slice.pastoreioVisits,
    }),
    preferencias: stripUndefinedForFirestore({
      settings: slice.settings,
      avCustomTexts: slice.avCustomTexts,
      avMeetingTime: slice.avMeetingTime,
      s99Overrides: slice.s99Overrides,
      songsOverrides: slice.songsOverrides,
      announcementsHtml: slice.announcementsHtml.slice(0, 100_000),
      announcementsLocked: Boolean(slice.announcementsLocked),
    }),
  };
}

export function stableStringify(value: unknown): string {
  if (value === null || value === undefined) {
    return 'null';
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? JSON.stringify(value) : '0';
  }
  if (typeof value === 'string' || typeof value === 'boolean') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    const items = value
      .filter((item) => item !== undefined)
      .map((item) => stableStringify(item));
    return `[${items.join(',')}]`;
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort();
    const entries = keys.map(
      (k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`
    );
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(String(value));
}

export function normalizeSectionPayload(
  section: SyncSectionId,
  payload: Record<string, unknown>,
  defaultSettings: TimerSettings
): Record<string, unknown> {
  const cleaned = stripUndefinedForFirestore(payload);
  if (section === 'preferencias') {
    const rawSettings =
      cleaned.settings && typeof cleaned.settings === 'object'
        ? (cleaned.settings as Partial<TimerSettings>)
        : {};
    return {
      settings: {
        ...defaultSettings,
        ...rawSettings,
        warningThresholdSeconds: 10,
      },
      avCustomTexts:
        cleaned.avCustomTexts && typeof cleaned.avCustomTexts === 'object'
          ? (cleaned.avCustomTexts as Record<string, string>)
          : {},
      avMeetingTime:
        cleaned.avMeetingTime === null ||
        typeof cleaned.avMeetingTime === 'string'
          ? (cleaned.avMeetingTime as string | null)
          : null,
      s99Overrides:
        cleaned.s99Overrides && typeof cleaned.s99Overrides === 'object'
          ? (cleaned.s99Overrides as Record<string, string>)
          : {},
      songsOverrides:
        cleaned.songsOverrides && typeof cleaned.songsOverrides === 'object'
          ? (cleaned.songsOverrides as Record<string, string>)
          : {},
      announcementsHtml:
        typeof cleaned.announcementsHtml === 'string'
          ? cleaned.announcementsHtml.slice(0, 100_000)
          : '',
      announcementsLocked: Boolean(cleaned.announcementsLocked),
    };
  }
  return cleaned;
}

export function computeSectionSignatures(
  payloads: Record<SyncSectionId, Record<string, unknown>>
): Record<SyncSectionId, string> {
  return {
    presidente: stableStringify(payloads.presidente),
    programacoes: stableStringify(payloads.programacoes),
    oradores: stableStringify(payloads.oradores),
    pastoreio: stableStringify(payloads.pastoreio),
    preferencias: stableStringify(payloads.preferencias),
  };
}

export function hasMeaningfulLocalData(
  section: SyncSectionId,
  payload: Record<string, unknown>,
  defaultSettings: TimerSettings
): boolean {
  switch (section) {
    case 'presidente': {
      const meetings = payload.meetings as MeetingData | undefined;
      const reports = (payload.reports as unknown[]) ?? [];
      return (
        reports.length > 0 ||
        Boolean(meetings?.midweek?.parts?.length) ||
        Boolean(meetings?.weekend?.parts?.length) ||
        Boolean(meetings?.midweek?.dateLabel)
      );
    }
    case 'programacoes': {
      const weeks = (payload.savedWeeks as unknown[]) ?? [];
      const exts = (payload.savedExtractions as unknown[]) ?? [];
      return weeks.length > 0 || exts.length > 0;
    }
    case 'oradores': {
      const home = String(payload.homeCongregation ?? '').trim();
      const speakers = (payload.localSpeakers as unknown[]) ?? [];
      const arrangements = (payload.talkArrangements as unknown[]) ?? [];
      const rows = (payload.speakerSpreadsheetRows as unknown[]) ?? [];
      const coords = (payload.externalCoordinators as unknown[]) ?? [];
      return (
        Boolean(home) ||
        speakers.length > 0 ||
        arrangements.length > 0 ||
        rows.length > 0 ||
        coords.length > 0
      );
    }
    case 'pastoreio': {
      const fam = (payload.pastoreioFamilies as unknown[]) ?? [];
      const people = (payload.pastoreioPeople as unknown[]) ?? [];
      const visits = (payload.pastoreioVisits as unknown[]) ?? [];
      return fam.length > 0 || people.length > 0 || visits.length > 0;
    }
    case 'preferencias': {
      const avTexts = (payload.avCustomTexts as Record<string, string>) ?? {};
      const avTime = payload.avMeetingTime as string | null;
      const s99 = (payload.s99Overrides as Record<string, string>) ?? {};
      const songs = (payload.songsOverrides as Record<string, string>) ?? {};
      const settings = payload.settings as TimerSettings | undefined;
      return (
        Object.keys(avTexts).length > 0 ||
        avTime !== null ||
        Object.keys(s99).length > 0 ||
        Object.keys(songs).length > 0 ||
        Boolean(String(payload.announcementsHtml ?? '').trim()) ||
        (Boolean(settings) &&
          stableStringify(settings) !== stableStringify(defaultSettings))
      );
    }
  }
}

function mergeArrayByKey<T>(
  primary: T[],
  secondary: T[],
  getKey: (item: T) => string
): T[] {
  const map = new Map<string, T>();
  for (const item of secondary) {
    const k = getKey(item);
    if (k) map.set(k, item);
  }
  for (const item of primary) {
    const k = getKey(item);
    if (k) map.set(k, item);
  }
  return Array.from(map.values());
}

export function mergeSectionPayloads(
  section: SyncSectionId,
  localPayload: Record<string, unknown>,
  remotePayload: Record<string, unknown>,
  isSameUid: boolean
): Record<string, unknown> {
  if (isSameUid) {
    return remotePayload;
  }

  switch (section) {
    case 'presidente': {
      const localReports = (localPayload.reports as CompletedMeetingReport[]) ?? [];
      const remoteReports = (remotePayload.reports as CompletedMeetingReport[]) ?? [];
      const mergedReports = mergeArrayByKey(
        remoteReports,
        localReports,
        (r) => r.id
      )
        .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
        .slice(0, 20);
      const remoteMeetings = remotePayload.meetings as MeetingData | undefined;
      const localMeetings = localPayload.meetings as MeetingData | undefined;
      const useRemoteMeetings =
        Boolean(remoteMeetings?.midweek?.parts?.length) ||
        !localMeetings?.midweek?.parts?.length;
      return {
        ...remotePayload,
        meetings: useRemoteMeetings ? remoteMeetings : localMeetings,
        reports: mergedReports,
        selectedWeekKey:
          remotePayload.selectedWeekKey ?? localPayload.selectedWeekKey ?? null,
      };
    }
    case 'programacoes': {
      const localWeeks = (localPayload.savedWeeks as ExtractedMeetingBlock[]) ?? [];
      const remoteWeeks = (remotePayload.savedWeeks as ExtractedMeetingBlock[]) ?? [];
      const mergedWeeks = mergeArrayByKey(
        remoteWeeks,
        localWeeks,
        (w) => `${w.meetingType}::${w.meetingDateISO || w.weekStartISO || w.dateLabel}`
      ).sort((a, b) =>
        (a.meetingDateISO || a.weekStartISO || a.dateLabel).localeCompare(
          b.meetingDateISO || b.weekStartISO || b.dateLabel
        )
      );
      const localExts = (localPayload.savedExtractions as SavedExtraction[]) ?? [];
      const remoteExts = (remotePayload.savedExtractions as SavedExtraction[]) ?? [];
      const mergedExts = mergeArrayByKey(remoteExts, localExts, (e) => e.id).slice(
        0,
        15
      );
      return {
        savedWeeks: mergedWeeks,
        savedExtractions: mergedExts,
      };
    }
    case 'oradores': {
      const localSpk = (localPayload.localSpeakers as LocalSpeaker[]) ?? [];
      const remoteSpk = (remotePayload.localSpeakers as LocalSpeaker[]) ?? [];
      const mergedSpeakers = mergeArrayByKey(remoteSpk, localSpk, (s) => s.id).sort(
        (a, b) => a.name.localeCompare(b.name, 'pt-BR')
      );

      const localArr = (localPayload.talkArrangements as TalkArrangement[]) ?? [];
      const remoteArr = (remotePayload.talkArrangements as TalkArrangement[]) ?? [];
      const mergedArr = mergeArrayByKey(remoteArr, localArr, (a) => a.id).sort(
        (a, b) => a.dateISO.localeCompare(b.dateISO)
      );

      const localRows =
        (localPayload.speakerSpreadsheetRows as SpeakerSpreadsheetRow[]) ?? [];
      const remoteRows =
        (remotePayload.speakerSpreadsheetRows as SpeakerSpreadsheetRow[]) ?? [];
      const mergedRows = mergeArrayByKey(remoteRows, localRows, (r) => r.id).sort(
        (a, b) => a.dateISO.localeCompare(b.dateISO)
      );

      const localYears = (localPayload.spreadsheetYears as number[]) ?? [];
      const remoteYears = (remotePayload.spreadsheetYears as number[]) ?? [];
      const mergedYears = Array.from(
        new Set([...remoteYears, ...localYears])
      ).sort((a, b) => a - b);

      const localArrYears = (localPayload.arrangementYears as number[]) ?? [];
      const remoteArrYears = (remotePayload.arrangementYears as number[]) ?? [];
      const mergedArrYears = Array.from(
        new Set([...remoteArrYears, ...localArrYears])
      ).sort((a, b) => a - b);

      const localCoords =
        (localPayload.externalCoordinators as ExternalCoordinator[]) ?? [];
      const remoteCoords =
        (remotePayload.externalCoordinators as ExternalCoordinator[]) ?? [];
      const mergedCoords = mergeArrayByKey(
        remoteCoords,
        localCoords,
        (c) => c.id
      ).sort((a, b) =>
        a.congregationCity.localeCompare(b.congregationCity, 'pt-BR')
      );

      return {
        homeCongregation:
          String(remotePayload.homeCongregation ?? '').trim() ||
          String(localPayload.homeCongregation ?? '').trim(),
        localSpeakers: mergedSpeakers,
        talkArrangements: mergedArr,
        speakerSpreadsheetRows: mergedRows,
        spreadsheetYears: mergedYears.length > 0 ? mergedYears : [2026, 2027, 2028, 2029],
        arrangementYears: mergedArrYears.length > 0 ? mergedArrYears : [2026, 2027, 2028, 2029],
        externalCoordinators: mergedCoords,
      };
    }
    case 'pastoreio': {
      const localFam = (localPayload.pastoreioFamilies as PastoreioFamily[]) ?? [];
      const remoteFam = (remotePayload.pastoreioFamilies as PastoreioFamily[]) ?? [];
      const mergedFam = mergeArrayByKey(remoteFam, localFam, (f) => f.id).sort(
        (a, b) => a.name.localeCompare(b.name, 'pt-BR')
      );

      const localPeople = (localPayload.pastoreioPeople as PastoreioPerson[]) ?? [];
      const remotePeople = (remotePayload.pastoreioPeople as PastoreioPerson[]) ?? [];
      const mergedPeople = mergeArrayByKey(
        remotePeople,
        localPeople,
        (p) => p.id
      ).sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt-BR'));

      const localVisits = (localPayload.pastoreioVisits as PastoreioVisit[]) ?? [];
      const remoteVisits = (remotePayload.pastoreioVisits as PastoreioVisit[]) ?? [];
      const mergedVisits = mergeArrayByKey(remoteVisits, localVisits, (v) => v.id);

      return {
        pastoreioFamilies: mergedFam,
        pastoreioPeople: mergedPeople,
        pastoreioVisits: mergedVisits,
      };
    }
    case 'preferencias': {
      const localAvTexts =
        (localPayload.avCustomTexts as Record<string, string>) ?? {};
      const remoteAvTexts =
        (remotePayload.avCustomTexts as Record<string, string>) ?? {};
      const localS99 = (localPayload.s99Overrides as Record<string, string>) ?? {};
      const remoteS99 = (remotePayload.s99Overrides as Record<string, string>) ?? {};
      const localSongs = (localPayload.songsOverrides as Record<string, string>) ?? {};
      const remoteSongs = (remotePayload.songsOverrides as Record<string, string>) ?? {};
      return {
        settings: remotePayload.settings ?? localPayload.settings,
        avCustomTexts: { ...localAvTexts, ...remoteAvTexts },
        avMeetingTime:
          (remotePayload.avMeetingTime as string | null) ??
          (localPayload.avMeetingTime as string | null) ??
          null,
        s99Overrides: { ...localS99, ...remoteS99 },
        songsOverrides: { ...localSongs, ...remoteSongs },
        announcementsHtml:
          (typeof remotePayload.announcementsHtml === 'string' &&
            remotePayload.announcementsHtml) ||
          (typeof localPayload.announcementsHtml === 'string'
            ? localPayload.announcementsHtml
            : ''),
        announcementsLocked:
          remotePayload.announcementsLocked !== undefined
            ? Boolean(remotePayload.announcementsLocked)
            : Boolean(localPayload.announcementsLocked),
      };
    }
  }
}

const SYNC_REQUEST_TIMEOUT_MS = 12_000;

export function getSerializedByteLength(value: unknown): number {
  const json = JSON.stringify(value) ?? '';
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(json).length;
  }
  return json.length * 2;
}

function withSyncTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new Error(
          `Tempo esgotado (${Math.round(timeoutMs / 1000)}s) em ${label}.`
        )
      );
    }, timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export async function ensureUserProfileDoc(user: User): Promise<void> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  let exists = false;
  try {
    const snap = await withSyncTimeout(
      getDoc(userRef),
      SYNC_REQUEST_TIMEOUT_MS,
      'verificação de perfil'
    );
    exists = snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  const email = (user.email || `${uid}@google.user`).slice(0, 254);
  const displayName = (user.displayName || email.split('@')[0] || 'Usuário').slice(
    0,
    120
  );
  const photoURL = (user.photoURL || '').slice(0, 500);

  if (!exists) {
    try {
      await withSyncTimeout(
        setDoc(userRef, {
          ownerId: uid,
          email,
          displayName,
          photoURL,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        SYNC_REQUEST_TIMEOUT_MS,
        'criação de perfil'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }
  } else {
    try {
      await withSyncTimeout(
        updateDoc(userRef, {
          email,
          displayName,
          photoURL,
          updatedAt: serverTimestamp(),
        }),
        SYNC_REQUEST_TIMEOUT_MS,
        'atualização de perfil'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, userPath);
    }
  }
}

export async function fetchRemoteSyncSections(
  uid: string
): Promise<Map<SyncSectionId, RemoteSectionRecord>> {
  const colPath = `users/${uid}/syncSections`;
  const result = new Map<SyncSectionId, RemoteSectionRecord>();
  try {
    const q = query(
      collection(db, 'users', uid, 'syncSections'),
      where('ownerId', '==', uid),
      limit(10)
    );
    const snap = await withSyncTimeout(
      getDocs(q),
      SYNC_REQUEST_TIMEOUT_MS,
      'leitura dos dados da nuvem'
    );
    snap.forEach((docSnap) => {
      const id = docSnap.id as SyncSectionId;
      if (!SYNC_SECTION_IDS.includes(id)) return;
      const data = docSnap.data();
      if (data && typeof data.payload === 'object' && data.payload !== null) {
        result.set(id, {
          payload: data.payload as Record<string, unknown>,
          clientRev: typeof data.clientRev === 'number' ? data.clientRev : 0,
        });
      }
    });
    return result;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, colPath);
  }
}

export async function writeRemoteSyncSection(
  uid: string,
  section: SyncSectionId,
  payload: Record<string, unknown>,
  clientRev: number,
  existsRemotely: boolean
): Promise<void> {
  const docPath = `users/${uid}/syncSections/${section}`;
  const docRef = doc(db, 'users', uid, 'syncSections', section);
  const cleanedPayload = stripUndefinedForFirestore(payload);

  if (existsRemotely) {
    try {
      await withSyncTimeout(
        updateDoc(docRef, {
          clientRev,
          payload: cleanedPayload,
          updatedAt: serverTimestamp(),
        }),
        SYNC_REQUEST_TIMEOUT_MS,
        `salvamento de "${section}"`
      );
      return;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code !== 'not-found') {
        handleFirestoreError(err, OperationType.UPDATE, docPath);
      }
    }
  }

  try {
    await withSyncTimeout(
      setDoc(docRef, {
        ownerId: uid,
        section,
        clientRev,
        payload: cleanedPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      SYNC_REQUEST_TIMEOUT_MS,
      `criação de "${section}"`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }
}
