/**
 * Lector real de servidor para la capa «Producción StarSeed» y otras capas de la cuenta.
 * Fusiona árbol local / Maggabox / Google Drive montado + manifiesto unificado sin depender de :8765.
 */
import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { validarRutaSegura } from "@/lib/library/capas-personales";
import {
    __reiniciarCacheAlmacen,
    leerManifiestoAlmacen,
    type EntradaManifiesto,
    type ManifiestoCapa,
} from "@/lib/library/produccion-capa-almacen";

const execFileAsync = promisify(execFile);

export interface UbicacionSincronia {
    medio: "Maggabox" | "Google Drive" | "Mac" | "Oracle A1" | "Servidor StarSeed";
    estado: "sincronizado" | "montado" | "indice" | "solo-pesado" | "pendiente";
    enlace?: string | null;
    detalle?: string;
}

export interface MedioEnlaceCapa {
    id: "p2p-multiantena" | "malla-mesh" | "internet";
    etiqueta: string;
    estado: "activo" | "latente";
    detalle: string;
}

export interface MetadatosCapaProduccion {
    capaId: string;
    capaNombre: string;
    visibilidad: "privada" | "publica";
    permisos: string;
    propietario: string;
    versionEtiqueta: string;
    ubicaciones: UbicacionSincronia[];
    mediosEnlace: MedioEnlaceCapa[];
}

export interface CapaProduccionItemEnriquecido {
    nombre: string;
    tipo: "folder" | "file";
    ruta: string;
    extension?: string;
    tamaño?: number;
    modificado?: string;
    driveLink?: string;
    driveFolderId?: string;
    conteoHijos?: number;
    metadatos: MetadatosCapaProduccion;
}

export interface CapaProduccionContenidoReal {
    items: CapaProduccionItemEnriquecido[];
    ruta: string;
    capa: string;
    actualizado: string;
    driveFolderId?: string;
    driveLink?: string;
    metadatos: MetadatosCapaProduccion;
}

export interface ArchivoCapaProduccionReal {
    contenido: string;
    tipo: "text" | "image" | "video" | "audio" | "markdown" | "json" | "gdoc" | "binary" | "pdf";
    nombre: string;
    ruta: string;
    mime: string;
    rawUrl: string;
    driveLink?: string;
    tamaño?: number;
    modificado?: string;
    metadatos: MetadatosCapaProduccion;
}

const MIME_MAP: Record<string, string> = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    gif: "image/gif",
    svg: "image/svg+xml",
    avif: "image/avif",
    mp4: "video/mp4",
    webm: "video/webm",
    mov: "video/quicktime",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    ogg: "audio/ogg",
    flac: "audio/flac",
    pdf: "application/pdf",
    md: "text/markdown; charset=utf-8",
    markdown: "text/markdown; charset=utf-8",
    txt: "text/plain; charset=utf-8",
    json: "application/json; charset=utf-8",
    gdoc: "application/json; charset=utf-8",
    html: "text/html; charset=utf-8",
    csv: "text/csv; charset=utf-8",
    py: "text/plain; charset=utf-8",
    ts: "text/plain; charset=utf-8",
    tsx: "text/plain; charset=utf-8",
    js: "text/plain; charset=utf-8",
    yaml: "text/plain; charset=utf-8",
    yml: "text/plain; charset=utf-8",
};

const PESADAS_EXT = new Set(["blend", "exr", "hdr", "wav", "flac", "aiff", "mp4", "mov", "avi", "mkv", "obj", "fbx", "glb", "gltf"]);

function hogar(): string {
    return os.homedir();
}

function normalizarNFC(s: string): string {
    return s.normalize("NFC");
}

function contarHijosUnicosNFC(rutaDirectorio: string): number | undefined {
    try {
        const entries = readdirSync(rutaDirectorio, { withFileTypes: true });
        const nombresNFC = new Set<string>();
        for (const ent of entries) {
            if (ent.name.startsWith(".") || ent.name === "capa.json") continue;
            nombresNFC.add(normalizarNFC(ent.name));
        }
        return nombresNFC.size;
    } catch {
        return undefined;
    }
}

export const CARPETA_NOTAS = "Notas de MetaGenesis";

export function raizNotasMetaGenesis(): string | null {
    const raizRepo = process.env.STARSEED_ROOT ?? process.cwd();
    const ruta = path.join(raizRepo, "starseed_memory_root", "produccion", "produccion-starseed");
    return existsSync(ruta) ? path.resolve(ruta) : null;
}

export function resolverRaicesLocales(raizExplicita?: string): string[] {
    if (raizExplicita && existsSync(raizExplicita)) return [path.resolve(raizExplicita)];
    const candidatas: string[] = [];
    if (process.env.STARSEED_CAPA_PRODUCCION_DIR) {
        candidatas.push(process.env.STARSEED_CAPA_PRODUCCION_DIR);
    }
    const home = hogar();
    candidatas.push(path.join(home, "StarSeed-almacen", "capas_privadas", "maggasukha", "produccion-starseed"));
    const cloudDir = path.join(home, "Library", "CloudStorage");
    if (existsSync(cloudDir)) {
        try {
            for (const d of readdirSync(cloudDir).sort()) {
                if (!d.startsWith("GoogleDrive-")) continue;
                for (const sub of ["My Drive", "Mi unidad"]) {
                    candidatas.push(path.join(cloudDir, d, sub, "Pláticas y videos", "Producción StarSeed"));
                }
            }
        } catch {
            // Ignora errores de permisos en CloudStorage
        }
    }
    // Ya no incluimos starseed_memory_root/produccion/produccion-starseed aquí;
    // se accede vía raizNotasMetaGenesis() como raíz de notas virtual.
    return candidatas.filter((c) => existsSync(c)).map((c) => path.resolve(c));
}

function leerManifiestoLocal(): ManifiestoCapa | null {
    const ruta = path.join(hogar(), ".starseed", "produccion", "manifiesto-produccion-starseed.json");
    try {
        if (!existsSync(ruta)) return null;
        const datos: unknown = JSON.parse(readFileSync(ruta, "utf-8"));
        return Array.isArray((datos as { items?: unknown } | null)?.items) ? (datos as ManifiestoCapa) : null;
    } catch {
        return null;
    }
}

export function reiniciarCacheAlmacenCapa(): void {
    __reiniciarCacheAlmacen();
}

/** Manifiesto de la capa: primero el archivo local; si no hay raíces (o se fuerza), el almacén privado. */
async function obtenerManifiesto(
    raices: string[],
    opc?: { fuenteManifiesto?: () => Promise<ManifiestoCapa | null> },
): Promise<ManifiestoCapa | null> {
    if (opc?.fuenteManifiesto) return opc.fuenteManifiesto();
    const local = leerManifiestoLocal();
    if (local) return local;
    if (raices.length === 0 || process.env.STARSEED_CAPA_PRODUCCION_FUENTE === "almacen") {
        return leerManifiestoAlmacen();
    }
    return null;
}

function construirMediosEnlace(): MedioEnlaceCapa[] {
    let nodosTxt = "mac-5a1bb4 ↔ neurona-392ff7 (Maggabox) ↔ oracle-a1-cd000b (A1)";
    try {
        const capPath = path.join(hogar(), ".starseed", "capacidades-nodos.json");
        if (existsSync(capPath)) {
            const raw = JSON.parse(readFileSync(capPath, "utf-8")) as { nodos?: Array<{ nodoId?: string; libreGb?: number }> };
            const ids = (raw.nodos ?? []).map((n) => n.nodoId).filter(Boolean);
            if (ids.length > 0) nodosTxt = ids.join(" · ");
        }
    } catch {
        // Respaldo estándar
    }
    return [
        {
            id: "p2p-multiantena",
            etiqueta: "P2P Multiantena",
            estado: "activo",
            detalle: "LAN directa · WebRTC · Bluetooth/Wi-Fi Direct entre dispositivos",
        },
        {
            id: "malla-mesh",
            etiqueta: "Malla Mesh",
            estado: "activo",
            detalle: `Neuronas: ${nodosTxt}`,
        },
        {
            id: "internet",
            etiqueta: "Internet · Servidor StarSeed",
            estado: "activo",
            detalle: "HTTPS autenticado + espejo Google Drive + Túnel MetaGenesis",
        },
    ];
}

function leerGdocLinkSync(absPath: string): string | null {
    try {
        const raw = JSON.parse(readFileSync(absPath, "utf-8")) as { url?: string; doc_id?: string };
        if (raw.url && raw.url.startsWith("https://")) return raw.url;
        if (raw.doc_id) return `https://docs.google.com/document/d/${raw.doc_id}/edit`;
    } catch {
        // No es JSON válido
    }
    return null;
}

async function leerXattrDrive(absPath: string): Promise<string | null> {
    if (process.platform !== "darwin") return null;
    try {
        const { stdout } = await execFileAsync("xattr", ["-p", "com.google.drivefs.item-id#S", absPath], { timeout: 600 });
        const id = stdout.trim();
        return id && !id.startsWith("local") ? id : null;
    } catch {
        return null;
    }
}

function construirMetadatos(
    ext: string | undefined,
    driveLink: string | undefined,
    modificado: string | undefined,
    enMaggabox: boolean,
    enDrive: boolean,
    enMac: boolean,
    mediosEnlace: MedioEnlaceCapa[],
): MetadatosCapaProduccion {
    const esPesado = ext ? PESADAS_EXT.has(ext.toLowerCase()) : false;
    return {
        capaId: "produccion-starseed",
        capaNombre: "Producción StarSeed",
        visibilidad: "privada",
        permisos: "Privada · @maggasukha (lectura y escritura)",
        propietario: "@maggasukha",
        versionEtiqueta: modificado ? "Última versión sincronizada" : "Registrada",
        ubicaciones: [
            {
                medio: "Maggabox",
                estado: enMaggabox ? "sincronizado" : esPesado ? "solo-pesado" : "pendiente",
                detalle: "StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed (neurona-392ff7)",
            },
            {
                medio: "Google Drive",
                estado: enDrive || Boolean(driveLink) ? "sincronizado" : esPesado ? "solo-pesado" : "pendiente",
                enlace: driveLink ?? null,
                detalle: "Pláticas y videos/Producción StarSeed",
            },
            {
                medio: "Mac",
                estado: enMac ? "montado" : "pendiente",
                detalle: "mac-5a1bb4 (caché y montaje local)",
            },
            {
                medio: "Oracle A1",
                estado: "indice",
                detalle: "oracle-a1-cd000b (índice y fichas de respaldo)",
            },
            {
                medio: "Servidor StarSeed",
                estado: "sincronizado",
                detalle: "Capa privada vinculada a la cuenta",
            },
        ],
        mediosEnlace,
    };
}

function determinarTipo(nombre: string, ext?: string): ArchivoCapaProduccionReal["tipo"] {
    const e = (ext ?? path.extname(nombre).slice(1)).toLowerCase();
    if (e === "pdf") return "pdf";
    if (e === "gdoc") return "gdoc";
    if (["png", "jpg", "jpeg", "webp", "gif", "svg", "avif"].includes(e)) return "image";
    if (["mp4", "webm", "mov", "mkv", "avi"].includes(e)) return "video";
    if (["mp3", "wav", "ogg", "flac", "aac"].includes(e)) return "audio";
    if (["md", "markdown", "txt"].includes(e)) return "markdown";
    if (e === "json") return "json";
    if (["py", "ts", "tsx", "js", "jsx", "html", "css", "csv", "yaml", "yml", "toml", "sh"].includes(e)) return "text";
    return "binary";
}

export function esRutaSeguraCapa(ruta: string): boolean {
    if (!validarRutaSegura(ruta)) return false;
    if (ruta.includes("\0")) return false;
    return true;
}

const NOTAS_SEGMENT_REGEX = /^#(\d{1,2})\b/;

function extraerNumeroProyectoDeSegmento(segmento: string): string | null {
    const match = segmento.match(NOTAS_SEGMENT_REGEX);
    if (!match) return null;
    const num = parseInt(match[1], 10);
    return num.toString().padStart(2, "0");
}

function esRutaVirtualNotas(ruta: string): boolean {
    return ruta.startsWith(CARPETA_NOTAS + "/") || ruta === CARPETA_NOTAS;
}

function resolverRutaVirtualNotas(
    rutaVirtual: string,
    raizNotas: string,
): string | null {
    if (!esRutaVirtualNotas(rutaVirtual)) return null;

    const partes = rutaVirtual.split("/");
    if (partes.length === 1) {
        // "Notas de MetaGenesis" -> raíz de notas
        return raizNotas;
    }

    // "Notas de MetaGenesis/NN" o "Notas de MetaGenesis/NN/..."
    const nn = partes[1];
    if (!/^\d{2}$/.test(nn)) return null;

    const rutaBase = path.join(raizNotas, nn);
    if (!existsSync(rutaBase)) return null;

    if (partes.length === 2) {
        return rutaBase;
    }

    // "Notas de MetaGenesis/NN/..." -> resolver ruta relativa dentro de NN
    const resto = partes.slice(2).join("/");
    const rutaCompleta = path.resolve(rutaBase, resto);
    if (!rutaCompleta.startsWith(rutaBase + path.sep) && rutaCompleta !== rutaBase) {
        return null; // Intento de escape
    }
    return existsSync(rutaCompleta) ? rutaCompleta : null;
}

function resolverRutaProyectoNFCEnDisco(raices: string[], rutaProyectoNFC: string): string | null {
    const prefijoNotas = `${CARPETA_NOTAS}/`;
    const idx = rutaProyectoNFC.indexOf(prefijoNotas);
    if (idx < 0) return null;
    const rutaProyecto = rutaProyectoNFC.substring(0, idx);
    for (const raiz of raices) {
        const abs = resolverRutaNFCEnDisco(raiz, rutaProyecto);
        if (abs && existsSync(abs) && statSync(abs).isDirectory()) return abs;
    }
    return null;
}

function extraerRutaVirtualNotas(rutaConProyecto: string): string | null {
    // Convierte "proyecto/#12 · Nombre/Notas de MetaGenesis[/...]" a "Notas de MetaGenesis/12[/...]"
    const searchStr = `/${CARPETA_NOTAS}`;
    const idx = rutaConProyecto.indexOf(searchStr);
    if (idx < 0) return null;
    
    const antes = rutaConProyecto.substring(0, idx);
    // idx + searchStr.length apunta al carácter justo después de "Notas de MetaGenesis"
    // Si hay un "/" después, lo saltamos
    let despuesStart = idx + searchStr.length;
    if (despuesStart < rutaConProyecto.length && rutaConProyecto[despuesStart] === "/") {
        despuesStart++;
    }
    const despues = rutaConProyecto.substring(despuesStart);
    
    // Extraer número de proyecto del último segmento antes de /Notas de MetaGenesis
    const segmentos = antes.split("/");
    const ultimoSegmento = segmentos[segmentos.length - 1];
    const nn = extraerNumeroProyectoDeSegmento(ultimoSegmento);
    if (!nn) return null;
    
    if (despues) {
        return `${CARPETA_NOTAS}/${nn}/${despues}`;
    } else {
        return `${CARPETA_NOTAS}/${nn}`;
    }
}

function detectarProyectoEnRuta(ruta: string): string | null {
    const partes = ruta.split("/");
    const ultimo = partes[partes.length - 1];
    return extraerNumeroProyectoDeSegmento(ultimo);
}

async function listarNotasVirtuales(
    rutaVirtual: string,
    raizNotas: string,
    mediosEnlace: MedioEnlaceCapa[],
): Promise<CapaProduccionContenidoReal> {
    const rutaReal = resolverRutaVirtualNotas(rutaVirtual, raizNotas);
    if (!rutaReal) {
        return { items: [], ruta: rutaVirtual, capa: "produccion-starseed", actualizado: new Date().toISOString(), metadatos: construirMetadatos(undefined, undefined, undefined, true, false, true, mediosEnlace) };
    }

    const stDir = statSync(rutaReal);
    if (!stDir.isDirectory()) {
        return { items: [], ruta: rutaVirtual, capa: "produccion-starseed", actualizado: new Date().toISOString(), metadatos: construirMetadatos(undefined, undefined, undefined, true, false, true, mediosEnlace) };
    }

    const entries = readdirSync(rutaReal, { withFileTypes: true });
    const items: CapaProduccionItemEnriquecido[] = [];

    for (const ent of entries) {
        if (ent.name.startsWith(".")) continue;
        const absItem = path.join(rutaReal, ent.name);
        let st;
        try {
            st = statSync(absItem);
        } catch {
            continue;
        }
        const esDir = ent.isDirectory();
        const ext = esDir ? undefined : path.extname(ent.name).slice(1).toLowerCase() || undefined;
        const modIso = st.mtime.toISOString();
        let conteoHijos: number | undefined;
        if (esDir) {
            conteoHijos = contarHijosUnicosNFC(absItem);
        }
        // Ruta relativa dentro de la virtual "Notas de MetaGenesis"
        const relDesdeRaizNotas = path.relative(raizNotas, absItem).replace(/\\/g, "/");
        items.push({
            nombre: ent.name,
            tipo: esDir ? "folder" : "file",
            ruta: relDesdeRaizNotas,
            extension: ext,
            tamaño: esDir ? undefined : st.size,
            modificado: modIso,
            driveLink: undefined,
            driveFolderId: undefined,
            conteoHijos,
            metadatos: construirMetadatos(ext, undefined, modIso, true, false, true, mediosEnlace),
        });
    }

    items.sort((a, b) => {
        if (a.tipo !== b.tipo) return a.tipo === "folder" ? -1 : 1;
        return a.nombre.localeCompare(b.nombre, "es", { numeric: true });
    });

    return {
        items,
        ruta: rutaVirtual,
        capa: "produccion-starseed",
        actualizado: stDir.mtime.toISOString(),
        metadatos: construirMetadatos(undefined, undefined, stDir.mtime.toISOString(), true, false, true, mediosEnlace),
    };
}

export async function listarCarpetaCapaReal(
    ruta: string,
    opciones?: { raizLocal?: string; raices?: string[]; raizNotas?: string | null; sinManifiesto?: boolean; fuenteManifiesto?: () => Promise<ManifiestoCapa | null> },
): Promise<CapaProduccionContenidoReal> {
    const rutaNorm = ruta.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    const raizNotas = opciones?.raizNotas ?? null;
    const mediosEnlace = construirMediosEnlace();

    // Detectar si es ruta virtual de notas (directa o desde proyecto)
    const esRutaNotasVirtualDirecta = esRutaVirtualNotas(rutaNorm);
    const esRutaNotasVirtualDesdeProyecto = raizNotas && (rutaNorm.includes(`/${CARPETA_NOTAS}/`) || rutaNorm.endsWith(`/${CARPETA_NOTAS}`));

    // Para rutas virtuales directas, validar con esRutaSeguraCapa
    // Para rutas desde proyecto, permitir y validar después en resolverRutaVirtualNotas
    if (esRutaNotasVirtualDirecta && !esRutaSeguraCapa(ruta)) {
        throw new Error("Ruta no válida");
    }
    if (!esRutaNotasVirtualDirecta && !esRutaNotasVirtualDesdeProyecto && !esRutaSeguraCapa(ruta)) {
        throw new Error("Ruta no válida");
    }

    // 1. Rutas virtuales "Notas de MetaGenesis/..." O rutas de proyecto con "/Notas de MetaGenesis/" -> delegar
    const esRutaNotasVirtual = raizNotas && (esRutaVirtualNotas(rutaNorm) || rutaNorm.includes(`/${CARPETA_NOTAS}/`) || rutaNorm.endsWith(`/${CARPETA_NOTAS}`));
    if (esRutaNotasVirtual) {
        let rutaVirtual: string;
        if (esRutaVirtualNotas(rutaNorm)) {
            rutaVirtual = rutaNorm;
        } else {
            const extraida = extraerRutaVirtualNotas(rutaNorm);
            if (!extraida) {
                return { items: [], ruta: rutaNorm, capa: "produccion-starseed", actualizado: new Date().toISOString(), metadatos: construirMetadatos(undefined, undefined, undefined, true, false, true, mediosEnlace) };
            }
            rutaVirtual = extraida;
        }
        return listarNotasVirtuales(rutaVirtual, raizNotas, mediosEnlace);
    }

    const raices = opciones?.raices ?? resolverRaicesLocales(opciones?.raizLocal);
    const manifiesto = opciones?.sinManifiesto
        ? null
        : await obtenerManifiesto(raices, { fuenteManifiesto: opciones?.fuenteManifiesto });
    const mapaMan = new Map<string, EntradaManifiesto>();
    const conteosManifiesto = new Map<string, number>();
    for (const m of manifiesto?.items ?? []) {
        const mr = normalizarNFC(m.ruta.replace(/\\/g, "/").replace(/^\/+|\/+$/g, ""));
        mapaMan.set(mr, m);
        const padre = mr.includes("/") ? mr.slice(0, mr.lastIndexOf("/")) : "";
        conteosManifiesto.set(normalizarNFC(padre), (conteosManifiesto.get(normalizarNFC(padre)) ?? 0) + 1);
    }
    const fusionados = new Map<string, CapaProduccionItemEnriquecido>();
    let dirDriveId: string | undefined;
    let dirModificado: string | undefined;

    for (const raiz of raices) {
        const objetivo = rutaNorm ? resolverRutaNFCEnDisco(raiz, normalizarNFC(rutaNorm)) : raiz;
        if (!objetivo || !objetivo.startsWith(raiz)) continue;
        if (!existsSync(objetivo)) continue;
        const stDir = statSync(objetivo);
        if (!stDir.isDirectory()) continue;
        dirModificado = dirModificado ?? stDir.mtime.toISOString();
        if (!dirDriveId) {
            dirDriveId = (await leerXattrDrive(objetivo)) ?? undefined;
        }
        const entries = readdirSync(objetivo, { withFileTypes: true });
        for (const ent of entries) {
            if (ent.name.startsWith(".") || ent.name === "capa.json") continue;
            const relItem = rutaNorm ? `${rutaNorm}/${ent.name}` : ent.name;
            const relItemNFC = normalizarNFC(relItem);
            const absItem = path.join(objetivo, ent.name);
            let st;
            try {
                st = statSync(absItem);
            } catch {
                continue;
            }
            const man = mapaMan.get(relItemNFC);
            const esDir = ent.isDirectory();
            const ext = esDir ? undefined : path.extname(ent.name).slice(1).toLowerCase() || undefined;
            const gdocUrl = !esDir && ext === "gdoc" ? leerGdocLinkSync(absItem) : null;
            let driveId = man?.driveId ?? undefined;
            if (!driveId && !gdocUrl) {
                driveId = (await leerXattrDrive(absItem)) ?? undefined;
            }
            const driveLink =
                gdocUrl ??
                man?.driveLink ??
                (driveId
                    ? esDir
                        ? `https://drive.google.com/drive/folders/${driveId}`
                        : `https://drive.google.com/file/d/${driveId}/view`
                    : undefined);
            const modIso = st.mtime.toISOString();
            let conteoHijos: number | undefined;
            if (esDir) {
                conteoHijos = contarHijosUnicosNFC(absItem);
            }
            const enMaggabox = Boolean(man?.en_maggabox) || raiz.includes("StarSeed-almacen");
            const enDrive = Boolean(driveLink) || Boolean(man?.en_drive) || raiz.includes("GoogleDrive");
            const existente = fusionados.get(relItemNFC);
            const nombreNFC = normalizarNFC(ent.name);
            if (existente) {
                // Fusionar datos del manifiesto (driveLink, driveId, etc.) manteniendo conteoHijos del disco
                fusionados.set(relItemNFC, {
                    ...existente,
                    nombre: nombreNFC,
                    driveLink: driveLink ?? existente.driveLink,
                    driveFolderId: esDir ? (driveId ?? existente.driveFolderId) : existente.driveFolderId,
                    metadatos: construirMetadatos(
                        ext,
                        driveLink ?? existente.driveLink,
                        modIso,
                        enMaggabox,
                        enDrive,
                        true,
                        mediosEnlace,
                    ),
                });
            } else {
                fusionados.set(relItemNFC, {
                    nombre: nombreNFC,
                    tipo: esDir ? "folder" : "file",
                    ruta: relItemNFC,
                    extension: ext,
                    tamaño: esDir ? undefined : st.size,
                    modificado: modIso,
                    driveLink,
                    driveFolderId: esDir ? driveId : undefined,
                    conteoHijos,
                    metadatos: construirMetadatos(ext, driveLink, modIso, enMaggabox, enDrive, true, mediosEnlace),
                });
            }
        }
    }

    // Completar con ítems del manifiesto (p. ej. si algún archivo vive solo en Maggabox)
    const prefijo = rutaNorm ? `${rutaNorm}/` : "";
    const prefijoNFC = normalizarNFC(prefijo);
    for (const m of manifiesto?.items ?? []) {
        const mr = normalizarNFC(m.ruta.replace(/\\/g, "/").replace(/^\/+|\/+$/g, ""));
        if (!mr.startsWith(prefijoNFC)) continue;
        const resto = mr.slice(prefijoNFC.length);
        if (!resto || resto.includes("/") || fusionados.has(mr)) continue;
        if (m.nombre.startsWith(".") || m.nombre === "capa.json") continue;
        const esDir = m.tipo === "folder";
        const ext = m.extension ?? undefined;
        const driveLink = m.driveLink ?? undefined;
        fusionados.set(mr, {
            nombre: m.nombre,
            tipo: esDir ? "folder" : "file",
            ruta: mr,
            extension: ext,
            tamaño: esDir ? undefined : m.bytes,
            modificado: m.modificado ?? undefined,
            driveLink,
            driveFolderId: esDir ? (m.driveId ?? undefined) : undefined,
            conteoHijos: esDir ? conteosManifiesto.get(mr) : undefined,
            metadatos: construirMetadatos(
                ext,
                driveLink,
                m.modificado ?? undefined,
                Boolean(m.en_maggabox),
                Boolean(m.en_drive || driveLink),
                Boolean(m.en_mac),
                mediosEnlace,
            ),
        });
    }

    let items = Array.from(fusionados.values()).sort((a, b) => {
        if (a.tipo !== b.tipo) return a.tipo === "folder" ? -1 : 1;
        return a.nombre.localeCompare(b.nombre, "es", { numeric: true });
    });

    // 2. Raíz virtual: añadir "Notas de MetaGenesis" si raizNotas existe y tiene subcarpetas
    if (raizNotas && rutaNorm === "") {
        try {
            const subcarpetas = readdirSync(raizNotas, { withFileTypes: true })
                .filter((ent) => !ent.name.startsWith(".") && ent.isDirectory())
                .map((ent) => normalizarNFC(ent.name));
            const subcarpetasUnicas = Array.from(new Set(subcarpetas)).sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
            if (subcarpetasUnicas.length > 0) {
                const notasItem: CapaProduccionItemEnriquecido = {
                    nombre: CARPETA_NOTAS,
                    tipo: "folder",
                    ruta: CARPETA_NOTAS,
                    extension: undefined,
                    tamaño: undefined,
                    modificado: new Date().toISOString(),
                    driveLink: undefined,
                    driveFolderId: undefined,
                    conteoHijos: subcarpetasUnicas.length,
                    metadatos: construirMetadatos(undefined, undefined, undefined, true, false, true, mediosEnlace),
                };
                items = [notasItem, ...items];
            }
        } catch {
            // Si no se puede leer raizNotas, no añadir la carpeta virtual
        }
    }

    // 3. Carpeta de proyecto cuyo último segmento es #NN: añadir "Notas de MetaGenesis" virtual si NN existe en raizNotas
    if (raizNotas && rutaNorm !== "") {
        const nn = detectarProyectoEnRuta(rutaNorm);
        if (nn) {
            const nnPath = path.join(raizNotas, nn);
            if (existsSync(nnPath) && statSync(nnPath).isDirectory()) {
                const conteoHijos = contarHijosUnicosNFC(nnPath);
                const notasItem: CapaProduccionItemEnriquecido = {
                    nombre: CARPETA_NOTAS,
                    tipo: "folder",
                    ruta: `${rutaNorm}/${CARPETA_NOTAS}`,
                    extension: undefined,
                    tamaño: undefined,
                    modificado: new Date().toISOString(),
                    driveLink: undefined,
                    driveFolderId: undefined,
                    conteoHijos,
                    metadatos: construirMetadatos(undefined, undefined, undefined, true, false, true, mediosEnlace),
                };
                items = [notasItem, ...items];
            }
        }
    }

    const manDir = rutaNorm ? mapaMan.get(rutaNorm) : undefined;
    const driveIdFinal = dirDriveId ?? (manDir?.driveId ?? (rutaNorm === "" ? "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY" : undefined));
    const driveLinkDir =
        manDir?.driveLink ?? (driveIdFinal ? `https://drive.google.com/drive/folders/${driveIdFinal}` : undefined);

    return {
        items,
        ruta: rutaNorm,
        capa: "produccion-starseed",
        actualizado: dirModificado ?? (raices.length === 0 ? manifiesto?.actualizado : undefined) ?? manifiesto?.actualizado ?? new Date().toISOString(),
        driveFolderId: driveIdFinal,
        driveLink: driveLinkDir,
        metadatos: construirMetadatos(
            undefined,
            driveLinkDir,
            dirModificado,
            raices.some((r) => r.includes("StarSeed-almacen")) || Boolean(manifiesto?.nodos?.maggabox),
            Boolean(driveLinkDir || manifiesto?.nodos?.drive),
            raices.length > 0,
            mediosEnlace,
        ),
    };
}

function resolverArchivoAbsoluto(
    rutaArchivo: string,
    opcionesRaices?: { raizLocal?: string; raices?: string[] },
): string | null {
    if (!esRutaSeguraCapa(rutaArchivo)) return null;
    const rutaNorm = rutaArchivo.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    if (!rutaNorm) return null;
    const raices = opcionesRaices?.raices ?? resolverRaicesLocales(opcionesRaices?.raizLocal);
    const rutaNFC = normalizarNFC(rutaNorm);
    for (const raiz of raices) {
        const abs = resolverRutaNFCEnDisco(raiz, rutaNFC);
        if (abs && existsSync(abs) && statSync(abs).isFile()) return abs;
    }
    return null;
}

function resolverRutaNFCEnDisco(raiz: string, rutaNFC: string): string | null {
    const segmentos = rutaNFC.split("/");
    let actual = raiz;
    for (const seg of segmentos) {
        if (!seg) continue;
        if (!existsSync(actual) || !statSync(actual).isDirectory()) return null;
        const entries = readdirSync(actual);
        const encontrado = entries.find((e) => normalizarNFC(e) === seg);
        if (!encontrado) return null;
        actual = path.join(actual, encontrado);
    }
    return actual;
}

function leerArchivoRealDesdeRuta(
    abs: string,
    rutaVirtual: string,
    mediosEnlace: MedioEnlaceCapa[],
): ArchivoCapaProduccionReal {
    const nombre = path.basename(abs);
    const ext = path.extname(nombre).slice(1).toLowerCase() || undefined;
    const mime = (ext && MIME_MAP[ext]) || "application/octet-stream";
    const tipo = determinarTipo(nombre, ext);
    const rawUrl = `/api/library/produccion?accion=raw&ruta=${encodeURIComponent(rutaVirtual)}`;

    const st = statSync(abs);
    const modIso = st.mtime.toISOString();
    const gdocUrl = ext === "gdoc" ? leerGdocLinkSync(abs) : null;
    // Las notas virtuales nunca tienen driveLink
    const meta = construirMetadatos(ext, undefined, modIso, true, false, true, mediosEnlace);

    if (tipo === "gdoc") {
        const crudo = readFileSync(abs, "utf-8");
        return {
            contenido: crudo,
            tipo: "gdoc",
            nombre,
            ruta: rutaVirtual,
            mime: "application/json; charset=utf-8",
            rawUrl,
            driveLink: undefined,
            tamaño: st.size,
            modificado: modIso,
            metadatos: meta,
        };
    }

    if (tipo === "markdown" || tipo === "text" || tipo === "json") {
        const contenido = st.size <= 2 * 1024 * 1024 ? readFileSync(abs, "utf-8") : readFileSync(abs).subarray(0, 512 * 1024).toString("utf-8");
        return { contenido, tipo, nombre, ruta: rutaVirtual, mime, rawUrl, driveLink: undefined, tamaño: st.size, modificado: modIso, metadatos: meta };
    }

    if (tipo === "image" && st.size <= 3 * 1024 * 1024) {
        const b64 = readFileSync(abs).toString("base64");
        return { contenido: b64, tipo, nombre, ruta: rutaVirtual, mime, rawUrl, driveLink: undefined, tamaño: st.size, modificado: modIso, metadatos: meta };
    }

    return { contenido: "", tipo, nombre, ruta: rutaVirtual, mime, rawUrl, driveLink: undefined, tamaño: st.size, modificado: modIso, metadatos: meta };
}

export async function leerArchivoCapaReal(
    rutaArchivo: string,
    opciones?: { raizLocal?: string; raices?: string[]; raizNotas?: string | null; fuenteManifiesto?: () => Promise<ManifiestoCapa | null> },
): Promise<ArchivoCapaProduccionReal> {
    const rutaNorm = rutaArchivo.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    const rutaNFC = normalizarNFC(rutaNorm);
    const raizNotas = opciones?.raizNotas ?? null;
    const mediosEnlace = construirMediosEnlace();

    // Detectar si es ruta virtual de notas (directa o desde proyecto)
    const esRutaNotasVirtualDirecta = esRutaVirtualNotas(rutaNorm);
    const esRutaNotasVirtualDesdeProyecto = raizNotas && (rutaNorm.includes(`/${CARPETA_NOTAS}/`) || rutaNorm.endsWith(`/${CARPETA_NOTAS}`));

    // Para rutas virtuales directas, validar con esRutaSeguraCapa
    // Para rutas desde proyecto, permitir y validar después en resolverRutaVirtualNotas
    if (esRutaNotasVirtualDirecta && !esRutaSeguraCapa(rutaArchivo)) {
        throw new Error("Ruta de archivo no válida");
    }
    if (!esRutaNotasVirtualDirecta && !esRutaNotasVirtualDesdeProyecto && !esRutaSeguraCapa(rutaArchivo)) {
        throw new Error("Ruta de archivo no válida");
    }

    // Resolver ruta virtual de notas (incluye rutas de proyecto con "/Notas de MetaGenesis/")
    const esRutaNotasVirtual = raizNotas && (esRutaVirtualNotas(rutaNorm) || rutaNorm.includes(`/${CARPETA_NOTAS}/`) || rutaNorm.endsWith(`/${CARPETA_NOTAS}`));
    if (esRutaNotasVirtual) {
        let rutaVirtual: string;
        if (esRutaVirtualNotas(rutaNorm)) {
            rutaVirtual = rutaNorm;
        } else {
            const extraida = extraerRutaVirtualNotas(rutaNorm);
            if (!extraida) {
                throw new Error(`Archivo no encontrado: ${rutaArchivo}`);
            }
            rutaVirtual = extraida;
        }
        const rutaReal = resolverRutaVirtualNotas(rutaVirtual, raizNotas);
        if (!rutaReal || !existsSync(rutaReal) || !statSync(rutaReal).isFile()) {
            throw new Error(`Archivo no encontrado: ${rutaArchivo}`);
        }
        return leerArchivoRealDesdeRuta(rutaReal, rutaNFC, mediosEnlace);
    }

    const raices = opciones?.raices ?? resolverRaicesLocales(opciones?.raizLocal);
    const abs = resolverArchivoAbsoluto(rutaNFC, opciones);
    const nombre = path.basename(rutaNorm);
    const ext = path.extname(nombre).slice(1).toLowerCase() || undefined;
    const mime = (ext && MIME_MAP[ext]) || "application/octet-stream";
    const tipo = determinarTipo(nombre, ext);
    const rawUrl = `/api/library/produccion?accion=raw&ruta=${encodeURIComponent(rutaNFC)}`;

    if (!abs) {
        const manifiestoObtenido = await obtenerManifiesto(raices, {
            fuenteManifiesto: opciones?.fuenteManifiesto,
        });
        const man = manifiestoObtenido?.items?.find((m) => normalizarNFC(m.ruta) === rutaNFC);
        if (!man) throw new Error(`Archivo no encontrado: ${rutaArchivo}`);
        return {
            contenido: man.driveLink
                ? `Archivo sincronizado en nube/Maggabox.\nEnlace directo: ${man.driveLink}`
                : "Archivo registrado en Maggabox.",
            tipo: man.driveLink ? "gdoc" : "binary",
            nombre: man.nombre,
            ruta: rutaNFC,
            mime,
            rawUrl,
            driveLink: man.driveLink ?? undefined,
            tamaño: man.bytes,
            modificado: man.modificado ?? undefined,
            metadatos: construirMetadatos(ext, man.driveLink ?? undefined, man.modificado ?? undefined, Boolean(man.en_maggabox), Boolean(man.en_drive), false, mediosEnlace),
        };
    }

    const st = statSync(abs);
    const modIso = st.mtime.toISOString();
    const gdocUrl = ext === "gdoc" ? leerGdocLinkSync(abs) : null;
    const driveId = !gdocUrl ? await leerXattrDrive(abs) : null;
    const driveLink = gdocUrl ?? (driveId ? `https://drive.google.com/file/d/${driveId}/view` : undefined);
    const meta = construirMetadatos(ext, driveLink, modIso, abs.includes("StarSeed-almacen"), Boolean(driveLink), true, mediosEnlace);

    if (tipo === "gdoc") {
        const crudo = readFileSync(abs, "utf-8");
        return {
            contenido: driveLink ? `Documento de Google Docs vinculado:\n${driveLink}\n\n${crudo}` : crudo,
            tipo: "gdoc",
            nombre,
            ruta: rutaNFC,
            mime: "application/json; charset=utf-8",
            rawUrl,
            driveLink,
            tamaño: st.size,
            modificado: modIso,
            metadatos: meta,
        };
    }

    if (tipo === "markdown" || tipo === "text" || tipo === "json") {
        const contenido = st.size <= 2 * 1024 * 1024 ? readFileSync(abs, "utf-8") : readFileSync(abs).subarray(0, 512 * 1024).toString("utf-8");
        return { contenido, tipo, nombre, ruta: rutaNFC, mime, rawUrl, driveLink, tamaño: st.size, modificado: modIso, metadatos: meta };
    }

    if (tipo === "image" && st.size <= 3 * 1024 * 1024) {
        const b64 = readFileSync(abs).toString("base64");
        return { contenido: b64, tipo, nombre, ruta: rutaNFC, mime, rawUrl, driveLink, tamaño: st.size, modificado: modIso, metadatos: meta };
    }

    return { contenido: "", tipo, nombre, ruta: rutaNFC, mime, rawUrl, driveLink, tamaño: st.size, modificado: modIso, metadatos: meta };
}

export async function leerRawArchivoCapaReal(
    rutaArchivo: string,
    opciones?: { raizLocal?: string; raices?: string[]; raizNotas?: string | null },
): Promise<{ buffer: Buffer; mime: string; nombre: string } | null> {
    const rutaNorm = rutaArchivo.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    const rutaNFC = normalizarNFC(rutaNorm);
    const raizNotas = opciones?.raizNotas ?? null;

    // Resolver ruta virtual de notas (incluye rutas de proyecto con "/Notas de MetaGenesis/")
    const esRutaNotasVirtual = raizNotas && (esRutaVirtualNotas(rutaNorm) || rutaNorm.includes(`/${CARPETA_NOTAS}/`) || rutaNorm.endsWith(`/${CARPETA_NOTAS}`));
    if (esRutaNotasVirtual) {
        let rutaVirtual: string;
        if (esRutaVirtualNotas(rutaNorm)) {
            rutaVirtual = rutaNorm;
        } else {
            const extraida = extraerRutaVirtualNotas(rutaNorm);
            if (!extraida) {
                return null;
            }
            rutaVirtual = extraida;
        }
        const rutaReal = resolverRutaVirtualNotas(rutaVirtual, raizNotas);
        if (!rutaReal || !existsSync(rutaReal) || !statSync(rutaReal).isFile()) {
            return null;
        }
        const nombre = path.basename(rutaReal);
        const ext = path.extname(nombre).slice(1).toLowerCase();
        const mime = MIME_MAP[ext] ?? "application/octet-stream";
        return { buffer: readFileSync(rutaReal), mime, nombre };
    }

    const abs = resolverArchivoAbsoluto(rutaNFC, opciones);
    if (!abs) return null;
    const nombre = path.basename(abs);
    const ext = path.extname(nombre).slice(1).toLowerCase();
    const mime = MIME_MAP[ext] ?? "application/octet-stream";
    return { buffer: readFileSync(abs), mime, nombre };
}