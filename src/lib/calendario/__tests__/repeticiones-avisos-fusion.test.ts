import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CalendarItem } from "@/contexts/calendar-context";
import { instanteLocal as instante, ocurreEn, proximaFecha } from "../recurrencia";
import { aplazar, avisosPendientes, marcarSonado } from "../avisos";
import { fundirRemotos, type LecturaRemota } from "../fusion";
import { itemAEvento, toCalendarEvent } from "@/lib/events/events-store";
import { leerIcs } from "../ics";

const item = (x: Partial<CalendarItem> = {}) => ({ id: "a", title: "Cita", date: "2027-01-31", time: "10:00", layer: "personal", visibility: "privado", ...x }) as CalendarItem;
const aviso = { id: "r1", leadMinutes: 5, type: "alarma" as const };

let tz: string | undefined;
beforeEach(() => { tz = process.env.TZ; process.env.TZ = "America/Mexico_City"; });
afterEach(() => { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; });

describe("repeticiones", () => {
  it("diaria, semanal, mensual y anual", () => {
    expect(ocurreEn(item({ recurrence: "daily" }), "2027-03-04")).toBe(true);
    expect(ocurreEn(item({ recurrence: "daily" }), "2027-01-30")).toBe(false);
    expect(ocurreEn(item({ recurrence: "weekly" }), "2027-02-07")).toBe(true);
    expect(ocurreEn(item({ recurrence: "weekly" }), "2027-02-08")).toBe(false);
    expect(proximaFecha(item({ recurrence: "monthly" }), "2027-02-01")).toBe("2027-03-31");
    expect(proximaFecha(item({ date: "2028-02-29", recurrence: "yearly" }), "2028-03-01")).toBe("2032-02-29");
  });
  it("un evento de varios días ocupa todos sus días, también repetido", () => {
    const e = item({ date: "2027-01-30", endDate: "2027-02-01" });
    expect(["2027-01-29", "2027-01-30", "2027-01-31", "2027-02-01", "2027-02-02"].map((d) => ocurreEn(e, d))).toEqual([false, true, true, true, false]);
    expect(ocurreEn({ ...e, recurrence: "weekly" }, "2027-02-08")).toBe(true);
    expect(proximaFecha(e, "2027-02-02")).toBeNull();
  });
});

describe("avisos", () => {
  const vacio = { sonados: {}, aplazados: {} };
  it("suena a su hora una sola vez y puede aplazarse", () => {
    const e = item({ reminders: [aviso] });
    const ahora = instante("2027-01-31", "09:56");
    expect(avisosPendientes([e], instante("2027-01-31", "09:54"), vacio)).toHaveLength(0);
    const [p] = avisosPendientes([e], ahora, vacio);
    expect(p.fecha).toBe("2027-01-31");
    const sonado = marcarSonado(vacio, p.clave, ahora);
    expect(avisosPendientes([e], ahora, sonado)).toHaveLength(0);
    const luego = aplazar(sonado, p.clave, ahora + 600_000);
    expect(avisosPendientes([e], ahora + 60_000, luego)).toHaveLength(0);
    expect(avisosPendientes([e], ahora + 600_000, luego)).toHaveLength(1);
  });
  it("cada repetición tiene su aviso, y mover el evento lo rearma", () => {
    const e = item({ reminders: [aviso], recurrence: "daily" });
    const hoy = avisosPendientes([e], instante("2027-02-01", "09:56"), vacio);
    expect(hoy.map((p) => p.fecha)).toEqual(["2027-02-01"]);
    const s = marcarSonado(vacio, hoy[0].clave, 1);
    expect(avisosPendientes([e], instante("2027-02-02", "09:56"), s)).toHaveLength(1);
    expect(avisosPendientes([{ ...e, time: "09:58" }], instante("2027-02-01", "09:56"), s)).toHaveLength(1);
  });
  it("lo que ya pasó hace rato no suena al abrir", () => {
    expect(avisosPendientes([item({ reminders: [aviso] })], instante("2027-01-31", "12:00"), vacio)).toHaveLength(0);
  });
});

describe("unir lo del aparato con lo de la cuenta", () => {
  const lectura = (x: Partial<LecturaRemota> = {}): LecturaRemota => ({ ok: true, uid: "ana", events: [], osEvents: [], proposals: [], borrados: new Set(), enVuelo: new Set(), ...x });
  const remoto = item({ remoto: "events", ownerId: "ana" });
  it("quita lo borrado en otro aparato, pero nada si no se pudo leer", () => {
    expect(fundirRemotos([remoto], lectura())).toEqual([]);
    expect(fundirRemotos([remoto], lectura({ ok: false }))).toHaveLength(1);
  });
  it("lo que solo está en el aparato se queda y lo de la cuenta entra una vez", () => {
    const local = item({ id: "local" });
    expect(fundirRemotos([local, remoto], lectura({ events: [remoto] })).map((i) => i.id)).toEqual(["local", "a"]);
  });
  it("un cambio sin subir manda sobre lo que llega", () => {
    const mio = { ...remoto, title: "Nuevo", pendiente: { uid: "ana" } } as CalendarItem;
    expect(fundirRemotos([mio], lectura({ events: [remoto] }))[0].title).toBe("Nuevo");
  });
  it("la agenda democrática sale una vez: si ya guardé la asamblea, manda la mía", () => {
    const agenda = item({ id: "dem-asamblea-1", sourceRef: "asamblea:1" });
    expect(fundirRemotos([], lectura({ proposals: [agenda] })).map((i) => i.id)).toEqual([agenda.id]);
    const mia = { ...remoto, id: "b", sourceRef: "asamblea:1" } as CalendarItem;
    expect(fundirRemotos([agenda], lectura({ events: [mia], proposals: [agenda] })).map((i) => i.id)).toEqual(["b"]);
    expect(fundirRemotos([agenda], lectura())).toEqual([]);
  });
  it("los avisos del dueño no suenan a los demás", () => {
    const ajeno = { ...remoto, ownerId: "beto", reminders: [aviso] };
    expect(fundirRemotos([], lectura({ events: [ajeno] }))[0].reminders).toBeUndefined();
  });
});

describe("guardar y volver a leer", () => {
  const vuelta = (i: CalendarItem) => {
    const e = itemAEvento(i);
    return toCalendarEvent({ id: i.id, owner: "ana", title: e.title, description: e.description ?? null, starts_at: new Date(e.startsAt).toISOString(), ends_at: e.endsAt ? new Date(e.endsAt).toISOString() : null, location: e.location ?? null, kind: e.kind, visibility: e.visibility, meta: e.meta } as never);
  };
  it("no pierde repetición, avisos, lugar ni fecha", () => {
    const i = item({ recurrence: "weekly", reminders: [{ ...aviso, label: "nota" }], location: "Plaza", durationMin: 45 });
    expect(vuelta(i)).toMatchObject({ date: i.date, time: i.time, recurrence: "weekly", reminders: i.reminders, location: "Plaza", durationMin: 45, visibility: "privado" });
  });
  it("todo el día no cambia de día y lo público no lleva las notas de los avisos", () => {
    expect(vuelta(item({ allDay: true, time: undefined }))).toMatchObject({ date: "2027-01-31", allDay: true });
    expect(JSON.stringify(itemAEvento(item({ visibility: "publico", reminders: [{ ...aviso, label: "secreto" }] })))).not.toContain("secreto");
  });
});

describe(".ics en hora de México", () => {
  const ics = (l: string[]) => ["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:1", "SUMMARY:X", ...l, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  const v = { desde: "2027-01-01", hasta: "2027-12-31" };
  it("pasa UTC y otras zonas a la hora de quien mira", () => {
    expect(leerIcs(ics(["DTSTART:20270115T030000Z"]), v)[0]).toMatchObject({ date: "2027-01-14", time: "21:00" });
    expect(leerIcs(ics(["DTSTART;TZID=Europe/Madrid:20270715T100000"]), v)[0]).toMatchObject({ date: "2027-07-15", time: "02:00" });
  });
  it("el último día de todo el día va excluido", () => {
    expect(leerIcs(ics(["DTSTART;VALUE=DATE:20270115", "DTEND;VALUE=DATE:20270116"]), v)[0]).toMatchObject({ date: "2027-01-15", endDate: undefined });
  });
});
