/**
 * internet-gratuito/medidor-datos — guarda en este aparato el registro de `datos-moviles.ts` (INT1222-AB).
 */

import { anotarLectura, contarCompartido, gastado, podar, porPrimeraVez, sanearRegistro, type Cuenta, type LecturaMoviles, type Periodo, type RegistroDatos } from "./datos-moviles";

export const CLAVE_DATOS_MOVILES = "starseed.internet-gratuito.datos-moviles.v1";
/** Lo más que se puede olvidar si la app se cierra de golpe. */
const SIN_GUARDAR_MAX = 1024 ** 2;

export interface MedidorDatos {
  contar(bytes: number): void;
  anotar(l: LecturaMoviles | null): void;
  /** MB gastados en lo que va de día o de mes. */
  mb(cuenta: Cuenta, cada: Periodo): number;
  porPrimeraVez(aviso: string, clave: string): boolean;
  /** Guarda si hace falta. Devuelve una copia si algo cambió desde la última vez, o `null`. */
  cerrarVuelta(): RegistroDatos | null;
}

export function crearMedidorDatos(deps: { almacen: Pick<Storage, "getItem" | "setItem">; ahora?: () => number }): MedidorDatos {
  const ahora = deps.ahora ?? (() => Date.now());
  const leer = (): RegistroDatos => {
    try {
      return sanearRegistro(JSON.parse(deps.almacen.getItem(CLAVE_DATOS_MOVILES) ?? "null"));
    } catch {
      return sanearRegistro(null);
    }
  };
  const r = leer();
  let sinGuardar = 0;
  let cambio = true;
  const guardar = (): void => {
    sinGuardar = 0;
    podar(r, ahora());
    try {
      deps.almacen.setItem(CLAVE_DATOS_MOVILES, JSON.stringify(r));
    } catch {
      /* sin sitio: sigue contando mientras la app esté abierta */
    }
  };
  return {
    contar(bytes) {
      contarCompartido(r, bytes, ahora());
      cambio = true;
      sinGuardar += bytes;
      if (sinGuardar >= SIN_GUARDAR_MAX) guardar();
    },
    anotar(l) {
      if (l && anotarLectura(r, l)) cambio = true;
    },
    mb: (cuenta, cada) => gastado(r, cuenta, cada, ahora()) / 1024 ** 2,
    porPrimeraVez(aviso, clave) {
      if (!porPrimeraVez(r, aviso, clave)) return false;
      cambio = true;
      return true;
    },
    cerrarVuelta() {
      if (!cambio) return null;
      cambio = false;
      guardar();
      return structuredClone(r);
    },
  };
}
