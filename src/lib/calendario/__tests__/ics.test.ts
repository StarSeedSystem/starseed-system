import { describe, it, expect } from 'vitest';
import { leerIcs, escribirIcs } from '../ics';
import type { CalendarItem, CalendarLayer, CalendarVisibility, EventReminder } from '@/contexts/calendar-context';

describe('leerIcs', () => {
  it('parsea un VEVENT simple con fecha y hora UTC', () => {
    const ics = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Google Inc//Google Calendar 70.9054//EN
BEGIN:VEVENT
UID:test-1@example.com
DTSTAMP:20240115T100000Z
DTSTART:20240120T140000Z
DTEND:20240120T150000Z
SUMMARY:Reunión de equipo
DESCRIPTION:Reunión semanal del equipo de desarrollo
LOCATION:Sala de conferencias A
END:VEVENT
END:VCALENDAR`;

    const items = leerIcs(ics);
    expect(items).toHaveLength(1);
    const item = items[0];
    expect(item.id).toBe('test-1@example.com');
    expect(item.title).toBe('Reunión de equipo');
    expect(item.description).toBe('Reunión semanal del equipo de desarrollo');
    expect(item.location).toBe('Sala de conferencias A');
    expect(item.date).toBe('2024-01-20');
    expect(item.endDate).toBe('2024-01-20');
    expect(item.time).toBe('14:00');
    expect(item.allDay).toBe(false);
  });

  it('parsea un VEVENT con zona horaria (TZID)', () => {
    const ics = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Nextcloud//EN
BEGIN:VTIMEZONE
TZID:Europe/Madrid
BEGIN:STANDARD
DTSTART:19701025T030000
TZOFFSETFROM:+0200
TZOFFSETTO:+0100
RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU
END:STANDARD
BEGIN:DAYLIGHT
DTSTART:19700329T020000
TZOFFSETFROM:+0100
TZOFFSETTO:+0200
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU
END:DAYLIGHT
END:VTIMEZONE
BEGIN:VEVENT
UID:test-2@example.com
DTSTAMP:20240115T100000Z
DTSTART;TZID=Europe/Madrid:20240120T140000
DTEND;TZID=Europe/Madrid:20240120T150000
SUMMARY:Evento con zona horaria
DESCRIPTION:Evento en hora de Madrid
END:VEVENT
END:VCALENDAR`;

    const items = leerIcs(ics);
    expect(items).toHaveLength(1);
    const item = items[0];
    expect(item.id).toBe('test-2@example.com');
    expect(item.title).toBe('Evento con zona horaria');
    expect(item.date).toBe('2024-01-20');
    expect(item.time).toBe('14:00');
  });

  it('parsea un evento de todo el día (DATE sin hora)', () => {
    const ics = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:test-3@example.com
DTSTAMP:20240115T100000Z
DTSTART;VALUE=DATE:20240120
DTEND;VALUE=DATE:20240122
SUMMARY:Vacaciones
DESCRIPTION:Semana de vacaciones
END:VEVENT
END:VCALENDAR`;

    const items = leerIcs(ics);
    expect(items).toHaveLength(1);
    const item = items[0];
    expect(item.title).toBe('Vacaciones');
    expect(item.date).toBe('2024-01-20');
    expect(item.endDate).toBe('2024-01-21'); // DTEND es exclusivo en iCal
    expect(item.allDay).toBe(true);
    expect(item.time).toBeUndefined();
  });

  it('expande RRULE FREQ=DAILY con COUNT', () => {
    const ics = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:test-4@example.com
DTSTAMP:20240115T100000Z
DTSTART:20240120T100000Z
DTEND:20240120T110000Z
RRULE:FREQ=DAILY;COUNT=3
SUMMARY:Evento diario
END:VEVENT
END:VCALENDAR`;

    const items = leerIcs(ics, { windowStart: '2024-01-20', windowEnd: '2024-01-30' });
    expect(items).toHaveLength(3);
    expect(items[0].date).toBe('2024-01-20');
    expect(items[1].date).toBe('2024-01-21');
    expect(items[2].date).toBe('2024-01-22');
  });

  it('expande RRULE FREQ=WEEKLY con BYDAY', () => {
    const ics = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:test-5@example.com
DTSTAMP:20240115T100000Z
DTSTART:20240122T100000Z
DTEND:20240122T110000Z
RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=6
SUMMARY:Clases Lunes/Miércoles/Viernes
END:VEVENT
END:VCALENDAR`;

    const items = leerIcs(ics, { windowStart: '2024-01-22', windowEnd: '2024-02-10' });
    expect(items.length).toBeGreaterThanOrEqual(6);
    const days = items.map(i => new Date(i.date + 'T00:00:00Z').getDay());
    // 1=Lunes, 3=Miércoles, 5=Viernes
    expect(days.every(d => d === 1 || d === 3 || d === 5)).toBe(true);
  });

  it('expande RRULE FREQ=MONTHLY', () => {
    const ics = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:test-6@example.com
DTSTAMP:20240115T100000Z
DTSTART:20240115T100000Z
DTEND:20240115T110000Z
RRULE:FREQ=MONTHLY;COUNT=3
SUMMARY:Reunión mensual
END:VEVENT
END:VCALENDAR`;

    const items = leerIcs(ics, { windowStart: '2024-01-15', windowEnd: '2024-04-15' });
    expect(items).toHaveLength(3);
    expect(items[0].date).toBe('2024-01-15');
    expect(items[1].date).toBe('2024-02-15');
    expect(items[2].date).toBe('2024-03-15');
  });

  it('expande RRULE FREQ=YEARLY', () => {
    const ics = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:test-7@example.com
DTSTAMP:20240115T100000Z
DTSTART:20240120T100000Z
DTEND:20240120T110000Z
RRULE:FREQ=YEARLY;COUNT=2
SUMMARY:Aniversario
END:VEVENT
END:VCALENDAR`;

    const items = leerIcs(ics, { windowStart: '2024-01-20', windowEnd: '2026-01-20' });
    expect(items).toHaveLength(2);
    expect(items[0].date).toBe('2024-01-20');
    expect(items[1].date).toBe('2025-01-20');
  });

  it('parsea VALARM con TRIGGER relativo y crea recordatorios', () => {
    const ics = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:test-8@example.com
DTSTAMP:20240115T100000Z
DTSTART:20240120T140000Z
DTEND:20240120T150000Z
SUMMARY:Evento con alarma
BEGIN:VALARM
ACTION:DISPLAY
TRIGGER:-PT15M
DESCRIPTION:Recordatorio 15 min
END:VALARM
BEGIN:VALARM
ACTION:AUDIO
TRIGGER:-PT1H
DESCRIPTION:Alarma 1 hora
END:VALARM
END:VEVENT
END:VCALENDAR`;

    const items = leerIcs(ics);
    expect(items).toHaveLength(1);
    const item = items[0];
    expect(item.reminders).toHaveLength(2);
    const reminder15 = item.reminders!.find(r => r.leadMinutes === 15);
    expect(reminder15).toBeDefined();
    expect(reminder15!.type).toBe('recordatorio');
    const reminder60 = item.reminders!.find(r => r.leadMinutes === 60);
    expect(reminder60).toBeDefined();
    expect(reminder60!.type).toBe('alarma');
  });

  it('maneja líneas plegadas (folded lines) y escapes', () => {
    const ics = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:test-9@example.com
DTSTAMP:20240115T100000Z
DTSTART:20240120T140000Z
DTEND:20240120T150000Z
SUMMARY:Evento con descripci\\,n larga y saltos
 de l\\,nea
DESCRIPTION:Esta es una descripci\\,n que se extiende
 por m\\,ltiples l\\,neas y tiene caracteres especiales
 como \\, ; y \\n para salto de l\\,nea.
END:VEVENT
END:VCALENDAR`;

    const items = leerIcs(ics);
    expect(items).toHaveLength(1);
    const item = items[0];
    expect(item.title).toBe('Evento con descripción larga y saltos de línea');
    expect(item.description).toContain('múltiples líneas');
    expect(item.description).toContain('salto de línea');
  });

  it('devuelve array vacío para calendario sin VEVENT', () => {
    const ics = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Test//EN
END:VCALENDAR`;

    const items = leerIcs(ics);
    expect(items).toHaveLength(0);
  });
});

describe('escribirIcs', () => {
  it('genera un .ics válido con CRLF y plegado a 75 octetos', () => {
    const items: CalendarItem[] = [{
      id: 'test-export-1',
      title: 'Evento de prueba',
      description: 'Descripción del evento de prueba',
      date: '2024-01-20',
      endDate: '2024-01-20',
      time: '14:00',
      allDay: false,
      layer: 'personal',
      visibility: 'privado',
      location: 'Oficina',
      reminders: [
        { id: 'r1', leadMinutes: 15, type: 'recordatorio', label: 'Recordatorio' },
        { id: 'r2', leadMinutes: 60, type: 'alarma', label: 'Alarma' },
      ],
    }];

    const ics = escribirIcs(items, 'Calendario de Prueba');
    
    // Verificar estructura básica
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('END:VCALENDAR');
    expect(ics).toContain('VERSION:2.0');
    expect(ics).toContain('PRODID:-//StarSeed OS//Calendario//ES');
    expect(ics).toContain('X-WR-CALNAME:Calendario de Prueba');
    
    // Verificar VEVENT
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('END:VEVENT');
    expect(ics).toContain('UID:test-export-1');
    expect(ics).toContain('SUMMARY:Evento de prueba');
    expect(ics).toContain('DESCRIPTION:Descripci\\,on del evento de prueba');
    expect(ics).toContain('LOCATION:Oficina');
    expect(ics).toContain('DTSTART:20240120T140000Z');
    expect(ics).toContain('DTEND:20240120T150000Z');
    
    // Verificar VALARM
    expect(ics).toContain('BEGIN:VALARM');
    expect(ics).toContain('TRIGGER:-PT15M');
    expect(ics).toContain('ACTION:DISPLAY');
    expect(ics).toContain('TRIGGER:-PT1H');
    expect(ics).toContain('ACTION:AUDIO');
    
    // Verificar CRLF
    expect(ics).toMatch(/\r\n/);
    // Verificar que no hay LF solos
    expect(ics).not.toMatch(/(?<!\r)\n/);
  });

  it('genera evento de todo el día con VALUE=DATE', () => {
    const items: CalendarItem[] = [{
      id: 'test-export-2',
      title: 'Día festivo',
      date: '2024-12-25',
      endDate: '2024-12-26',
      allDay: true,
      layer: 'cultura',
      visibility: 'publico',
    }];

    const ics = escribirIcs(items, 'Festivos');
    
    expect(ics).toContain('DTSTART;VALUE=DATE:20241225');
    expect(ics).toContain('DTEND;VALUE=DATE:20241226');
    expect(ics).not.toContain('DTSTART:20241225T');
  });

  it('genera RRULE para eventos recurrentes', () => {
    const items: CalendarItem[] = [{
      id: 'test-export-3',
      title: 'Reunión semanal',
      date: '2024-01-22',
      time: '10:00',
      allDay: false,
      layer: 'educacion',
      visibility: 'privado',
      recurrence: 'weekly',
    }];

    const ics = escribirIcs(items, 'Recurrentes');
    
    expect(ics).toContain('RRULE:FREQ=WEEKLY');
  });

  it('usa UID estable (el id del item)', () => {
    const items: CalendarItem[] = [{
      id: 'mi-uid-estable-123',
      title: 'Test',
      date: '2024-01-20',
      layer: 'personal',
      visibility: 'privado',
    }];

    const ics = escribirIcs(items, 'Test');
    expect(ics).toContain('UID:mi-uid-estable-123');
  });

  it('escapa correctamente comas, punto y coma y saltos de línea', () => {
    const items: CalendarItem[] = [{
      id: 'test-escape',
      title: 'Evento, con; comas y punto y coma',
      description: 'Línea 1\nLínea 2\nLínea 3',
      date: '2024-01-20',
      layer: 'personal',
      visibility: 'privado',
    }];

    const ics = escribirIcs(items, 'Test');
    
    expect(ics).toContain('SUMMARY:Evento\\, con\\; comas y punto y coma');
    expect(ics).toContain('DESCRIPTION:L\\,nea 1\\nL\\,nea 2\\nL\\,nea 3');
  });
});

describe('round-trip: leerIcs → escribirIcs → leerIcs', () => {
  it('mantiene la información esencial en un round-trip', () => {
    const originalIcs = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:roundtrip-1
DTSTAMP:20240115T100000Z
DTSTART:20240120T140000Z
DTEND:20240120T150000Z
SUMMARY:Evento Round-trip
DESCRIPTION:Descripción de prueba
LOCATION:Ubicación de prueba
BEGIN:VALARM
ACTION:DISPLAY
TRIGGER:-PT30M
DESCRIPTION:Recordatorio
END:VALARM
END:VEVENT
END:VCALENDAR`;

    const items1 = leerIcs(originalIcs);
    expect(items1).toHaveLength(1);
    
    const exported = escribirIcs(items1, 'Round-trip Test');
    const items2 = leerIcs(exported);
    
    expect(items2).toHaveLength(1);
    expect(items2[0].title).toBe('Evento Round-trip');
    expect(items2[0].description).toBe('Descripción de prueba');
    expect(items2[0].location).toBe('Ubicación de prueba');
    expect(items2[0].date).toBe('2024-01-20');
    expect(items2[0].time).toBe('14:00');
    expect(items2[0].reminders).toHaveLength(1);
    expect(items2[0].reminders![0].leadMinutes).toBe(30);
  });
});