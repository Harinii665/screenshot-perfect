// These private fictional workspaces use a bounded, paginated snapshot. Do not
// silently treat the first PostgREST page as the full set of authorised records.
export const PORTAL_RECORD_LIMIT = 2000;
const PAGE_SIZE = 500;

export async function readPortalRecords<T>(
  fetchPage: (
    from: number,
    to: number,
  ) => PromiseLike<{
    data: T[] | null;
    count: number | null;
    error: { message: string } | null;
  }>,
  limit = PORTAL_RECORD_LIMIT,
): Promise<{ rows: T[]; total: number }> {
  const rows: T[] = [];
  let total = 0;
  while (rows.length < limit) {
    const offset = rows.length;
    const result = await fetchPage(offset, Math.min(offset + PAGE_SIZE, limit) - 1);
    if (result.error || !result.data || result.count === null) {
      throw new Error("Your workspace records could not be loaded.");
    }
    total = result.count;
    rows.push(...result.data);
    if (rows.length >= total) break;
    if (result.data.length === 0) {
      throw new Error("Your workspace records changed while loading. Refresh and try again.");
    }
  }
  return { rows, total };
}
