/**
 * Pinokio (github.com/pinokiocomputer/pinokio, MIT) como instalador de programas de IA en «Recursos de IA».
 * StarSeed no copia su código ni ejecuta nada: elige el aparato de la cuenta donde cabe cada proyecto y abre
 * Pinokio allí con su enlace propio (`pinokio://download?uri=…`); Pinokio pregunta el nombre antes de instalar.
 * Guiones: organización `pinokiofactory`, la de los editores verificados. PURO: sin red, sin disco, sin `node:*`.
 */
import { cabeEn, familiaSo, numeroEs } from "./compatibilidad";
import type { InventarioRecursos, MedioAlmacen, NeuronaRecursos } from "./tipos";

type Familia = "macos" | "windows" | "linux";

export const PINOKIO_DESCARGA = "https://github.com/pinokiocomputer/pinokio/releases/latest";
/** Peso del instalador 8.4.1, leído de sus descargas publicadas el 2027-01-02. */
export const PINOKIO_TAMANO: Record<Familia, string> = { macos: "unos 165 MB", windows: "unos 156 MB", linux: "entre 124 y 168 MB" };

export interface ProyectoPinokio {
    id: string;
    nombre: string;
    hace: string;
    /** Repositorio del guion (no el del programa). */
    guion: string;
    licencia: string;
    so: Familia[];
    /** Tarjeta NVIDIA obligatoria, con la memoria de vídeo que publican sus autores. */
    nvidiaGb?: number;
    /** Su guion no instala nada en un Mac con procesador Intel. */
    sinMacIntel?: boolean;
    ramGb: number;
    /** Sitio que se pide libre: margen prudente de StarSeed, no una medida. */
    reservaGb: number;
    /** Solo si sus autores lo publican. */
    descarga?: string;
}

const TODOS: Familia[] = ["macos", "windows", "linux"];
const guion = (r: string) => `https://github.com/pinokiofactory/${r}`;

export const PROYECTOS_PINOKIO: readonly ProyectoPinokio[] = [
    { id: "kokoro", nombre: "Kokoro TTS", hace: "Convierte texto en voz", guion: guion("Kokoro-TTS"), licencia: "Apache-2.0", so: TODOS, ramGb: 8, reservaGb: 10 },
    { id: "whisper", nombre: "Whisper WebUI", hace: "Transcribe audio y crea subtítulos", guion: guion("Whisper-WebUI"), licencia: "Apache-2.0", so: TODOS, ramGb: 8, reservaGb: 15 },
    { id: "comfyui", nombre: "ComfyUI", hace: "Crea y edita imágenes", guion: guion("comfy"), licencia: "GPL-3.0", so: TODOS, sinMacIntel: true, ramGb: 8, reservaGb: 30 },
    { id: "framepack", nombre: "FramePack", hace: "Convierte una imagen en vídeo", guion: guion("Frame-Pack"), licencia: "Apache-2.0", so: ["windows", "linux"], nvidiaGb: 6, ramGb: 16, reservaGb: 50, descarga: "más de 30 GB de modelos, según sus autores" },
    { id: "trellis", nombre: "TRELLIS", hace: "Crea un modelo 3D desde una imagen", guion: guion("TRELLIS"), licencia: "MIT", so: ["windows", "linux"], nvidiaGb: 16, ramGb: 16, reservaGb: 30 },
];

/** Enlace que abre Pinokio en el aparato donde se pulsa. Solo acepta guiones de editores verificados. */
export function enlacePinokio(p: Pick<ProyectoPinokio, "guion">): string | null {
    return /^https:\/\/github\.com\/pinokiofactory\/[\w.-]+$/.test(p.guion) ? `pinokio://download?uri=${encodeURIComponent(p.guion)}` : null;
}

export interface EncajePinokio {
    neurona: NeuronaRecursos;
    /** `duda`: nada lo impide, pero falta un dato que el navegador no deja ver. */
    estado: "cabe" | "duda" | "no";
    motivos: string[];
    familia?: Familia;
    disco?: MedioAlmacen;
}

/** Sistema de escritorio de la neurona; `undefined` en móviles y en lo que no se reconoce. */
export function familiaEscritorio(n: NeuronaRecursos): Familia | undefined {
    const so = n.procesadores.find((p) => p.so)?.so ?? "";
    const f = /^win(32|dows)/i.test(so) ? "windows" : familiaSo(so);
    return TODOS.find((x) => x === f);
}

/** ¿Puede esta neurona con el proyecto? Lo que no se sabe se dice; nunca se da por bueno. */
export function encajeEn(p: ProyectoPinokio, n: NeuronaRecursos): EncajePinokio {
    const familia = familiaEscritorio(n);
    const no = (m: string): EncajePinokio => ({ neurona: n, estado: "no", motivos: [m], familia });
    const procs = n.procesadores.filter((x) => x.tipo !== "webgpu");
    if (!familia) return no("Pinokio solo funciona en Mac, Windows y Linux");
    if (!n.online) return no("está apagada o sin conexión");
    if (!procs.some((x) => x.disponible)) return no("no comparte su procesador");
    if (!p.so.includes(familia)) return no("este programa no tiene versión para su sistema");

    const dudas: string[] = [];
    const medidos = procs.filter((x) => x.fuente === "detectado" && (x.tipo === "cpu" || x.tipo === "gpu"));
    if (p.sinMacIntel && familia === "macos") {
        if (medidos.some((x) => x.arquitectura === "x86_64")) return no("en Mac necesita un procesador Apple (M1 o posterior)");
        // Sin medirlo no se sabe: Firefox dice «Intel» en todos los Mac. El nombre de la tarjeta sí lo aclara.
        if (!medidos.some((x) => x.arquitectura === "arm64") && !procs.some((x) => /Apple M\d/i.test(x.nombre))) dudas.push("comprueba que tenga un procesador Apple (M1 o posterior)");
    }
    if (p.nvidiaGb) {
        const nvidia = procs.filter((x) => x.tipo === "gpu" && x.aceleradores.includes("cuda"));
        const vram = Math.max(0, ...nvidia.map((x) => x.vramGb ?? 0));
        // No verla solo es «no» si se midió en Linux: Windows aún no se mide y el navegador enseña una sola tarjeta.
        if (!nvidia.length && medidos.length && familia !== "windows") return no("necesita una tarjeta NVIDIA");
        if (vram && vram + 0.5 < p.nvidiaGb) return no(`su tarjeta tiene ${numeroEs(vram)} GB de memoria y hacen falta ${p.nvidiaGb} GB`);
        if (!vram) dudas.push(`comprueba que tenga una tarjeta NVIDIA con ${p.nvidiaGb} GB de memoria`);
    }
    const conRam = procs.filter((x) => x.ramGb);
    const ram = Math.max(0, ...conRam.map((x) => x.ramGb ?? 0));
    if (ram + 0.5 < p.ramGb) {
        // El navegador informa de 8 GB como mucho: por debajo del mínimo solo es «no» si está medido.
        if (conRam.some((x) => x.fuente === "detectado")) return no(`tiene ${numeroEs(ram)} GB de RAM y se recomiendan ${p.ramGb} GB`);
        dudas.push(`comprueba que tenga ${p.ramGb} GB de RAM`);
    }
    const discos = n.almacenes.filter((a) => a.disponible && (a.tipo === "neurona-local" || a.tipo === "disco-externo") && typeof a.libreGb === "number");
    // Primero el disco interno, que es donde Pinokio guarda todo si no se le dice otra cosa.
    const disco = [...discos].sort((a, b) => Number(a.tipo !== "neurona-local") - Number(b.tipo !== "neurona-local")).find((a) => cabeEn(a, p.reservaGb));
    if (discos.length && !disco) return no(`no tiene ${p.reservaGb} GB libres en ningún disco`);
    if (!disco) dudas.push(`comprueba que tenga ${p.reservaGb} GB libres`);
    return { neurona: n, estado: dudas.length ? "duda" : "cabe", motivos: dudas, familia, ...(disco ? { disco } : {}) };
}

/** El mejor aparato: el que tiene menos por comprobar («cabe» = nada) y, a igualdad, este antes que otro. */
export function elegirNeurona(p: ProyectoPinokio, inv: InventarioRecursos): { elegida: EncajePinokio | null; todas: EncajePinokio[] } {
    const todas = inv.neuronas.map((n) => encajeEn(p, n));
    const nota = (e: EncajePinokio) => e.motivos.length * 2 + (e.neurona.esEsta ? 0 : 1);
    const elegida = todas.filter((e) => e.estado !== "no").sort((a, b) => nota(a) - nota(b))[0] ?? null;
    return { elegida, todas };
}
