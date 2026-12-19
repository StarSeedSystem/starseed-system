import type { CalendarItem, CalendarLayer } from '@/contexts/calendar-context';

export const CALENDAR_ITEMS_KEY = 'starseed.calendario.items.v1';

export function isOwnItem(item: CalendarItem): boolean {
  return item.layer !== 'externa' && !item.origenExterno;
}

function getStorage(): Storage | null {
  if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  if (typeof globalThis !== 'undefined' && (globalThis as { localStorage?: Storage }).localStorage) {
    return (globalThis as { localStorage: Storage }).localStorage;
  }
  return null;
}

export function saveOwnItems(items: CalendarItem[]): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    const ownItems = items.filter(isOwnItem);
    storage.setItem(CALENDAR_ITEMS_KEY, JSON.stringify(ownItems));
  } catch {
    /* ignore: storage disabled or quota exceeded */
  }
}

export function loadOwnItems(): CalendarItem[] {
  const storage = getStorage();
  if (!storage) return [];
  try {
    const stored = storage.getItem(CALENDAR_ITEMS_KEY);
    if (!stored) return [];
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [];
    return parsed as CalendarItem[];
  } catch {
    /* ignore: corrupted data */
    return [];
  }
}

export function mergeWithOwnItems(existing: CalendarItem[], ownItems: CalendarItem[]): CalendarItem[] {
  const seen = new Set<string>();
  const merged: CalendarItem[] = [];
  for (const it of [...existing, ...ownItems]) {
    if (seen.has(it.id)) continue;
    seen.add(it.id);
    merged.push(it);
  }
  return merged;
}