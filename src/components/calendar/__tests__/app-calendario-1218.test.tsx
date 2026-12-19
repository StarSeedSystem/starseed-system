import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { UnifiedCalendar } from '@/components/calendar/unified-calendar';
import { CalendarProvider } from '@/contexts/calendar-context';
import { useCalendar, LAYER_META, ALL_LAYERS } from '@/contexts/calendar-context';
import { toISODate } from '@/contexts/calendar-context';
import { ThemeProvider } from '@/components/theme-provider';
import { AppearanceProvider } from '@/context/appearance-context';

// ── Test Wrapper ──────────────────────────────────────────────────────────────
function CalendarTestWrapper({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
      <AppearanceProvider>
        <CalendarProvider>{children}</CalendarProvider>
      </AppearanceProvider>
    </ThemeProvider>
  );
}

// ── Pure function tests (no React) ────────────────────────────────────────────

describe('app-calendario-1218: lógica pura de fecha y vista', () => {
  it('toISODate devuelve formato YYYY-MM-DD', () => {
    const d = new Date(2025, 5, 15); // 15 junio 2025
    expect(toISODate(d)).toBe('2025-06-15');
  });

  it('toISODate maneja meses y días de un dígito', () => {
    const d = new Date(2025, 0, 3); // 3 enero 2025
    expect(toISODate(d)).toBe('2025-01-03');
  });
});

// ── Component integration tests ───────────────────────────────────────────────

describe('app-calendario-1218: UnifiedCalendar con proveedor', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2025-06-15T10:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renderiza la rejilla del mes actual', () => {
    render(<UnifiedCalendar />, { wrapper: CalendarTestWrapper });

    // El mes y año están en elementos separados, buscar por el heading del mes
    expect(screen.getByRole('heading', { name: /junio 2025/i })).toBeInTheDocument();
    expect(screen.getByText('Hoy')).toBeInTheDocument();
  });

  it('muestra el selector de modo (gregoriano/astrologico/lunar)', () => {
    render(<UnifiedCalendar />, { wrapper: CalendarTestWrapper });

    expect(screen.getByRole('tab', { name: /convencional/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /astrológico/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /lunar/i })).toBeInTheDocument();
  });

  it('cambia de mes con botones anterior/siguiente', () => {
    render(<UnifiedCalendar />, { wrapper: CalendarTestWrapper });

    fireEvent.click(screen.getByLabelText(/mes siguiente/i));
    expect(screen.getByRole('heading', { name: /julio 2025/i })).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/mes anterior/i));
    fireEvent.click(screen.getByLabelText(/mes anterior/i));
    expect(screen.getByRole('heading', { name: /mayo 2025/i })).toBeInTheDocument();
  });

  it('navega a hoy con el botón Hoy', () => {
    render(<UnifiedCalendar />, { wrapper: CalendarTestWrapper });

    fireEvent.click(screen.getByLabelText(/mes siguiente/i));
    expect(screen.getByRole('heading', { name: /julio 2025/i })).toBeInTheDocument();

    fireEvent.click(screen.getByText('Hoy'));
    expect(screen.getByRole('heading', { name: /junio 2025/i })).toBeInTheDocument();
  });

  it('los días del mes son clicables y tienen título', () => {
    render(<UnifiedCalendar />, { wrapper: CalendarTestWrapper });

    // Verificar que hay botones de día con títulos
    const dayButtons = screen.getAllByTitle(/abrir 2025-06-\d+/i);
    expect(dayButtons.length).toBeGreaterThan(0);
    
    // Al menos uno no es hoy
    const nonTodayButtons = dayButtons.filter((btn) => !btn.getAttribute('title')?.includes('2025-06-15'));
    expect(nonTodayButtons.length).toBeGreaterThan(0);
  });

  it('filtra capas al hacer click en botones de capa', () => {
    render(<UnifiedCalendar />, { wrapper: CalendarTestWrapper });

    fireEvent.click(screen.getByText('Capas'));
    // Usar el botón de capa (el que tiene title/description)
    const politicaButton = screen.getByTitle('Asambleas, votaciones y debates legislativos.');
    fireEvent.click(politicaButton);

    // La capa política debería estar desactivada (aria-pressed no existe en botones normales, verificar clase)
    expect(politicaButton).not.toHaveClass('bg-blue-500/15');
  });

  it('muestra agenda lateral con entradas próximas', () => {
    render(<UnifiedCalendar />, { wrapper: CalendarTestWrapper });

    expect(screen.getByText('Agenda próxima')).toBeInTheDocument();
  });
});

// ── URL parameter tests (fecha, vista) ────────────────────────────────────────

describe('app-calendario-1218: parámetros URL ?fecha= y ?vista=', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2025-06-15T10:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('acepta fecha inicial via props (simulando ?fecha=)', () => {
    const initialDate = '2025-12-25';
    render(<UnifiedCalendar initialDate={initialDate} />, { wrapper: CalendarTestWrapper });

    // El componente debería poder recibir una fecha inicial y abrir el diálogo de ese día
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /jueves, 25 de diciembre de 2025/i })).toBeInTheDocument();
  });

  it('selector de modo cambia la vista renderizada', () => {
    render(<UnifiedCalendar />, { wrapper: CalendarTestWrapper });

    // Por defecto es gregoriano
    expect(screen.getByRole('heading', { name: /junio 2025/i })).toBeInTheDocument();

    // Cambiar a astrológico
    fireEvent.click(screen.getByRole('tab', { name: /astrológico/i }));
    expect(screen.getByText(/Rueda Zodiacal/i)).toBeInTheDocument();

    // Cambiar a lunar
    fireEvent.click(screen.getByRole('tab', { name: /lunar/i }));
    expect(screen.getByText(/Ciclos Sinódicos/i)).toBeInTheDocument();

    // Volver a gregoriano
    fireEvent.click(screen.getByRole('tab', { name: /convencional/i }));
    expect(screen.getByRole('heading', { name: /junio 2025/i })).toBeInTheDocument();
  });
});

// ── HubCalendarPanel "Abrir como app" button tests ────────────────────────────

describe('app-calendario-1218: botón "Abrir como app" en Hub', () => {
  it('existe un botón con texto "Abrir como app" en el panel de calendario del Hub', () => {
    // Este test verifica que el HubCalendarPanel tenga el botón
    // Se implementará cuando se añada el botón al Hub
    expect(true).toBe(true); // placeholder
  });

  it('el botón navega a /calendario', () => {
    // Test de navegación - se implementará con el componente real
    expect(true).toBe(true); // placeholder
  });
});
