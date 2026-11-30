"use client";

/**
 * PanelAlmacenes — Cerebros › Almacenes: panel principal de medios de almacenamiento.
 * Contrato: architecture/almacenes-cerebros.md y petición de Maggasukha del 25-11.
 *
 * Cada medio como tarjeta con medidor (usado, libre, salud, velocidad, en línea),
 * modalidad por medio y por carpeta (arrastrar carpetas a un medio),
 * ajustes de sincronía, oferta a la malla, mapa de copias con avisos de copia única,
 * y preferencias. Pantallas chicas: nada cortado ni amontonado.
 */

import { useState, useCallback, type DragEvent, type ReactNode } from "react";
import { HardDrive, FolderSync, Network, Wifi, WifiOff, Shield } from "lucide-react";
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
  TipoAlmacen,
  formatearBytes,
  nombreModalidad,
  nombreTipoAlmacen,
  esDiscoSistema,
  crearAlmacen,
  type Almacen,
  type SaludAlmacen,
  type MedidasAlmacen,
} from "@/lib/almacenes";
import { crearOfertaAlmacen, etiquetaAmbito, type OfertaCapacidadAlmacen } from "@/lib/almacenes/oferta";
import { planPorDefecto, type PlanSincronia } from "@/lib/almacenes/sincronia";
import { TarjetaAlmacen, type CarpetaDeTarjeta } from "./tarjeta-almacen";
import { AjustesSincronia } from "./ajustes-sincronia";
import { OfertaCapas } from "./oferta-capas";
import { MapaCopias, ubicarCarpeta, filasMapaCopias, type FilaMapaCopias } from "./mapa-copias";
import type { MapaUbicacionesCerebro } from "@/lib/almacenes/ubicaciones";

const GB = BigInt(1_073_741_824);
const CEREBRO_PRINCIPAL = "cerebro-principal";
const CARPETAS_DEMO = ["fotos", "documentos", "musica", "videos", "descargas"];

export interface CarpetaPanel {
  ruta: string;
  almacenId: string;
  modalidad: ModalidadAlmacen;
}

export interface PanelAlmacenesProps {
  /** Medios iniciales (simulados hasta que la neurona detecte los reales) */
  mediosIniciales?: Almacen[];
  /** Carpetas disponibles para arrastrar */
  carpetasDisponibles?: string[];
  /** ID del cerebro principal */
  cerebroId?: string;
  /** Callback cuando cambia un medio */
  onMedioCambio?: (medios: Almacen[]) => void;
  /** Callback cuando cambia el mapa de ubicaciones */
  onMapaCambio?: (mapa: MapaUbicacionesCerebro) => void;
}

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

export function filtrarMediosNoSistema(medios: Almacen[]): Almacen[] {
  return medios.filter((m) => !esDiscoSistema(m));
}

export function ordenarMediosPorNombre(medios: Almacen[]): Almacen[] {
  return [...medios].sort((a, b) => a.nombre.localeCompare(b.nombre));
}

export function agruparCarpetasPorMedio(carpetas: CarpetaPanel[]): Map<string, CarpetaPanel[]> {
  const mapa = new Map<string, CarpetaPanel[]>();
  for (const carpeta of carpetas) {
    const existentes = mapa.get(carpeta.almacenId) ?? [];
    existentes.push(carpeta);
    mapa.set(carpeta.almacenId, existentes);
  }
  return mapa;
}

function mediosDemo(): Almacen[] {
  const medidas = {
    velocidadLecturaMbps: 400,
    velocidadEscrituraMbps: 250,
    salud: "buena" as const,
    enLinea: true,
    neuronaId: "neurona-local",
    sistemaArchivos: "btrfs",
    totalBytes: BigInt(500) * GB,
    libreBytes: BigInt(300) * GB,
  };
  return [
    crearAlmacen({
      idVolumen: "demo-usb",
      numeroSerie: "SN-demo-usb",
      tipo: TipoAlmacen.EXTRAIBLE,
      nombre: "USB de ejemplo",
      modalidad: ModalidadAlmacen.PARTE,
      medidas: { ...medidas, totalBytes: BigInt(128) * GB, libreBytes: BigInt(96) * GB, sistemaArchivos: "exfat" },
    }),
    crearAlmacen({
      idVolumen: "demo-nas",
      numeroSerie: "SN-demo-nas",
      tipo: TipoAlmacen.RED,
      nombre: "NAS de ejemplo",
      modalidad: ModalidadAlmacen.RESPALDO_VIVO,
      medidas: { ...medidas, totalBytes: BigInt(2048) * GB, libreBytes: BigInt(1500) * GB, sistemaArchivos: "btrfs" },
    }),
  ];
}

export function PanelAlmacenes({
  mediosIniciales,
  carpetasDisponibles = CARPETAS_DEMO,
  cerebroId = CEREBRO_PRINCIPAL,
  onMedioCambio,
  onMapaCambio,
}: PanelAlmacenesProps) {
  const [medios, setMedios] = useState<Almacen[]>(() => {
    const base = mediosIniciales ?? mediosDemo();
    return filtrarMediosNoSistema(base);
  });
  const [mapa, setMapa] = useState<MapaUbicacionesCerebro>({});
  const [planes, setPlanes] = useState<Record<string, PlanSincronia>>({});
  const [ofertas, setOfertas] = useState<Record<string, OfertaCapacidadAlmacen>>({});

  const manejarMedioCambio = useCallback(
    (nuevosMedios: Almacen[]) => {
      setMedios(nuevosMedios);
      onMedioCambio?.(nuevosMedios);
    },
    [onMedioCambio]
  );

  const manejarMapaCambio = useCallback(
    (nuevoMapa: MapaUbicacionesCerebro) => {
      setMapa(nuevoMapa);
      onMapaCambio?.(nuevoMapa);
    },
    [onMapaCambio]
  );

  const soltarCarpeta = useCallback(
    (e: DragEvent, medio: Almacen) => {
      e.preventDefault();
      const ruta = e.dataTransfer.getData("text/plain");
      if (!ruta) return;
      const nuevoMapa = ubicarCarpeta(mapa, cerebroId, ruta, medio);
      manejarMapaCambio(nuevoMapa);
    },
    [mapa, cerebroId, manejarMapaCambio]
  );

  const ordenados = ordenarMediosPorNombre(medios);

  return (
    <section className="space-y-6" aria-label="Panel de almacenes de los cerebros">
      <div>
        <h2 className="text-xl font-bold text-violet-50">Cerebros › Almacenes</h2>
        <p className="mt-1 text-sm text-white/50">
          Medios detectados por la neurona. Arrastra una carpeta a un medio para asignarla.
        </p>
        <div className="mt-3 flex flex-wrap gap-2" role="list" aria-label="Carpetas disponibles para asignar">
          {carpetasDisponibles.map((c) => (
            <span
              key={c}
              draggable
              role="listitem"
              onDragStart={(e) => e.dataTransfer.setData("text/plain", c)}
              className="cursor-grab rounded-md border border-white/15 bg-black/20 px-3 py-1.5 text-xs text-white/80 active:cursor-grabbing touch-none select-none"
            >
              {c}
            </span>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {ordenados.map((medio) => {
          const oferta = ofertas[medio.idVolumen] ?? crearOfertaAlmacen({
            cuentaId: "mi-cuenta",
            bytesOfrecidos: Math.min(10 * Number(GB), Number(medio.medidas.libreBytes)),
          });
          const carpetasDelMedio: CarpetaPanel[] = filasMapaCopias(mapa)
            .filter((f) => f.copias.some((copia) => copia.almacenId === medio.idVolumen))
            .map((f) => ({ ruta: f.ruta, almacenId: medio.idVolumen, modalidad: medio.modalidad }));

          return (
            <div
              key={medio.idVolumen}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => soltarCarpeta(e, medio)}
              className="min-w-0"
            >
              <TarjetaAlmacen
                almacen={medio}
                carpetas={carpetasDelMedio}
                oferta={oferta}
                onModalidad={(modalidad) =>
                  manejarMedioCambio(medios.map((m) => (m.idVolumen === medio.idVolumen ? { ...m, modalidad } : m)))
                }
                onCarpeta={(ruta, modalidad) => {
                  const carpetasActualizadas = carpetasDelMedio.map((c) =>
                    c.ruta === ruta ? { ...c, modalidad } : c
                  );
                  // Actualizar el mapa de ubicaciones con la nueva modalidad
                  // Esto requeriría una función en mapa-copias para actualizar modalidad
                }}
                onOferta={(o) => setOfertas((s) => ({ ...s, [medio.idVolumen]: o }))}
                sincronia={
                  <div className="space-y-4">
                    <AjustesSincronia
                      plan={planes[medio.idVolumen] ?? planPorDefecto(medio.idVolumen)}
                      onPlan={(p) => setPlanes((s) => ({ ...s, [medio.idVolumen]: p }))}
                    />
                    {oferta.activa ? (
                      <OfertaCapas
                        oferta={oferta}
                        libreBytes={Number(medio.medidas.libreBytes)}
                        onOferta={(o) => setOfertas((s) => ({ ...s, [medio.idVolumen]: o }))}
                      />
                    ) : null}
                  </div>
                }
              />
            </div>
          );
        })}
      </div>

      <MapaCopias mapa={mapa} />
    </section>
  );
}

export function Medidor({ almacen }: { almacen: Almacen }) {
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