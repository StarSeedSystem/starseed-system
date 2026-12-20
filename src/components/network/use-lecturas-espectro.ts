"use client";

/**
 * useLecturasEspectro — lecturas REALES del espectro para la pestaña Router (RADUI1216).
 * Reutiliza lo que ya lee la pestaña Mapa: las señales publicadas (`useSenalesPublicadas`, cada 45 s con la pestaña
 * visible) y el escaneo de Wi-Fi del sistema (`obtenerRadioLocal`, solo en la propia Mac). No escanea nada por su cuenta
 * ni inventa lecturas: si no hay fuente, devuelve vacío y dice por qué. SSR-safe; nunca lanza.
 * RAD1217B: dentro de la app nativa suma su escaneo propio (`radio_escaneo`: Wi-Fi y BLE, cada 20 s con la pestaña
 * visible, sin bloquear la interfaz) y los vecinos de `ble_estado` (sondeo compartido), con prioridad sobre lo de hoy, y
 * dice de dónde sale cada dato (`origen`). Si la app aún no trae `radio_escaneo`, lo dice y sigue con lo que haya.
 * REV1220-4: el escaneo ACTIVO de Wi-Fi (la app barre los canales, puede meter jitter en una llamada por Wi-Fi) solo se
 * pide con el espectrograma a la vista (este gancho vive en el panel que lo pinta, y solo se lee con la pestaña visible)
 * y sin llamada activa: `radio_escaneo { activo }`. Con `activo: false` la app devuelve lo último sin escanear.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useSenalesPublicadas } from "@/lib/senales/espectro/usar-senales-publicadas";
import { esOrigenLocal, obtenerRadioLocal, radioLocalEnCache } from "@/lib/network/radio-local-cliente";
import { juntarLecturasConNativo, leerEscaneoNativo, type EscaneoNativo } from "@/lib/network/radios";
import { esAppNativa, puenteNativo } from "@/lib/nativa/puente";
import { useEstadoBluetooth } from "@/lib/malla/bluetooth-directo-estado";
import { leerLlamadas } from "@/lib/llamadas/store";
import type { RadioLocal } from "@/lib/mando/radio-local-tipos";
import type { LecturasEspectroEstado } from "./radios/tipos-ui";

const REFRESCO_MS = 45_000;
/** RAD1217B: el escaneo nativo se pide cada 20 s (la app escanea por su cuenta; esto solo lee lo último). */
const REFRESCO_NATIVO_MS = 20_000;
export const COMANDO_ESCANEO_NATIVO = "radio_escaneo";

/** REV1220-4: ¿se puede pedir un escaneo ACTIVO de Wi-Fi? Solo con el espectrograma visible y sin llamada activa. */
export function escaneoActivoPermitido(x: { visible: boolean; llamadaActiva: boolean }): boolean {
  return x.visible && !x.llamadaActiva;
}

type LlamarApp = (cmd: string, args?: Record<string, unknown>) => Promise<{ ok: true; valor: unknown } | { ok: false; motivo: string }>;

/**
 * RAD1217B: lee `radio_escaneo` de la app. Nunca lanza; si la app no trae la orden, lo dice en `motivo`.
 * REV1220-4: `activo` dice si la app puede lanzar un escaneo activo nuevo (una app anterior ignora el argumento).
 */
export async function leerEscaneoDeApp(llamar: LlamarApp, activo = true): Promise<{ escaneo: EscaneoNativo | null; motivo: string | null }> {
  try {
    const r = await llamar(COMANDO_ESCANEO_NATIVO, { activo });
    if (!r.ok) {
      return { escaneo: null, motivo: /not found|no encontr|unknown|desconocid/i.test(r.motivo) ? "esta versión de la app aún no trae el escaneo nativo de Wi-Fi (radio_escaneo, RAD1217B): llega con una compilación nueva" : r.motivo };
    }
    const e = leerEscaneoNativo(r.valor);
    return e ? { escaneo: e, motivo: null } : { escaneo: null, motivo: "la app devolvió un escaneo que no se entiende" };
  } catch {
    return { escaneo: null, motivo: "la app no respondió al escaneo" };
  }
}

export function useLecturasEspectro(): LecturasEspectroEstado {
  const publicadas = useSenalesPublicadas();
  const [radio, setRadio] = useState<RadioLocal | null>(() => radioLocalEnCache());
  const [local, setLocal] = useState(false);
  const [version, setVersion] = useState(0);
  const [ahora, setAhora] = useState(() => Date.now());
  const vivo = useRef(true);
  const estadoBle = useEstadoBluetooth();
  const [enApp, setEnApp] = useState(false);
  const [nativo, setNativo] = useState<{ escaneo: EscaneoNativo | null; motivo: string | null }>({ escaneo: null, motivo: null });

  // RAD1217B: escaneo nativo (solo dentro de la app). Asíncrono: la interfaz nunca espera al escaneo.
  useEffect(() => {
    if (!esAppNativa()) return;
    setEnApp(true);
    let activo = true;
    const p = puenteNativo();
    const leer = () => {
      const visible = typeof document === "undefined" || document.visibilityState !== "hidden";
      if (!visible) return;
      const escaneoActivo = escaneoActivoPermitido({ visible, llamadaActiva: leerLlamadas().activa !== null });
      void leerEscaneoDeApp((cmd, args) => p.llamar<unknown>(cmd, args), escaneoActivo).then((r) => { if (activo) setNativo(r); });
    };
    leer();
    const t = setInterval(leer, REFRESCO_NATIVO_MS);
    return () => { activo = false; clearInterval(t); };
  }, []);

  useEffect(() => {
    vivo.current = true;
    let t: ReturnType<typeof setInterval> | null = null;
    const leer = async () => {
      try {
        const esLocal = esOrigenLocal();
        if (vivo.current) setLocal(esLocal);
        if (esLocal) {
          const r = await obtenerRadioLocal();
          if (vivo.current) setRadio(r);
        }
      } catch {
        /* sin lectura */
      }
    };
    void leer();
    t = setInterval(() => { if (typeof document === "undefined" || document.visibilityState !== "hidden") void leer(); }, REFRESCO_MS);
    return () => { vivo.current = false; if (t) clearInterval(t); };
  }, []);

  const juntas = useMemo(
    () => juntarLecturasConNativo({
      radioLocal: radio, radioLocalDisponible: local && radio !== null, senales: publicadas.senales, senalesEstado: publicadas.estado, senalesMotivo: publicadas.motivo,
      nativo: { escaneo: nativo.escaneo, estadoBle, enApp, motivo: nativo.motivo },
    }, Date.now()),
    [radio, local, publicadas.senales, publicadas.estado, publicadas.motivo, nativo, estadoBle, enApp],
  );
  // Una fila nueva de la cascada por cada lectura nueva (no por cada reloj que late)
  useEffect(() => { setVersion((v) => v + 1); setAhora(Date.now()); }, [juntas]);
  return { lecturas: juntas.lecturas, fuentes: juntas.fuentes, version, ahora, origen: juntas.origen };
}
