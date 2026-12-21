'use client';

import type { User } from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';
import {
  auth,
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

const SYNC_REQUEST_TIMEOUT_MS = 10_000;
const FIRESTORE_DOCUMENTS_BASE = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents`;
const FIRESTORE_DOC_NAME_PREFIX = `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents`;

export function getSerializedByteLength(value: unknown): number {
  const json = JSON.stringify(value) ?? '';
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(json).length;
  }
  return json.length * 2;
}

type FirestoreRestValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { stringValue: string }
  | { timestampValue: string }
  | { arrayValue: { values?: FirestoreRestValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreRestValue> } };

function toFirestoreValue(value: unknown): FirestoreRestValue {
  if (value === null || value === undefined) {
    return { nullValue: null };
  }
  if (typeof value === 'boolean') {
    return { booleanValue: value };
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return { integerValue: '0' };
    }
    if (Number.isInteger(value) && Number.isSafeInteger(value)) {
      return { integerValue: String(value) };
    }
    return { doubleValue: value };
  }
  if (typeof value === 'string') {
    return { stringValue: value };
  }
  if (Array.isArray(value)) {
    return {
      arrayValue: {
        values: value
          .filter((item) => item !== undefined)
          .map((item) => toFirestoreValue(item)),
      },
    };
  }
  if (typeof value === 'object') {
    const fields: Record<string, FirestoreRestValue> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

function fromFirestoreValue(value: FirestoreRestValue | undefined): unknown {
  if (!value) return null;
  if ('nullValue' in value) return null;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('stringValue' in value) return value.stringValue;
  if ('timestampValue' in value) return value.timestampValue;
  if ('arrayValue' in value) {
    return (value.arrayValue?.values ?? []).map((item) =>
      fromFirestoreValue(item)
    );
  }
  if ('mapValue' in value) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value.mapValue?.fields ?? {})) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return null;
}

function toFirestoreFields(
  obj: Record<string, unknown>
): Record<string, FirestoreRestValue> {
  const fields: Record<string, FirestoreRestValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    fields[k] = toFirestoreValue(v);
  }
  return fields;
}

async function getIdToken(user?: User | null): Promise<string> {
  const target = user ?? auth.currentUser;
  if (!target) {
    throw new Error('Usuário não autenticado.');
  }
  return target.getIdToken();
}

async function firestoreRestFetch(
  url: string,
  init: RequestInit,
  label: string
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SYNC_REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(
        `Tempo esgotado (${Math.round(SYNC_REQUEST_TIMEOUT_MS / 1000)}s) em ${label}.`
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function parseFirestoreRestError(res: Response): Promise<{
  httpStatus: number;
  status: string;
  message: string;
}> {
  let status = '';
  let message = `HTTP ${res.status}`;
  try {
    const json = (await res.json()) as {
      error?: { status?: string; message?: string };
    };
    status = json?.error?.status ?? '';
    message = json?.error?.message ?? message;
  } catch {
    // keep default HTTP status message
  }
  return { httpStatus: res.status, status, message };
}

function createRestError(info: {
  httpStatus: number;
  status: string;
  message: string;
}): Error {
  if (info.httpStatus === 429 || info.status === 'RESOURCE_EXHAUSTED') {
    return new Error(`RESOURCE_EXHAUSTED (429): ${info.message}`);
  }
  if (info.httpStatus === 403 || info.status === 'PERMISSION_DENIED') {
    return new Error(`PERMISSION_DENIED: ${info.message}`);
  }
  return new Error(
    info.status ? `${info.status} (${info.httpStatus}): ${info.message}` : info.message
  );
}

export async function ensureUserProfileDoc(user: User): Promise<void> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const email = (user.email || `${uid}@google.user`).slice(0, 254);
  const displayName = (
    user.displayName ||
    email.split('@')[0] ||
    'Usuário'
  ).slice(0, 120);
  const photoURL = (user.photoURL || '').slice(0, 500);

  let token = '';
  try {
    token = await getIdToken(user);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  let exists = false;
  let existingData: Record<string, unknown> | null = null;
  try {
    const res = await firestoreRestFetch(
      `${FIRESTORE_DOCUMENTS_BASE}/${userPath}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
      'verificação de perfil'
    );
    if (res.status === 404) {
      exists = false;
    } else if (res.ok) {
      exists = true;
      const docJson = (await res.json()) as {
        fields?: Record<string, FirestoreRestValue>;
      };
      if (docJson.fields) {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(docJson.fields)) {
          out[k] = fromFirestoreValue(v);
        }
        existingData = out;
      }
    } else {
      const info = await parseFirestoreRestError(res);
      throw createRestError(info);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  // Skip redundant writes when profile document already matches (saves Firestore write quota)
  if (
    exists &&
    existingData &&
    existingData.email === email &&
    existingData.displayName === displayName &&
    existingData.photoURL === photoURL
  ) {
    return;
  }

  const docName = `${FIRESTORE_DOC_NAME_PREFIX}/${userPath}`;
  if (!exists) {
    try {
      const res = await firestoreRestFetch(
        `${FIRESTORE_DOCUMENTS_BASE}:commit`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            writes: [
              {
                update: {
                  name: docName,
                  fields: toFirestoreFields({
                    ownerId: uid,
                    email,
                    displayName,
                    photoURL,
                  }),
                },
                currentDocument: { exists: false },
                updateTransforms: [
                  { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
                  { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
                ],
              },
            ],
          }),
        },
        'criação de perfil'
      );
      if (!res.ok) {
        const info = await parseFirestoreRestError(res);
        throw createRestError(info);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }
  } else {
    try {
      const res = await firestoreRestFetch(
        `${FIRESTORE_DOCUMENTS_BASE}:commit`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            writes: [
              {
                update: {
                  name: docName,
                  fields: toFirestoreFields({
                    email,
                    displayName,
                    photoURL,
                  }),
                },
                updateMask: {
                  fieldPaths: ['email', 'displayName', 'photoURL'],
                },
                currentDocument: { exists: true },
                updateTransforms: [
                  { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
                ],
              },
            ],
          }),
        },
        'atualização de perfil'
      );
      if (!res.ok) {
        const info = await parseFirestoreRestError(res);
        throw createRestError(info);
      }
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
    const token = await getIdToken();
    const res = await firestoreRestFetch(
      `${FIRESTORE_DOCUMENTS_BASE}/users/${uid}:runQuery`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'syncSections' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'ownerId' },
                op: 'EQUAL',
                value: { stringValue: uid },
              },
            },
            limit: 10,
          },
        }),
      },
      'leitura dos dados da nuvem'
    );
    if (!res.ok) {
      const info = await parseFirestoreRestError(res);
      throw createRestError(info);
    }

    const rows = (await res.json()) as Array<{
      document?: {
        name?: string;
        fields?: Record<string, FirestoreRestValue>;
      };
    }>;

    for (const row of rows) {
      const docData = row.document;
      if (!docData?.name || !docData.fields) continue;
      const id = docData.name.split('/').pop() as SyncSectionId;
      if (!SYNC_SECTION_IDS.includes(id)) continue;
      const payloadVal = fromFirestoreValue(docData.fields.payload);
      const revVal = fromFirestoreValue(docData.fields.clientRev);
      if (payloadVal && typeof payloadVal === 'object' && !Array.isArray(payloadVal)) {
        result.set(id, {
          payload: payloadVal as Record<string, unknown>,
          clientRev: typeof revVal === 'number' ? revVal : 0,
        });
      }
    }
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
  const docName = `${FIRESTORE_DOC_NAME_PREFIX}/${docPath}`;
  const cleanedPayload = stripUndefinedForFirestore(payload);
  const token = await getIdToken();

  const tryWrite = async (mode: 'update' | 'create') => {
    const writeBody =
      mode === 'update'
        ? {
            update: {
              name: docName,
              fields: toFirestoreFields({
                clientRev,
                payload: cleanedPayload,
              }),
            },
            updateMask: {
              fieldPaths: ['clientRev', 'payload'],
            },
            currentDocument: { exists: true },
            updateTransforms: [
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          }
        : {
            update: {
              name: docName,
              fields: toFirestoreFields({
                ownerId: uid,
                section,
                clientRev,
                payload: cleanedPayload,
              }),
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          };

    const res = await firestoreRestFetch(
      `${FIRESTORE_DOCUMENTS_BASE}:commit`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ writes: [writeBody] }),
      },
      `salvamento de "${section}"`
    );

    if (!res.ok) {
      const info = await parseFirestoreRestError(res);
      return { ok: false as const, info };
    }
    return { ok: true as const };
  };

  if (existsRemotely) {
    try {
      const res = await tryWrite('update');
      if (res.ok) return;
      const isMissing =
        res.info.status === 'NOT_FOUND' ||
        (res.info.status === 'FAILED_PRECONDITION' &&
          res.info.message.toLowerCase().includes('no document to update'));
      if (!isMissing) {
        throw createRestError(res.info);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, docPath);
    }
  }

  try {
    const res = await tryWrite('create');
    if (res.ok) return;
    if (res.info.status === 'ALREADY_EXISTS') {
      const retryRes = await tryWrite('update');
      if (retryRes.ok) return;
      throw createRestError(retryRes.info);
    }
    throw createRestError(res.info);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }
}
