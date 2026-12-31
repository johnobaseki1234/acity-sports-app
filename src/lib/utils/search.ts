// Normalize rejected requests to the same shape as a failed Supabase read.
// A failure in one category should not hide results from the other two.
export async function searchCategory<T>(request: PromiseLike<{ data: T | null; error: unknown }>) {
  try {
    return await request;
  } catch {
    return { data: null, error: true };
  }
}
