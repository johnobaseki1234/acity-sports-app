import { getQueue } from "./offlineQueue";

export async function controlBlockReason(matchId: string, online: boolean): Promise<string | null> {
  if (!online) return "Reconnect before changing the match or period.";
  try {
    if ((await getQueue(matchId)).length) {
      return "Unsynced events remain on this device. Sync or review them before continuing.";
    }
  } catch {
    return "Could not check saved events. Keep this tab open and check browser storage.";
  }
  return null;
}
