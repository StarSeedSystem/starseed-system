// (UNI1223A) Qué apps de este aparato se pueden usar desde mis otras neuronas, y cuáles ofrecen ellas.
//
// - La lista propia la marca la persona EN ESTE APARATO y se queda en él: no se sincroniza ni la puede
//   cambiar otra neurona. Marcar una app no la presta: cada uso se sigue confirmando con el diálogo nativo.
// - A las neuronas de la misma cuenta se les dicen solo los nombres marcados, por la malla P2P.
import type { MeshHandle, PeerSnapshot } from "@/lib/network/webrtc-mesh";

export const CLAVE_PRESTABLES = "starseed.apps-remotas.prestables.v1";
const APPS_MAX = 60;
const NOMBRE_MAX = 80;
/** Cada cuánto se vuelve a preguntar a quien no ha contestado (no toca ningún servidor). */
const REPASO_MS = 20_000;

export type CatalogoRemoto = { apps: string[]; nucleos?: number };
type MensajeCatalogo = { t: "ventana.catalogo"; apps: string[]; nucleos?: number };
type MensajePedir = { t: "ventana.catalogo.pedir" };

/** Nombres limpios: sin vacíos, sin repetir y con tope. */
export function limpiarNombres(x: unknown): string[] {
  if (!Array.isArray(x)) return [];
  const vistos = new Set<string>();
  for (const n of x) {
    if (typeof n !== "string") continue;
    const limpio = n.trim();
    if (limpio && limpio.length <= NOMBRE_MAX) vistos.add(limpio);
    if (vistos.size >= APPS_MAX) break;
  }
  return [...vistos];
}

export function leerMensajeCatalogo(dato: unknown): MensajeCatalogo | MensajePedir | null {
  let m: unknown = dato;
  if (typeof m === "string") {
    if (!m.includes("ventana.catalogo")) return null;
    try { m = JSON.parse(m) as unknown; } catch { return null; }
  }
  if (typeof m !== "object" || m === null) return null;
  const o = m as Record<string, unknown>;
  if (o.t === "ventana.catalogo.pedir") return { t: o.t };
  if (o.t !== "ventana.catalogo") return null;
  const nucleos = typeof o.nucleos === "number" && Number.isFinite(o.nucleos) && o.nucleos > 0 ? Math.floor(o.nucleos) : undefined;
  return { t: o.t, apps: limpiarNombres(o.apps), ...(nucleos ? { nucleos } : {}) };
}

/* ── Lista propia (solo en este aparato) ── */

const oyentes = new Set<() => void>();
const avisar = () => { for (const f of [...oyentes]) f(); };
let propias: string[] | null = null;

export function appsPrestables(): string[] {
  if (propias) return propias;
  try {
    propias = limpiarNombres(JSON.parse(globalThis.localStorage?.getItem(CLAVE_PRESTABLES) ?? "[]"));
  } catch {
    propias = [];
  }
  return propias;
}

export function guardarPrestables(apps: string[]): void {
  propias = limpiarNombres(apps);
  try { globalThis.localStorage?.setItem(CLAVE_PRESTABLES, JSON.stringify(propias)); } catch { /* sin almacén: vale para esta sesión */ }
  avisar();
}

/* ── Lo que ofrecen las otras neuronas ── */

const SIN_CATALOGOS: ReadonlyMap<string, CatalogoRemoto> = new Map();
let remotos: ReadonlyMap<string, CatalogoRemoto> = SIN_CATALOGOS;

export const catalogosRemotos = (): ReadonlyMap<string, CatalogoRemoto> => remotos;
export const catalogosEnServidor = (): ReadonlyMap<string, CatalogoRemoto> => SIN_CATALOGOS;

export function alCambiarCatalogos(cb: () => void): () => void {
  oyentes.add(cb);
  return () => { oyentes.delete(cb); };
}

function fijarRemoto(de: string, c: CatalogoRemoto | null): void {
  const antes = remotos.get(de);
  if (!c && !antes) return;
  if (c && antes && JSON.stringify(antes) === JSON.stringify(c)) return;
  const copia = new Map(remotos);
  if (c) copia.set(de, c); else copia.delete(de);
  remotos = copia;
  avisar();
}

export type DepsCatalogo = {
  /** ¿`de` es una neurona de mi cuenta? */
  esPropia: (de: string) => boolean;
  /** ¿Este aparato puede prestar ventanas? (app nativa de escritorio) */
  puedePrestar: () => boolean;
  nucleos?: () => number | undefined;
};

/** Conecta el catálogo a la malla de la cuenta: anuncia el propio, pide el ajeno y olvida al que se va. */
export function adjuntarCatalogo(mesh: MeshHandle, deps: DepsCatalogo): () => void {
  const conectados = new Set<string>();
  const anunciar = (de: string) => {
    if (!deps.puedePrestar() || !deps.esPropia(de)) return;
    const nucleos = deps.nucleos?.();
    mesh.sendToPeer(de, JSON.stringify({ t: "ventana.catalogo", apps: appsPrestables(), ...(nucleos ? { nucleos } : {}) } satisfies MensajeCatalogo));
  };
  const pedir = (de: string) => {
    if (deps.esPropia(de)) mesh.sendToPeer(de, JSON.stringify({ t: "ventana.catalogo.pedir" } satisfies MensajePedir));
  };
  const alEstado = (p: PeerSnapshot) => {
    if (p.state === "connected" && p.channelOpen) {
      if (conectados.has(p.deviceId)) return;
      conectados.add(p.deviceId);
      anunciar(p.deviceId);
      pedir(p.deviceId);
    } else if (conectados.delete(p.deviceId)) {
      fijarRemoto(p.deviceId, null);
    }
  };
  const baja = mesh.onPeer({
    onState: alEstado,
    onMessage: (de, data) => {
      const m = leerMensajeCatalogo(data);
      if (!m || !deps.esPropia(de)) return;
      if (m.t === "ventana.catalogo.pedir") anunciar(de);
      else fijarRemoto(de, { apps: m.apps, ...(m.nucleos ? { nucleos: m.nucleos } : {}) });
    },
  });
  // Al conectar puede que aún no se sepa que esa neurona es mía: se repasa a quien no ha contestado.
  const repaso = setInterval(() => { for (const de of conectados) if (!remotos.has(de)) pedir(de); }, REPASO_MS);
  let ultima = appsPrestables();
  const bajaPropias = alCambiarCatalogos(() => {
    const ahora = appsPrestables();
    if (ahora === ultima) return;
    ultima = ahora;
    for (const de of conectados) anunciar(de);
  });
  return () => {
    baja();
    bajaPropias();
    clearInterval(repaso);
    for (const de of conectados) fijarRemoto(de, null);
  };
}

/** Apps de desarrollo que un nodo servidor puede ofrecer a otras neuronas (xtool, Swift, etc.). */
export const APPS_DESARROLLO_SERVIDOR = [
  "xtool",
  "swift",
  "xcode-cli",
] as const;

export type AppDesarrolloServidor = typeof APPS_DESARROLLO_SERVIDOR[number];

/** Qué apps de desarrollo ofrece ESTE nodo servidor (se guarda en localStorage del servidor). */
export function appsDesarrolloServidor(): AppDesarrolloServidor[] {
  try {
    const guardado = globalThis.localStorage?.getItem("starseed.apps-desarrollo.servidor.v1");
    if (guardado) return JSON.parse(guardado) as AppDesarrolloServidor[];
  } catch { /* sin almacén */ }
  return [];
}

export function guardarAppsDesarrolloServidor(apps: AppDesarrolloServidor[]): void {
  try { globalThis.localStorage?.setItem("starseed.apps-desarrollo.servidor.v1", JSON.stringify(apps)); } catch { /* sin almacén */ }
}
