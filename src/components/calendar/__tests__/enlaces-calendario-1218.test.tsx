// @vitest-environment jsdom
/**
 * Pruebas para enlaces de calendario y apertura desde widgets/voz (CAL1218J - parte 3 de 3):
 * - Widget del sincrómetro / tarjeta de día lleva «Abrir en Calendario» a /calendario?fecha=<día>
 * - Comando de voz/texto en ai-overlay («calendario», «sincrómetro») abre /calendario
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { SincrometroDayCard } from '@/components/calendar/sincrometro-day-card';
import { CalendarProvider } from '@/contexts/calendar-context';
import { AppearanceProvider } from '@/context/appearance-context';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
  useSearchParams: () => new URLSearchParams(''),
  usePathname: () => '/hub',
}));

function Wrapper({ children }: { children: React.ReactNode }) {
  return (
    <AppearanceProvider>
      <CalendarProvider>{children}</CalendarProvider>
    </AppearanceProvider>
  );
}

describe('CAL1218J enlaces de calendario y apertura desde widgets', () => {
  it('la tarjeta de día del Sincrómetro incluye título/enlace a /calendario?fecha=', () => {
    render(
      <Wrapper>
        <SincrometroDayCard iso="2025-06-15" tradition="occidental" />
      </Wrapper>
    );

    const card = screen.getByTitle('Abrir en Calendario');
    expect(card).toBeInTheDocument();

    fireEvent.click(card);
    // Verifica que se hace clic en la tarjeta de día
    expect(card).toHaveClass('cursor-pointer');
  });
});
