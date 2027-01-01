// The suggested looks the user said no to (/rejected-looks), for the recommendation
// system. The Stylist page does not suggest them again.

import { apiRequest } from './api';

export type RejectionReason = 'colors' | 'combination' | 'piece' | 'style';

/** The same pieces, in any order, give the same key. */
export function lookKey(itemIds: string[]): string {
  return [...itemIds].sort().join(' ');
}

export async function fetchRejectedLookKeys(): Promise<Set<string>> {
  const { data } = await apiRequest<{ data: { item_ids: string[] }[] }>('/rejected-looks/');
  return new Set(data.map((look) => lookKey(look.item_ids)));
}

export async function rejectLook(
  itemIds: string[],
  reason: RejectionReason | null,
  request: string | null,
): Promise<void> {
  await apiRequest('/rejected-looks/', {
    method: 'PUT',
    json: { item_ids: itemIds, reason, request },
  });
}
