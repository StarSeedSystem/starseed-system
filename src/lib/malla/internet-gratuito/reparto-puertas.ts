/**
 * internet-gratuito/reparto-puertas — reparte lo que se navega entre todas las puertas públicas y antenas (INT1222-G · 2026-12-22).
 * Contrato: `architecture/internet-gratuito-malla-1222.md` §2.6. Puro.
 *
 * Cada sitio nuevo sale por la puerta con más sitio libre. Un mismo sitio sigue saliendo por la misma mientras se usa:
 * si cambiara de IP a mitad, muchos cierran la sesión o piden verificar la cuenta.
 */

/** Sin usarlo tanto tiempo, un sitio puede volver a elegir puerta. */
export const MEMORIA_SITIO_MS = 15 * 60_000;
const MAX_SITIOS = 256;

export interface PuertaDisponible {
  id: string;
  /** Lo que mi antena puede usar de la malla por ese camino, en kb/s. */
  antenaKbps: number;
  /** Lo que la puerta dice que da; `null` si no lo dice. */
  puertaKbps: number | null;
  /** Neuronas intermedias: cada una gasta su antena dos veces. */
  saltos: number;
  /** Su internet tiene límite de datos. */
  medida: boolean;
  /** Conexiones mías que ya salen por ella. */
  enUso: number;
  /** Fallos seguidos: cada uno la hace menos apetecible, sin descartarla. */
  fallos: number;
}

/** `noticias.ejemplo.com.mx` → `ejemplo.com.mx`. Aproximado: solo decide qué se queda junto. */
export function sitioDe(host: string): string {
  const h = host.toLowerCase().replace(/\.$/, "");
  if (h.includes(":") || /^[\d.]+$/.test(h)) return h;
  const p = h.split(".");
  const dobles = p.length > 2 && p[p.length - 1].length === 2 && p[p.length - 2].length <= 3;
  return p.slice(dobles ? -3 : -2).join(".");
}

const libre = (p: PuertaDisponible): number => Math.min(p.antenaKbps, p.puertaKbps ?? Infinity) / (1 + p.saltos) / (1 + p.enUso) / (1 + p.fallos);

export interface RepartoPuertas {
  /** `puertas` viene de mejor a peor. Devuelve la elegida, o `null` si no hay ninguna. Un `trozo` de archivo va a la más libre y no mueve el resto del sitio (INT1222-K). */
  elegir(host: string, puertas: readonly PuertaDisponible[], trozo?: boolean): string | null;
}

export function crearRepartoPuertas(deps: { ahora?: () => number } = {}): RepartoPuertas {
  const ahora = deps.ahora ?? (() => Date.now());
  const sitios = new Map<string, { puerta: string; t: number }>();
  return {
    elegir(host, puertas, trozo = false) {
      if (!puertas.length) return null;
      // Repartir no es motivo para gastar los datos contados de nadie si hay otra puerta sin límite.
      const sinLimite = puertas.filter((p) => !p.medida);
      const masLibre = (): PuertaDisponible => (sinLimite.length ? sinLimite : puertas).reduce((a, b) => (libre(b) > libre(a) ? b : a));
      if (trozo) return masLibre().id;
      const sitio = sitioDe(host);
      const antes = sitios.get(sitio);
      sitios.delete(sitio); // vuelve a entrar al final: el primero del mapa es el que lleva más sin usarse
      const elegida = (antes && ahora() - antes.t <= MEMORIA_SITIO_MS ? puertas.find((p) => p.id === antes.puerta) : undefined) ?? masLibre();
      if (sitios.size >= MAX_SITIOS) sitios.delete(sitios.keys().next().value as string);
      sitios.set(sitio, { puerta: elegida.id, t: ahora() });
      return elegida.id;
    },
  };
}
