"use client";

/**
 * useLecturasEspectro — lecturas REALES del espectro para la pestaña Router (RADUI1216).
 * Reutiliza lo que ya lee la pestaña Mapa: las señales publicadas (`useSenalesPublicadas`, cada 45 s con la pestaña
 * visible), el escaneo de Wi-Fi del sistema (`obtenerRadioLocal`, solo en la propia Mac) y las señales nativas del
 * aparato (Wi-Fi con canal/frecuencia y RSSI, BLE con RSSI) desde `useDetectedSignals`. No escanea nada por su cuenta
 * ni inventa lecturas: si no hay fuente, devuelve vacío y dice por qué. SSR-safe; nunca lanza.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useSenalesPublicadas } from "@/lib/senales/espectro/usar-senales-publicadas";
import { esOrigenLocal, obtenerRadioLocal, radioLocalEnCache } from "@/lib/network/radio-local-cliente";
import { useDetectedSignals } from "@/components/mesh/use-detected-signals";
import { juntarLecturas } from "@/lib/network/radios";
import type { RadioLocal } from "@/lib/mando/radio-local-tipos";
import type { LecturasEspectroEstado } from "./radios/tipos-ui";

const REFRESCO_MS = 45_000;

export function useLecturasEspectro(): LecturasEspectroEstado {
  const publicadas = useSenalesPublicadas();
  const nativas = useDetectedSignals({ accountRegistry: false });
  const [radio, setRadio] = useState<RadioLocal | null>(() => radioLocalEnCache());
  const [local, setLocal] = useState(false);
  const [version, setVersion] = useState(0);
  const [ahora, setAhora] = useState(() => Date.now());
  const vivo = useRef(true);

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
    () => {
      // Wi-Fi nativo (Genesis local) disponible solo en localhost
      const wifiNativoDisponible = local;
      const wifiNativoMotivo = wifiNativoDisponible
        ? undefined
        : "solo se lee desde la propia Mac (Genesis local); en el navegador o el móvil no hay escaneo nativo";
      // BLE nativo (app nativa) disponible solo en app nativa
      const bleEstado = nativas.ble;
      const bleNativoDisponible = bleEstado.support !== "unsupported" && bleEstado.adapter !== false;
      const bleNativoMotivo = bleNativoDisponible
        ? undefined
        : bleEstado.support === "unsupported"
        ? "Web Bluetooth no soportado en este navegador; usa la app nativa para Bluetooth LE"
        : "adaptador Bluetooth no disponible o apagado";
      return juntarLecturas({
        radioLocal: radio,
        radioLocalDisponible: local && radio !== null,
        senales: publicadas.senales,
        senalesEstado: publicadas.estado,
        senalesMotivo: publicadas.motivo,
        senalesNativas: nativas.signals,
        wifiNativoDisponible,
        wifiNativoMotivo,
        bleNativoDisponible,
        bleNativoMotivo,
      });
    },
    [radio, local, publicadas.senales, publicadas.estado, publicadas.motivo, nativas.signals, nativas.ble],
  );
  // Una fila nueva de la cascada por cada lectura nueva (no por cada reloj que late)
  useEffect(() => { setVersion((v) => v + 1); setAhora(Date.now()); }, [juntas]);
  return { lecturas: juntas.lecturas, fuentes: juntas.fuentes, version, ahora };
}
