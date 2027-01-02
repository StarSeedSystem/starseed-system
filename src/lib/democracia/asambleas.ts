// Asambleas: tipos, calendario del OS y .ics. PURO salvo `alCalendario`. Contrato: architecture/democracia-en-todo.md §2
import { agendar } from "@/lib/calendario/agendar";

export type ModoAsistencia = "presencial" | "video" | "quiza" | "no";
export interface Asamblea {
    id: string; convoca: string; titulo: string; motivo: string | null; ambito: string; ambito_ref: string | null;
    proposal_id: string | null; votacion_id: string | null; empieza: string; termina: string | null;
    presencial: boolean; lugar: string | null; mapa: string | null; aforo: number | null; video: boolean; enlace_video: string | null;
    orden_dia: string[]; acta: string | null; estado: "convocada" | "celebrada" | "cancelada";
    mi_modo: ModoAsistencia | null; cuenta: Partial<Record<ModoAsistencia, number>>; asistentes: { uid: string; modo: ModoAsistencia }[]; puedo_gestionar: boolean;
}

const dos = (n: number) => String(n).padStart(2, "0");
export const fechaLocal = (d: Date) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
export const horaLocal = (d: Date) => `${dos(d.getHours())}:${dos(d.getMinutes())}`;

const dondeDe = (a: Asamblea) => [a.presencial && a.lugar, a.video && "Videollamada"].filter(Boolean).join(" · ");
const descripcionDe = (a: Asamblea, url: string) => [a.motivo, a.orden_dia.length ? `Orden del día:\n${a.orden_dia.map((p, i) => `${i + 1}. ${p}`).join("\n")}` : "", url].filter(Boolean).join("\n\n");

/** Añade (o actualiza, por sourceRef) la asamblea en el calendario del OS con dos avisos. */
export function alCalendario(a: Asamblea): void {
    const d = new Date(a.empieza);
    agendar({
        title: a.titulo, description: descripcionDe(a, `/asamblea/${a.id}`), date: fechaLocal(d), time: horaLocal(d), location: dondeDe(a),
        visibility: "privado", sourceRef: `asamblea:${a.id}`, tags: ["asamblea"],
        reminders: [{ leadMinutes: 1440, type: "recordatorio", label: "Un día antes" }, { leadMinutes: 60, type: "recordatorio", label: "Una hora antes" }],
    }, "asambleas");
}

const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");
const utc = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
/** Las líneas de un .ics no pasan de 75 octetos (RFC 5545): se parten sin cortar una letra. */
function plegar(linea: string): string {
    const enc = new TextEncoder();
    let salida = "", largo = 0;
    for (const ch of linea) {
        const n = enc.encode(ch).length;
        if (largo + n > 73) { salida += "\r\n "; largo = 1; }
        salida += ch; largo += n;
    }
    return salida;
}

export function ics(a: Asamblea, url: string, ahora = new Date()): string {
    const ini = new Date(a.empieza);
    const fin = a.termina ? new Date(a.termina) : new Date(ini.getTime() + 2 * 3_600_000);
    return [
        "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//StarSeed//Asambleas//ES", "BEGIN:VEVENT",
        `UID:asamblea-${a.id}@starseed`, `DTSTAMP:${utc(ahora)}`, `DTSTART:${utc(ini)}`, `DTEND:${utc(fin)}`,
        `SUMMARY:${esc(a.titulo)}`, `LOCATION:${esc(dondeDe(a))}`, `DESCRIPTION:${esc(descripcionDe(a, url))}`, `URL:${url}`,
        ...(a.estado === "cancelada" ? ["STATUS:CANCELLED"] : []),
        "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(a.titulo)}`, "TRIGGER:-PT1H", "END:VALARM", "END:VEVENT", "END:VCALENDAR", "",
    ].map(plegar).join("\r\n");
}
