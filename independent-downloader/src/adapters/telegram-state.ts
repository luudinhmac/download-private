import { isRecord } from '../shared/protocol';

/** Legacy Web A cache contract. Never return the complete record to the extension. */
export async function aState(): Promise<Record<string, unknown>> {
  const databases = await indexedDB.databases();
  if (!databases.some(db => db.name === 'tt-data')) throw new Error('Telegram A state database unavailable');
  const state: unknown = await new Promise((resolve, reject) => {
    const request = indexedDB.open('tt-data');
    request.onupgradeneeded = () => { request.transaction?.abort(); reject(new Error('State database changed')); };
    request.onerror = () => reject(new Error('Unable to read Telegram A state'));
    request.onblocked = () => reject(new Error('Telegram A database is busy'));
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('store')) { db.close(); reject(new Error('Unsupported Telegram A state')); return; }
      const transaction = db.transaction('store', 'readonly'); const read = transaction.objectStore('store').get('tt-global-state');
      read.onsuccess = () => resolve(read.result); read.onerror = () => reject(new Error('Unable to read selected message'));
      transaction.oncomplete = () => db.close();
      transaction.onabort = () => { db.close(); reject(new Error('State read aborted')); };
    };
  });
  if (!isRecord(state)) throw new Error('Unsupported Telegram A state');
  return state;
}
