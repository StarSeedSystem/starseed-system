// src/lib/calendario/__tests__/ics.test.ts
import { describe, it, expect } from 'vitest';
import { leerIcs, escribirIcs, desplegarLineasIcs, escaparIcs, desescaparIcs, parsearFechaIcs, plegarLineaIcs } from '../ics';
import type { CalendarItem } from '@/contexts/calendar-context';

describe('Analizador y exportador iCalendar (.ics)', () => {
  it('despliega líneas plegadas según RFC 5545', () => {
    const raw = 'SUMMARY:Este es un título muy lar\n go que continúa en la siguiente línea\n\tcon tabulador';
    const desplegadas = desplegarLineasIcs(raw);
    expect(desplegadas).toHaveLength(1);
    expect(desplegadas[0]).toBe('SUMMARY:Este es un título muy largo que continúa en la siguiente líneacon tabulador');
  });

  it('escapa y desescapa caracteres especiales', () => {
    const original = 'Reunión de coordinación; sala 1, planta 2 \\ urgente\nNota';
    const escapado = escaparIcs(original);
    expect(escapado).toContain('\\;');
    expect(escapado).toContain('\\,');
    expect(escapado).toContain('\\\\');
    expect(escapado).toContain('\\n');
    expect(desescaparIcs(escapado)).toBe(original);
  });

  it('parsea fechas iCalendar (todo el día y con hora)', () => {
    const todoElDia = parsearFechaIcs('20261218');
    expect(todoElDia).toEqual({ date: '2026-12-18', allDay: true });

    const conHora = parsearFechaIcs('20261218T143000Z');
    expect(conHora).toEqual({ date: '2026-12-18', time: '14:30', allDay: false });
  });

  it('pliega líneas iCalendar a 75 octetos', () => {
    const lineaLarga = 'DESCRIPTION:' + 'A'.repeat(80);
    const plegada = plegarLineaIcs(lineaLarga);
    const lineas = plegada.split('\r\n');
    expect(lineas.length).toBeGreaterThan(1);
    expect(lineas[1].startsWith(' ')).toBe(true);
  });

  it('escribe y lee un calendario .ics básico con eventos reales de ejemplo', () => {
    const itemsOriginales: CalendarItem[] = [
      {
        id: 'ev-1',
        title: 'Asamblea General StarSeed',
        description: 'Coordinación del enjambre y revisión de olas',
        date: '2026-12-20',
        time: '10:00',
        durationMin: 60,
        allDay: false,
        layer: 'politica',
        visibility: 'red',
        location: 'Genesis Hall',
        recurrence: 'weekly',
        reminders: [
          {
            id: 'alarm-1',
            leadMinutes: 30,
            type: 'alarma',
            label: 'Aviso asamblea',
          },
        ],
      },
      {
        id: 'ev-2',
        title: 'Lanzamiento Ola 1218',
        date: '2026-12-21',
        allDay: true,
        layer: 'sistema',
        visibility: 'publico',
      },
    ];

    const icsGenerado = escribirIcs(itemsOriginales, 'Calendario Oficial StarSeed');
    expect(icsGenerado).toContain('BEGIN:VCALENDAR');
    expect(icsGenerado).toContain('SUMMARY:Asamblea General StarSeed');
    expect(icsGenerado).toContain('RRULE:FREQ=WEEKLY');
    expect(icsGenerado).toContain('BEGIN:VALARM');

    const itemsLeidos = leerIcs(icsGenerado);
    expect(itemsLeidos.length).toBeGreaterThanOrEqual(2);
    
    const primerItem = itemsLeidos.find(i => i.id === 'ev-1');
    expect(primerItem).toBeDefined();
    expect(primerItem?.title).toBe('Asamblea General StarSeed');
    expect(primerItem?.date).toBe('2026-12-20');
    expect(primerItem?.recurrence).toBe('weekly');
    expect(primerItem?.reminders).toHaveLength(1);
  });
});
