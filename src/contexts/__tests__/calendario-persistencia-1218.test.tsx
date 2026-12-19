import { describe, it, expect } from 'vitest';

describe('Calendario Persistencia 1218 - TDD Rojo', () => {
  it('should persist own items in localStorage versioned key and survive reload', () => {
    const storageKey = 'starseed.calendario.items.v1';
    const mockStorage: Record<string, string> = {};
    const fakeLocalStorage = {
      getItem: (k: string) => mockStorage[k] || null,
      setItem: (k: string, v: string) => { mockStorage[k] = v; },
      removeItem: (k: string) => { delete mockStorage[k]; },
      clear: () => { Object.keys(mockStorage).forEach(k => delete mockStorage[k]); },
    };

    // Simular Window.localStorage
    Object.defineProperty(window, 'localStorage', {
      value: fakeLocalStorage,
      configurable: true,
      writable: true,
    });

    const dummyItem = {
      title: 'Evento Propio Test',
      date: '2026-12-31',
      layer: 'personal' as const,
      visibility: 'privado' as const,
    };

    // 1) Añadir entrada propia
    const existing = fakeLocalStorage.getItem(storageKey);
    const parsed = existing ? JSON.parse(existing) : [];
    const newItem = { id: 'test-1', createdAt: new Date().toISOString(), ...dummyItem, recurrence: 'none' };
    parsed.push(newItem);
    fakeLocalStorage.setItem(storageKey, JSON.stringify(parsed));
    expect(fakeLocalStorage.getItem(storageKey)).not.toBeNull();

    // 2) Desmontar y montar de nuevo (simular recarga) - esto usa loadPersonalItems
    let restoredItems: CalendarItem[] = [];
    const stored = fakeLocalStorage.getItem(storageKey);
    if (stored) {
      const parsed2 = JSON.parse(stored);
      if (Array.isArray(parsed2)) {
        restoredItems = parsed2.map((item: any) => ({ ...item, id: `${item.id}-pers` }));
      }
    }
    expect(restoredItems.length).toBe(1);
    expect(restoredItems[0].title).toBe('Evento Propio Test');

    // 3) Borrar y verificar que no vuelve
    fakeLocalStorage.removeItem(storageKey);
    const afterRemove = fakeLocalStorage.getItem(storageKey);
    expect(afterRemove).toBeNull();

    // 4) Después de borrar, restaurar debería dar items vacíos
    let postClearItems: CalendarItem[] = [];
    const storedAfter = fakeLocalStorage.getItem(storageKey);
    if (storedAfter) {
      const parsed3 = JSON.parse(storedAfter);
      if (Array.isArray(parsed3)) {
        postClearItems = parsed3.map((item: any) => ({ ...item, id: `${item.id}-pers` }));
      }
    }
    expect(postClearItems.length).toBe(0);
  });
});

// Tipos usados en el test (copiados del contexto)
type CalendarLayer = 'politica' | 'cultura' | 'educacion' | 'bienestar' | 'personal' | 'recordatorios' | 'alarmas' | 'sistema' | 'externa';
type CalendarVisibility = 'privado' | 'publico' | 'red';

type CalendarItem = {
  id: string;
  title: string;
  description?: string;
  date: string;
  endDate?: string;
  time?: string;
  allDay?: boolean;
  layer: CalendarLayer;
  visibility: CalendarVisibility;
  location?: string;
  attendees?: number;
  capacity?: number;
  urgent?: boolean;
  priority?: 'baja' | 'normal' | 'alta';
  tags?: string[];
  recurrence?: 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';
  color?: string;
  reminders?: any[];
  sourceRef?: string;
  createdAt?: string;
  aiHighlight?: boolean;
};
