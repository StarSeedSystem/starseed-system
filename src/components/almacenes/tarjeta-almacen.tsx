"use client";

/**
 * TarjetaAlmacen — un medio como tarjeta: medidor (usado, libre, salud,
 * velocidad, en línea), modalidad, carpetas y oferta a la malla.
 * Los ajustes de sincronía llegan como `sincronia` (los pinta otra parte).
 */

import type { ReactNode } from "react";
import { FolderSync, HardDrive, Network, Shield, Wifi, WifiOff } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  ModalidadAlmacen,
  formatearBytes,
  nombreModalidad,
  nombreTipoAlmacen,
  type Almacen,
  type SaludAlmacen,
} from "@/lib/almacenes";
import { crearOfertaAlmacen, etiquetaAmbito, type OfertaCapacidadAlmacen } from "@/lib/almacenes/oferta";

export interface CarpetaDeTarjeta {
  ruta: string;
  almacenId: string;
  modalidad: ModalidadAlmacen;
}

export interface TarjetaAlmacenProps {
  almacen: Almacen;
  carpetas: CarpetaDeTarjeta[];
  oferta: OfertaCapacidadAlmacen;
  sincronia?: ReactNode;
  onModalidad: (modalidad: ModalidadAlmacen) => void;
  onCarpeta: (ruta: string, modalidad: ModalidadAlmacen) => void;
  onOferta: (oferta: OfertaCapacidadAlmacen) => void;
}

const MODALIDADES = Object.values(ModalidadAlmacen) as ModalidadAlmacen[];

/** Porcentaje ocupado, acotado a 0–100. */
export function porcentajeUso(total: bigint, libre: bigint): number {
  const t = Number(total);
  if (t <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round(((t - Number(libre)) / t) * 100)));
}

const ETIQUETAS_SALUD: Record<SaludAlmacen, string> = {
  excelente: "Excelente",
  buena: "Buena",
  regular: "Regular",
  critica: "Crítica",
  desconocida: "Sin datos",
};

export function etiquetaSalud(salud: SaludAlmacen): string {
  return ETIQUETAS_SALUD[salud];
}

function tonoSalud(salud: SaludAlmacen): string {
  if (salud === "excelente" || salud === "buena") return "text-emerald-300 border-emerald-500/40";
  if (salud === "regular") return "text-amber-300 border-amber-500/40";
  if (salud === "critica") return "text-red-300 border-red-500/40";
  return "text-white/60 border-white/20";
}

function SelectModalidad({ valor, etiqueta, onChange, id, className }: {
  valor: ModalidadAlmacen;
  etiqueta: string;
  onChange: (m: ModalidadAlmacen) => void;
  id?: string;
  className?: string;
}) {
  return (
    <Select value={valor} onValueChange={(v) => onChange(v as ModalidadAlmacen)}>
      <SelectTrigger id={id} aria-label={etiqueta} className={cn("cursor-pointer border-white/15 bg-black/20 text-white", className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {MODALIDADES.map((m) => (
          <SelectItem key={m} value={m} className="cursor-pointer">{nombreModalidad(m)}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Medidor({ almacen }: { almacen: Almacen }) {
  const { totalBytes, libreBytes, velocidadLecturaMbps, velocidadEscrituraMbps } = almacen.medidas;
  const uso = porcentajeUso(totalBytes, libreBytes);
  return (
    <div className="space-y-2" aria-label={`Medidor de ${almacen.nombre}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs text-white/70">
        <span>Usado {formatearBytes(totalBytes - libreBytes)}</span>
        <span>Libre {formatearBytes(libreBytes)}</span>
      </div>
      <Progress value={uso} className="h-2 bg-white/10" />
      <p className="text-[11px] text-white/60">
        {uso}% ocupado · {velocidadLecturaMbps} MB/s lectura · {velocidadEscrituraMbps} MB/s escritura
      </p>
    </div>
  );
}

function Carpetas({ carpetas, onCarpeta }: Pick<TarjetaAlmacenProps, "carpetas" | "onCarpeta">) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-sm font-medium text-violet-50">
        <FolderSync className="h-4 w-4 text-cyan-300" aria-hidden="true" />
        Carpetas en este medio
      </div>
      {carpetas.length === 0 ? (
        <p className="text-xs text-white/50">Sin carpetas. Arrastra una carpeta a este medio para asignarla.</p>
      ) : (
        carpetas.map((c) => (
          <div key={c.ruta} className="flex flex-col gap-2 rounded-md border border-white/10 bg-black/15 p-2 sm:flex-row sm:items-center">
            <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-white/70" title={c.ruta}>{c.ruta}</span>
            <SelectModalidad
              valor={c.modalidad}
              etiqueta={`Modalidad de ${c.ruta}`}
              onChange={(m) => onCarpeta(c.ruta, m)}
              className="h-8 w-full text-xs sm:w-[210px]"
            />
          </div>
        ))
      )}
    </div>
  );
}

function OfertaMalla({ oferta, onOferta }: Pick<TarjetaAlmacenProps, "oferta" | "onOferta">) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-medium text-violet-50">
          <Network className="h-4 w-4 text-cyan-300" aria-hidden="true" />
          Oferta a la malla
        </div>
        <Switch
          checked={oferta.activa}
          onCheckedChange={(activa) => onOferta(crearOfertaAlmacen({ ...oferta, activa }))}
          aria-label="Activar oferta de capacidad"
          className="cursor-pointer"
        />
      </div>
      <p className="text-[11px] text-white/50">
        Nace apagada. Ámbito: {etiquetaAmbito(oferta.ambito)}. Los fragmentos van cifrados y opacos.
      </p>
    </div>
  );
}

export function TarjetaAlmacen({ almacen, carpetas, oferta, sincronia, onModalidad, onCarpeta, onOferta }: TarjetaAlmacenProps) {
  const { enLinea, salud, sistemaArchivos, neuronaId } = almacen.medidas;
  return (
    <Card className="border-white/10 bg-white/[0.03] backdrop-blur-sm">
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <CardTitle className="flex items-center gap-2 text-base text-violet-50">
              <HardDrive className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />
              <span className="truncate">{almacen.nombre}</span>
            </CardTitle>
            <CardDescription className="break-words text-white/55">
              {nombreTipoAlmacen(almacen.tipo)} · {sistemaArchivos.toUpperCase()} · {neuronaId}
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline" className={cn("gap-1 text-[11px]", enLinea ? "border-emerald-500/40 text-emerald-300" : "border-white/20 text-white/60")}>
              {enLinea ? <Wifi className="h-3 w-3" aria-hidden="true" /> : <WifiOff className="h-3 w-3" aria-hidden="true" />}
              {enLinea ? "En línea" : "Fuera de línea"}
            </Badge>
            <Badge variant="outline" className={cn("gap-1 text-[11px]", tonoSalud(salud))}>
              <Shield className="h-3 w-3" aria-hidden="true" />
              Salud {etiquetaSalud(salud)}
            </Badge>
          </div>
        </div>
        <Medidor almacen={almacen} />
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor={`modalidad-${almacen.idVolumen}`} className="text-xs text-white/70">Modalidad del medio</Label>
          <SelectModalidad id={`modalidad-${almacen.idVolumen}`} valor={almacen.modalidad} etiqueta="Modalidad del medio" onChange={onModalidad} />
        </div>
        <Separator className="bg-white/10" />
        <Carpetas carpetas={carpetas} onCarpeta={onCarpeta} />
        {sincronia ? <Separator className="bg-white/10" /> : null}
        {sincronia}
        <Separator className="bg-white/10" />
        <OfertaMalla oferta={oferta} onOferta={onOferta} />
      </CardContent>
    </Card>
  );
}
