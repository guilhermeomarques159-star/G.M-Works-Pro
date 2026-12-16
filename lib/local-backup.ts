'use client';

import JSZip from 'jszip';
import { loadLettersFromDb } from './letters-storage';

const STORAGE_KEYS = {
  mainState: 'gm_works_pro_state_v2',
  avCustomTexts: 'gm_works_pro_av_custom_texts_v1',
  avMeetingTime: 'gm_works_pro_av_meeting_time_v1',
  s99Overrides: 'gm_works_pro_s99_overrides_v1',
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
  const dismissedSyncArr = safeParseJSON(rawDismissedSync);
  const letters = await loadLettersFromDb();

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
      [STORAGE_KEYS.dismissedSyncArr]: dismissedSyncArr,
      [STORAGE_KEYS.announcementsHtml]: rawAnnouncementsHtml,
      [STORAGE_KEYS.announcementsLocked]: rawAnnouncementsLocked,
    },
    lettersMetadata: letters.map((l) => ({
      id: l.id,
      fileName: l.fileName,
      title: l.title,
      addedAt: l.addedAt,
      pageCount: l.pageCount,
      read: l.read,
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
          externalCoordinators: mainState.externalCoordinators ?? [],
          avCustomTexts: avCustomTexts ?? {},
          avMeetingTime: rawAvMeetingTime ?? null,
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

  if (letters.length > 0) {
    const lettersFolder = rootFolder.folder('cartas-pdf');
    if (lettersFolder) {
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
        lettersFolder.file(finalName, letter.pdfBytes);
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
