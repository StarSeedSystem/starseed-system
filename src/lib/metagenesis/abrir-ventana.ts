// src/lib/metagenesis/abrir-ventana.ts
/**
 * ABRIR METAGENESIS EN UNA VENTANA NUEVA (Maggasukha, 14-12).
 * ─────────────────────────────────────────────────────────────────────────────
 * «Al abrir MetaGenesis desde cualquier medio se abre en una ventana nueva.» Un único helper para
 * todas las entradas (dock, acciones rápidas, catálogo de apps, Astraura, onboarding, avisos…):
 *   · App nativa (Tauri, escritorio): ventana nueva de la app (`WebviewWindow`, etiqueta
 *     `metagenesis-<marca>`; permiso en `native/src-tauri/capabilities/ventana-metagenesis.json`).
 *     Si no se puede crear (móvil, permiso, error), se abre en la misma ventana de la app.
 *   · Navegador: `window.open(url, 'metagenesis-<marca>', 'popup=yes,width=…,height=…')` (las
 *     características fuerzan ventana en vez de pestaña). Se corta `opener` después de abrir en lugar
 *     de pedir `noopener` en las características, porque con `noopener` `window.open` devuelve siempre
 *     `null` y no se podría saber si el bloqueador la impidió. Si devuelve `null`, pestaña nueva.
 *   · (DIR1214 noche) Si no se puede abrir ventana nueva, se abre en la MISMA ventana: MetaGenesis siempre abre.
 *     Medido: la app instalada (0.5.1-prueba.86) carga la web publicada pero no trae el permiso nativo para crear
 *     ventanas, y dentro de la app `window.open` no abre nada → «MetaGenesis no está abriendo desde la app».
 *     Dentro de la app nativa nunca se usa `window.open`; la ventana propia llega con la compilación que trae
 *     `ventana-metagenesis.json`.
 * Solo es para entradas que vienen de FUERA de MetaGenesis; dentro de su consola se navega como siempre.
 */

export type ResultadoApertura = "app" | "ventana" | "pestana" | "misma" | "bloqueada";

/** Navegación de la ventana actual (separada para poder sustituirla en las pruebas). */
export const _navegacion = {
  ir(url: string): void {
    window.location.assign(url);
  },
};

function enAppNativa(): boolean {
  try {
    const w = window as unknown as { __TAURI__?: unknown; __TAURI_INTERNALS__?: unknown };
    return Boolean(w.__TAURI__ || w.__TAURI_INTERNALS__);
  } catch {
    return false;
  }
}

function abrirAqui(url: string): ResultadoApertura {
  try {
    _navegacion.ir(url);
    return "misma";
  } catch {
    return "bloqueada";
  }
}

export interface OpcionesVentana {
  width?: number;
  height?: number;
}

const ANCHO = 1440;
const ALTO = 900;
const PREFIJO = "metagenesis";

type CtorVentanaTauri = new (etiqueta: string, opciones: Record<string, unknown>) => {
  once: (evento: string, cb: (e: unknown) => void) => Promise<unknown> | unknown;
};

function marcaUnica(): string {
  return `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

/** ¿Esta ruta lleva a la consola de MetaGenesis? (`/metagenesis`, y `/genesis` salvo los niveles personales.) */
export function esRutaMetaGenesis(ruta: string): boolean {
  if (!ruta) return false;
  let u: URL;
  try {
    u = new URL(ruta, "http://x.invalid");
  } catch {
    return false;
  }
  const p = u.pathname.replace(/\/+$/, "") || "/";
  if (p === "/metagenesis" || p.startsWith("/metagenesis/")) return true;
  if (p === "/genesis") {
    const nivel = u.searchParams.get("nivel");
    return nivel !== "mi" && nivel !== "poli";
  }
  return false;
}

/** Añade `ventana=nueva` a una URL (absoluta o ruta) para los enlaces que salen en mensajes. */
export function conAvisoVentana(url: string): string {
  if (/[?&]ventana=nueva(&|#|$)/.test(url)) return url;
  const [sinHash, hash] = url.split("#", 2);
  const sep = sinHash.includes("?") ? "&" : "?";
  return `${sinHash}${sep}ventana=nueva${hash !== undefined ? `#${hash}` : ""}`;
}

/** ¿La página actual ya es una ventana propia de MetaGenesis? */
export function esVentanaPropiaMetaGenesis(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.name.startsWith(PREFIJO)) return true;
    const t = (window as unknown as { __TAURI__?: { window?: { getCurrentWindow?: () => { label?: string } } } }).__TAURI__;
    const etiqueta = t?.window?.getCurrentWindow?.().label;
    return typeof etiqueta === "string" && etiqueta.startsWith(PREFIJO);
  } catch {
    return false;
  }
}

function ctorTauri(): CtorVentanaTauri | null {
  try {
    const t = (window as unknown as { __TAURI__?: { webviewWindow?: { WebviewWindow?: CtorVentanaTauri } } }).__TAURI__;
    return t?.webviewWindow?.WebviewWindow ?? null;
  } catch {
    return null;
  }
}

function abrirEnNavegador(url: string, nombre: string, w: number, h: number): ResultadoApertura {
  try {
    const nueva = window.open(url, nombre, `popup=yes,width=${w},height=${h}`);
    if (nueva) {
      try { nueva.opener = null; } catch { /* otro origen: ya está aislada */ }
      return "ventana";
    }
  } catch { /* bloqueada o sin window.open */ }
  try {
    const pestana = window.open(url, "_blank");
    if (pestana) {
      try { pestana.opener = null; } catch { /* idem */ }
      return "pestana";
    }
  } catch { /* bloqueada */ }
  return "bloqueada";
}

function crearVentanaApp(Ctor: CtorVentanaTauri, etiqueta: string, url: string, w: number, h: number): Promise<boolean> {
  return new Promise((resolver) => {
    let hecho = false;
    const fin = (ok: boolean) => { if (!hecho) { hecho = true; resolver(ok); } };
    try {
      const v = new Ctor(etiqueta, { url, title: "MetaGenesis", width: w, height: h, center: true, focus: true });
      void Promise.resolve(v.once("tauri://created", () => fin(true))).catch(() => fin(false));
      void Promise.resolve(v.once("tauri://error", () => fin(false))).catch(() => fin(false));
      setTimeout(() => fin(false), 4000);
    } catch {
      fin(false);
    }
  });
}

/**
 * Abre MetaGenesis en una ventana nueva. En el navegador `window.open` se ejecuta de inmediato
 * (dentro del gesto de la persona); solo la app nativa espera a saber si la ventana se creó.
 */
export async function abrirMetaGenesis(ruta: string = "/metagenesis", opciones: OpcionesVentana = {}): Promise<ResultadoApertura> {
  if (typeof window === "undefined") return "bloqueada";
  const w = opciones.width ?? ANCHO;
  const h = opciones.height ?? ALTO;
  const marca = marcaUnica();
  let url = ruta;
  try { url = new URL(ruta, window.location.href).href; } catch { /* se usa tal cual */ }
  if (enAppNativa()) {
    const Ctor = ctorTauri();
    if (Ctor && (await crearVentanaApp(Ctor, `${PREFIJO}-${marca}`, url, w, h))) return "app";
    return abrirAqui(url);
  }
  const r = abrirEnNavegador(url, `${PREFIJO}-${marca}`, w, h);
  return r === "bloqueada" ? abrirAqui(url) : r;
}

interface EventoClic {
  preventDefault: () => void;
  button?: number;
  metaKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}

/**
 * Para `<a>`/`<Link>` con `href` a MetaGenesis: `onClick={(e) => alClicMetaGenesis(e, href)}`.
 * Si la ruta no es de MetaGenesis no hace nada. Con clic central o con Ctrl/Cmd/Mayús/Alt no hace nada y deja al navegador (su pestaña o ventana).
 */
export function alClicMetaGenesis(e: EventoClic, ruta: string, opciones?: OpcionesVentana): void {
  if (!esRutaMetaGenesis(ruta)) return;
  if (e.button && e.button !== 0) return;
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  void abrirMetaGenesis(ruta, opciones);
}

/** Para navegadores por código: si la ruta es de MetaGenesis abre ventana; si no, usa `navegar`. */
export function irOAbrirMetaGenesis(ruta: string, navegar: (ruta: string) => void): void {
  if (esRutaMetaGenesis(ruta)) void abrirMetaGenesis(ruta);
  else navegar(ruta);
}
