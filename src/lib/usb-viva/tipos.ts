/**
 * USB StarSeed Viva · lo que comparten el servidor de MetaGenesis y la pantalla (USV1223B).
 * Puro: sin Node, sin red, sin React. Contrato: architecture/usb-viva.md.
 */

export const RUTA_USB_VIVA = "/almacenes/usb";

export type ClaveVolumen = "viva" | "kit";
/** De dónde sale lo que se enseña: la propia USB, la copia de la Mac o solo la lista guardada. */
export type OrigenUsb = "usb" | "mac" | "lista";

export interface EntradaUsb {
    nombre: string;
    /** Ruta con el volumen delante: `viva/1-StarSeed-OS/…`. */
    ruta: string;
    tipo: "carpeta" | "archivo";
    bytes: number;
    modificadoMs: number;
    /** Claves y bóveda: se ven, no se abren. */
    cerrado?: boolean;
}

export interface CarpetaUsb {
    ruta: string;
    origen: OrigenUsb;
    /** Presente si `ruta` es un archivo y no una carpeta. */
    archivo?: EntradaUsb;
    entradas: EntradaUsb[];
    /** Hay más de lo que cabe en una respuesta. */
    recortada?: boolean;
    que?: string;
    tambienEn: string[];
    listaDe?: number | null;
}

export interface UsoCarpeta {
    ruta: string;
    que: string;
    tambienEn: string[];
    bytes: number | null;
    archivos: number | null;
}

export interface TrabajoUsb {
    id: string;
    nombre: string;
    resultado: string;
    detalle: string;
    t: number;
}

export interface EstadoUsb {
    /** Falso si este servidor no es la Mac donde se conecta la USB. */
    conocida: boolean;
    conectada: boolean;
    cifrada: boolean | null;
    ultimaConexionMs: number | null;
    haciendo: string | null;
    volumenes: { clave: ClaveVolumen; nombre: string; libreGb: number; totalGb: number }[];
    carpetas: UsoCarpeta[];
    trabajos: TrabajoUsb[];
    aperturas: { ruta: string; t: number }[];
    modelos: string[];
    listaDe: number | null;
}

export interface BusquedaUsb {
    entradas: EntradaUsb[];
    recortada: boolean;
    listaDe: number | null;
}

/** Los mismos patrones que `SECRETOS` en scripts/puente/usb_viva.py (una prueba lo vigila). */
export const SECRETOS = [
    ".env", ".env.*", "*.pem", "*.p12", "*.jks", "*.keystore", "*.key", "id_rsa*", "id_ed25519*", "auth.json",
    "credentials*.json", ".credentials.json", "client_secret*.json", "storage_state*", "*.mobileprovision",
] as const;
export const CARPETA_BOVEDA = "viva/6-Boveda-cifrada";

const COMO_REGLA = SECRETOS.map((p) => new RegExp(`^${p.replace(/[.]/g, "\\.").replace(/\*/g, ".*")}$`));

/** ¿Es una clave por su nombre? */
export function esSecreto(nombre: string): boolean {
    const n = nombre.toLowerCase();
    return n !== ".env.example" && COMO_REGLA.some((r) => r.test(n));
}

/** ¿No se puede abrir? Vale también para lo que cuelga de una carpeta cerrada. */
export function estaCerrado(ruta: string): boolean {
    return ruta === CARPETA_BOVEDA || ruta.startsWith(`${CARPETA_BOVEDA}/`) || ruta.split("/").some((p) => p === ".git" || esSecreto(p));
}

/** Ruta limpia (`viva/a/b`) o null si intenta salirse, apunta a algo oculto o a un volumen desconocido. */
export function rutaLimpia(cruda: string | null | undefined): string | null {
    const partes = (cruda ?? "").split("/").filter(Boolean);
    if (partes.length === 0) return "";
    if (partes[0] !== "viva" && partes[0] !== "kit") return null;
    if (partes.some((p) => p === "." || p === ".." || p.includes("\0") || p.includes("\\"))) return null;
    // `.starseed` y las carpetas del sistema de cada volumen no son de nadie que mire archivos.
    if (partes[1]?.startsWith(".")) return null;
    return partes.join("/");
}

export const madreDe = (ruta: string): string => ruta.split("/").slice(0, -1).join("/");
export const nombreDe = (ruta: string): string => ruta.split("/").pop() ?? "";

export const NOMBRE_VOLUMEN: Record<ClaveVolumen, string> = { viva: "StarSeed-Viva", kit: "StarSeedKit" };

export function migasDe(ruta: string): { nombre: string; ruta: string }[] {
    const partes = ruta.split("/").filter(Boolean);
    return partes.map((p, i) => ({ nombre: i === 0 ? NOMBRE_VOLUMEN[p as ClaveVolumen] ?? p : p, ruta: partes.slice(0, i + 1).join("/") }));
}

export const enlaceUsb = (ruta = ""): string => (ruta ? `${RUTA_USB_VIVA}?ruta=${encodeURIComponent(ruta)}` : RUTA_USB_VIVA);

/** Dónde se abre cada otro medio. La Mac no tiene enlace: se llega con esta misma pantalla. */
export const ENLACE_MEDIO: Record<string, string> = {
    GitHub: "https://github.com/StarSeedSystem?tab=repositories",
    "Google Drive": "https://drive.google.com/drive/my-drive",
    Maggabox: "/library",
};

/** Un conjunto de archivos que sobran juntos (USV0101A). `id` cambia si cambia cualquiera de ellos. */
export interface GrupoSobras {
    id: string;
    carpeta: string;
    motivo: string;
    /** Otra copia idéntica sigue en la USB: se movió o cambió de nombre. */
    otraCopia: boolean;
    bytes: number;
    n: number;
    /** Los mayores; puede haber más (`n`). */
    archivos: { ruta: string; bytes: number }[];
    decision: "borrar" | "conservar" | null;
}

export interface SobrasUsb {
    /** Cuándo se revisó, o null si todavía no se ha hecho. */
    revisadaMs: number | null;
    grupos: GrupoSobras[];
    /** Orígenes que no se pudieron leer: de ellos no se propone nada. */
    sinMirar: string[];
    borrado: { t: number; n: number; bytes: number; quedan: number } | null;
}

export type DecisionSobras = "borrar" | "conservar" | "nada";
