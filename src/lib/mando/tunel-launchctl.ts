/**
 * Lectura del estado de un servicio launchctl a partir de SU SALIDA (puro).
 * ------------------------------------------------------------------
 * (2026-11-30, MND1130) El Mando decia «Tunel de MetaGenesis: parado» con el
 * servicio VIVO (pid 26590). Motivo: `launchctl list <etiqueta>` devuelve un
 * PLIST (`"PID" = 26590;`), no la tabla PID-Status-Label que el parser leia.
 * Aqui se traducen las DOS formas que devuelve launchctl a la misma respuesta:
 *   · plist  -> `launchctl list com.starseed.tunel-metagenesis`
 *   · tabla  -> `launchctl list` (todas las etiquetas)
 * Puro: no toca el sistema, se puede probar sin macOS ni launchctl.
 */

export const ETIQUETA_TUNEL_META_GENESIS = "com.starseed.tunel-metagenesis";

export interface EstadoLaunchctl {
  /** El servicio esta cargado (aparece en launchctl). */
  cargado: boolean;
  /** PID del proceso vivo, o null si esta cargado pero parado. */
  pid: number | null;
}

/**
 * Interpreta el PLIST de `launchctl list <etiqueta>`.
 * Busca la etiqueta y su `"PID" = 1234;` (si lo hay: el proceso esta vivo).
 */
export function interpretarPlistLaunchctl(salida: string, etiqueta: string): EstadoLaunchctl {
  const texto = salida || "";
  if (!texto.includes(etiqueta)) {
    return { cargado: false, pid: null };
  }
  const coincidencia = texto.match(/"PID"\s*=\s*(\d+)\s*;/);
  return { cargado: true, pid: coincidencia ? Number.parseInt(coincidencia[1], 10) : null };
}

/**
 * Interpreta la TABLA de `launchctl list` (columnas PID, Status, Label).
 * Un PID numerico = vivo; un "-" = cargado pero parado; sin fila = no cargado.
 */
export function interpretarTablaLaunchctl(salida: string, etiqueta: string): EstadoLaunchctl {
  const texto = salida || "";
  for (const linea of texto.split("\n")) {
    const partes = linea.trim().split(/\s+/);
    if (partes.length >= 3 && partes[2] === etiqueta) {
      const pid = Number.parseInt(partes[0], 10);
      return { cargado: true, pid: Number.isNaN(pid) ? null : pid };
    }
  }
  return { cargado: false, pid: null };
}

/**
 * Combina las dos lecturas: el PID vivo manda; `cargado` si alguna lo vio.
 */
export function combinarLecturasLaunchctl(
  porPlist: EstadoLaunchctl,
  porTabla: EstadoLaunchctl
): EstadoLaunchctl {
  return {
    cargado: porPlist.cargado || porTabla.cargado,
    pid: porPlist.pid ?? porTabla.pid,
  };
}
