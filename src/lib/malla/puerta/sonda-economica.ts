/**
 * puerta/sonda-economica — cuándo una página WEB comprueba de verdad su salida a internet (DIR1129G · 2026-11-29).
 *
 * MEDIDO el 29-11 en los registros del Supabase del OS: la puerta sondeaba `GET /auth/v1/health` en CADA vuelta de su
 * ciclo (8 s con salida, 4 s sin ella) desde toda página web abierta. Una pestaña a la vista eran unas 10.800
 * peticiones al día (el presupuesto diario entero del proyecto son 25.000) y una pestaña olvidada en segundo plano,
 * 1.075 al día, solo para confirmar que seguía habiendo internet.
 *
 * Regla: con salida y sin novedad se sondea cada `SONDA_WEB_SANA_MS`; una página oculta que ya tiene salida no sondea.
 * Se sondea enseguida cuando hay algo que decidir: el sistema avisa de un cambio de red (`forzar`), la última sonda
 * falló (hacen falta dos fallos seguidos para dar la salida por perdida) o no hay salida y se quiere volver a ella.
 * Las apps nativas no pasan por aquí: miden con un TCP desde Node, que no es una petición al proyecto.
 */

/** Cada cuánto se sondea de verdad mientras hay salida y nada ha cambiado. */
export const SONDA_WEB_SANA_MS = 5 * 60_000;
/** Sin salida y con la página oculta: se sigue mirando, pero sin prisa. */
export const SONDA_WEB_OCULTA_SIN_SALIDA_MS = 60_000;

export interface EntradaSondaWeb {
  ahora: number;
  /** Cuándo fue la última sonda real (`null` = todavía ninguna). */
  ultimaReal: number | null;
  /** Lo que se daba por cierto antes de esta vuelta. */
  habiaInternet: boolean;
  /** Fallos seguidos de la sonda real sin haber dado aún la salida por perdida. */
  fallosSeguidos: number;
  /** La página no está a la vista (`document.visibilityState === "hidden"`). */
  oculta: boolean;
  /** El sistema avisó de un cambio de red (`online` / `offline`). */
  forzar: boolean;
}

/** PURA. ¿Toca gastar una petición en comprobar la salida, o vale lo que ya se sabía? */
export function tocaSondarWeb(e: EntradaSondaWeb): boolean {
  if (e.forzar || e.ultimaReal === null) return true;
  const hace = e.ahora - e.ultimaReal;
  if (!e.habiaInternet) return e.oculta ? hace >= SONDA_WEB_OCULTA_SIN_SALIDA_MS : true;
  if (e.fallosSeguidos > 0) return true; // un fallo aislado se confirma o se desmiente en la vuelta siguiente
  if (e.oculta) return false;
  return hace >= SONDA_WEB_SANA_MS;
}
