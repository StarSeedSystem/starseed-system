/**
 * Analizador y exportador iCalendar (.ics) puro.
 * Sin red, sin React, solo funciones puras.
 */
import type { CalendarItem, CalendarLayer, CalendarVisibility, EventReminder } from "@/contexts/calendar-context";
import { numeroDia, sumarDias } from "./recurrencia";

const dos = (n: number) => String(n).padStart(2, "0");
const fechaLocal = (d: Date) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
const horaLocal = (d: Date) => `${dos(d.getHours())}:${dos(d.getMinutes())}`;

/** Instante de una hora de reloj en una zona con nombre, o null si el navegador no la conoce. */
function instanteEnZona(y: number, mes: number, d: number, h: number, min: number, zona: string): Date | null {
    try {
        const fmt = new Intl.DateTimeFormat("en-US", {
            timeZone: zona, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric",
        });
        const reloj = Date.UTC(y, mes - 1, d, h, min);
        const desfase = (t: number) => {
            const p = Object.fromEntries(fmt.formatToParts(new Date(t)).map((x) => [x.type, Number(x.value)]));
            return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - t;
        };
        // Dos pasadas: la segunda acierta también en los días de cambio de hora.
        const t = reloj - desfase(reloj);
        return new Date(reloj - desfase(t));
    } catch {
        return null;
    }
}

export interface VentanaFechas {
    desde: string; // ISO YYYY-MM-DD
    hasta: string; // ISO YYYY-MM-DD
}

export type OpcionesLeerIcs = VentanaFechas;

function desplegarLineas(texto: string): string {
    return texto.replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "");
}

function parsearFechaIcs(valor: string, tzid?: string): { date: string; time?: string; allDay: boolean } {
    const esFecha = valor.includes("VALUE=DATE") || /^\d{8}$/.test(valor.replace(/.*:/, ""));
    if (esFecha) {
        const fecha = valor.replace(/.*:/, "");
        return {
            date: `${fecha.slice(0, 4)}-${fecha.slice(4, 6)}-${fecha.slice(6, 8)}`,
            allDay: true,
        };
    }
    const fechaHora = valor.replace(/.*:/, "");
    const n = (a: number, b: number) => Number(fechaHora.slice(a, b));
    const instante = fechaHora.length < 15
        ? null
        : fechaHora.endsWith("Z")
            ? new Date(Date.UTC(n(0, 4), n(4, 6) - 1, n(6, 8), n(9, 11), n(11, 13)))
            : tzid
                ? instanteEnZona(n(0, 4), n(4, 6), n(6, 8), n(9, 11), n(11, 13), tzid)
                : null;
    // Con zona conocida, la entrada se enseña en la hora de quien la mira.
    if (instante) return { date: fechaLocal(instante), time: horaLocal(instante), allDay: false };
    const fecha = `${fechaHora.slice(0, 4)}-${fechaHora.slice(4, 6)}-${fechaHora.slice(6, 8)}`;
    const hora = fechaHora.length >= 15 ? `${fechaHora.slice(9, 11)}:${fechaHora.slice(11, 13)}` : undefined;
    return { date: fecha, time: hora, allDay: false };
}

function extraerValor(linea: string): string {
    const idx = linea.indexOf(":");
    return idx >= 0 ? linea.slice(idx + 1) : "";
}

function parsearRrule(valor: string): CalendarItem["recurrence"] {
    const freqMatch = valor.match(/FREQ=(\w+)/i);
    if (!freqMatch) return "none";
    const freq = freqMatch[1].toLowerCase();
    if (freq === "daily") return "daily";
    if (freq === "weekly") return "weekly";
    if (freq === "monthly") return "monthly";
    if (freq === "yearly") return "yearly";
    return "none";
}

function parsearTrigger(valor: string): number | null {
    const match = valor.match(/-?P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/i);
    if (!match) return null;
    const dias = Number(match[1] ?? 0);
    const horas = Number(match[2] ?? 0);
    const minutos = Number(match[3] ?? 0);
    const segundos = Number(match[4] ?? 0);
    return dias * 24 * 60 + horas * 60 + minutos + Math.ceil(segundos / 60);
}

function expandirRecurrencia(
    item: CalendarItem,
    rruleTexto: string,
    ventana: VentanaFechas
): CalendarItem[] {
    const freq = rruleTexto.match(/FREQ=(\w+)/i)?.[1]?.toUpperCase();
    const interval = Number(rruleTexto.match(/INTERVAL=(\d+)/i)?.[1] ?? 1);
    const count = Number(rruleTexto.match(/COUNT=(\d+)/i)?.[1] ?? 0);
    const untilMatch = rruleTexto.match(/UNTIL=(\d{8}T?\d*Z?)/i);
    const byDay = rruleTexto.match(/BYDAY=([^;]+)/i)?.[1]?.split(",");

    if (!freq) return [item];

    const inicio = new Date(`${item.date}T${item.time ?? "00:00"}`);
    const finVentana = new Date(`${ventana.hasta}T23:59:59`);
    const maxFecha = untilMatch ? new Date(untilMatch[1].replace(/(\d{4})(\d{2})(\d{2})T?(\d{2})?(\d{2})?(\d{2})?Z?/, "$1-$2-$3T$4:$5:$6")) : finVentana;
    const limite = count > 0 ? count : 100;

    const resultados: CalendarItem[] = [];
    let contador = 0;

    // Siempre incluir el DTSTART como primera instancia
    const fechaInicioStr = fechaLocal(inicio);
    if (fechaInicioStr >= ventana.desde && fechaInicioStr <= ventana.hasta) {
        resultados.push({ ...item, id: `${item.id}-${contador}`, date: fechaInicioStr });
        contador++;
    }

    switch (freq) {
        case "DAILY": {
            let actual = new Date(inicio);
            actual.setDate(actual.getDate() + interval);
            while (actual <= maxFecha && actual <= finVentana && contador < limite) {
                const fechaStr = fechaLocal(actual);
                if (fechaStr >= ventana.desde) {
                    resultados.push({ ...item, id: `${item.id}-${contador}`, date: fechaStr });
                    contador++;
                }
                actual.setDate(actual.getDate() + interval);
            }
            break;
        }
        case "WEEKLY": {
            if (byDay && byDay.length > 0) {
                const diasSemana = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
                const objetivos = byDay.map((d) => diasSemana.indexOf(d)).filter((i) => i >= 0).sort((a, b) => a - b);
                if (objetivos.length > 0) {
                    // Generar instancias semanales a partir de la semana del DTSTART
                    // El domingo de la semana del DTSTART
                    let semanaBase = new Date(inicio);
                    semanaBase.setDate(semanaBase.getDate() - semanaBase.getDay()); // Domingo de esa semana
                    for (let semana = 0; semana < 52 * interval && contador < limite; semana++) {
                        for (const obj of objetivos) {
                            const fechaEvento = new Date(semanaBase);
                            fechaEvento.setDate(fechaEvento.getDate() + obj);
                            // Saltar el DTSTART mismo (ya se agregó) y fechas antes del DTSTART
                            if (fechaEvento <= inicio) continue;
                            if (fechaEvento > maxFecha || fechaEvento > finVentana) break;
                            const fechaStr = fechaLocal(fechaEvento);
                            if (fechaStr >= ventana.desde) {
                                resultados.push({ ...item, id: `${item.id}-${contador}`, date: fechaStr });
                                contador++;
                            }
                        }
                        semanaBase.setDate(semanaBase.getDate() + 7 * interval);
                    }
                } else {
                    let actual = new Date(inicio);
                    actual.setDate(actual.getDate() + 7 * interval);
                    while (actual <= maxFecha && actual <= finVentana && contador < limite) {
                        const fechaStr = fechaLocal(actual);
                        if (fechaStr >= ventana.desde) {
                            resultados.push({ ...item, id: `${item.id}-${contador}`, date: fechaStr });
                            contador++;
                        }
                        actual.setDate(actual.getDate() + 7 * interval);
                    }
                }
            } else {
                let actual = new Date(inicio);
                actual.setDate(actual.getDate() + 7 * interval);
                while (actual <= maxFecha && actual <= finVentana && contador < limite) {
                    const fechaStr = fechaLocal(actual);
                    if (fechaStr >= ventana.desde) {
                        resultados.push({ ...item, id: `${item.id}-${contador}`, date: fechaStr });
                        contador++;
                    }
                    actual.setDate(actual.getDate() + 7 * interval);
                }
            }
            break;
        }
        case "MONTHLY": {
            let actual = new Date(inicio);
            actual.setMonth(actual.getMonth() + interval);
            while (actual <= maxFecha && actual <= finVentana && contador < limite) {
                const fechaStr = fechaLocal(actual);
                if (fechaStr >= ventana.desde) {
                    resultados.push({ ...item, id: `${item.id}-${contador}`, date: fechaStr });
                    contador++;
                }
                actual.setMonth(actual.getMonth() + interval);
            }
            break;
        }
        case "YEARLY": {
            let actual = new Date(inicio);
            actual.setFullYear(actual.getFullYear() + interval);
            while (actual <= maxFecha && actual <= finVentana && contador < limite) {
                const fechaStr = fechaLocal(actual);
                if (fechaStr >= ventana.desde) {
                    resultados.push({ ...item, id: `${item.id}-${contador}`, date: fechaStr });
                    contador++;
                }
                actual.setFullYear(actual.getFullYear() + interval);
            }
            break;
        }
        default:
            return [item];
    }

    return resultados.length > 0 ? resultados : [item];
}

export function leerIcs(texto: string, opciones?: OpcionesLeerIcs): CalendarItem[] {
    const lineas = desplegarLineas(texto).split("\n");
    const items: CalendarItem[] = [];
    let enEvento = false;
    let eventoActual: Partial<CalendarItem> = {};
    let rruleTexto = "";
    let finHora: string | undefined;
    const reminders: EventReminder[] = [];
    let enAlarma = false;
    let alarmaActual: Partial<EventReminder> = {};

    for (const linea of lineas) {
        const l = linea.trim();

        if (l === "BEGIN:VEVENT") {
            enEvento = true;
            eventoActual = { reminders: [] };
            rruleTexto = "";
            finHora = undefined;
            reminders.length = 0;
            continue;
        }

        if (l === "END:VEVENT") {
            if (eventoActual.title && eventoActual.date) {
                const { date, time, endDate, allDay } = eventoActual;
                if (allDay && endDate) {
                    // En .ics el último día va EXCLUIDO: «25 → 26» es solo el 25.
                    const ultimo = sumarDias(endDate, -1);
                    eventoActual.endDate = ultimo > date ? ultimo : undefined;
                } else if (endDate && time && finHora) {
                    const min = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
                    const dura = (numeroDia(endDate) - numeroDia(date)) * 1440 + min(finHora) - min(time);
                    if (dura > 0) eventoActual.durationMin = dura;
                    if (endDate === date) eventoActual.endDate = undefined;
                }
                const base: CalendarItem = {
                    id: eventoActual.id ?? `ics-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                    title: eventoActual.title!,
                    description: eventoActual.description,
                    date: eventoActual.date!,
                    time: eventoActual.time,
                    allDay: eventoActual.allDay,
                    endDate: eventoActual.endDate,
                    durationMin: eventoActual.durationMin,
                    layer: (eventoActual.layer as CalendarLayer) ?? "personal",
                    visibility: (eventoActual.visibility as CalendarVisibility) ?? "privado",
                    location: eventoActual.location,
                    reminders: eventoActual.reminders,
                    recurrence: eventoActual.recurrence,
                    tags: eventoActual.tags,
                    priority: eventoActual.priority,
                    sourceRef: eventoActual.sourceRef,
                };

                if (rruleTexto && opciones) {
                    const expandidos = expandirRecurrencia(base, rruleTexto, opciones);
                    items.push(...expandidos);
                } else {
                    items.push(base);
                }
            }
            enEvento = false;
            continue;
        }

        if (!enEvento) continue;

        if (l === "BEGIN:VALARM") {
            enAlarma = true;
            alarmaActual = {};
            continue;
        }

        if (l === "END:VALARM") {
            if (alarmaActual.leadMinutes !== undefined) {
                reminders.push({
                    id: `rmd-ics-${reminders.length}`,
                    leadMinutes: alarmaActual.leadMinutes,
                    type: alarmaActual.type ?? "alarma",
                    ...(alarmaActual.label ? { label: alarmaActual.label } : {}),
                });
                eventoActual.reminders = [...reminders];
            }
            enAlarma = false;
            continue;
        }

        if (l.startsWith("SUMMARY:")) {
            const valor = extraerValor(l).replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\:/g, ":").replace(/\\n/g, "\n");
            if (enAlarma) {
                alarmaActual.label = valor;
            } else {
                eventoActual.title = valor;
            }
        } else if (l.startsWith("DESCRIPTION:")) {
            const desc = extraerValor(l).replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\:/g, ":").replace(/\\n/g, "\n");
            if (enAlarma) alarmaActual.label = desc;
            else eventoActual.description = desc;
        } else if (l.startsWith("LOCATION:")) {
            eventoActual.location = extraerValor(l).replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\:/g, ":");
        } else if (l.startsWith("DTSTART")) {
            const tzid = l.match(/TZID=([^:;]+)/)?.[1];
            const parsed = parsearFechaIcs(l, tzid);
            eventoActual.date = parsed.date;
            eventoActual.time = parsed.time;
            eventoActual.allDay = parsed.allDay;
        } else if (l.startsWith("DTEND")) {
            const parsed = parsearFechaIcs(l, l.match(/TZID=([^:;]+)/)?.[1]);
            eventoActual.endDate = parsed.date;
            finHora = parsed.time;
        } else if (l.startsWith("DURATION:") && !enAlarma) {
            const dur = extraerValor(l).match(/PT(?:(\d+)H)?(?:(\d+)M)?/);
            if (dur) {
                const h = Number(dur[1] ?? 0);
                const m = Number(dur[2] ?? 0);
                eventoActual.durationMin = h * 60 + m;
            }
        } else if (l.startsWith("RRULE:")) {
            rruleTexto = extraerValor(l);
            eventoActual.recurrence = parsearRrule(rruleTexto);
        } else if (l.startsWith("UID:") && !enAlarma) {
            eventoActual.id = extraerValor(l);
        } else if (l.startsWith("TRIGGER:")) {
            const trigger = parsearTrigger(extraerValor(l));
            if (trigger !== null) alarmaActual.leadMinutes = trigger;
        } else if (l.startsWith("ACTION:")) {
            const action = extraerValor(l).toUpperCase();
            alarmaActual.type = action === "EMAIL" ? "recordatorio" : "alarma";
        }
    }

    return items;
}

function plegarLinea(linea: string): string[] {
    const LIMITE = 75;
    if (linea.length <= LIMITE) return [linea];
    const partes: string[] = [];
    let actual = linea;
    while (actual.length > LIMITE) {
        partes.push(actual.slice(0, LIMITE));
        actual = " " + actual.slice(LIMITE);
    }
    partes.push(actual);
    return partes;
}

function escaparTexto(texto: string): string {
    return texto
        .replace(/\\/g, "\\\\")
        .replace(/;/g, "\\;")
        .replace(/,/g, "\\,")
        .replace(/:/g, "\\:")
        .replace(/\n/g, "\\n")
        .replace(/\r/g, "");
}

/** DTSTART y DTEND. Las horas se guardan como hora local y en el .ics van en UTC. */
function formatearFechaIcs(item: CalendarItem): string[] {
    const dia = (f: string) => f.replace(/-/g, "");
    if (item.allDay || !item.time) {
        const ultimo = item.endDate && item.endDate > item.date ? item.endDate : item.date;
        return [`DTSTART;VALUE=DATE:${dia(item.date)}`, `DTEND;VALUE=DATE:${dia(sumarDias(ultimo, 1))}`];
    }
    const utc = (d: Date) => `${d.toISOString().replace(/[-:]/g, "").slice(0, 13)}00Z`;
    const inicio = new Date(`${item.date}T${item.time}:00`);
    const extra = item.endDate && item.endDate > item.date ? numeroDia(item.endDate) - numeroDia(item.date) : 0;
    const fin = extra > 0
        ? new Date(`${item.endDate}T${item.time}:00`)
        : new Date(inicio.getTime() + (item.durationMin && item.durationMin > 0 ? item.durationMin : 60) * 60_000);
    return [`DTSTART:${utc(inicio)}`, `DTEND:${utc(fin)}`];
}

function formatearRrule(recurrence: CalendarItem["recurrence"]): string | null {
    switch (recurrence) {
        case "daily":
            return "RRULE:FREQ=DAILY";
        case "weekly":
            return "RRULE:FREQ=WEEKLY";
        case "monthly":
            return "RRULE:FREQ=MONTHLY";
        case "yearly":
            return "RRULE:FREQ=YEARLY";
        default:
            return null;
    }
}

function formatearTrigger(minutos: number): string {
    if (minutos >= 24 * 60) {
        const dias = Math.floor(minutos / (24 * 60));
        const resto = minutos % (24 * 60);
        return resto > 0 ? `-P${dias}DT${Math.floor(resto / 60)}H${resto % 60}M` : `-P${dias}D`;
    }
    if (minutos >= 60) {
        const horas = Math.floor(minutos / 60);
        const mins = minutos % 60;
        return mins > 0 ? `-PT${horas}H${mins}M` : `-PT${horas}H`;
    }
    return `-PT${minutos}M`;
}

export function escribirIcs(items: CalendarItem[], nombre: string): string {
    const lineas: string[] = [
        "BEGIN:VCALENDAR",
        "PRODID:-//StarSeed OS//Sincrómetro//ES",
        "VERSION:2.0",
        "CALSCALE:GREGORIAN",
        `X-WR-CALNAME:${escaparTexto(nombre)}`,
    ];

    for (const item of items) {
        lineas.push("BEGIN:VEVENT");
        lineas.push(`UID:${item.id}@starseed.os`);
        lineas.push(`DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").split(".")[0]}Z`);
        lineas.push(...plegarLinea(`SUMMARY:${escaparTexto(item.title)}`));

        if (item.description) {
            lineas.push(...plegarLinea(`DESCRIPTION:${escaparTexto(item.description)}`));
        }
        if (item.location) {
            lineas.push(...plegarLinea(`LOCATION:${escaparTexto(item.location)}`));
        }

        lineas.push(...formatearFechaIcs(item));

        const rrule = formatearRrule(item.recurrence);
        if (rrule) lineas.push(rrule);

        if (item.reminders?.length) {
            for (const rem of item.reminders) {
                lineas.push("BEGIN:VALARM");
                lineas.push("ACTION:DISPLAY");
                lineas.push(`TRIGGER:${formatearTrigger(rem.leadMinutes)}`);
                if (rem.label) lineas.push(`DESCRIPTION:${escaparTexto(rem.label)}`);
                lineas.push("END:VALARM");
            }
        }

        lineas.push("END:VEVENT");
    }

    lineas.push("END:VCALENDAR");
    return lineas.join("\r\n") + "\r\n";
}