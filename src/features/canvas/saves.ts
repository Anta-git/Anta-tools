/** Canvases saved in this browser. They never leave it, so another browser won't have them. */
import type { Copy } from './client';

export interface Save extends Copy {
  /** The canvas's name in its address. Saving it again replaces the last save. */
  name: string;
  savedAt: number;
  /** A data URL. */
  thumbnail: string;
}

const STORE = 'canvases';

function answer<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => { resolve(request.result); };
    request.onerror = () => { reject(request.error ?? new Error('The browser refused')); };
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const opening = indexedDB.open('anta-canvas', 1);
  opening.onupgradeneeded = () => { opening.result.createObjectStore(STORE, { keyPath: 'name' }); };
  const db = await answer(opening);
  try {
    const transaction = db.transaction(STORE, mode);
    const result = await answer(run(transaction.objectStore(STORE)));
    if (mode === 'readwrite') {
      // Only now is it on disk. A full disk is reported here and not before.
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => { resolve(); };
        transaction.onabort = () => { reject(transaction.error ?? new Error('The browser refused')); };
      });
    }
    return result;
  } finally {
    db.close();
  }
}

export const readSave = (name: string) =>
  withStore<Save | undefined>('readonly', (store) => store.get(name) as IDBRequest<Save | undefined>);

export const writeSave = (save: Save) => withStore('readwrite', (store) => store.put(save));

export const deleteSave = (name: string) => withStore('readwrite', (store) => store.delete(name));

export async function listSaves(): Promise<Save[]> {
  const saves = await withStore('readonly', (store) => store.getAll() as IDBRequest<Save[]>);
  return saves.sort((a, b) => b.savedAt - a.savedAt);
}
