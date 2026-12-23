/**
 * INT1222-R · Compartir internet con la pantalla apagada (Android).
 *
 * Android duerme el aparato y la neurona deja de contestar a las demás. La página dice a la app si comparte y si alguien lo
 * usa; la app no deja dormir la CPU solo si está enchufada o en uso, y lo suelta sola a los tres minutos sin noticias
 * (`CompartirDespierto`, ServicioAntenas.kt). En los demás sistemas no hace falta y la app contesta `false`.
 */

/** `sigue`: comparte dormido si carga o lo usan. `puede-parar`: esta versión de la app aún no sabe. `null`: no aplica aquí. */
export type ConPantallaApagada = "sigue" | "puede-parar" | null;

/** Con menos batería no se presta internet a otras cuentas (`limites-antena.ts`): tampoco se vela. */
const BATERIA_MINIMA = 0.3;
/** Menos que los tres minutos que dura el bloqueo en la app. */
const RENOVAR_MS = 60_000;
/** Entre un archivo y el siguiente no hay túneles abiertos: sigue «en uso» un rato. */
const EN_USO_MS = 120_000;

/** ¿Hay algo que mantener despierto? Presta su internet y le queda batería para hacerlo. */
export const convieneVelar = (aporta: boolean, fisico: { bateria: number | null; cargando: boolean }): boolean =>
  aporta && (fisico.cargando || fisico.bateria === null || fisico.bateria >= BATERIA_MINIMA);

const soloAndroid = (): boolean => typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);

const decirALaApp = async (activo: boolean, usando: boolean): Promise<boolean | null> => {
  const { puenteNativo } = await import("@/lib/nativa/puente");
  const r = await puenteNativo().fondoCompartir(activo, usando);
  return r.ok ? r.valor : null;
};

export function crearAvisoDespierto(deps: {
  /** `true`: la app lo tiene en cuenta. `null`: esta app no conoce el aviso. */
  decir?: (activo: boolean, usando: boolean) => Promise<boolean | null>;
  android?: () => boolean;
  ahora?: () => number;
} = {}): (activo: boolean, sirviendo: boolean) => Promise<ConPantallaApagada> {
  const decir = deps.decir ?? decirALaApp;
  const android = deps.android ?? soloAndroid;
  const ahora = deps.ahora ?? (() => Date.now());
  let dicho = "";
  let dichoEn = 0;
  let ultimoUso: number | null = null;
  let estado: ConPantallaApagada = null;
  return async (activo, sirviendo) => {
    if (!android() || estado === "puede-parar") return estado;
    const t = ahora();
    if (sirviendo) ultimoUso = t;
    const usando = activo && ultimoUso !== null && t - ultimoUso < EN_USO_MS;
    const clave = `${activo}|${usando}`;
    if (clave === dicho && (!activo || t - dichoEn < RENOVAR_MS)) return estado;
    dicho = clave;
    dichoEn = t;
    const r = await decir(activo, usando).catch(() => null);
    estado = r === null ? "puede-parar" : r ? "sigue" : null;
    return estado;
  };
}
