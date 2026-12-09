const DATABASE = 'munchmetrics-wrapped';
const STORE = 'videos';
const VERSION = 1;
const LATEST_VIDEO = 'latest';

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error('Local video storage is unavailable in this browser.'));
      return;
    }

    const request = indexedDB.open(DATABASE, VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) {
        database.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error || new Error('Could not open local video storage.'));
    request.onblocked = () => reject(new Error('Local video storage is busy.'));
  });
}

export async function saveWrappedVideo(video) {
  const database = await openDatabase();
  try {
    await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE, 'readwrite');
      transaction.objectStore(STORE).put({
        ...video,
        id: LATEST_VIDEO,
        savedAt: Date.now(),
      });
      transaction.oncomplete = resolve;
      transaction.onerror = () =>
        reject(transaction.error || new Error('Could not save the recap video.'));
      transaction.onabort = () =>
        reject(transaction.error || new Error('Saving the recap video was interrupted.'));
    });
  } finally {
    database.close();
  }
}

export async function loadSavedWrappedVideo() {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = database
        .transaction(STORE, 'readonly')
        .objectStore(STORE)
        .get(LATEST_VIDEO);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () =>
        reject(request.error || new Error('Could not read the saved recap video.'));
    });
  } finally {
    database.close();
  }
}
