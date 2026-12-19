/**
 * Analizador y exportador iCalendar (.ics) puro.
 * Sin red, sin React, solo funciones puras.
 */
import type { CalendarItem, CalendarLayer, CalendarVisibility, EventReminder } from "@/contexts/calendar-context";

export interface VentanaFechas {
    desde: string; // ISO YYYY-MM-DD
    hasta: string; // ISO YYYY-MM-DD
}

export interface OpcionesLeerIcs {
    ventana?: VentanaFechas;
}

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
    const esUtc = fechaHora.endsWith("Z");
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

    console.log('[DEBUG expandirRecurrencia]', { itemId: item.id, freq, interval, count, byDay, ventana, itemDate: item.date, itemTime: item.time });

    if (!freq) return [item];

    const inicio = new Date(`${item.date}T${item.time ?? "00:00"}`);
    const finVentana = new Date(`${ventana.hasta}T23:59:59`);
    const maxFecha = untilMatch ? new Date(untilMatch[1].replace(/(\d{4})(\d{2})(\d{2})T?(\d{2})?(\d{2})?(\d{2})?Z?/, "$1-$2-$3T$4:$5:$6")) : finVentana;
    const limite = count > 0 ? count : 100;

    const resultados: CalendarItem[] = [];
    let contador = 0;

    // Siempre incluir el DTSTART como primera instancia
    const fechaInicioStr = inicio.toISOString().split("T")[0];
    console.log('[DEBUG] fechaInicioStr:', fechaInicioStr, 'ventana.desde:', ventana.desde, 'ventana.hasta:', ventana.hasta);
    if (fechaInicioStr >= ventana.desde && fechaInicioStr <= ventana.hasta) {
        resultados.push({ ...item, id: `${item.id}-${contador}`, date: fechaInicioStr });
        contador++;
        console.log('[DEBUG] Added DTSTART instance');
    }

    switch (freq) {
        case "DAILY": {
            let actual = new Date(inicio);
            actual.setDate(actual.getDate() + interval);
            while (actual <= maxFecha && actual <= finVentana && contador < limite) {
                const fechaStr = actual.toISOString().split("T")[0];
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
                    // Generar instancias semanales a partir de la semana siguiente al DTSTART
                    let semanaBase = new Date(inicio);
                    semanaBase.setDate(semanaBase.getDate() + (7 - semanaBase.getDay())); // Siguiente domingo
                    for (let semana = 0; semana < 52 * interval && contador < limite; semana++) {
                        for (const obj of objetivos) {
                            const fechaEvento = new Date(semanaBase);
                            fechaEvento.setDate(fechaEvento.getDate() + obj);
                            if (fechaEvento > maxFecha || fechaEvento > finVentana) break;
                            const fechaStr = fechaEvento.toISOString().split("T")[0];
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
                        const fechaStr = actual.toISOString().split("T")[0];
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
                    const fechaStr = actual.toISOString().split("T")[0];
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
                const fechaStr = actual.toISOString().split("T")[0];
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
                const fechaStr = actual.toISOString().split("T")[0];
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

export function leerIcs(texto: string, opciones: OpcionesLeerIcs = {}): CalendarItem[] {
    const lineas = desplegarLineas(texto).split("\n");
    const items: CalendarItem[] = [];
    let enEvento = false;
    let eventoActual: Partial<CalendarItem> = {};
    let rruleTexto = "";
    const reminders: EventReminder[] = [];
    let enAlarma = false;
    let alarmaActual: Partial<EventReminder> = {};

    for (const linea of lineas) {
        const l = linea.trim();

        if (l === "BEGIN:VEVENT") {
            enEvento = true;
            eventoActual = { reminders: [] };
            rruleTexto = "";
            reminders.length = 0;
            continue;
        }

        if (l === "END:VEVENT") {
            if (eventoActual.title) {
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

                console.log('[DEBUG leerIcs END:VEVENT]', { hasRrule: !!rruleTexto, rruleTexto, hasVentana: !!opciones.ventana, ventana: opciones.ventana });
                if (rruleTexto && opciones.ventana) {
                    const expandidos = expandirRecurrencia(base, rruleTexto, opciones.ventana);
                    console.log('[DEBUG] expandidos length:', expandidos.length);
                    items.push(...expandidos);
                } else {
                    console.log('[DEBUG] Pushing base only');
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
                reminders.push(alarmaActual as EventReminder);
                eventoActual.reminders = [...reminders];
            }
            enAlarma = false;
            continue;
        }

        if (l.startsWith("SUMMARY:")) {
            (enAlarma ? alarmaActual : eventoActual).title = extraerValor(l).replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\:/g, ":").replace(/\\n/g, "\n");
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
            const parsed = parsearFechaIcs(l);
            eventoActual.endDate = parsed.date;
        } else if (l.startsWith("DURATION:")) {
            const dur = extraerValor(l).match(/PT(?:(\d+)H)?(?:(\d+)M)?/);
            if (dur) {
                const h = Number(dur[1] ?? 0);
                const m = Number(dur[2] ?? 0);
                eventoActual.durationMin = h * 60 + m;
            }
        } else if (l.startsWith("RRULE:")) {
            rruleTexto = extraerValor(l);
            eventoActual.recurrence = parsearRrule(rruleTexto);
        } else if (l.startsWith("UID:")) {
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

function formatearFechaIcs(date: string, time?: string, allDay = false): string {
    const [y, m, d] = date.split("-");
    if (allDay || !time) {
        return `DTSTART;VALUE=DATE:${y}${m}${d}\r\nDTEND;VALUE=DATE:${y}${m}${String(Number(d) + 1).padStart(2, "0")}`;
    }
    const [hh, mm] = time.split(":");
    return `DTSTART:${y}${m}${d}T${hh}${mm}00Z\r\nDTEND:${y}${m}${d}T${String(Number(hh) + 1).padStart(2, "0")}${mm}00Z`;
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
        return `-P${dias}D`;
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
        lineas.push(`SUMMARY:${escaparTexto(item.title)}`);

        if (item.description) {
            lineas.push(...plegarLinea(`DESCRIPTION:${escaparTexto(item.description)}`));
        }
        if (item.location) {
            lineas.push(...plegarLinea(`LOCATION:${escaparTexto(item.location)}`));
        }

        lineas.push(...plegarLinea(formatearFechaIcs(item.date, item.time, item.allDay)));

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