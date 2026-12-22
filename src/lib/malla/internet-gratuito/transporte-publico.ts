/**
 * internet-gratuito/transporte-publico — suma los vecinos de OTRAS cuentas al transporte de la puerta (INT1222-B · 2026-12-22).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Contrato: `architecture/internet-gratuito-malla-1222.md` §2.5.
 *
 * El gestor de la puerta no distingue: ve una lista de vecinos. Los míos van por el transporte de siempre; los que se
 * llaman `pub-…` van por `vinculo-publico`, y cada trama pasa antes por la aduana.
 */

import { crearAduanaPublica } from "./aduana-publica";
import { esIdPublico } from "./identidad-efimera";
import type { VinculoPublico } from "./vinculo-publico";
import type { MetaVecino, Trama, TransportePuerta } from "@/lib/malla/puerta/tunel";

export const ETIQUETA_PUBLICA = { nativo: "Internet público · Wi‑Fi", ble: "Internet público · Bluetooth" } as const;

const ANCHO_LAN_KBPS = 2_000;

export interface TransporteConPublico extends TransportePuerta {
  /** Cómo es el enlace con un vecino público; null si no lo es o ya no está. */
  metaPublica(vecino: string): MetaVecino | null;
}

export function componerTransporte(base: TransportePuerta, publico: VinculoPublico): TransporteConPublico {
  const aduana = crearAduanaPublica({ yo: base.yo(), miPublico: () => publico.miId() });
  const vecino = (id: string) => publico.vecinos().find((v) => v.id === id);
  const metaPublica = (id: string): MetaVecino | null => {
    const v = vecino(id);
    return v ? { mismaCuenta: false, tipoEnlace: v.tipo, etiqueta: ETIQUETA_PUBLICA[v.tipo] } : null;
  };
  const tamBase = base.tamTrozo?.bind(base);
  const anchoBase = base.anchoKbps?.bind(base);
  return {
    ...base,
    yo: () => base.yo(),
    vecinos: () => [...base.vecinos(), ...publico.vecinos().map((v) => v.id)],
    metaPublica,
    enviar(v, t) {
      if (!esIdPublico(v)) return base.enviar(v, t);
      const limpia = aduana.salida(v, t);
      // Lo que no debe cruzar no se manda. De un anuncio o una retirada nadie espera respuesta; un túnel sí debe saberlo.
      if (!limpia) return Promise.resolve(t.k === "anuncio" || t.k === "retira");
      return publico.enviar(v, limpia);
    },
    alRecibir(cb) {
      const bajas = [
        base.alRecibir((v, t, meta) => {
          // Mi propio nombre público puede volver dando la vuelta por otra cuenta: no soy una puerta para mí.
          const id = t?.k === "anuncio" ? t.a?.id : undefined;
          if (id !== undefined && id === publico.miId()) return;
          cb(v, t, meta);
        }),
        publico.alTrama((v, x) => {
          const meta = metaPublica(v);
          const t = meta ? aduana.entrada(v, x) : null;
          if (meta && t) cb(v, t, meta);
        }),
        publico.alCambio((que, id) => {
          if (que === "nombre") aduana.olvidar();
          if (que !== "va") return;
          const meta: MetaVecino = { mismaCuenta: false, tipoEnlace: "nativo", etiqueta: ETIQUETA_PUBLICA.nativo };
          for (const t of aduana.perdido(id) as Trama[]) cb(id, t, meta);
        }),
      ];
      return () => bajas.forEach((f) => f());
    },
    tamTrozo: (v) => {
      const p = vecino(v);
      return p ? (p.tipo === "ble" ? 4096 : 8192) : tamBase ? tamBase(v) : 8192;
    },
    // Por la red local se empieza con lo que da un Wi‑Fi flojo; a partir de ahí manda lo medido. Por Bluetooth, desde poco.
    anchoKbps: (v) => (esIdPublico(v) ? (vecino(v)?.tipo === "nativo" ? ANCHO_LAN_KBPS : null) : anchoBase?.(v) ?? null),
  };
}
