"use client";

/**
 * useLecturasEspectro — lecturas REALES del espectro para la pestaña Router (RADUI1216).
 * Reutiliza lo que ya lee la pestaña Mapa: las señales publicadas (`useSenalesPublicadas`, cada 45 s con la pestaña
 * visible) y el escaneo de Wi-Fi del sistema (`obtenerRadioLocal`, solo en la propia Mac).
 * Añade también lecturas BLE reales del sistema nativo (`senalesBluetoothDirecto`) cuando esté disponible.
 * No escanea nada por su cuenta ni inventa lecturas: si no hay fuente, devuelve vacío y dice por qué.
 * SSR-safe; nunca lanza.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useSenalesPublicadas } from "@/lib/senales/espectro/usar-senales-publicadas";
import { esOrigenLocal, obtenerRadioLocal, radioLocalEnCache } from "@/lib/network/radio-local-cliente";
import { senalesBluetoothDirecto } from "@/ai/astraura/mesh/bluetooth-directo";
import { juntarLecturas } from "@/lib/network/radios";
import type { RadioLocal } from "@/lib/mando/radio-local-tipos";
import type { LecturasEspectroEstado } from "./radios/tipos-ui";
import type { DetectedSignal } from "@/ai/astraura/mesh/signals";

const REFRESCO_MS = 45_000;

function rssiADbm(rssi: string | number | null): number | null {
  if (rssi === null || rssi === undefined) return null;
  const n = typeof rssi === "string" ? parseInt(rssi, 10) : rssi;
  return Number.isFinite(n) ? n : null;
}

function detectedSignalToLecturaEspectro(senal: DetectedSignal, ahoraMs: number): LecturaEspectro | null {
  const rssi = senal.metrics?.find((m) => m.label === "Señal")?.value;
  const rssiDbm = rssiADbm(rssi);
  if (rssiDbm === null) return null;
  // BLE usa la banda 2.4 GHz; el canal 37 es 2402 MHz
  const frecuenciaKhz = 2_402_000;
  return {
    frecuenciaKhz,
    anchoKhz: null,
    potenciaDbm: rssiDbm,
    ruidoDbm: null,
    origen: "medida",
    fuente: senal.label,
    medidoEn: ahoraMs,
    propia: false,
  };
}

export function useLecturasEspectro(): LecturasEspectroEstado {
  const publicadas = useSenalesPublicadas();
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

  const btSignals = useMemo(() => {
    if (typeof navigator === "undefined") return [];
    try {
      if (!("bluetooth" in navigator)) return [];
      return senalesBluetoothDirecto(
        { support: "picker" as const, adapter: true, scanning: false, detections: [] },
        Date.now(),
        new Map()
      );
    } catch {
      return [];
    }
  }, []);

  const juntas = useMemo(
    () => {
      const ahoraMs = Date.now();
      // Lecturas del sistema (Wi-Fi): solo en la propia Mac
      const delSistema = radio !== null
        ? juntarLecturas({
            radioLocal: radio,
            radioLocalDisponible: local && radio !== null,
            senales: publicadas.senales,
            senalesEstado: publicadas.estado,
            senalesMotivo: publicadas.motivo,
          }).lecturas
        : [];
      // Lecturas de las señales publicadas de la malla
      const deSenales = publicadas.estado === "ok"
        ? juntarLecturas({
            radioLocal: null,
            radioLocalDisponible: false,
            senales: publicadas.senales,
            senalesEstado: "ok",
            senalesMotivo: undefined,
          }).lecturas
        : [];
      // Lecturas BLE del sistema nativo
      const deBt = btSignals.length > 0
        ? btSignals
            .map((s) => detectedSignalToLecturaEspectro(s, ahoraMs))
            .filter((s): s is LecturaEspectro => s !== null)
        : [];
      return {
        lecturas: [...delSistema, ...deSenales, ...deBt],
        fuentes: [
          ...(radio !== null && local
            ? { id: "wifi-sistema", etiqueta: "Escaneo de Wi-Fi del sistema", estado: delSistema.length ? "con-lecturas" : "sin-lecturas", motivo: delSistema.length ? "redes cercanas con canal y RSSI" : "el sistema no devolvió redes con canal y RSSI", lecturas: delSistema.length }
            : { id: "wifi-sistema", etiqueta: "Escaneo de Wi-Fi del sistema", estado: "no-disponible", motivo: "solo se lee desde la propia Mac (Genesis local); en el navegador o el móvil no hay escaneo", lecturas: 0 }),
          ...(publicadas.estado === "ok"
            ? { id: "senales-publicadas", etiqueta: "Señales publicadas por la malla", estado: deSenales.length ? "con-lecturas" : "sin-lecturas", motivo: deSenales.length ? "señales con frecuencia y potencia" : (publicadas.motivo ?? "nadie ha publicado señales con frecuencia y potencia"), lecturas: deSenales.length }
            : { id: "senales-publicadas", etiqueta: "Señales publicadas por la malla", estado: "no-disponible", motivo: publicadas.motivo ?? `no se pudo leer (${publicadas.estado})`, lecturas: 0 }),
          ...(deBt.length > 0
            ? { id: "ble-sistema", etiqueta: "Bluetooth LE del sistema", estado: "con-lecturas", motivo: `${deBt.length} dispositivo(s) Bluetooth detectado(s)`, lecturas: deBt.length }
            : { id: "ble-sistema", etiqueta: "Bluetooth LE del sistema", estado: "sin-lecturas", motivo: "no hay dispositivos Bluetooth detectados", lecturas: 0 }),
        ],
      };
    },
    [radio, local, publicadas.senales, publicadas.estado, publicadas.motivo, btSignals],
  );
  // Una fila nueva de la cascada por cada lectura nueva (no por cada reloj que late)
  useEffect(() => { setVersion((v) => v + 1); setAhora(Date.now()); }, [juntas]);
  return { lecturas: juntas.lecturas, fontes: juntas.fuentes, version, ahora };
}