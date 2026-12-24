/**
 * internet-gratuito/avisos-datos — qué se avisa sobre los datos móviles, y una sola vez (INT1222-AB). PURO.
 */

import { inicioPeriodo } from "./datos-moviles";
import type { PermisoLimitada } from "./limites-antena";
import type { MedidorDatos } from "./medidor-datos";

export interface AvisoDatos {
  id: "en-uso" | "tope";
  titulo: string;
  texto: string;
}

export function avisosDatos(e: {
  avisar: boolean;
  /** Internet sale ahora por los datos móviles. */
  movil: boolean;
  /** Se están compartiendo, con el permiso escrito a mano. */
  comparte: boolean;
  tope: boolean;
  permiso: PermisoLimitada | null;
  ahora: number;
  porPrimeraVez: MedidorDatos["porPrimeraVez"];
}): AvisoDatos[] {
  const avisos: AvisoDatos[] = [];
  if (e.avisar && e.movil && e.porPrimeraVez("en-uso", String(inicioPeriodo("dia", e.ahora)))) {
    avisos.push({
      id: "en-uso",
      titulo: "Estás usando datos móviles",
      texto: `${e.comparte ? "Se comparten con la malla hasta el límite que escribiste." : "El internet gratuito no los comparte."} Si no quieres gastarlos, apágalos.`,
    });
  }
  // Subir el límite y volver a llegar es otro aviso.
  const p = e.permiso;
  if (e.tope && p && e.porPrimeraVez("tope", [inicioPeriodo(p.cada, e.ahora), p.mb, p.cuenta].join(":"))) {
    avisos.push({
      id: "tope",
      titulo: `Llegaste a tu límite de ${p.mb.toLocaleString("es")} MB`,
      texto: p.alLlegar === "apagar" ? "El internet gratuito se apagó en este aparato, como pediste." : `Tus datos ya no se comparten. Sigue solo ${p.cada === "mes" ? "el día 1" : "mañana"}.`,
    });
  }
  return avisos;
}
