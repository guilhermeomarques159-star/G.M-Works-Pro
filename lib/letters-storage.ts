export interface CongregationLetterRecord {
  id: string;
  fileName: string;
  title: string;
  addedAt: string;
  pageCount: number;
  pages: string[];
  read: boolean;
  pdfBytes: ArrayBuffer;
}

const DB_NAME = 'gm_works_pro_letters_db';
const DB_VERSION = 1;
const STORE_NAME = 'letters';

function openLettersDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB não suportado'));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Erro ao abrir banco local'));
  });
}

export async function loadLettersFromDb(): Promise<CongregationLetterRecord[]> {
  try {
    const db = await openLettersDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();

      req.onsuccess = () => {
        const items = (req.result as CongregationLetterRecord[]) || [];
        items.sort((a, b) => a.addedAt.localeCompare(b.addedAt));
        resolve(items);
      };
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    return [];
  }
}

export async function saveLetterToDb(
  letter: CongregationLetterRecord
): Promise<void> {
  try {
    const db = await openLettersDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(letter);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    // Ignore storage errors if running in restricted browser mode
  }
}

export async function updateLetterReadInDb(
  id: string,
  read: boolean
): Promise<void> {
  try {
    const db = await openLettersDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = getReq.result as CongregationLetterRecord | undefined;
        if (existing) {
          store.put({ ...existing, read });
        }
        resolve();
      };
      getReq.onerror = () => reject(getReq.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    // Ignore storage errors
  }
}

export async function deleteLetterFromDb(id: string): Promise<void> {
  try {
    const db = await openLettersDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    // Ignore storage errors
  }
}

export async function clearAllLettersFromDb(): Promise<void> {
  try {
    const db = await openLettersDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    // Ignore storage errors
  }
}
