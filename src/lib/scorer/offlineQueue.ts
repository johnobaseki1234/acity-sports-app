const DB_NAME = "fenrix-scorer";
const STORE = "pending_events";
const DB_VERSION = 1;

export interface QueuedEvent {
  id?: number;
  tempId: string;
  attempted?: boolean;
  matchId: string;
  payload: {
    match_id: string;
    event_type: string;
    team_id: string;
    player_id: string | null;
    assist_player_id: string | null;
    period: number;
    match_minute: number | null;
    details: Record<string, unknown> | null;
  };
  scoreEffect: { isHome: boolean; value: number } | null;
  createdAt: string;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function changeQueue<T>(change: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDB();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const req = change(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error ?? new Error("Queue transaction aborted"));
    });
  } finally { db.close(); }
}

export async function enqueue(event: Omit<QueuedEvent, "id">): Promise<number> {
  return Number(await changeQueue(store => store.add(event)));
}

export async function markAttempted(event: QueuedEvent) {
  await changeQueue(store => store.put({ ...event, attempted: true }));
}

export async function getQueue(matchId: string): Promise<QueuedEvent[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => {
      resolve((req.result as QueuedEvent[]).filter((e) => e.matchId === matchId));
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export async function dequeue(id: number): Promise<void> {
  await changeQueue(store => store.delete(id));
}
