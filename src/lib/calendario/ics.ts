import type { CalendarItem, CalendarLayer, CalendarVisibility, EventReminder } from '@/contexts/calendar-context';

export interface IcsParseOptions {
  windowStart?: string;
  windowEnd?: string;
}

function unfoldLines(text: string): string {
  return text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
}

function unescapeIcs(text: string): string {
  return text
    .replace(/\\n/g, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

function escapeIcs(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

function foldLine(line: string): string[] {
  const maxLen = 75;
  if (line.length <= maxLen) return [line];
  const lines: string[] = [];
  let remaining = line;
  while (remaining.length > maxLen) {
    lines.push(remaining.slice(0, maxLen));
    remaining = ' ' + remaining.slice(maxLen);
  }
  lines.push(remaining);
  return lines;
}

function parseDateTimeValue(value: string): { date: string; time?: string; allDay: boolean } {
  if (value.length === 8 && /^\d{8}$/.test(value)) {
    const year = value.slice(0, 4);
    const month = value.slice(4, 6);
    const day = value.slice(6, 8);
    return { date: `${year}-${month}-${day}`, allDay: true };
  }
  if (value.length >= 15 && value[8] === 'T') {
    const year = value.slice(0, 4);
    const month = value.slice(4, 6);
    const day = value.slice(6, 8);
    const hour = value.slice(9, 11);
    const minute = value.slice(11, 13);
    return { date: `${year}-${month}-${day}`, time: `${hour}:${minute}`, allDay: false };
  }
  return { date: '1970-01-01', allDay: true };
}

function parseDuration(trigger: string): number | null {
  const match = trigger.match(/^-?P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return null;
  const days = parseInt(match[1] || '0', 10);
  const hours = parseInt(match[2] || '0', 10);
  const minutes = parseInt(match[3] || '0', 10);
  const seconds = parseInt(match[4] || '0', 10);
  return days * 24 * 60 + hours * 60 + minutes + (seconds > 30 ? 1 : 0);
}

function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() + days);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function addWeeks(dateStr: string, weeks: number): string {
  return addDays(dateStr, weeks * 7);
}

function addMonths(dateStr: string, months: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCMonth(date.getUTCMonth() + months);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function addYears(dateStr: string, years: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCFullYear(date.getUTCFullYear() + years);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function parseRRule(rrule: string): { freq: string; interval: number; count?: number; until?: string; byday?: string[] } | null {
  const params: Record<string, string> = {};
  for (const part of rrule.split(';')) {
    const [key, value] = part.split('=');
    if (key && value) params[key.toUpperCase()] = value;
  }
  if (!params.FREQ) return null;
  return {
    freq: params.FREQ,
    interval: params.INTERVAL ? parseInt(params.INTERVAL, 10) : 1,
    count: params.COUNT ? parseInt(params.COUNT, 10) : undefined,
    until: params.UNTIL ? (params.UNTIL.length === 8 ? `${params.UNTIL.slice(0,4)}-${params.UNTIL.slice(4,6)}-${params.UNTIL.slice(6,8)}` : params.UNTIL) : undefined,
    byday: params.BYDAY ? params.BYDAY.split(',') : undefined,
  };
}

function findFirstByday(startDate: string, byday: string[]): string {
  const dayMap: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
  const targetDays = byday.map(d => dayMap[d]).filter(d => d !== undefined);
  let current = startDate;
  for (let i = 0; i < 7; i++) {
    const currentDay = new Date(current + 'T00:00:00Z').getUTCDay();
    if (targetDays.includes(currentDay)) return current;
    current = addDays(current, 1);
  }
  return startDate;
}

function expandRecurrence(
  startDate: string,
  rrule: ReturnType<typeof parseRRule>,
  windowStart: string,
  windowEnd: string
): string[] {
  if (!rrule) return [startDate];
  
  const dates: string[] = [];
  let current = startDate;
  const interval = rrule.interval || 1;
  let count = 0;
  const maxCount = rrule.count || 1000;
  const untilDate = rrule.until || windowEnd;
  
  if (rrule.freq === 'WEEKLY' && rrule.byday) {
    current = findFirstByday(startDate, rrule.byday);
  }
  
  while (count < maxCount && current <= windowEnd && current <= untilDate) {
    if (current >= windowStart) {
      if (rrule.freq === 'WEEKLY' && rrule.byday) {
        const currentDay = new Date(current + 'T00:00:00Z').getUTCDay();
        const dayMap: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
        if (rrule.byday.some(d => dayMap[d] === currentDay)) {
          dates.push(current);
        }
      } else {
        dates.push(current);
      }
    }
    
    switch (rrule.freq) {
      case 'DAILY':
        current = addDays(current, interval);
        break;
      case 'WEEKLY':
        current = addWeeks(current, interval);
        break;
      case 'MONTHLY':
        current = addMonths(current, interval);
        break;
      case 'YEARLY':
        current = addYears(current, interval);
        break;
      default:
        return dates;
    }
    count++;
  }
  
  return dates;
}

function parseVEvent(lines: string[], baseIndex: number): { item: CalendarItem | null; nextIndex: number } {
  const props: Record<string, string[]> = {};
  let i = baseIndex;
  
  while (i < lines.length) {
    const line = lines[i];
    if (line === 'END:VEVENT') break;
    if (line === 'BEGIN:VALARM') {
      const { alarm, nextIndex } = parseVAlarm(lines, i);
      if (alarm) {
        if (!props.VALARM) props.VALARM = [];
        props.VALARM.push(JSON.stringify(alarm));
      }
      i = nextIndex;
      continue;
    }
    if (line.includes(':')) {
      const colonIdx = line.indexOf(':');
      const key = line.slice(0, colonIdx);
      const value = line.slice(colonIdx + 1);
      if (!props[key]) props[key] = [];
      props[key].push(value);
    }
    i++;
  }
  
  const uid = props.UID?.[0] || `ics-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const summary = props.SUMMARY?.[0] || 'Sin título';
  const description = props.DESCRIPTION?.[0];
  const location = props.LOCATION?.[0];
  
  let dtStart = props.DTSTART?.[0];
  let dtEnd = props.DTEND?.[0];
  
  const startValue = dtStart ? dtStart.split(':').pop() || '' : '';
  const endValue = dtEnd ? dtEnd.split(':').pop() || '' : '';
  
  const startParsed = startValue ? parseDateTimeValue(startValue) : { date: '1970-01-01', allDay: true };
  const endParsed = endValue ? parseDateTimeValue(endValue) : { date: startParsed.date, allDay: true };
  
  let recurrence: CalendarItem['recurrence'] = 'none';
  let rruleParsed = parseRRule(props.RRULE?.[0] || '');
  if (rruleParsed) {
    switch (rruleParsed.freq) {
      case 'DAILY': recurrence = 'daily'; break;
      case 'WEEKLY': recurrence = 'weekly'; break;
      case 'MONTHLY': recurrence = 'monthly'; break;
      case 'YEARLY': recurrence = 'yearly'; break;
    }
  }
  
  const reminders: EventReminder[] = [];
  if (props.VALARM) {
    for (const alarmStr of props.VALARM) {
      try {
        const alarm = JSON.parse(alarmStr);
        if (alarm.triggerMinutes !== undefined) {
          reminders.push({
            id: `rmd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            leadMinutes: alarm.triggerMinutes,
            type: alarm.action === 'AUDIO' ? 'alarma' : 'recordatorio',
            label: alarm.description,
          });
        }
      } catch {
        // ignore parse errors
      }
    }
  }
  
  const layer = (props.CATEGORIES?.[0] as CalendarLayer) || 'personal';
  const visibility = (props.CLASS?.[0] === 'PUBLIC' ? 'publico' : 'privado') as CalendarVisibility;
  
  const item: CalendarItem = {
    id: uid,
    title: unescapeIcs(summary),
    description: description ? unescapeIcs(description) : undefined,
    date: startParsed.date,
    endDate: endParsed.date !== startParsed.date ? endParsed.date : (item.allDay ? addDays(startParsed.date, 1) : undefined),
    time: startParsed.time,
    allDay: startParsed.allDay,
    layer,
    visibility,
    location: location ? unescapeIcs(location) : undefined,
    reminders: reminders.length > 0 ? reminders : undefined,
    recurrence,
  };
  
  return { item, nextIndex: i + 1 };
}

function parseVAlarm(lines: string[], baseIndex: number): { alarm: { action: string; triggerMinutes: number; description?: string } | null; nextIndex: number } {
  let action = 'DISPLAY';
  let trigger = '';
  let description = '';
  let i = baseIndex;
  
  while (i < lines.length) {
    const line = lines[i];
    if (line === 'END:VALARM') break;
    if (line.startsWith('ACTION:')) action = line.slice(7);
    else if (line.startsWith('TRIGGER:')) trigger = line.slice(8);
    else if (line.startsWith('DESCRIPTION:')) description = line.slice(12);
    i++;
  }
  
  const triggerMinutes = parseDuration(trigger);
  if (triggerMinutes === null) return { alarm: null, nextIndex: i + 1 };
  
  return { alarm: { action, triggerMinutes, description: description ? unescapeIcs(description) : undefined }, nextIndex: i + 1 };
}

export function leerIcs(texto: string, options: IcsParseOptions = {}): CalendarItem[] {
  const windowStart = options.windowStart || '1970-01-01';
  const windowEnd = options.windowEnd || '2100-12-31';
  
  const unfolded = unfoldLines(texto);
  const lines = unfolded.split('\n').map(l => l.trim()).filter(l => l);
  
  const items: CalendarItem[] = [];
  let i = 0;
  
  while (i < lines.length) {
    if (lines[i] === 'BEGIN:VEVENT') {
      const { item, nextIndex } = parseVEvent(lines, i + 1);
      if (item) {
        if (item.recurrence && item.recurrence !== 'none') {
          const rruleStr = lines.slice(i + 1, nextIndex - 1).find(l => l.startsWith('RRULE:'));
          const rrule = rruleStr ? parseRRule(rruleStr.slice(6)) : null;
          if (rrule) {
            const dates = expandRecurrence(item.date, rrule, windowStart, windowEnd);
            for (const date of dates) {
              const expandedItem: CalendarItem = {
                ...item,
                id: `${item.id}-${date.replace(/-/g, '')}`,
                date,
                endDate: item.endDate ? addDays(item.endDate, (new Date(date).getTime() - new Date(item.date).getTime()) / (1000 * 60 * 60 * 24)) : undefined,
              };
              items.push(expandedItem);
            }
          } else {
            items.push(item);
          }
        } else {
          items.push(item);
        }
      }
      i = nextIndex;
    } else {
      i++;
    }
  }
  
  return items;
}

function formatDateTime(date: string, time?: string, allDay = false): string {
  const datePart = date.replace(/-/g, '');
  if (allDay || !time) {
    return `DTSTART;VALUE=DATE:${datePart}`;
  }
  const timePart = time.replace(':', '') + '00';
  return `DTSTART:${datePart}T${timePart}Z`;
}

function formatDateTimeEnd(date: string, time?: string, allDay = false): string {
  const datePart = date.replace(/-/g, '');
  if (allDay || !time) {
    return `DTEND;VALUE=DATE:${datePart}`;
  }
  const timePart = time.replace(':', '') + '00';
  return `DTEND:${datePart}T${timePart}Z`;
}

function formatRRule(recurrence: CalendarItem['recurrence']): string | null {
  switch (recurrence) {
    case 'daily': return 'RRULE:FREQ=DAILY';
    case 'weekly': return 'RRULE:FREQ=WEEKLY';
    case 'monthly': return 'RRULE:FREQ=MONTHLY';
    case 'yearly': return 'RRULE:FREQ=YEARLY';
    default: return null;
  }
}

function formatTriggerMinutes(minutes: number): string {
  const totalMinutes = Math.abs(minutes);
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const mins = totalMinutes % 60;
  
  let result = '-P';
  if (days > 0) result += `${days}D`;
  if (hours > 0 || mins > 0 || days === 0) result += 'T';
  if (hours > 0) result += `${hours}H`;
  if (mins > 0) result += `${mins}M`;
  return `TRIGGER:${result}`;
}

function writeFolded(key: string, value: string): string[] {
  const escaped = escapeIcs(value);
  const line = `${key}:${escaped}`;
  return foldLine(line);
}

export function escribirIcs(items: CalendarItem[], nombre: string): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//StarSeed OS//Calendario//ES',
    `X-WR-CALNAME:${escapeIcs(nombre)}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];
  
  for (const item of items) {
    lines.push('BEGIN:VEVENT');
    
    for (const folded of writeFolded('UID', item.id)) lines.push(folded);
    for (const folded of writeFolded('DTSTAMP', new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z')) lines.push(folded);
    for (const folded of writeFolded('SUMMARY', item.title)) lines.push(folded);
    if (item.description) for (const folded of writeFolded('DESCRIPTION', item.description)) lines.push(folded);
    if (item.location) for (const folded of writeFolded('LOCATION', item.location)) lines.push(folded);
    
    lines.push(formatDateTime(item.date, item.time, item.allDay));
    const endDate = item.endDate || (item.allDay ? addDays(item.date, 1) : item.date);
    lines.push(formatDateTimeEnd(endDate, item.time, item.allDay));
    
    const rrule = formatRRule(item.recurrence);
    if (rrule) lines.push(rrule);
    
    if (item.reminders && item.reminders.length > 0) {
      for (const reminder of item.reminders) {
        lines.push('BEGIN:VALARM');
        lines.push(`ACTION:${reminder.type === 'alarma' ? 'AUDIO' : 'DISPLAY'}`);
        lines.push(formatTriggerMinutes(-reminder.leadMinutes));
        if (reminder.label) for (const folded of writeFolded('DESCRIPTION', reminder.label)) lines.push(folded);
        lines.push('END:VALARM');
      }
    }
    
    lines.push('END:VEVENT');
  }
  
  lines.push('END:VCALENDAR');
  
  return lines.join('\r\n') + '\r\n';
}