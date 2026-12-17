'use client';

import JSZip from 'jszip';
import {
  clearAllLettersFromDb,
  CongregationLetterRecord,
  loadLettersFromDb,
  saveLetterToDb,
} from './letters-storage';

const STORAGE_KEYS = {
  mainState: 'gm_works_pro_state_v2',
  avCustomTexts: 'gm_works_pro_av_custom_texts_v1',
  avMeetingTime: 'gm_works_pro_av_meeting_time_v1',
  s99Overrides: 'gm_works_pro_s99_overrides_v1',
  songsOverrides: 'gm_works_pro_songs_overrides_v1',
  dismissedSyncArr: 'gm_works_pro_dismissed_sync_arr_v1',
  announcementsHtml: 'gm-works-pro-congregation-announcements-v1',
  announcementsLocked: 'gm-works-pro-congregation-announcements-locked-v1',
} as const;

interface WritableStreamLike {
  write: (data: Blob | BufferSource | string) => Promise<void>;
  close: () => Promise<void>;
}

interface BackupFileHandleLike {
  kind: 'file';
  name: string;
  createWritable: () => Promise<WritableStreamLike>;
}

interface BackupDirectoryHandleLike {
  kind: 'directory';
  name: string;
  getFileHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<BackupFileHandleLike>;
}

interface OpenFileHandleLike {
  kind: 'file';
  name: string;
  getFile: () => Promise<File>;
}

interface WindowWithBackupPickers extends Window {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
  }) => Promise<BackupDirectoryHandleLike>;
  showSaveFilePicker?: (options?: {
    id?: string;
    suggestedName?: string;
    types?: {
      description?: string;
      accept: Record<string, string[]>;
    }[];
  }) => Promise<BackupFileHandleLike>;
  showOpenFilePicker?: (options?: {
    id?: string;
    multiple?: boolean;
    types?: {
      description?: string;
      accept: Record<string, string[]>;
    }[];
  }) => Promise<OpenFileHandleLike[]>;
}

export type LocalBackupResult =
  | {
      status: 'saved_in_folder';
      destinationFolder: string;
      backupFolderName: string;
      zipFileName: string;
    }
  | {
      status: 'saved_with_picker';
      backupFolderName: string;
      zipFileName: string;
    }
  | {
      status: 'downloaded';
      backupFolderName: string;
      zipFileName: string;
    }
  | {
      status: 'cancelled';
    };

export function formatBackupFolderName(date: Date = new Date()): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  return `${day}-${month}-${year}_${hours}-${minutes}-${seconds}`;
}

function safeParseJSON(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function sanitizeFileName(name: string, fallback: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

async function buildBackupZipBlob(
  backupFolderName: string,
  now: Date
): Promise<Blob> {
  const zip = new JSZip();
  // Tudo fica estritamente dentro desta pasta raiz com a data e hora atual
  const rootFolder = zip.folder(backupFolderName);
  if (!rootFolder) {
    throw new Error('Não foi possível criar a pasta do backup no arquivo ZIP.');
  }

  const rawMainState =
    typeof window !== 'undefined'
      ? window.localStorage.getItem(STORAGE_KEYS.mainState)
      : null;
  const rawAvCustomTexts =
    typeof window !== 'undefined'
      ? window.localStorage.getItem(STORAGE_KEYS.avCustomTexts)
      : null;
  const rawAvMeetingTime =
    typeof window !== 'undefined'
      ? window.localStorage.getItem(STORAGE_KEYS.avMeetingTime)
      : null;
  const rawS99Overrides =
    typeof window !== 'undefined'
      ? window.localStorage.getItem(STORAGE_KEYS.s99Overrides)
      : null;
  const rawSongsOverrides =
    typeof window !== 'undefined'
      ? window.localStorage.getItem(STORAGE_KEYS.songsOverrides)
      : null;
  const rawDismissedSync =
    typeof window !== 'undefined'
      ? window.localStorage.getItem(STORAGE_KEYS.dismissedSyncArr)
      : null;
  const rawAnnouncementsHtml =
    typeof window !== 'undefined'
      ? window.localStorage.getItem(STORAGE_KEYS.announcementsHtml)
      : null;
  const rawAnnouncementsLocked =
    typeof window !== 'undefined'
      ? window.localStorage.getItem(STORAGE_KEYS.announcementsLocked)
      : null;

  const mainState = safeParseJSON(rawMainState) as Record<string, unknown> | null;
  const avCustomTexts = safeParseJSON(rawAvCustomTexts);
  const s99Overrides = safeParseJSON(rawS99Overrides);
  const songsOverrides = safeParseJSON(rawSongsOverrides);
  const dismissedSyncArr = safeParseJSON(rawDismissedSync);
  const letters = await loadLettersFromDb();

  const preparedLetters: {
    record: CongregationLetterRecord;
    zipPdfName: string;
  }[] = [];
  if (letters.length > 0) {
    const usedNames = new Set<string>();
    for (let i = 0; i < letters.length; i++) {
      const letter = letters[i];
      const base = sanitizeFileName(
        letter.fileName || letter.title || `carta-${i + 1}.pdf`,
        `carta-${i + 1}.pdf`
      );
      const withExt = base.toLowerCase().endsWith('.pdf')
        ? base
        : `${base}.pdf`;
      let finalName = withExt;
      let counter = 2;
      while (usedNames.has(finalName.toLowerCase())) {
        const stem = withExt.slice(0, -4);
        finalName = `${stem}_${counter}.pdf`;
        counter++;
      }
      usedNames.add(finalName.toLowerCase());
      preparedLetters.push({ record: letter, zipPdfName: finalName });
    }
  }

  const fullBackupSnapshot = {
    app: 'G.M Works Pro',
    backupFolder: backupFolderName,
    createdAtISO: now.toISOString(),
    createdAtLocal: now.toLocaleString('pt-BR'),
    localStorage: {
      [STORAGE_KEYS.mainState]: mainState,
      [STORAGE_KEYS.avCustomTexts]: avCustomTexts,
      [STORAGE_KEYS.avMeetingTime]: rawAvMeetingTime,
      [STORAGE_KEYS.s99Overrides]: s99Overrides,
      [STORAGE_KEYS.songsOverrides]: songsOverrides,
      [STORAGE_KEYS.dismissedSyncArr]: dismissedSyncArr,
      [STORAGE_KEYS.announcementsHtml]: rawAnnouncementsHtml,
      [STORAGE_KEYS.announcementsLocked]: rawAnnouncementsLocked,
    },
    lettersMetadata: preparedLetters.map(({ record, zipPdfName }) => ({
      id: record.id,
      fileName: record.fileName,
      zipPdfName,
      title: record.title,
      addedAt: record.addedAt,
      pageCount: record.pageCount,
      read: record.read,
    })),
  };

  rootFolder.file(
    'backup-completo.json',
    JSON.stringify(fullBackupSnapshot, null, 2)
  );

  if (mainState && typeof mainState === 'object') {
    rootFolder.file(
      'presidente-reunioes.json',
      JSON.stringify(
        {
          meetings: mainState.meetings ?? null,
          reports: mainState.reports ?? [],
          selectedWeekKey: mainState.selectedWeekKey ?? null,
          savedWeeks: mainState.savedWeeks ?? [],
          savedExtractions: mainState.savedExtractions ?? [],
          s99Overrides: s99Overrides ?? null,
        },
        null,
        2
      )
    );

    rootFolder.file(
      'coordenador-oradores.json',
      JSON.stringify(
        {
          homeCongregation: mainState.homeCongregation ?? '',
          localSpeakers: mainState.localSpeakers ?? [],
          talkArrangements: mainState.talkArrangements ?? [],
          speakerSpreadsheetRows: mainState.speakerSpreadsheetRows ?? [],
          spreadsheetYears: mainState.spreadsheetYears ?? [],
          arrangementYears: mainState.arrangementYears ?? [],
          externalCoordinators: mainState.externalCoordinators ?? [],
          avCustomTexts: avCustomTexts ?? {},
          avMeetingTime: rawAvMeetingTime ?? null,
          songsOverrides: songsOverrides ?? null,
        },
        null,
        2
      )
    );

    rootFolder.file(
      'pastoreio.json',
      JSON.stringify(
        {
          pastoreioFamilies: mainState.pastoreioFamilies ?? [],
          pastoreioPeople: mainState.pastoreioPeople ?? [],
          pastoreioVisits: mainState.pastoreioVisits ?? [],
        },
        null,
        2
      )
    );

    rootFolder.file(
      'preferencias.json',
      JSON.stringify(
        {
          settings: mainState.settings ?? null,
        },
        null,
        2
      )
    );
  }

  if (rawAnnouncementsHtml && rawAnnouncementsHtml.trim()) {
    rootFolder.file(
      'anuncios-congregacao.html',
      `<!DOCTYPE html>\n<html lang="pt-BR">\n<head><meta charset="utf-8"><title>Anúncios da Congregação</title></head>\n<body>\n${rawAnnouncementsHtml}\n</body>\n</html>`
    );
  }

  if (preparedLetters.length > 0) {
    const lettersFolder = rootFolder.folder('cartas-pdf');
    if (lettersFolder) {
      for (const item of preparedLetters) {
        lettersFolder.file(item.zipPdfName, item.record.pdfBytes);
      }
    }
  }

  return zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

function triggerBrowserDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 15_000);
}

export async function createAndSaveLocalBackup(): Promise<LocalBackupResult> {
  if (typeof window === 'undefined') {
    throw new Error('Backup disponível apenas no navegador.');
  }

  const now = new Date();
  const backupFolderName = formatBackupFolderName(now);
  const zipFileName = `${backupFolderName}.zip`;
  const win = window as WindowWithBackupPickers;

  let targetDirHandle: BackupDirectoryHandleLike | null = null;
  let targetFileHandle: BackupFileHandleLike | null = null;

  // 1. Tenta seletor nativo de pasta (mantendo o gesto do usuário imediatamente)
  if (typeof win.showDirectoryPicker === 'function') {
    try {
      targetDirHandle = await win.showDirectoryPicker({
        id: 'gm-works-local-backup',
        mode: 'readwrite',
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'AbortError') {
        return { status: 'cancelled' };
      }
      // SecurityError (iframe) ou NotAllowedError -> tenta próximo método
      targetDirHandle = null;
    }
  }

  // 2. Fallback para seletor "Salvar como" se seletor de pasta não estiver disponível
  if (!targetDirHandle && typeof win.showSaveFilePicker === 'function') {
    try {
      targetFileHandle = await win.showSaveFilePicker({
        id: 'gm-works-local-backup-file',
        suggestedName: zipFileName,
        types: [
          {
            description: 'Pasta compactada (ZIP)',
            accept: { 'application/zip': ['.zip'] },
          },
        ],
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'AbortError') {
        return { status: 'cancelled' };
      }
      targetFileHandle = null;
    }
  }

  const zipBlob = await buildBackupZipBlob(backupFolderName, now);

  if (targetDirHandle) {
    try {
      const fileHandle = await targetDirHandle.getFileHandle(zipFileName, {
        create: true,
      });
      const writable = await fileHandle.createWritable();
      await writable.write(zipBlob);
      await writable.close();
      return {
        status: 'saved_in_folder',
        destinationFolder: targetDirHandle.name,
        backupFolderName,
        zipFileName,
      };
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'AbortError') {
        return { status: 'cancelled' };
      }
      // Fallback para download caso a pasta escolhida não permita escrita direta
    }
  }

  if (targetFileHandle) {
    try {
      const writable = await targetFileHandle.createWritable();
      await writable.write(zipBlob);
      await writable.close();
      return {
        status: 'saved_with_picker',
        backupFolderName,
        zipFileName: targetFileHandle.name || zipFileName,
      };
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'AbortError') {
        return { status: 'cancelled' };
      }
    }
  }

  triggerBrowserDownload(zipBlob, zipFileName);
  return {
    status: 'downloaded',
    backupFolderName,
    zipFileName,
  };
}

interface BackupLetterMeta {
  id?: string;
  fileName?: string;
  zipPdfName?: string;
  title?: string;
  addedAt?: string;
  pageCount?: number;
  read?: boolean;
}

export interface ParsedLocalBackup {
  sourceFileName: string;
  backupFolderLabel: string;
  createdAtLabel: string;
  storageValues: Record<string, string | null>;
  letters: CongregationLetterRecord[];
}

export async function pickBackupFileWithNativeApi(): Promise<
  | { status: 'picked'; file: File }
  | { status: 'cancelled' }
  | { status: 'fallback_needed' }
> {
  if (typeof window === 'undefined') return { status: 'fallback_needed' };
  const picker = (window as WindowWithBackupPickers).showOpenFilePicker;
  if (typeof picker !== 'function') {
    return { status: 'fallback_needed' };
  }

  try {
    const handles = await picker({
      id: 'gm-works-local-backup-restore',
      multiple: false,
      types: [
        {
          description: 'Arquivo de backup (.zip ou .json)',
          accept: {
            'application/zip': ['.zip'],
            'application/json': ['.json'],
          },
        },
      ],
    });
    const first = handles[0];
    if (!first) return { status: 'cancelled' };
    const file = await first.getFile();
    return { status: 'picked', file };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'AbortError') {
      return { status: 'cancelled' };
    }
    return { status: 'fallback_needed' };
  }
}

function serializeStorageEntry(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'string') return val;
  return JSON.stringify(val);
}

function extractBodyFromHtmlBackup(html: string): string {
  const match = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  return (match ? match[1] : html).trim();
}

export async function parseLocalBackupFile(
  file: File
): Promise<ParsedLocalBackup> {
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith('.json')) {
    const text = await file.text();
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const lsObj =
      parsed.localStorage && typeof parsed.localStorage === 'object'
        ? (parsed.localStorage as Record<string, unknown>)
        : null;
    if (!lsObj) {
      throw new Error('Arquivo JSON de backup inválido.');
    }

    const storageValues: Record<string, string | null> = {};
    for (const key of Object.values(STORAGE_KEYS)) {
      storageValues[key] = serializeStorageEntry(lsObj[key]);
    }

    return {
      sourceFileName: file.name,
      backupFolderLabel:
        typeof parsed.backupFolder === 'string' && parsed.backupFolder
          ? parsed.backupFolder
          : file.name,
      createdAtLabel:
        typeof parsed.createdAtLocal === 'string' && parsed.createdAtLocal
          ? parsed.createdAtLocal
          : '',
      storageValues,
      letters: [],
    };
  }

  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const allEntries = Object.values(zip.files).filter((entry) => !entry.dir);

  const mainSnapshotEntry = allEntries.find((entry) =>
    /(?:^|\/)backup-completo\.json$/i.test(entry.name)
  );

  let backupFolderLabel = file.name.replace(/\.zip$/i, '');
  let createdAtLabel = '';
  const storageValues: Record<string, string | null> = {};
  let lettersMeta: BackupLetterMeta[] = [];

  if (mainSnapshotEntry) {
    const pathParts = mainSnapshotEntry.name.split('/');
    if (pathParts.length > 1 && pathParts[0]) {
      backupFolderLabel = pathParts[0];
    }

    const rawText = await mainSnapshotEntry.async('text');
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    if (typeof parsed.backupFolder === 'string' && parsed.backupFolder) {
      backupFolderLabel = parsed.backupFolder;
    }
    if (typeof parsed.createdAtLocal === 'string' && parsed.createdAtLocal) {
      createdAtLabel = parsed.createdAtLocal;
    }

    const lsObj =
      parsed.localStorage && typeof parsed.localStorage === 'object'
        ? (parsed.localStorage as Record<string, unknown>)
        : null;
    if (lsObj) {
      for (const key of Object.values(STORAGE_KEYS)) {
        storageValues[key] = serializeStorageEntry(lsObj[key]);
      }
    }

    if (Array.isArray(parsed.lettersMetadata)) {
      lettersMeta = parsed.lettersMetadata as BackupLetterMeta[];
    }
  } else {
    // Suporte caso o usuário tenha compactado apenas os arquivos JSON por módulo
    const readJsonEntry = async (pattern: RegExp) => {
      const found = allEntries.find((e) => pattern.test(e.name));
      if (!found) return null;
      if (found.name.includes('/')) {
        backupFolderLabel = found.name.split('/')[0] || backupFolderLabel;
      }
      return JSON.parse(await found.async('text')) as Record<string, unknown>;
    };

    const pres = await readJsonEntry(/(?:^|\/)presidente-reunioes\.json$/i);
    const coord = await readJsonEntry(/(?:^|\/)coordenador-oradores\.json$/i);
    const past = await readJsonEntry(/(?:^|\/)pastoreio\.json$/i);
    const pref = await readJsonEntry(/(?:^|\/)preferencias\.json$/i);
    const annEntry = allEntries.find((e) =>
      /(?:^|\/)anuncios-congregacao\.html$/i.test(e.name)
    );

    if (!pres && !coord && !past && !pref && !annEntry) {
      throw new Error(
        'O arquivo selecionado não contém dados válidos de backup do G.M Works Pro.'
      );
    }

    const reconstructedState: Record<string, unknown> = {
      ...(pres
        ? {
            meetings: pres.meetings,
            reports: pres.reports ?? [],
            selectedWeekKey: pres.selectedWeekKey ?? null,
            savedWeeks: pres.savedWeeks ?? [],
            savedExtractions: pres.savedExtractions ?? [],
          }
        : {}),
      ...(coord
        ? {
            homeCongregation: coord.homeCongregation ?? '',
            localSpeakers: coord.localSpeakers ?? [],
            talkArrangements: coord.talkArrangements ?? [],
            speakerSpreadsheetRows: coord.speakerSpreadsheetRows ?? [],
            spreadsheetYears: coord.spreadsheetYears ?? [2026, 2027, 2028, 2029],
            arrangementYears: coord.arrangementYears ?? [2026, 2027, 2028, 2029],
            externalCoordinators: coord.externalCoordinators ?? [],
          }
        : {}),
      ...(past
        ? {
            pastoreioFamilies: past.pastoreioFamilies ?? [],
            pastoreioPeople: past.pastoreioPeople ?? [],
            pastoreioVisits: past.pastoreioVisits ?? [],
          }
        : {}),
      ...(pref ? { settings: pref.settings } : {}),
    };

    storageValues[STORAGE_KEYS.mainState] = JSON.stringify(reconstructedState);
    if (coord?.avCustomTexts) {
      storageValues[STORAGE_KEYS.avCustomTexts] = serializeStorageEntry(
        coord.avCustomTexts
      );
    }
    if (typeof coord?.avMeetingTime === 'string') {
      storageValues[STORAGE_KEYS.avMeetingTime] = coord.avMeetingTime;
    }
    if (pres?.s99Overrides) {
      storageValues[STORAGE_KEYS.s99Overrides] = serializeStorageEntry(
        pres.s99Overrides
      );
    }
    if (coord?.songsOverrides) {
      storageValues[STORAGE_KEYS.songsOverrides] = serializeStorageEntry(
        coord.songsOverrides
      );
    }
    if (annEntry) {
      const htmlBody = extractBodyFromHtmlBackup(await annEntry.async('text'));
      if (htmlBody) {
        storageValues[STORAGE_KEYS.announcementsHtml] = htmlBody;
      }
    }
  }

  const pdfEntries = allEntries.filter((entry) =>
    /(?:^|\/)cartas-pdf\/[^/]+\.pdf$/i.test(entry.name)
  );

  const restoredLetters: CongregationLetterRecord[] = [];
  for (let i = 0; i < pdfEntries.length; i++) {
    const entry = pdfEntries[i];
    const baseName = entry.name.split('/').pop() || `carta-${i + 1}.pdf`;
    const matchedMeta =
      lettersMeta.find(
        (m) =>
          m.zipPdfName?.toLowerCase() === baseName.toLowerCase() ||
          sanitizeFileName(m.fileName || '', '').toLowerCase() ===
            baseName.toLowerCase()
      ) ?? lettersMeta[i];

    const pdfBytes = await entry.async('arraybuffer');
    restoredLetters.push({
      id:
        matchedMeta?.id ||
        `letter-restored-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      fileName: matchedMeta?.fileName || baseName,
      title:
        matchedMeta?.title ||
        baseName.replace(/\.pdf$/i, '') ||
        `Carta ${i + 1}`,
      addedAt: matchedMeta?.addedAt || new Date().toISOString(),
      pageCount:
        typeof matchedMeta?.pageCount === 'number' ? matchedMeta.pageCount : 1,
      pages: [],
      read: Boolean(matchedMeta?.read),
      pdfBytes,
    });
  }

  return {
    sourceFileName: file.name,
    backupFolderLabel,
    createdAtLabel,
    storageValues,
    letters: restoredLetters,
  };
}

export async function applyParsedLocalBackup(
  backup: ParsedLocalBackup
): Promise<void> {
  if (typeof window === 'undefined') return;

  for (const key of Object.values(STORAGE_KEYS)) {
    const val = backup.storageValues[key];
    if (val === null || val === undefined) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, val);
    }
  }

  await clearAllLettersFromDb();
  for (const letter of backup.letters) {
    await saveLetterToDb(letter);
  }
}
