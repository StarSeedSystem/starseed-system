/**
 * Sincronía por servidor de las carpetas de cada canal (modelo puro, sin node).
 *
 * Reglas del dueño (Maggasukha, 12-12): «basta de ilusiones». Solo se afirma lo que se midió; lo que no se sabe
 * se dice «sin dato». Cloudroom y Colab son CÓMPUTO: nunca se muestran como «sincronizados».
 * Lo que toca disco o git está en `sincronia-canal-servidor.ts`.
 */
import type { IdCanalEspacio } from "./espacio-canal";

export type EstadoSincronia = "al-dia" | "atrasado" | "sin-copia" | "sin-dato";
export type ServidorAlmacen = "mac" | "github" | "oracle" | "drive" | "maggabox";

export interface FilaAlmacenamiento {
    servidor: ServidorAlmacen;
    nombre: string;
    papel: "almacenamiento";
    estado: EstadoSincronia;
    detalle: string;
    cuando?: string;
    enlace?: string;
}

export interface FilaProceso {
    servidor: string;
    nombre: string;
    papel: "proceso";
    /** El estado del propio medio: listo | usable | requiere_alex | no_disponible | sin-dato. */
    estado: string;
    capacidad: string;
    detalle: string;
    /** Regla del modelo («uso previsto del canal»), no un hecho medido. */
    usoPrevisto?: string;
}

export const NOMBRES_ALMACEN: Record<ServidorAlmacen, string> = {
    mac: "Esta Mac",
    github: "GitHub",
    oracle: "Oracle A1",
    drive: "Google Drive",
    maggabox: "Maggabox",
};

export const ORDEN_ALMACEN: ServidorAlmacen[] = ["mac", "github", "oracle", "drive", "maggabox"];

export const PAUSA_DRIVE = "en pausa desde el 12-12";

export const LEYENDA_ESTADOS: Record<EstadoSincronia, string> = {
    "al-dia": "Al día: la copia tiene lo último de esta carpeta.",
    atrasado: "Atrasado: falta algo por copiar o publicar.",
    "sin-copia": "Sin copia: este servidor no guarda esta carpeta.",
    "sin-dato": "Sin dato: no se pudo medir; no se supone nada.",
};

export const ETIQUETA_ESTADO: Record<EstadoSincronia, string> = {
    "al-dia": "Al día",
    atrasado: "Atrasado",
    "sin-copia": "Sin copia",
    "sin-dato": "Sin dato",
};

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export const sinDato = (servidor: ServidorAlmacen, motivo: string, enlace?: string): FilaAlmacenamiento => ({
    servidor, nombre: NOMBRES_ALMACEN[servidor], papel: "almacenamiento", estado: "sin-dato", detalle: `Sin dato: ${motivo}`, ...(enlace ? { enlace } : {}),
});

/** Medición de git para una raíz del repo. `null` = no se pudo medir (tardó, no hay git, error). */
export interface MedidaRepo {
    ultimoCommit: { sha: string; fecha: string } | null;
    /** Archivos con cambios sin guardar dentro de la ruta; `null` si no se pudo medir. */
    cambiosSinGuardar: number | null;
    /** Contra lo publicado en GitHub. */
    publicado: { sha: string | null; esAncestro: boolean | null; sinPublicar: number | null };
    /** Contra lo que dejó anotado el A1 (`oracle.json`). */
    oracle: { sha: string | null; leido: string | null; esAncestro: boolean | null; sinCopiar: number | null };
}

export function decidirMac(m: Pick<MedidaRepo, "ultimoCommit" | "cambiosSinGuardar">): FilaAlmacenamiento {
    const base = { servidor: "mac" as const, nombre: NOMBRES_ALMACEN.mac, papel: "almacenamiento" as const };
    if (m.cambiosSinGuardar === null && !m.ultimoCommit) return sinDato("mac", "no se pudo leer el repositorio de esta Mac.");
    const cuando = m.ultimoCommit?.fecha;
    const ultimo = m.ultimoCommit ? `último cambio guardado ${m.ultimoCommit.sha.slice(0, 7)}` : "ningún cambio guardado de esta carpeta";
    if (m.cambiosSinGuardar === null) return { ...base, estado: "sin-dato", detalle: `Sin dato de cambios pendientes; ${ultimo}.`, ...(cuando ? { cuando } : {}) };
    if (m.cambiosSinGuardar > 0) {
        return { ...base, estado: "atrasado", detalle: `${plural(m.cambiosSinGuardar, "archivo", "archivos")} con cambios sin guardar; ${ultimo}.`, ...(cuando ? { cuando } : {}) };
    }
    return { ...base, estado: "al-dia", detalle: `Sin cambios pendientes; ${ultimo}.`, ...(cuando ? { cuando } : {}) };
}

export function decidirGithub(m: Pick<MedidaRepo, "ultimoCommit" | "publicado">, enlace: string): FilaAlmacenamiento {
    const base = { servidor: "github" as const, nombre: NOMBRES_ALMACEN.github, papel: "almacenamiento" as const, enlace };
    const { publicado } = m;
    if (!publicado.sha) return { ...base, estado: "sin-dato", detalle: "Sin dato: no hay registro de lo último publicado." };
    if (!m.ultimoCommit) return { ...base, estado: "al-dia", detalle: "Ningún cambio guardado de esta carpeta que publicar." };
    const cuando = m.ultimoCommit.fecha;
    if (publicado.esAncestro === null) return { ...base, estado: "sin-dato", detalle: "Sin dato: no se pudo comparar con lo publicado.", cuando };
    if (publicado.esAncestro) return { ...base, estado: "al-dia", detalle: `Publicado: lo último de esta carpeta (${m.ultimoCommit.sha.slice(0, 7)}) ya está en GitHub.`, cuando };
    const n = publicado.sinPublicar;
    return {
        ...base, estado: "atrasado", cuando,
        detalle: n !== null && n > 0 ? `Atrasado: ${plural(n, "commit", "commits")} de esta carpeta sin publicar.` : "Atrasado: hay cambios de esta carpeta sin publicar.",
    };
}

export function decidirOracle(m: Pick<MedidaRepo, "ultimoCommit" | "oracle">): FilaAlmacenamiento {
    const o = m.oracle;
    if (!o.sha) return sinDato("oracle", "el A1 no ha dejado anotado qué commit tiene.");
    const cuando = o.leido ?? undefined;
    const lectura = o.leido ? ` (lectura de ${o.leido.slice(0, 16).replace("T", " ")}; puede estar vieja)` : " (lectura sin fecha)";
    const base = { servidor: "oracle" as const, nombre: NOMBRES_ALMACEN.oracle, papel: "almacenamiento" as const, ...(cuando ? { cuando } : {}) };
    if (!m.ultimoCommit) return { ...base, estado: "al-dia", detalle: `Ningún cambio de esta carpeta que copiar${lectura}.` };
    if (o.esAncestro === null) return { ...base, estado: "sin-dato", detalle: `Sin dato: el commit del A1 no se pudo comparar con esta carpeta${lectura}.` };
    if (o.esAncestro) return { ...base, estado: "al-dia", detalle: `El espejo del A1 ya tiene lo último de esta carpeta${lectura}.` };
    const n = o.sinCopiar;
    return {
        ...base, estado: "atrasado",
        detalle: `${n !== null && n > 0 ? `Atrasado: ${plural(n, "commit", "commits")} de esta carpeta aún no están en el A1` : "Atrasado: el A1 no tiene lo último de esta carpeta"}${lectura}.`,
    };
}

/** Lo que el manifiesto de la capa dice en total (sin la lista de archivos). */
export interface ResumenManifiesto {
    actualizado: string | null;
    archivos: number;
    carpetas: number;
    enDrive: number;
    enMaggabox: number;
    enMac: number;
    drivePresente: boolean | null;
    maggaboxAlcanzada: boolean | null;
}

/** PURA. Del JSON del manifiesto (`manifiesto-produccion-starseed.json`) a sus cuentas. `null` si no es un manifiesto. */
export function resumirManifiesto(json: unknown): ResumenManifiesto | null {
    if (typeof json !== "object" || json === null) return null;
    const j = json as Record<string, unknown>;
    if (!Array.isArray(j.items)) return null;
    let archivos = 0, carpetas = 0, enDrive = 0, enMaggabox = 0, enMac = 0;
    for (const it of j.items) {
        if (typeof it !== "object" || it === null) continue;
        const x = it as Record<string, unknown>;
        if (x.tipo === "folder") carpetas++;
        else archivos++;
        if (x.en_drive === true) enDrive++;
        if (x.en_maggabox === true) enMaggabox++;
        if (x.en_mac === true) enMac++;
    }
    const nodos = typeof j.nodos === "object" && j.nodos !== null ? (j.nodos as Record<string, unknown>) : {};
    return {
        actualizado: typeof j.actualizado === "string" ? j.actualizado : null,
        archivos, carpetas, enDrive, enMaggabox, enMac,
        drivePresente: typeof nodos.drive === "boolean" ? nodos.drive : null,
        maggaboxAlcanzada: typeof nodos.maggabox === "boolean" ? nodos.maggabox : null,
    };
}

export function decidirDrive(r: ResumenManifiesto | null, enlace?: string): FilaAlmacenamiento {
    if (!r) return sinDato("drive", `no hay manifiesto de la capa; el espejo está ${PAUSA_DRIVE}.`, enlace);
    const total = r.archivos + r.carpetas;
    const cuando = r.actualizado ?? undefined;
    const cuenta = `${r.enDrive} de ${plural(total, "elemento", "elementos")} en Drive`;
    const base = { servidor: "drive" as const, nombre: NOMBRES_ALMACEN.drive, papel: "almacenamiento" as const, ...(enlace ? { enlace } : {}), ...(cuando ? { cuando } : {}) };
    const pausa = `Espejo ${PAUSA_DRIVE}; última copia anotada${cuando ? ` ${cuando.slice(0, 10)}` : " sin fecha"}: ${cuenta}.`;
    if (r.drivePresente === false) return { ...base, estado: "sin-dato", detalle: `Sin dato: Drive no estaba montado en la última lectura. ${pausa}` };
    if (total === 0) return { ...base, estado: "sin-dato", detalle: `Sin dato: el manifiesto está vacío. ${pausa}` };
    return { ...base, estado: r.enDrive >= total ? "al-dia" : "atrasado", detalle: pausa };
}

export function decidirMaggabox(r: ResumenManifiesto | null, enlace?: string): FilaAlmacenamiento {
    if (!r) return sinDato("maggabox", "no hay manifiesto de la capa.", enlace);
    const total = r.archivos + r.carpetas;
    const cuando = r.actualizado ?? undefined;
    const base = { servidor: "maggabox" as const, nombre: NOMBRES_ALMACEN.maggabox, papel: "almacenamiento" as const, ...(enlace ? { enlace } : {}), ...(cuando ? { cuando } : {}) };
    if (r.maggaboxAlcanzada === false) return { ...base, estado: "sin-dato", detalle: "Sin dato: la última lectura no alcanzó la Maggabox." };
    if (total === 0) return { ...base, estado: "sin-dato", detalle: "Sin dato: el manifiesto está vacío." };
    return {
        ...base, estado: r.enMaggabox >= total ? "al-dia" : "atrasado",
        detalle: `${r.enMaggabox} de ${plural(total, "elemento", "elementos")} en la Maggabox (fuente de la capa).`,
    };
}

export function decidirMacCapa(r: ResumenManifiesto | null): FilaAlmacenamiento {
    if (!r) return sinDato("mac", "no hay manifiesto de la capa.");
    const total = r.archivos + r.carpetas;
    if (total === 0) return sinDato("mac", "el manifiesto está vacío.");
    const cuando = r.actualizado ?? undefined;
    return {
        servidor: "mac", nombre: NOMBRES_ALMACEN.mac, papel: "almacenamiento", ...(cuando ? { cuando } : {}),
        estado: r.enMac >= total ? "al-dia" : "atrasado",
        detalle: `${r.enMac} de ${plural(total, "elemento", "elementos")} en esta Mac (por la carpeta de Drive montada).`,
    };
}

/** Filas de una raíz del repo cuando el servidor no es el que la guarda. */
export function sinCopiaAqui(servidor: "drive" | "maggabox" | "github"): FilaAlmacenamiento {
    const detalle = servidor === "drive"
        ? `Sin copia aquí: el espejo del repo a Drive está ${PAUSA_DRIVE}.`
        : servidor === "maggabox" ? "Sin copia aquí: la Maggabox no guarda esta carpeta del repo."
        : "Sin copia aquí: la capa de producción no está en GitHub.";
    return { servidor, nombre: NOMBRES_ALMACEN[servidor], papel: "almacenamiento", estado: "sin-copia", detalle };
}

/* ───────────────────────────── Proceso ───────────────────────────── */

export interface MedioProceso {
    id: string;
    nombre: string;
    estado: string;
    capacidad: string;
    detalle: string;
}

/** Servidores de cómputo que se muestran, en orden, con su nombre llano. */
export const SERVIDORES_PROCESO: { id: string; nombre: string; alias?: string[] }[] = [
    { id: "mac", nombre: "Esta Mac" },
    { id: "oracle", nombre: "Oracle A1", alias: ["a1"] },
    { id: "maggabox", nombre: "Maggabox" },
    { id: "cloudroom", nombre: "Cloudroom" },
    { id: "colab", nombre: "Google Colab" },
    { id: "nube-gh", nombre: "GitHub Actions" },
];

/**
 * REGLA del modelo: qué servidores de cómputo usa cada canal. Es «uso previsto», no un hecho medido.
 */
export const USO_PREVISTO: Record<IdCanalEspacio, Record<string, string>> = {
    principal: {
        mac: "Corre al director del canal y a los directores.",
        oracle: "Corre a los directores cuando la Mac no está.",
    },
    general: {
        mac: "Corre al enjambre de agentes.",
        oracle: "Corre trabajadores del enjambre.",
        cloudroom: "Agentes del enjambre en la nube.",
        "nube-gh": "Trabajos del enjambre en la nube de GitHub.",
    },
    audiovisual: {
        colab: "Generación y render con GPU.",
        oracle: "Generación y render del director audiovisual.",
        maggabox: "Render y almacén de lo producido.",
    },
    contactos: {
        mac: "Corre al director de difusión.",
        oracle: "Corre al director de difusión cuando la Mac no está.",
    },
};

export function usoPrevisto(canal: IdCanalEspacio, servidor: string): string | undefined {
    return USO_PREVISTO[canal]?.[servidor];
}

/** PURA. Filas de proceso a partir de los medios que ya lee `/api/mando/medios`. Lo que falta sale «sin dato». */
export function filasProceso(canal: IdCanalEspacio, medios: MedioProceso[] | null): FilaProceso[] {
    return SERVIDORES_PROCESO.map((s) => {
        const ids = [s.id, ...(s.alias ?? [])];
        const m = medios?.find((x) => ids.includes(x.id)) ?? null;
        const uso = usoPrevisto(canal, s.id);
        return {
            servidor: s.id, nombre: s.nombre, papel: "proceso" as const,
            estado: m ? m.estado : "sin-dato",
            capacidad: m?.capacidad ?? "",
            detalle: m ? m.detalle || "Sin detalle." : "Sin dato: el sondeo de medios no lo devolvió.",
            ...(uso ? { usoPrevisto: uso } : {}),
        };
    });
}

export const ETIQUETA_ESTADO_PROCESO: Record<string, string> = {
    listo: "Listo",
    usable: "Usable",
    requiere_alex: "Falta que Maggasukha lo active",
    no_disponible: "No disponible",
    "sin-dato": "Sin dato",
};

/** Respuesta de `GET /api/mando/canales/sincronia`. */
export interface RaizSincronia {
    raizId: string;
    nombre: string;
    ruta: string;
    servidores: FilaAlmacenamiento[];
}
export interface RespuestaSincronia {
    canal: IdCanalEspacio;
    raices: RaizSincronia[];
    proceso: FilaProceso[];
    generadoEn: string;
}

/** Quita cualquier IP o URL de túnel de un texto que venga de fuera. PURA. */
export function sanearTexto(t: string): string {
    return t
        .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s)"']+/gi, "[enlace oculto]")
        .replace(/\b[\w.-]+\.(?:trycloudflare\.com|ngrok(?:-free)?\.(?:app|io|dev)|loca\.lt|tailscale\.net|ts\.net)\b/gi, "[enlace oculto]")
        .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, "[ip oculta]")
        .replace(/\b(?:[0-9a-f]{1,4}:){3,7}[0-9a-f]{1,4}\b/gi, "[ip oculta]");
}
