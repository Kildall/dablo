/**
 * Case-insensitive substring filter (on the trimmed query) over servers,
 * sorted by name and capped at `limit`.
 */
export function filterInviteTargets<T extends { id: string; name: string }>(
  servers: T[],
  query: string,
  limit = 10,
): T[] {
  const q = query.trim().toLowerCase();
  const sorted = [...servers].sort((a, b) => a.name.localeCompare(b.name));
  const filtered = q
    ? sorted.filter((s) => s.name.toLowerCase().includes(q))
    : sorted;
  return filtered.slice(0, limit);
}
