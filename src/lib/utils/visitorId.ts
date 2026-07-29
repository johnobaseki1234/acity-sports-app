const STORAGE_KEY = "fenrix_visitor_id";

/** A stable per-browser id for anonymous follows/notifications — there's no
 * fan login system, so this stands in for a user id. See supabase/user-follows.sql. */
export function getVisitorId(): string {
  if (typeof window === "undefined") return "";
  let id = localStorage.getItem(STORAGE_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(STORAGE_KEY, id);
  }
  return id;
}
