// src/lib/calendario/ics.ts
import type { CalendarItem, CalendarLayer, CalendarVisibility, CalendarRecurrence, EventReminder } from '@/contexts/calendar-context';

export interface IcsExportOptions {
  prodId?: string;
  method?: string;
}

/**
 * Despliega líneas plegadas de iCalendar (RFC 5545 sección 3.1: líneas que empiezan por espacio o tabulador se unen a la anterior).
 */
export function desplegarLineasIcs(rawContent: string): string[] {
  const lineasNorm = rawContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = lineasNorm.split('\n');
  const unfolded: string[] = [];

  for (const line of rawLines) {
    if ((line.startsWith(' ') || line.startsWith('\t')) && unfolded.length > 0) {
      unfolded[unfolded.length - 1] += line.slice(1);
    } else if (line.trim() !== '') {
      unfolded.push(line);
    }
  }
  return unfolded;
}

/**
 * Escapa caracteres especiales en propiedades iCalendar (;, ,, \, saltos de línea).
 */
export function escaparIcs(str: string): string {
  return str
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

/**
 * Desescapa caracteres especiales en propiedades iCalendar.
 */
export function desescaparIcs(str: string): string {
  return str
    .replace(/\\n/g, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

/**
 * Parsea una fecha iCalendar (YYYYMMDDTHHMMSSZ o YYYYMMDD o con TZID).
 */
export function parsearFechaIcs(valStr: string): { date: string; time?: string; allDay: boolean } {
  const clean = valStr.trim();
  // Formato YYYYMMDD (todo el día)
  if (/^\d{8}$/.test(clean)) {
    const y = clean.slice(0, 4);
    const m = clean.slice(4, 6);
    const d = clean.slice(6, 8);
    return { date: `${y}-${m}-${d}`, allDay: true };
  }
  // Formato YYYYMMDDTHHMMSSZ o YYYYMMDDTHHMMSS
  const match = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z?$/);
  if (match) {
    const [, y, m, d, hh, mm] = match;
    return {
      date: `${y}-${m}-${d}`,
      time: `${hh}:${mm}`,
      allDay: false,
    };
  }
  // Si viene con formato extendido o parcial
  if (clean.length >= 10 && clean[4] === '-' && clean[7] === '-') {
    return {
      date: clean.slice(0, 10),
      time: clean.length >= 16 ? clean.slice(11, 16) : undefined,
      allDay: clean.length < 16,
    };
  }
  return { date: clean.slice(0, 10) || '2026-01-01', allDay: true };
}

/**
 * Formatea fecha y hora a iCalendar (YYYYMMDDTHHMMSSZ o YYYYMMDD).
 */
export function formatearFechaIcs(dateStr: string, timeStr?: string, allDay?: boolean): string {
  const cleanDate = dateStr.replace(/-/g, '');
  if (allDay || !timeStr) {
    return cleanDate;
  }
  const cleanTime = timeStr.replace(/:/g, '') + '00';
  return `${cleanDate}T${cleanTime}Z`;
}

/**
 * Pliega una línea iCalendar a 75 octetos (caracteres) máximo por línea (RFC 5545).
 */
export function plegarLineaIcs(linea: string): string {
  const octetosMax = 75;
  if (linea.length <= octetosMax) return linea;

  let resultado = '';
  let resto = linea;
  let esPrimera = true;

  while (resto.length > 0) {
    const limite = esPrimera ? octetosMax : octetosMax - 1;
    const trozo = resto.slice(0, limite);
    resto = resto.slice(limite);

    if (esPrimera) {
      resultado += trozo;
      esPrimera = false;
    } else {
      resultado += '\r\n ' + trozo;
    }
  }
  return resultado;
}

/**
 * Parsea RRULE simple (FREQ, INTERVAL, COUNT, UNTIL, BYDAY).
 */
export function parsearRrule(rruleStr: string): CalendarRecurrence {
  const upper = rruleStr.toUpperCase();
  if (upper.includes('FREQ=DAILY')) return 'daily';
  if (upper.includes('FREQ=WEEKLY')) return 'weekly';
  if (upper.includes('FREQ=MONTHLY')) return 'monthly';
  if (upper.includes('FREQ=YEARLY')) return 'yearly';
  return 'none';
}

/**
 * Lee un archivo .ics y devuelve un array de CalendarItem con expansión de RRULE básica en una ventana de fechas.
 */
export function leerIcs(textoIcs: string, ventanaDias = 365): CalendarItem[] {
  const lineas = desplegarLineasIcs(textoIcs);
  const items: CalendarItem[] = [];

  let enVevent = false;
  let currentItem: Partial<CalendarItem> & { 
    rrule?: string; 
    until?: string; 
    count?: number; 
    interval?: number;
    valarms: EventReminder[];
  } = { valarms: [] };

  for (const linea of lineas) {
    const partes = linea.indexOf(':');
    if (partes === -1) continue;
    const claveProp = linea.slice(0, partes);
    const valorProp = linea.slice(partes + 1);

    // Limpiar parámetros de clave (ej. DTSTART;TZID=Europe/Madrid -> DTSTART)
    const claveBase = claveProp.split(';')[0].toUpperCase();

    if (claveBase === 'BEGIN' && valorProp.toUpperCase() === 'VEVENT') {
      enVevent = true;
      currentItem = { valarms: [] };
      continue;
    }

    if (claveBase === 'END' && valorProp.toUpperCase() === 'VEVENT') {
      enVevent = false;
      if (currentItem.title && currentItem.date) {
        const baseId = currentItem.id || `ics-${Math.random().toString(36).slice(2, 9)}`;
        const rrule = currentItem.rrule;
        const recurrencia = rrule ? parsearRrule(rrule) : 'none';

        const itemBase: CalendarItem = {
          id: baseId,
          title: currentItem.title,
          description: currentItem.description,
          date: currentItem.date,
          endDate: currentItem.endDate,
          time: currentItem.time,
          allDay: currentItem.allDay ?? true,
          layer: currentItem.layer || 'externa',
          visibility: currentItem.visibility || 'privado',
          location: currentItem.location,
          recurrence: recurrencia,
          reminders: currentItem.valarms.length > 0 ? currentItem.valarms : undefined,
        };

        items.push(itemBase);

        // Si hay recurrencia, expandir en la ventana de fechas (ej. hasta ventanaDias)
        if (recurrencia !== 'none' && currentItem.date) {
          const fechaInicioObj = new Date(currentItem.date + 'T00:00:00Z');
          const limiteObj = new Date(fechaInicioObj.getTime() + ventanaDias * 24 * 60 * 60 * 1000);
          let pasoMs = 24 * 60 * 60 * 1000;
          if (recurrencia === 'weekly') pasoMs = 7 * 24 * 60 * 60 * 1000;
          if (recurrencia === 'monthly') pasoMs = 30 * 24 * 60 * 60 * 1000;
          if (recurrencia === 'yearly') pasoMs = 365 * 24 * 60 * 60 * 1000;

          let cursorMs = fechaInicioObj.getTime() + pasoMs;
          let contador = 1;
          const maxCount = currentItem.count || 50;

          while (cursorMs <= limiteObj.getTime() && contador < maxCount) {
            const cursorDate = new Date(cursorMs).toISOString().slice(0, 10);
            items.push({
              ...itemBase,
              id: `${baseId}-rec-${contador}`,
              date: cursorDate,
            });
            cursorMs += pasoMs;
            contador++;
          }
        }
      }
      continue;
    }

    if (enVevent) {
      if (claveBase === 'UID') {
        currentItem.id = valorProp.trim();
      } else if (claveBase === 'SUMMARY') {
        currentItem.title = desescaparIcs(valorProp);
      } else if (claveBase === 'DESCRIPTION') {
        currentItem.description = desescaparIcs(valorProp);
      } else if (claveBase === 'LOCATION') {
        currentItem.location = desescaparIcs(valorProp);
      } else if (claveBase === 'DTSTART') {
        const parsed = parsearFechaIcs(valorProp);
        currentItem.date = parsed.date;
        if (parsed.time) currentItem.time = parsed.time;
        currentItem.allDay = parsed.allDay;
      } else if (claveBase === 'DTEND') {
        const parsed = parsearFechaIcs(valorProp);
        currentItem.endDate = parsed.date;
      } else if (claveBase === 'RRULE') {
        currentItem.rrule = valorProp;
      } else if (claveBase === 'BEGIN' && valorProp.toUpperCase() === 'VALARM') {
        // Soporte VALARM básico
      } else if (claveBase === 'TRIGGER') {
        const trig = valorProp.toUpperCase();
        let min = 15;
        if (trig.includes('-PT') || trig.includes('-P')) {
          if (trig.includes('H')) {
            const hMatch = trig.match(/(\d+)H/);
            if (hMatch) min = parseInt(hMatch[1], 10) * 60;
          } else if (trig.includes('M')) {
            const mMatch = trig.match(/(\d+)M/);
            if (mMatch) min = parseInt(mMatch[1], 10);
          }
        }
        currentItem.valarms.push({
          id: `alarm-${Math.random().toString(36).slice(2, 6)}`,
          leadMinutes: min,
          type: 'alarma',
          label: 'Recordatorio iCal',
        });
      }
    }
  }

  return items;
}

/**
 * Escribe elementos de calendario a formato iCalendar (.ics) válido con CRLF y plegado.
 */
export function escribirIcs(items: CalendarItem[], nombreCalendario = 'StarSeed OS Calendar', options?: IcsExportOptions): string {
  const prodId = options?.prodId || '-//StarSeed OS//Sincrómetro Unificado//ES';
  const lineas: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${prodId}`,
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escaparIcs(nombreCalendario)}`,
    'METHOD:PUBLISH',
  ];

  for (const item of items) {
    lineas.push('BEGIN:VEVENT');
    const uid = item.id || `uid-${Math.random().toString(36).slice(2, 11)}@starseed.os`;
    lineas.push(`UID:${uid}`);
    
    const dtstamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    lineas.push(`DTSTAMP:${dtstamp}`);

    const dtstart = formatearFechaIcs(item.date, item.time, item.allDay);
    lineas.push(`DTSTART:${dtstart}`);

    if (item.endDate) {
      const dtend = formatearFechaIcs(item.endDate, undefined, item.allDay);
      lineas.push(`DTEND:${dtend}`);
    }

    lineas.push(`SUMMARY:${escaparIcs(item.title)}`);

    if (item.description) {
      lineas.push(`DESCRIPTION:${escaparIcs(item.description)}`);
    }

    if (item.location) {
      lineas.push(`LOCATION:${escaparIcs(item.location)}`);
    }

    if (item.recurrence && item.recurrence !== 'none') {
      const freqMap: Record<string, string> = {
        daily: 'DAILY',
        weekly: 'WEEKLY',
        monthly: 'MONTHLY',
        yearly: 'YEARLY',
      };
      lineas.push(`RRULE:FREQ=${freqMap[item.recurrence] || 'DAILY'}`);
    }

    if (item.reminders && item.reminders.length > 0) {
      for (const rem of item.reminders) {
        lineas.push('BEGIN:VALARM');
        lineas.push('ACTION:DISPLAY');
        lineas.push(`DESCRIPTION:${escaparIcs(rem.label || item.title)}`);
        const mins = rem.leadMinutes || 15;
        lineas.push(`TRIGGER:-PT${mins}M`);
        lineas.push('END:VALARM');
      }
    }

    lineas.push('END:VEVENT');
  }

  lineas.push('END:VCALENDAR');

  // Plegar líneas y unir con CRLF
  const textoFinal = lineas.map(l => plegarLineaIcs(l)).join('\r\n') + '\r\n';
  return textoFinal;
}
