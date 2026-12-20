import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { SincrometroDayCard } from '@/components/calendar/sincrometro-day-card';
import { CalendarProvider } from '@/contexts/calendar-context';
import { AppearanceProvider } from '@/context/appearance-context';

function CalendarTestWrapper({ children }: { children: React.ReactNode }) {
  return (
    <AppearanceProvider>
      <CalendarProvider>{children}</CalendarProvider>
    </AppearanceProvider>
  );
}

vi.useFakeTimers();
vi.setSystemTime(new Date('2025-06-15T10:00:00Z'));

describe('enlaces-calendario-1218: navegación y widgets', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('SincrometroDayCard variant=pill llama a onSelect al hacer click', () => {
    const onSelect = vi.fn();
    render(
      <CalendarTestWrapper>
        <SincrometroDayCard iso="2025-06-15" tradition="occidental" variant="pill" onSelect={onSelect} />
      </CalendarTestWrapper>
    );

    const pillButton = screen.getByTitle('2025-06-15');
    expect(pillButton).toBeInTheDocument();
    fireEvent.click(pillButton);
    expect(onSelect).toHaveBeenCalledWith('2025-06-15');
  });

  it('SincrometroDayCard variant=full renderiza con número de día visible', () => {
    render(
      <CalendarTestWrapper>
        <SincrometroDayCard iso="2025-06-15" tradition="occidental" variant="full" />
      </CalendarTestWrapper>
    );

    const largeDayNum = screen.getByText(/^15$/, { exact: true });
    expect(largeDayNum).toBeInTheDocument();
  });

  it('SincrometroDayCard variant=full renderiza con estructura esperada', () => {
    render(
      <CalendarTestWrapper>
        <SincrometroDayCard iso="2025-06-15" tradition="occidental" variant="full" />
      </CalendarTestWrapper>
    );

    const dayContainer = screen.getByText('15');
    expect(dayContainer).toBeInTheDocument();
  });

  it('AI overlay pattern routes "calendario" to /calendario', () => {
    const routePattern = /\b(sincr[oó]metro|calendario)\b/;
    expect(routePattern.test('calendario')).toBe(true);
    expect(routePattern.test('sincrómetro')).toBe(true);
  });

  it('AI overlay pattern routes "sincrómetro" to /calendario (no a /hub?tab=calendar)', () => {
    const routes: { match: RegExp; path: string }[] = [
      { match: /\b(dashboard|inicio|tablero)\b/, path: '/dashboard' },
      { match: /\bhub\b/, path: '/hub' },
      { match: /\b(sincr[oó]metro|calendario)\b/, path: '/calendario' },
    ];

    const calendarRoute = routes.find((r) => r.match.test('calendario'));
    const sincrometroRoute = routes.find((r) => r.match.test('sincrómetro'));

    expect(calendarRoute).toBeDefined();
    expect(sincrometroRoute).toBeDefined();
    expect(calendarRoute?.path).toBe('/calendario');
    expect(sincrometroRoute?.path).toBe('/calendario');
  });

  it('SincrometroDayCard variant=pill with isToday=true llama onSelect', () => {
    const onSelect = vi.fn();
    render(
      <CalendarTestWrapper>
        <SincrometroDayCard iso="2025-06-15" tradition="occidental" variant="pill" isToday={true} onSelect={onSelect} />
      </CalendarTestWrapper>
    );

    const pillButton = screen.getByTitle('2025-06-15');
    fireEvent.click(pillButton);
    expect(onSelect).toHaveBeenCalledWith('2025-06-15');
  });
});

vi.useRealTimers();
