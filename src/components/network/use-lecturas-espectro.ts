"use client";

/**
 * useLecturasEspectro — lecturas REALES del espectro para la pestaña Router (RADUI1216).
 * Reutiliza lo que ya lee la pestaña Mapa: las señales publicadas (`useSenalesPublicadas`, cada 45 s con la pestaña
 * visible) y el escaneo de Wi-Fi del sistema (`obtenerRadioLocal`, solo en la propia Mac).
 * También incluye señales BLE de la app nativa cuando estén disponibles.
 * No escanea nada por su cuenta ni inventa lecturas: si no hay fuente, devuelve vacío y dice por qué.
 * SSR-safe; nunca lanza.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useSenalesPublicadas } from "@/lib/senales/espectro/usar-senales-publicadas";
import { esOrigenLocal, obtenerRadioLocal, radioLocalEnCache } from "@/lib/network/radio-local-cliente";
import { juntarLecturas, lecturasDeSenalesBluetooth } from "@/lib/network/radios";
import { senalesBluetoothDirecto } from "@/lib/malla/bluetooth-directo";
import { useEstadoBluetooth } from "@/lib/malla/bluetooth-directo-estado";
import type { RadioLocal } from "@/lib/mando/radio-local-tipos";
import type { LecturasEspectroEstado } from "./radios/tipos-ui";

const REFRESCO_MS = 45_000;

export function useLecturasEspectro(): LecturasEspectroEstado {
  const publicadas = useSenalesPublicadas();
  const [radio, setRadio] = useState<RadioLocal | null>(() => radioLocalEnCache());
  const [local, setLocal] = useState(false);
  const [version, setVersion] = useState(0);
  const [ahora, setAhora] = useState(() => Date.now());
  const vivo = useRef(true);
  const bluetooth = useEstadoBluetooth();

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
    () => juntarLecturas({ radioLocal: radio, radioLocalDisponible: local && radio !== null, senales: publicadas.senales, senalesEstado: publicadas.estado, senalesMotivo: publicadas.motivo }),
    [radio, local, publicadas.senales, publicadas.estado, publicadas.motivo],
  );

  const bleLecturas = useMemo(
    () => lecturasDeSenalesBluetooth(senalesBluetoothDirecto(bluetooth, Date.now(), new Map())),
    [bluetooth],
  );

  const bleFuentes = useMemo(() => {
    if (!bluetooth) {
      return [{ id: "senales-ble", etiqueta: "Señales Bluetooth directo", estado: "no-disponible" as const, motivo: "solo disponible en la app nativa", lecturas: 0 }];
    }
    if (bluetooth.activo && bluetooth.radio === "encendida" && bluetooth.vecinos.length > 0) {
      return [{ id: "senales-ble", etiqueta: "Señales Bluetooth directo", estado: "con-lecturas" as const, motivo: "vecinos vistos por Bluetooth", lecturas: bluetooth.vecinos.length }];
    }
    return [{ id: "senales-ble", etiqueta: "Señales Bluetooth directo", estado: "sin-lecturas" as const, motivo: "no hay vecinos vistos por Bluetooth", lecturas: 0 }];
  }, [bluetooth]);

  useEffect(() => { setVersion((v) => v + 1); setAhora(Date.now()); }, [juntas, bleLecturas]);
  return { lecturas: [...juntas.lecturas, ...bleLecturas], fuentes: [...juntas.fuentes, ...bleFuentes], version, ahora };
}

export default useLecturasEspectro;
