/** Client-side notification inbox — reads the IndexedDB store the service
 * worker's `push` handler writes to (see public/sw.js). There is no
 * server-side notifications table, so this is the only record of what was
 * pushed; it only ever holds the last 10 entries. */

export type InboxItem = {
  id: string;
  title: string;
  body: string;
  url: string;
  ts: number;
  read: boolean;
};

const DB_NAME = "fenrix-notifications";
const STORE = "items";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) {
        req.result.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getInboxItems(): Promise<InboxItem[]> {
  if (typeof indexedDB === "undefined") return [];
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
    req.onsuccess = () => resolve((req.result as InboxItem[]).sort((a, b) => b.ts - a.ts));
    req.onerror = () => reject(req.error);
  });
}

export async function markAllRead(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const db = await openDb();
  const tx = db.transaction(STORE, "readwrite");
  const store = tx.objectStore(STORE);
  const req = store.getAll();
  await new Promise<void>((resolve, reject) => {
    req.onsuccess = () => {
      for (const item of req.result as InboxItem[]) {
        if (!item.read) store.put({ ...item, read: true });
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Live updates from the SW's push handler — fires as pushes arrive while a
 * tab is open, so the bell badge doesn't need to poll IndexedDB. */
export function subscribeToInbox(onItem: (item: InboxItem) => void): () => void {
  if (typeof BroadcastChannel === "undefined") return () => {};
  const bc = new BroadcastChannel("fenrix-notifications");
  const handler = (e: MessageEvent) => {
    if (e.data?.type === "new" && e.data.item) onItem(e.data.item as InboxItem);
  };
  bc.addEventListener("message", handler);
  return () => {
    bc.removeEventListener("message", handler);
    bc.close();
  };
}
