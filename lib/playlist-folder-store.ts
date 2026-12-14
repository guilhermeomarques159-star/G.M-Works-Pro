export interface StoredPlaylistFile {
  name: string;
  relativePath: string;
  lastModified: number;
  size: number;
  file: File;
}

interface PersistedPlaylistEntry {
  key: 'default';
  folderName: string;
  updatedAt: number;
  handle?: DirectoryHandleLike;
  cachedFiles?: {
    name: string;
    relativePath: string;
    lastModified: number;
    size: number;
    blob: Blob;
  }[];
}

interface PermissionDescriptorLike {
  mode?: 'read' | 'readwrite';
}

interface FileHandleLike {
  kind: 'file';
  name: string;
  getFile: () => Promise<File>;
}

interface DirectoryHandleLike {
  kind: 'directory';
  name: string;
  queryPermission?: (
    descriptor?: PermissionDescriptorLike
  ) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (
    descriptor?: PermissionDescriptorLike
  ) => Promise<'granted' | 'denied' | 'prompt'>;
  values?: () => AsyncIterable<FileHandleLike | DirectoryHandleLike>;
  entries?: () => AsyncIterable<[string, FileHandleLike | DirectoryHandleLike]>;
}

interface WindowWithDirectoryPicker extends Window {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
  }) => Promise<DirectoryHandleLike>;
}

const DB_NAME = 'gm_works_pro_playlists_v1';
const STORE_NAME = 'folder_state';
const RECORD_KEY = 'default';

function openPlaylistDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open DB'));
  });
}

async function readDbEntry(): Promise<PersistedPlaylistEntry | null> {
  try {
    const db = await openPlaylistDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(RECORD_KEY);
      req.onsuccess = () =>
        resolve((req.result as PersistedPlaylistEntry | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function writeDbEntry(entry: PersistedPlaylistEntry): Promise<void> {
  try {
    const db = await openPlaylistDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(entry);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignora falha silenciosa de IndexedDB em modos restritos
  }
}

export async function clearSavedPlaylistFolder(): Promise<void> {
  try {
    const db = await openPlaylistDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(RECORD_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore
  }
}

export function isJwlPlaylistFile(filename: string): boolean {
  return filename.trim().toLowerCase().endsWith('.jwlplaylist');
}

export async function scanDirectoryHandleForPlaylists(
  dirHandle: DirectoryHandleLike,
  prefix = '',
  depth = 0
): Promise<StoredPlaylistFile[]> {
  const collected: StoredPlaylistFile[] = [];
  if (depth > 3) return collected;

  const iterator = dirHandle.values
    ? dirHandle.values()
    : dirHandle.entries
      ? (async function* () {
          for await (const [, entry] of dirHandle.entries!()) {
            yield entry;
          }
        })()
      : null;

  if (!iterator) return collected;

  for await (const entry of iterator) {
    const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.kind === 'file') {
      if (isJwlPlaylistFile(entry.name)) {
        const file = await entry.getFile();
        collected.push({
          name: file.name,
          relativePath: relPath,
          lastModified: file.lastModified,
          size: file.size,
          file,
        });
      }
    } else if (entry.kind === 'directory') {
      const subFiles = await scanDirectoryHandleForPlaylists(
        entry,
        relPath,
        depth + 1
      );
      collected.push(...subFiles);
    }
  }

  return collected.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export function convertFileListToPlaylists(
  fileList: FileList | File[]
): { folderName: string; files: StoredPlaylistFile[] } {
  const arr = Array.from(fileList);
  let detectedFolderName = '';

  const playlists: StoredPlaylistFile[] = [];
  for (const file of arr) {
    const rel =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath ||
      file.name;
    if (!detectedFolderName && rel.includes('/')) {
      detectedFolderName = rel.split('/')[0];
    }
    if (isJwlPlaylistFile(file.name)) {
      playlists.push({
        name: file.name,
        relativePath: rel,
        lastModified: file.lastModified,
        size: file.size,
        file,
      });
    }
  }

  playlists.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

  return {
    folderName: detectedFolderName || 'Pasta selecionada',
    files: playlists,
  };
}

export async function savePlaylistFolderFiles(
  folderName: string,
  files: StoredPlaylistFile[],
  handle?: DirectoryHandleLike
): Promise<void> {
  await writeDbEntry({
    key: RECORD_KEY,
    folderName,
    updatedAt: Date.now(),
    handle,
    cachedFiles: files.slice(0, 80).map((f) => ({
      name: f.name,
      relativePath: f.relativePath,
      lastModified: f.lastModified,
      size: f.size,
      blob: f.file,
    })),
  });
}

function hydrateCachedFiles(
  cached: PersistedPlaylistEntry['cachedFiles']
): StoredPlaylistFile[] {
  if (!Array.isArray(cached)) return [];
  return cached.map((item) => ({
    name: item.name,
    relativePath: item.relativePath,
    lastModified: item.lastModified,
    size: item.size,
    file: new File([item.blob], item.name, {
      lastModified: item.lastModified,
      type: item.blob.type || 'application/octet-stream',
    }),
  }));
}

export async function loadSavedPlaylistFolder(): Promise<{
  folderName: string;
  files: StoredPlaylistFile[];
  hasHandle: boolean;
  needsPermissionRegrant: boolean;
} | null> {
  const entry = await readDbEntry();
  if (!entry) return null;

  if (entry.handle) {
    try {
      const perm = entry.handle.queryPermission
        ? await entry.handle.queryPermission({ mode: 'read' })
        : 'prompt';
      if (perm === 'granted') {
        const fresh = await scanDirectoryHandleForPlaylists(entry.handle);
        await savePlaylistFolderFiles(entry.folderName, fresh, entry.handle);
        return {
          folderName: entry.folderName,
          files: fresh,
          hasHandle: true,
          needsPermissionRegrant: false,
        };
      }
      return {
        folderName: entry.folderName,
        files: hydrateCachedFiles(entry.cachedFiles),
        hasHandle: true,
        needsPermissionRegrant: perm !== 'denied',
      };
    } catch {
      return {
        folderName: entry.folderName,
        files: hydrateCachedFiles(entry.cachedFiles),
        hasHandle: false,
        needsPermissionRegrant: false,
      };
    }
  }

  return {
    folderName: entry.folderName,
    files: hydrateCachedFiles(entry.cachedFiles),
    hasHandle: false,
    needsPermissionRegrant: false,
  };
}

export async function pickPlaylistDirectoryWithNativeApi(): Promise<
  | { status: 'picked'; folderName: string; files: StoredPlaylistFile[] }
  | { status: 'cancelled' }
  | { status: 'fallback_needed' }
> {
  if (typeof window === 'undefined') return { status: 'fallback_needed' };
  const picker = (window as WindowWithDirectoryPicker).showDirectoryPicker;
  if (typeof picker !== 'function') {
    return { status: 'fallback_needed' };
  }

  try {
    const dirHandle = await picker({
      id: 'gm-works-jwlplaylist-folder',
      mode: 'read',
    });
    const files = await scanDirectoryHandleForPlaylists(dirHandle);
    await savePlaylistFolderFiles(dirHandle.name, files, dirHandle);
    return {
      status: 'picked',
      folderName: dirHandle.name,
      files,
    };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'AbortError') {
      return { status: 'cancelled' };
    }
    // SecurityError (ex: iframe cross-origin) -> aciona fallback <input webkitdirectory>
    return { status: 'fallback_needed' };
  }
}

export async function searchSavedPlaylistFolderOnDemand(): Promise<{
  folderName: string;
  files: StoredPlaylistFile[];
} | null> {
  const entry = await readDbEntry();
  if (!entry) return null;

  if (entry.handle) {
    try {
      let perm = entry.handle.queryPermission
        ? await entry.handle.queryPermission({ mode: 'read' })
        : 'granted';
      if (perm === 'prompt' && entry.handle.requestPermission) {
        perm = await entry.handle.requestPermission({ mode: 'read' });
      }
      if (perm === 'granted') {
        const fresh = await scanDirectoryHandleForPlaylists(entry.handle);
        await savePlaylistFolderFiles(entry.folderName, fresh, entry.handle);
        return {
          folderName: entry.folderName,
          files: fresh,
        };
      }
    } catch {
      // Fallback para arquivos em cache
    }
  }

  return {
    folderName: entry.folderName,
    files: hydrateCachedFiles(entry.cachedFiles),
  };
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function findBestMatchingPlaylist(
  files: StoredPlaylistFile[],
  context: {
    dateISO: string;
    speakerLabel: string;
    themeLabel: string;
  }
): { match: StoredPlaylistFile | null; confident: boolean } {
  if (files.length === 0) {
    return { match: null, confident: false };
  }
  if (files.length === 1) {
    return { match: files[0], confident: true };
  }

  const outlineMatch = context.themeLabel.match(/\b(\d{1,3})\b/);
  const outlineNumber = outlineMatch ? outlineMatch[1] : '';

  const dateTokens: string[] = [];
  if (context.dateISO && /^\d{4}-\d{2}-\d{2}$/.test(context.dateISO)) {
    const [yyyy, mm, dd] = context.dateISO.split('-');
    dateTokens.push(
      `${yyyy}-${mm}-${dd}`,
      `${yyyy}${mm}${dd}`,
      `${dd}-${mm}-${yyyy}`,
      `${dd}_${mm}_${yyyy}`,
      `${dd}.${mm}.${yyyy}`,
      `${dd}-${mm}`,
      `${dd}_${mm}`
    );
  }

  const speakerWords = normalizeText(
    context.speakerLabel.replace(/\([^)]*\)/g, '')
  )
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);

  const themeWords = normalizeText(context.themeLabel)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !/^\d+$/.test(w));

  let best: StoredPlaylistFile | null = null;
  let bestScore = -1;

  for (const item of files) {
    const hay = normalizeText(item.relativePath || item.name);
    let score = 0;

    if (
      outlineNumber &&
      new RegExp(`(^|[^0-9])${outlineNumber}([^0-9]|$)`).test(hay)
    ) {
      score += 50;
    }

    for (const dt of dateTokens) {
      if (hay.includes(dt)) {
        score += 45;
        break;
      }
    }

    for (const word of speakerWords) {
      if (hay.includes(word)) score += 15;
    }

    for (const word of themeWords) {
      if (hay.includes(word)) score += 10;
    }

    if (score > bestScore) {
      bestScore = score;
      best = item;
    } else if (
      score === bestScore &&
      best &&
      item.lastModified > best.lastModified
    ) {
      best = item;
    }
  }

  if (best && bestScore > 0) {
    return { match: best, confident: true };
  }

  const newest = [...files].sort((a, b) => b.lastModified - a.lastModified)[0];
  return { match: newest, confident: false };
}
