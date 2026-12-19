import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  CALENDAR_ITEMS_KEY,
  isOwnItem,
  saveOwnItems,
  loadOwnItems,
  mergeWithOwnItems,
} from '../persistencia';
import type { CalendarItem } from '@/contexts/calendar-context';

// Polyfill localStorage for Node.js test environment
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => { store[key] = value; },
    removeItem: (key: string) => { delete store[key]; },
    clear: () => { store = {}; },
    get length() { return Object.keys(store).length; },
    key: (index: number) => Object.keys(store)[index] ?? null,
  };
})();

Object.defineProperty(globalThis, 'localStorage', {
  value: localStorageMock,
  writable: true,
  configurable: true,
});

describe('calendario/persistencia (funciones puras)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  const makeItem = (overrides: Partial<CalendarItem> = {}): CalendarItem => ({
    id: `cal-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: 'Test',
    date: '2026-12-20',
    layer: 'personal',
    visibility: 'privado',
    createdAt: new Date().toISOString(),
    recurrence: 'none',
    ...overrides,
  });

  describe('isOwnItem', () => {
    it('devuelve true para capa personal sin origenExterno', () => {
      const item = makeItem({ layer: 'personal', origenExterno: undefined });
      expect(isOwnItem(item)).toBe(true);
    });

    it('devuelve true para capa recordatorios sin origenExterno', () => {
      const item = makeItem({ layer: 'recordatorios' });
      expect(isOwnItem(item)).toBe(true);
    });

    it('devuelve true para capa alarmas sin origenExterno', () => {
      const item = makeItem({ layer: 'alarmas' });
      expect(isOwnItem(item)).toBe(true);
    });

    it('devuelve false para capa externa', () => {
      const item = makeItem({ layer: 'externa' });
      expect(isOwnItem(item)).toBe(false);
    });

    it('devuelve false cuando tiene origenExterno aunque la capa sea personal', () => {
      const item = makeItem({ layer: 'personal', origenExterno: 'google-calendar' });
      expect(isOwnItem(item)).toBe(false);
    });

    it('devuelve false cuando tiene origenExterno caldav', () => {
      const item = makeItem({ layer: 'personal', origenExterno: 'caldav' });
      expect(isOwnItem(item)).toBe(false);
    });
  });

  describe('saveOwnItems / loadOwnItems', () => {
    it('guarda solo los ítems propios y los recupera', () => {
      const own1 = makeItem({ id: '1', title: 'Propio 1', layer: 'personal' });
      const own2 = makeItem({ id: '2', title: 'Propio 2', layer: 'recordatorios' });
      const external = makeItem({ id: '3', title: 'Externo', layer: 'externa' });
      const withOrigen = makeItem({ id: '4', title: 'Con origen', layer: 'personal', origenExterno: 'caldav' });

      saveOwnItems([own1, own2, external, withOrigen]);

      const loaded = loadOwnItems();
      expect(loaded.length).toBe(2);
      expect(loaded.map(i => i.id).sort()).toEqual(['1', '2']);
    });

    it('devuelve array vacío si no hay nada guardado', () => {
      const loaded = loadOwnItems();
      expect(loaded).toEqual([]);
    });

    it('devuelve array vacío si el JSON está corrupto', () => {
      localStorage.setItem(CALENDAR_ITEMS_KEY, 'no-es-json');
      const loaded = loadOwnItems();
      expect(loaded).toEqual([]);
    });

    it('devuelve array vacío si el valor guardado no es un array', () => {
      localStorage.setItem(CALENDAR_ITEMS_KEY, '"string"');
      const loaded = loadOwnItems();
      expect(loaded).toEqual([]);
    });

    it('sobrescribe el almacenamiento anterior', () => {
      const item1 = makeItem({ id: '1', title: 'Primero' });
      saveOwnItems([item1]);

      const item2 = makeItem({ id: '2', title: 'Segundo' });
      saveOwnItems([item2]);

      const loaded = loadOwnItems();
      expect(loaded.length).toBe(1);
      expect(loaded[0].id).toBe('2');
    });
  });

  describe('mergeWithOwnItems', () => {
    it('combina arrays sin duplicados por id', () => {
      const existing = [makeItem({ id: '1', title: 'Existente' })];
      const ownItems = [
        makeItem({ id: '1', title: 'Duplicado' }),
        makeItem({ id: '2', title: 'Nuevo' }),
      ];

      const merged = mergeWithOwnItems(existing, ownItems);
      expect(merged.length).toBe(2);
      expect(merged.find(i => i.id === '1')?.title).toBe('Existente'); // el existente gana
      expect(merged.find(i => i.id === '2')?.title).toBe('Nuevo');
    });

    it('maneja arrays vacíos', () => {
      expect(mergeWithOwnItems([], [makeItem({ id: '1' })])).toHaveLength(1);
      expect(mergeWithOwnItems([makeItem({ id: '1' })], [])).toHaveLength(1);
      expect(mergeWithOwnItems([], [])).toHaveLength(0);
    });
  });
});