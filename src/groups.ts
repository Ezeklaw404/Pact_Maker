import type { Campaign } from './types';

export const UNGROUPED = '_none';

/** Display order of board sections: group ids plus UNGROUPED, always complete and duplicate-free. */
export function sectionOrder(c: Pick<Campaign, 'groups' | 'groupOrder'>): string[] {
  const valid = new Set([UNGROUPED, ...c.groups.map((g) => g.id)]);
  const order = [...new Set((c.groupOrder ?? []).filter((id) => valid.has(id)))];
  for (const id of valid) if (!order.includes(id)) order.push(id);
  return order;
}
