/**
 * Filters and sorts customer reviews for either public display (approved-only,
 * latest N) or admin moderation (all statuses, newest submissions first).
 */
export function selectReviews(
  list,
  { onlyApproved = true, maxItems = null } = {}
) {
  const items = Array.isArray(list) ? list : [];
  const filtered = onlyApproved
    ? items.filter((r) => r && r.status === 'approved')
    : items.filter(Boolean);

  const sorted = [...filtered].sort((a, b) => {
    const aKey = String(
      (onlyApproved ? a.approvedAt || a.createdAt : a.createdAt) || ''
    );
    const bKey = String(
      (onlyApproved ? b.approvedAt || b.createdAt : b.createdAt) || ''
    );
    return bKey.localeCompare(aKey);
  });

  return maxItems ? sorted.slice(0, maxItems) : sorted;
}
