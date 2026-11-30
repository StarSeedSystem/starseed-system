"use client";

/**
 * MapaCopias — Cerebros › Almacenes: dónde vive cada carpeta, cuántas copias
 * hay y cuáles están en línea. Avisa de copia única (contrato §3): lo
 * fundamental pide dos copias en medios distintos y un extraíble nunca es la
 * única. Solo lee el mapa; no mueve ni borra nada.
 */

import { AlertTriangle, Copy, Folder, Wifi, WifiOff } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { esDiscoSistema } from "@/lib/almacenes/formateo";
import type { Almacen } from "@/lib/almacenes/modelo";
import {
  esFundamental,
  registrarUbicacion,
  validarReglaDosCopias,
  type CopiaUbicacion,
  type EstadoCarpeta,
  type MapaUbicacionesCerebro,
} from "@/lib/almacenes/ubicaciones";

export interface FilaMapaCopias {
  cerebroId: string;
  ruta: string;
  estado: EstadoCarpeta;
  copias: CopiaUbicacion[];
  /** Mensaje de la regla de dos copias; ausente si la carpeta la cumple. */
  aviso?: string;
}

const ETIQUETAS_ESTADO: Record<EstadoCarpeta, string> = {
  en_linea: "En línea",
  fuera_de_linea: "Fuera de línea",
  sin_copias: "Sin copias",
};

export function etiquetaEstadoCarpeta(estado: EstadoCarpeta): string {
  return ETIQUETAS_ESTADO[estado];
}

/** Aplana el mapa en filas ordenadas por cerebro y ruta, con su aviso de copia única. */
export function filasMapaCopias(mapa: MapaUbicacionesCerebro): FilaMapaCopias[] {
  const avisos = new Map<string, string>();
  for (const i of validarReglaDosCopias(mapa).incumplimientos) avisos.set(i.ruta, i.mensaje);
  const filas: FilaMapaCopias[] = [];
  for (const cerebro of Object.values(mapa)) {
    for (const [ruta, carpeta] of Object.entries(cerebro.carpetas)) {
      const estado: EstadoCarpeta =
        carpeta.copias.length === 0 ? "sin_copias" : carpeta.copias.some((c) => c.enLinea) ? "en_linea" : "fuera_de_linea";
      filas.push({ cerebroId: cerebro.cerebroId, ruta, estado, copias: carpeta.copias, aviso: avisos.get(ruta) });
    }
  }
  return filas.sort((a, b) => a.cerebroId.localeCompare(b.cerebroId) || a.ruta.localeCompare(b.ruta));
}

/** Lo que pasa al soltar una carpeta sobre un medio: queda una copia más; el disco del sistema nunca recibe. */
export function ubicarCarpeta(mapa: MapaUbicacionesCerebro, cerebroId: string, ruta: string, almacen: Almacen): MapaUbicacionesCerebro {
  const limpia = ruta.trim();
  if (!limpia || esDiscoSistema(almacen)) return mapa;
  return registrarUbicacion(mapa, cerebroId, limpia, {
    almacenId: almacen.idVolumen,
    almacenTipo: almacen.tipo,
    almacenNombre: almacen.nombre,
    modalidad: almacen.modalidad,
    enLinea: almacen.medidas.enLinea,
    rutaEnAlmacen: `/.starseed/${cerebroId}/${limpia}`,
    esFundamental: esFundamental(almacen.modalidad),
  });
}

function tonoEstado(estado: EstadoCarpeta): string {
  if (estado === "en_linea") return "border-emerald-500/40 text-emerald-300";
  if (estado === "fuera_de_linea") return "border-amber-500/40 text-amber-300";
  return "border-white/20 text-white/60";
}

function Fila({ fila }: { fila: FilaMapaCopias }) {
  return (
    <li className="space-y-2 rounded-md border border-white/10 bg-black/15 p-3" data-testid="fila-mapa-copias">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2 text-sm text-violet-50">
          <Folder className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />
          <span className="truncate font-mono text-xs" title={fila.ruta}>{fila.ruta}</span>
        </span>
        <Badge variant="outline" className={cn("gap-1 text-[11px]", tonoEstado(fila.estado))}>
          {fila.estado === "en_linea" ? <Wifi className="h-3 w-3" aria-hidden="true" /> : <WifiOff className="h-3 w-3" aria-hidden="true" />}
          {etiquetaEstadoCarpeta(fila.estado)}
        </Badge>
      </div>
      <p className="flex items-center gap-1.5 text-[11px] text-white/60">
        <Copy className="h-3 w-3" aria-hidden="true" />
        {fila.copias.length} {fila.copias.length === 1 ? "copia" : "copias"}:{" "}
        {fila.copias.map((c) => `${c.almacenNombre}${c.enLinea ? "" : " (fuera de línea)"}`).join(" · ") || "ninguna"}
      </p>
      {fila.aviso ? (
        <p role="alert" className="flex items-start gap-1.5 break-words rounded border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] text-amber-200">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
          <span>{fila.aviso.replace(/^⚠️\s*/, "")}</span>
        </p>
      ) : null}
    </li>
  );
}

export function MapaCopias({ mapa }: { mapa: MapaUbicacionesCerebro }) {
  const filas = filasMapaCopias(mapa);
  const avisos = filas.filter((f) => f.aviso).length;
  return (
    <Card className="border-white/10 bg-white/[0.03] backdrop-blur-sm">
      <CardHeader>
        <CardTitle className="text-base text-violet-50">Mapa de copias</CardTitle>
        <CardDescription className="text-white/55">
          {filas.length === 0
            ? "Aún no hay carpetas con ubicación. Arrastra una carpeta a un medio para empezar."
            : `${filas.length} ${filas.length === 1 ? "carpeta" : "carpetas"} · ${avisos} ${avisos === 1 ? "aviso" : "avisos"} de copia única`}
        </CardDescription>
      </CardHeader>
      {filas.length > 0 ? (
        <CardContent>
          <ul className="space-y-2">{filas.map((f) => <Fila key={`${f.cerebroId}/${f.ruta}`} fila={f} />)}</ul>
        </CardContent>
      ) : null}
    </Card>
  );
}
