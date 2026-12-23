"use client";

/**
 * useContextoRadar — lo que hace falta para poner cada aparato en su sitio, igual en todos los radares (RAD1222):
 * tu ubicación, la que comparten tus otros aparatos por el canal privado de la cuenta, los enlaces directos abiertos
 * (Bluetooth, red local) y los relevos. Se pasa tal cual a `colocarAparatos`:
 *
 *   colocarAparatos(grupos, lienzo, { enlaces: vivo.enlaces, ...useContextoRadar() })
 */

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useMallaNeuronasEstado } from "@/lib/network/malla-neuronas";
import { EVENTO_POSICION, guardarPosicionCruda, leerPosicionCruda } from "@/lib/senales/geo/almacen-posicion";
import { ESTADO_INICIAL, type EstadoCanalPosicion } from "@/lib/senales/geo/canal-posicion";
import { mismosEnlaces, type EnlaceMedido } from "@/lib/senales/geo/enlaces-medidos";
import { fuenteGeolocalizacion, motivoParaAviso, observarPermisoUbicacion, type PermisoVista } from "@/lib/senales/geo/fuente-posicion";
import { leerEnlacesMedidosReales } from "@/lib/senales/geo/fuentes-vivas";
import type { AnuncioPosicion, PosicionCruda } from "@/lib/senales/geo/modelo-geo";
import { crudaDeMedida, posicionesVivas } from "@/lib/senales/geo/posiciones-vivas";
import { COORDENADA_CADUCA_MS } from "@/lib/malla/senales/posiciones-radar";
import { useRelevos } from "./use-relevos";

const ENLACES_CADA_MS = 5_000;

export interface ContextoRadar {
  miGps: PosicionCruda | null;
  posiciones: Readonly<Record<string, AnuncioPosicion>>;
  enlacesDirectos: readonly EnlaceMedido[];
  relevos: ReadonlyMap<string, string | null>;
  /** Hora de la última lectura (para la edad de las coordenadas); se renueva cada minuto. */
  ahora: number;
}

/** Mi última posición medida en este aparato; una de hace más de un día no vale para colocar a nadie. */
export function useMiPosicion(): PosicionCruda | null {
  const [p, setP] = useState<PosicionCruda | null>(null);
  useEffect(() => {
    const leer = () => {
      const c = leerPosicionCruda();
      setP(c && Date.now() - c.t <= COORDENADA_CADUCA_MS ? c : null);
    };
    leer();
    window.addEventListener(EVENTO_POSICION, leer);
    return () => window.removeEventListener(EVENTO_POSICION, leer);
  }, []);
  return p;
}

/** El canal privado de posición de la cuenta, compartido; se abre con el primero que lo usa. */
export function useCanalPosicion(neuronaId: string | null): EstadoCanalPosicion {
  useEffect(() => (neuronaId ? posicionesVivas.usar(neuronaId) : undefined), [neuronaId]);
  return useSyncExternalStore(posicionesVivas.suscribir, posicionesVivas.estado, () => ESTADO_INICIAL);
}

/** Enlaces Bluetooth y de red local abiertos ahora con las demás neuronas. */
export function useEnlacesDirectos(): EnlaceMedido[] {
  const [enlaces, setEnlaces] = useState<EnlaceMedido[]>([]);
  useEffect(() => {
    let vivo = true;
    const leer = () => { void leerEnlacesMedidosReales().then((l) => vivo && setEnlaces((p) => (mismosEnlaces(p, l) ? p : l))); };
    leer();
    const t = setInterval(() => { if (document.visibilityState !== "hidden") leer(); }, ENLACES_CADA_MS);
    return () => { vivo = false; clearInterval(t); };
  }, []);
  return enlaces;
}

export function useContextoRadar(): ContextoRadar {
  const miNeurona = useMallaNeuronasEstado().misDispositivos.find((f) => f.esEsteDispositivo)?.neuronId ?? null;
  const { posiciones } = useCanalPosicion(miNeurona);
  const miGps = useMiPosicion();
  const enlacesDirectos = useEnlacesDirectos();
  const relevos = useRelevos();
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => posicionesVivas.vigilar(), []);
  useEffect(() => setAhora(Date.now()), [posiciones, miGps]);
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  return useMemo(() => ({ miGps, posiciones, enlacesDirectos, relevos, ahora }), [miGps, posiciones, enlacesDirectos, relevos, ahora]);
}

export interface UbicacionPropia {
  permiso: PermisoVista;
  pidiendo: boolean;
  error: string | null;
  /** Pide la ubicación de este aparato: solo como respuesta a un botón (puede salir el aviso del sistema). */
  pedir: () => void;
}

export function useUbicacionPropia(): UbicacionPropia {
  const [permiso, setPermiso] = useState<PermisoVista>("desconocido");
  const [pidiendo, setPidiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => observarPermisoUbicacion(setPermiso), []);
  const pedir = useCallback(() => {
    const geo = fuenteGeolocalizacion();
    if (!geo) { setError("este aparato no da su ubicación"); return; }
    setPidiendo(true);
    setError(null);
    geo.getCurrentPosition(
      (p) => { setPidiendo(false); guardarPosicionCruda(crudaDeMedida(p)); },
      (e) => { setPidiendo(false); setError(motivoParaAviso(e)); },
      { enableHighAccuracy: true, timeout: 20_000 },
    );
  }, []);
  return { permiso, pidiendo, error, pedir };
}
