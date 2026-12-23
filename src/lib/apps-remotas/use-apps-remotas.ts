"use client";
// (UNI1223A) Lo que el lanzador necesita saber de las otras neuronas: qué apps se pueden usar desde aquí,
// en cuál y cómo abrirlas. Junta la malla (quién está conectado y a qué distancia) con los catálogos.
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { APP_CATALOG } from "@/components/dashboard/apps/app-catalog";
import { getSharedMesh } from "@/lib/network/lan-sync";
import { useMallaNeuronasEstado } from "@/lib/network/malla-neuronas";
import type { ResultadoPlanificacion } from "@/lib/recursos/bolsa";
import type { OfertaNeurona } from "@/lib/recursos/oferta";
import { appsDeMisNeuronas, ofertasDeMisNeuronas, planDeVentana, type AppDeNeurona } from "@/lib/recursos/ofertas-malla";
import { alCambiarCatalogos, catalogosEnServidor, catalogosRemotos } from "./catalogo";
import { abrirAppRemota } from "./ventanas-abiertas";

export type AppsRemotas = {
  apps: AppDeNeurona[];
  ofertas: OfertaNeurona[];
  nombreDe: (destino: string) => string;
  planDe: (appId: string) => ResultadoPlanificacion;
  /** Pide la ventana de `appId` a `destino`; `false` si esa neurona ya no la ofrece. */
  abrir: (appId: string, destino: string) => boolean;
};

export function useAppsRemotas(): AppsRemotas {
  const { misDispositivos } = useMallaNeuronasEstado();
  const catalogos = useSyncExternalStore(alCambiarCatalogos, catalogosRemotos, catalogosEnServidor);
  const apps = useMemo(() => appsDeMisNeuronas(misDispositivos, catalogos, APP_CATALOG), [misDispositivos, catalogos]);
  const { ofertas, yo } = useMemo(() => {
    const mesh = apps.length > 0 ? getSharedMesh() : null;
    const quien = { cuentaId: mesh?.userId ?? "", miId: mesh?.myDeviceId ?? "" };
    return { yo: quien, ofertas: mesh ? ofertasDeMisNeuronas(misDispositivos, catalogos, apps, { ...quien, t: Date.now() }) : [] };
  }, [misDispositivos, catalogos, apps]);
  const nombreDe = useCallback((destino: string) => apps.find((a) => a.destino === destino)?.neurona ?? "otra neurona", [apps]);
  const planDe = useCallback((appId: string) => planDeVentana(appId, ofertas, yo), [ofertas, yo]);
  const abrir = useCallback((appId: string, destino: string) => {
    const app = apps.find((a) => a.id === appId && a.destino === destino);
    if (!app) return false;
    abrirAppRemota({ destino, neurona: app.neurona, app: app.nombre });
    return true;
  }, [apps]);
  return { apps, ofertas, nombreDe, planDe, abrir };
}
