import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act, screen, waitFor } from '@testing-library/react';
import { CalendarProvider, useCalendar, type CalendarItem, type CalendarLayer } from '../calendar-context';
import React from 'react';

const CALENDAR_STORAGE_KEY = 'starseed.calendario.items.v1';

const TestComponent = ({ onReady }: { onReady: (api: ReturnType<typeof useCalendar>) => void }) => {
  const api = useCalendar();
  React.useEffect(() => { onReady(api); }, [api, onReady]);
  return null;
};

function renderWithProvider(children: React.ReactNode) {
  return render(<CalendarProvider>{children}</CalendarProvider>);
}

describe('Calendario persistencia (1218)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('guarda entradas propias en localStorage al añadir', async () => {
    let api: ReturnType<typeof useCalendar> | null = null;
    renderWithProvider(<TestComponent onReady={a => (api = a)} />);
    await waitFor(() => expect(api).not.toBeNull());

    act(() => {
      api!.addItem({
        title: 'Mi evento',
        date: '2026-12-20',
        layer: 'personal',
        visibility: 'privado',
      });
    });

    await waitFor(() => {
      const stored = localStorage.getItem(CALENDAR_STORAGE_KEY);
      expect(stored).not.toBeNull();
      const items = JSON.parse(stored!) as CalendarItem[];
      expect(items.length).toBe(1);
      expect(items[0].title).toBe('Mi evento');
      expect(items[0].layer).toBe('personal');
    });
  });

  it('NO guarda entradas externas (capa externa) en localStorage', async () => {
    let api: ReturnType<typeof useCalendar> | null = null;
    renderWithProvider(<TestComponent onReady={a => (api = a)} />);
    await waitFor(() => expect(api).not.toBeNull());

    act(() => {
      api!.addItem({
        title: 'Evento externo',
        date: '2026-12-20',
        layer: 'externa',
        visibility: 'publico',
        origenExterno: 'google-calendar',
      });
    });

    await waitFor(() => {
      const stored = localStorage.getItem(CALENDAR_STORAGE_KEY);
      expect(stored).not.toBeNull();
      const items = JSON.parse(stored!) as CalendarItem[];
      expect(items.length).toBe(0);
    });
  });

  it('NO guarda entradas con origenExterno aunque la capa no sea externa', async () => {
    let api: ReturnType<typeof useCalendar> | null = null;
    renderWithProvider(<TestComponent onReady={a => (api = a)} />);
    await waitFor(() => expect(api).not.toBeNull());

    act(() => {
      api!.addItem({
        title: 'Evento con origen externo',
        date: '2026-12-20',
        layer: 'personal',
        visibility: 'privado',
        origenExterno: 'caldav',
      });
    });

    await waitFor(() => {
      const stored = localStorage.getItem(CALENDAR_STORAGE_KEY);
      expect(stored).not.toBeNull();
      const items = JSON.parse(stored!) as CalendarItem[];
      expect(items.length).toBe(0);
    });
  });

  it('elimina la entrada de localStorage al borrar', async () => {
    let api: ReturnType<typeof useCalendar> | null = null;
    renderWithProvider(<TestComponent onReady={a => (api = a)} />);
    await waitFor(() => expect(api).not.toBeNull());

    let itemId: string;
    act(() => {
      const item = api!.addItem({
        title: 'Para borrar',
        date: '2026-12-20',
        layer: 'personal',
        visibility: 'privado',
      });
      itemId = item.id;
    });

    await waitFor(() => {
      const stored = localStorage.getItem(CALENDAR_STORAGE_KEY);
      const items = JSON.parse(stored!) as CalendarItem[];
      expect(items.length).toBe(1);
    });

    act(() => {
      api!.removeItem(itemId!);
    });

    await waitFor(() => {
      const stored = localStorage.getItem(CALENDAR_STORAGE_KEY);
      const items = stored ? JSON.parse(stored) as CalendarItem[] : [];
      expect(items.length).toBe(0);
    });
  });

  it('actualiza la entrada en localStorage al modificar', async () => {
    let api: ReturnType<typeof useCalendar> | null = null;
    renderWithProvider(<TestComponent onReady={a => (api = a)} />);
    await waitFor(() => expect(api).not.toBeNull());

    let itemId: string;
    act(() => {
      const item = api!.addItem({
        title: 'Original',
        date: '2026-12-20',
        layer: 'personal',
        visibility: 'privado',
      });
      itemId = item.id;
    });

    await waitFor(() => {
      const stored = localStorage.getItem(CALENDAR_STORAGE_KEY);
      const items = JSON.parse(stored!) as CalendarItem[];
      expect(items[0].title).toBe('Original');
    });

    act(() => {
      api!.updateItem(itemId!, { title: 'Actualizado' });
    });

    await waitFor(() => {
      const stored = localStorage.getItem(CALENDAR_STORAGE_KEY);
      const items = JSON.parse(stored!) as CalendarItem[];
      expect(items[0].title).toBe('Actualizado');
    });
  });

  it('las entradas propias sobreviven a desmontar y montar de nuevo el provider', async () => {
    let api: ReturnType<typeof useCalendar> | null = null;
    const { unmount } = renderWithProvider(<TestComponent onReady={a => (api = a)} />);
    await waitFor(() => expect(api).not.toBeNull());

    let itemId: string;
    act(() => {
      const item = api!.addItem({
        title: 'Persistente',
        date: '2026-12-20',
        layer: 'personal',
        visibility: 'privado',
      });
      itemId = item.id;
    });

    await waitFor(() => {
      const stored = localStorage.getItem(CALENDAR_STORAGE_KEY);
      const items = JSON.parse(stored!) as CalendarItem[];
      expect(items.length).toBe(1);
    });

    unmount();

    let api2: ReturnType<typeof useCalendar> | null = null;
    renderWithProvider(<TestComponent onReady={a => (api2 = a)} />);
    await waitFor(() => expect(api2).not.toBeNull());

    await waitFor(() => {
      const items = api2!.items;
      const found = items.find(i => i.id === itemId);
      expect(found).toBeDefined();
      expect(found!.title).toBe('Persistente');
    });
  });

  it('una entrada borrada NO vuelve a aparecer tras recargar', async () => {
    let api: ReturnType<typeof useCalendar> | null = null;
    const { unmount } = renderWithProvider(<TestComponent onReady={a => (api = a)} />);
    await waitFor(() => expect(api).not.toBeNull());

    let itemId: string;
    act(() => {
      const item = api!.addItem({
        title: 'Para borrar y no volver',
        date: '2026-12-20',
        layer: 'personal',
        visibility: 'privado',
      });
      itemId = item.id;
    });

    await waitFor(() => {
      const stored = localStorage.getItem(CALENDAR_STORAGE_KEY);
      const items = JSON.parse(stored!) as CalendarItem[];
      expect(items.length).toBe(1);
    });

    act(() => {
      api!.removeItem(itemId!);
    });

    await waitFor(() => {
      const stored = localStorage.getItem(CALENDAR_STORAGE_KEY);
      const items = stored ? JSON.parse(stored) as CalendarItem[] : [];
      expect(items.length).toBe(0);
    });

    unmount();

    let api2: ReturnType<typeof useCalendar> | null = null;
    renderWithProvider(<TestComponent onReady={a => (api2 = a)} />);
    await waitFor(() => expect(api2).not.toBeNull());

    await waitFor(() => {
      const items = api2!.items;
      const found = items.find(i => i.id === itemId);
      expect(found).toBeUndefined();
    });
  });
});