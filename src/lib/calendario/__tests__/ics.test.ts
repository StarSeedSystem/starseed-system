/**
 * Analizador y exportador iCalendar (.ics) puro.
 * Tests con ejemplos reales de Google y Nextcloud escritos a mano.
 */
import { describe, expect, it } from "vitest";
import { leerIcs, escribirIcs } from "@/lib/calendario/ics";
import type { CalendarItem, CalendarLayer, CalendarVisibility, EventReminder } from "@/contexts/calendar-context";

const ICS_GOOGLE = `BEGIN:VCALENDAR
PRODID:-//Google Inc//Google Calendar 70.9054//EN
VERSION:2.0
CALSCALE:GREGORIAN
METHOD:PUBLISH
X-WR-CALNAME:Calendario de prueba
X-WR-TIMEZONE:America/Mexico_City
BEGIN:VTIMEZONE
TZID:America/Mexico_City
X-LIC-LOCATION:America/Mexico_City
BEGIN:DAYLIGHT
TZOFFSETFROM:-0600
TZOFFSETTO:-0500
TZNAME:CDT
DTSTART:19700308T020000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU
END:DAYLIGHT
BEGIN:STANDARD
TZOFFSETFROM:-0500
TZOFFSETTO:-0600
TZNAME:CST
DTSTART:19701101T020000
RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU
END:STANDARD
END:VTIMEZONE
BEGIN:VEVENT
DTSTART;TZID=America/Mexico_City:20261220T100000
DTEND;TZID=America/Mexico_City:20261220T110000
RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE,FR;COUNT=10
SUMMARY:Reunión semanal del equipo
DESCRIPTION:Revisi\\,on de avances y bloqueos\\nPróximos pasos
LOCATION:Oficina principal, Sala 3
UID:abc123-def456-ghi789@google.com
SEQUENCE:0
STATUS:CONFIRMED
TRANSP:OPAQUE
BEGIN:VALARM
ACTION:DISPLAY
DESCRIPTION:Recordatorio de reunión
TRIGGER:-PT15M
END:VALARM
BEGIN:VALARM
ACTION:EMAIL
DESCRIPTION:Recordatorio por email
TRIGGER:-P1D
END:VALARM
END:VEVENT
BEGIN:VEVENT
DTSTART;VALUE=DATE:20261225
DTEND;VALUE=DATE:20261226
SUMMARY:Navidad
DESCRIPTION:Fiesta familiar
UID:xyz789-uvw456-rst123@google.com
TRANSP:TRANSPARENT
END:VEVENT
END:VCALENDAR`;

const ICS_NEXTCLOUD = `BEGIN:VCALENDAR
PRODID:-//Nextcloud//Calendar 3.5.0//EN
VERSION:2.0
BEGIN:VEVENT
DTSTART:20261220T150000Z
DTEND:20261220T163000Z
RRULE:FREQ=MONTHLY;INTERVAL=1;BYDAY=3FR;UNTIL=20270620T150000Z
SUMMARY:Revisión mensual de proyecto
DESCRIPTION:Revisión del estado del proyecto\\nMétricas y próximos hitos
LOCATION:Videollamada: https://meet.example.com/proyecto
UID:nextcloud-uid-001@example.org
SEQUENCE:1
STATUS:CONFIRMED
BEGIN:VALARM
ACTION:DISPLAY
TRIGGER:-PT30M
DESCRIPTION:Revisión en 30 minutos
END:VALARM
END:VEVENT
BEGIN:VEVENT
DTSTART:20270115T090000Z
DTEND:20270115T100000Z
RRULE:FREQ=YEARLY;INTERVAL=1;COUNT=5
SUMMARY:Aniversario de la empresa
DESCRIPTION:Aniversario anual
UID:nextcloud-uid-002@example.org
END:VEVENT
END:VCALENDAR`;

describe("leerIcs — análisis de iCalendar (.ics)", () => {
    it("parsea VEVENT con SUMMARY, DESCRIPTION, LOCATION, DTSTART/DTEND en UTC", () => {
        const items = leerIcs(ICS_NEXTCLOUD);
        expect(items.length).toBe(2);

        const first = items[0];
        expect(first.title).toBe("Revisión mensual de proyecto");
        expect(first.description).toBe("Revisión del estado del proyecto\nMétricas y próximos hitos");
        expect(first.location).toBe("Videollamada: https://meet.example.com/proyecto");
        expect(first.date).toBe("2026-12-20");
        expect(first.time).toBe("15:00");
        expect(first.allDay).toBe(false);
    });

    it("parsea VEVENT con VALUE=DATE (todo el día)", () => {
        const items = leerIcs(ICS_GOOGLE);
        const navidad = items.find((i) => i.title === "Navidad");
        expect(navidad).toBeDefined();
        expect(navidad!.allDay).toBe(true);
        expect(navidad!.date).toBe("2026-12-25");
        expect(navidad!.time).toBeUndefined();
    });

    it("parsea RRULE FREQ=WEEKLY con INTERVAL, COUNT y BYDAY", () => {
        const items = leerIcs(ICS_GOOGLE);
        const reunion = items.find((i) => i.title === "Reunión semanal del equipo");
        expect(reunion).toBeDefined();
        expect(reunion!.recurrence).toBe("weekly");
        // La expansión a ventana de fechas se prueba en test separado
    });

    it("parsea RRULE FREQ=MONTHLY con BYDAY y UNTIL", () => {
        const items = leerIcs(ICS_NEXTCLOUD);
        const revision = items.find((i) => i.title === "Revisión mensual de proyecto");
        expect(revision).toBeDefined();
        expect(revision!.recurrence).toBe("monthly");
    });

    it("parsea RRULE FREQ=YEARLY con COUNT", () => {
        const items = leerIcs(ICS_NEXTCLOUD);
        const aniversario = items.find((i) => i.title === "Aniversario de la empresa");
        expect(aniversario).toBeDefined();
        expect(aniversario!.recurrence).toBe("yearly");
    });

    it("parsea VALARM TRIGGER relativo y crea reminders", () => {
        const items = leerIcs(ICS_GOOGLE);
        const reunion = items.find((i) => i.title === "Reunión semanal del equipo");
        expect(reunion!.reminders).toBeDefined();
        expect(reunion!.reminders!.length).toBe(2);

        const r15 = reunion!.reminders!.find((r) => r.leadMinutes === 15);
        expect(r15).toBeDefined();
        expect(r15!.type).toBe("alarma");

        const r1d = reunion!.reminders!.find((r) => r.leadMinutes === 60 * 24);
        expect(r1d).toBeDefined();
        expect(r1d!.type).toBe("recordatorio");
    });

    it("maneja líneas plegadas (folded lines) y escapes", () => {
        const items = leerIcs(ICS_GOOGLE);
        const reunion = items.find((i) => i.title === "Reunión semanal del equipo");
        expect(reunion!.description).toContain("Revisión de avances y bloqueos");
        expect(reunion!.description).toContain("Próximos pasos");
    });

    it("devuelve array vacío para texto no válido", () => {
        const items = leerIcs("no es ics");
        expect(items).toEqual([]);
    });

    it("expande recurrencia a una ventana de fechas pasada como segundo argumento", () => {
        const items = leerIcs(ICS_GOOGLE, { desde: "2026-12-20", hasta: "2026-12-27" });
        // La reunión semanal MO,WE,FR del 20 al 27 dic = 20(lun), 22(mie), 24(vie), 27(lun)
        const reunion = items.find((i) => i.title === "Reunión semanal del equipo");
        expect(reunion).toBeDefined();
        // Debería haber 4 instancias en esa semana
        const instancias = items.filter((i) => i.title === "Reunión semanal del equipo");
        expect(instancias.length).toBe(4);
    });
});

describe("escribirIcs — exportación a iCalendar (.ics) válido", () => {
    const itemsBase: CalendarItem[] = [
        {
            id: "test-1",
            title: "Evento de prueba",
            description: "Descripción con\nsalto de línea",
            date: "2026-12-20",
            time: "10:00",
            endDate: "2026-12-20",
            durationMin: 60,
            allDay: false,
            layer: "personal",
            visibility: "privado",
            location: "Casa",
            reminders: [
                { id: "rmd-1", leadMinutes: 15, type: "alarma", label: "15 min" },
                { id: "rmd-2", leadMinutes: 60, type: "recordatorio", label: "1 hora" },
            ],
            recurrence: "weekly",
            tags: ["trabajo", "importante"],
            priority: "alta",
            sourceRef: "src-123",
        },
        {
            id: "test-2",
            title: "Evento todo el día",
            date: "2026-12-25",
            allDay: true,
            layer: "cultura",
            visibility: "publico",
            recurrence: "yearly",
        },
    ];

    it("genera string con CRLF y plegado a 75 octetos", () => {
        const ics = escribirIcs(itemsBase, "Calendario de prueba");
        expect(ics).toContain("\r\n");
        // Verificar que líneas largas se pliegan
        const lineas = ics.split("\r\n");
        const lineasLargas = lineas.filter((l) => l.length > 75);
        expect(lineasLargas.length).toBe(0);
    });

    it("incluye UID estable basado en id del item", () => {
        const ics = escribirIcs(itemsBase, "Calendario de prueba");
        expect(ics).toContain("UID:test-1@starseed.os");
        expect(ics).toContain("UID:test-2@starseed.os");
    });

    it("escribe DTSTART/DTEND en UTC para eventos con hora", () => {
        const ics = escribirIcs(itemsBase, "Calendario de prueba");
        expect(ics).toContain("DTSTART:20261220T100000Z");
        expect(ics).toContain("DTEND:20261220T110000Z");
    });

    it("escribe DTSTART/DTEND con VALUE=DATE para eventos todo el día", () => {
        const ics = escribirIcs(itemsBase, "Calendario de prueba");
        expect(ics).toContain("DTSTART;VALUE=DATE:20261225");
        expect(ics).toContain("DTEND;VALUE=DATE:20261226");
    });

    it("escribe RRULE para recurrencias", () => {
        const ics = escribirIcs(itemsBase, "Calendario de prueba");
        expect(ics).toContain("RRULE:FREQ=WEEKLY");
        expect(ics).toContain("RRULE:FREQ=YEARLY");
    });

    it("escribe VALARM para reminders", () => {
        const ics = escribirIcs(itemsBase, "Calendario de prueba");
        expect(ics).toContain("BEGIN:VALARM");
        expect(ics).toContain("TRIGGER:-PT15M");
        expect(ics).toContain("ACTION:DISPLAY");
    });

    it("escapa correctamente comas, punto y coma, saltos de línea", () => {
        const itemsConEscapes: CalendarItem[] = [{
            id: "esc-1",
            title: "Evento, con; caracteres: especiales",
            description: "Línea 1\nLínea 2",
            date: "2026-12-20",
            allDay: true,
            layer: "personal",
            visibility: "privado",
        }];
        const ics = escribirIcs(itemsConEscapes, "Test");
        expect(ics).toContain("Evento\\, con\\; caracteres\\: especiales");
        expect(ics).toContain("Línea 1\\nLínea 2");
    });

    it("round-trip: leerIcs(escribirIcs(items)) produce items equivalentes", () => {
        const ics = escribirIcs(itemsBase, "Round-trip");
        const itemsLeidos = leerIcs(ics);
        expect(itemsLeidos.length).toBe(itemsBase.length);
        expect(itemsLeidos[0].title).toBe(itemsBase[0].title);
        expect(itemsLeidos[0].description).toBe(itemsBase[0].description);
        expect(itemsLeidos[0].location).toBe(itemsBase[0].location);
        expect(itemsLeidos[0].date).toBe(itemsBase[0].date);
        expect(itemsLeidos[0].time).toBe(itemsBase[0].time);
        expect(itemsLeidos[0].allDay).toBe(itemsBase[0].allDay);
        expect(itemsLeidos[0].recurrence).toBe(itemsBase[0].recurrence);
        expect(itemsLeidos[0].reminders?.length).toBe(itemsBase[0].reminders?.length);
    });
});