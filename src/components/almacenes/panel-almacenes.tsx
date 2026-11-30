"use client";

/**
 * PanelAlmacenes — Cerebros › Almacenes: el panel profesional de medios.
 * Cada medio es una tarjeta con su medidor (usado, libre, salud, velocidad, en
 * línea), modalidad por medio y por carpeta (arrastrar carpetas a un medio),
 * ajustes de sincronía, oferta a la malla y mapa de copias con avisos de copia
 * única. Datos simulados hasta que la neurona detecte los reales.
 * Contrato: architecture/almacenes-cerebros.md.
 */

import { useState, type DragEvent } from "react";
import { FolderInput, HardDrive, SlidersHorizontal } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { TarjetaAlmacen, type CarpetaDeTarjeta } from "./tarjeta-almacen";
import { AjustesSincronia } from "./ajustes-sincronia";
import { OfertaCapas } from "./oferta-capas";
import { MapaCopias, ubicarCarpeta } from "./mapa-copias";
import {
  ModalidadAlmacen,
  TipoAlmacen,
  crearAlmacen,
  esDiscoSistema,
  type Almacen,
} from "@/lib/almacenes";
import { crearOfertaAlmacen, type OfertaCapacidadAlmacen } from "@/lib/almacenes/oferta";
import { planPorDefecto, type PlanSincronia } from "@/lib/almacenes/sincronia";
import type { MapaUbicacionesCerebro } from "@/lib/almacenes/ubicaciones";

const GB = BigInt(1_073_741_824);
export const CEREBRO_DEMO = "cerebro-principal";
export const CARPETAS_DEMO = ["fotos", "documentos", "música"] as const;

export interface PanelAlmacenesProps {
  /** Medios detectados; sin ellos se usan datos simulados. */
  medios?: Almacen[];
  cerebroId?: string;
  cuentaId?: string;
}

/** Medios de ejemplo: la detección nativa llega con la neurona. */
export function mediosDemo(): Almacen[] {
  const medidas = {
    velocidadLecturaMbps: 400,
    velocidadEscrituraMbps: 250,
    salud: "buena" as const,
    enLinea: true,
    neuronaId: "neurona-local",
  };
  return [
    crearAlmacen({ idVolumen: "demo-usb", numeroSerie: "SN-demo-usb", tipo: TipoAlmacen.EXTRAIBLE, nombre: "USB de ejemplo", modalidad: ModalidadAlmacen.PARTE, medidas: { ...medidas, totalBytes: BigInt(128) * GB, libreBytes: BigInt(96) * GB, sistemaArchivos: "exfat" } }),
    crearAlmacen({ idVolumen: "demo-nas", numeroSerie: "SN-demo-nas", tipo: TipoAlmacen.RED, nombre: "NAS de ejemplo", modalidad: ModalidadAlmacen.RESPALDO_VIVO, medidas: { ...medidas, totalBytes: BigInt(2048) * GB, libreBytes: BigInt(1500) * GB, sistemaArchivos: "btrfs" } }),
  ];
}

/** Carpetas de un medio a partir del mapa de ubicaciones. */
export function carpetasDeMedio(
  mapa: MapaUbicacionesCerebro,
  cerebroId: string,
  almacenId: string,
): CarpetaDeTarjeta[] {
  return Object.entries(mapa[cerebroId]?.carpetas ?? {})
    .filter(([, c]) => c.copias.some((x) => x.almacenId === almacenId))
    .map(([ruta, c]) => ({
      ruta,
      almacenId,
      modalidad: (c.copias.find((x) => x.almacenId === almacenId)?.modalidad ?? ModalidadAlmacen.PARTE) as ModalidadAlmacen,
    }));
}

export function PanelAlmacenes({ medios, cerebroId = CEREBRO_DEMO, cuentaId = "mi-cuenta" }: PanelAlmacenesProps) {
  const [lista, setLista] = useState<Almacen[]>(() => (medios ?? mediosDemo()).filter((m) => !esDiscoSistema(m)));
  const [mapa, setMapa] = useState<MapaUbicacionesCerebro>({});
  const [planes, setPlanes] = useState<Record<string, PlanSincronia>>({});
  const [ofertas, setOfertas] = useState<Record<string, OfertaCapacidadAlmacen>>({});
  const [avisarCopiaUnica, setAvisarCopiaUnica] = useState(true);
  const [confirmarBorrado, setConfirmarBorrado] = useState(true);

  const soltar = (e: DragEvent, medio: Almacen) => {
    e.preventDefault();
    const ruta = e.dataTransfer.getData("text/plain");
    setMapa((m) => ubicarCarpeta(m, cerebroId, ruta, medio));
  };

  const cambiarCarpeta = (almacenId: string, ruta: string, modalidad: ModalidadAlmacen) => {
    setMapa((m) => {
      const cerebro = m[cerebroId];
      const carpeta = cerebro?.carpetas[ruta];
      if (!carpeta) return m;
      const copias = carpeta.copias.map((c) => (c.almacenId === almacenId ? { ...c, modalidad } : c));
      return { ...m, [cerebroId]: { ...cerebro, carpetas: { ...cerebro.carpetas, [ruta]: { ...carpeta, copias } } } };
    });
  };

  return (
    <section className="space-y-5" aria-label="Panel de almacenes">
      <header className="space-y-3">
        <div className="flex items-center gap-2">
          <HardDrive className="h-5 w-5 shrink-0 text-cyan-300" aria-hidden="true" />
          <h2 className="text-xl font-bold text-violet-50">Cerebros › Almacenes</h2>
        </div>
        <p className="text-sm text-white/50">
          Medios simulados hasta que la neurona detecte los reales. Arrastra una carpeta a un medio para guardarla ahí; su
          modalidad se ajusta por medio y por carpeta.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <FolderInput className="h-4 w-4 text-white/40" aria-hidden="true" />
          {CARPETAS_DEMO.map((c) => (
            <span
              key={c}
              draggable
              onDragStart={(e) => e.dataTransfer.setData("text/plain", c)}
              className="cursor-grab rounded-md border border-white/15 bg-black/20 px-3 py-1.5 text-xs text-white/80 active:cursor-grabbing"
            >
              {c}
            </span>
          ))}
        </div>
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        {lista.map((medio) => {
          const oferta = ofertas[medio.idVolumen] ?? crearOfertaAlmacen({
            cuentaId,
            bytesOfrecidos: Math.min(10 * Number(GB), Number(medio.medidas.libreBytes)),
          });
          const plan = planes[medio.idVolumen] ?? planPorDefecto(medio.idVolumen);
          return (
            <div key={medio.idVolumen} onDragOver={(e) => e.preventDefault()} onDrop={(e) => soltar(e, medio)} className="min-w-0">
              <TarjetaAlmacen
                almacen={medio}
                carpetas={carpetasDeMedio(mapa, cerebroId, medio.idVolumen)}
                oferta={oferta}
                onModalidad={(modalidad) => setLista((l) => l.map((m) => (m.idVolumen === medio.idVolumen ? { ...m, modalidad } : m)))}
                onCarpeta={(ruta, modalidad) => cambiarCarpeta(medio.idVolumen, ruta, modalidad)}
                onOferta={(o) => setOfertas((s) => ({ ...s, [medio.idVolumen]: o }))}
                sincronia={
                  <div className="space-y-4">
                    <AjustesSincronia plan={plan} onPlan={(p) => setPlanes((s) => ({ ...s, [medio.idVolumen]: p }))} />
                    {oferta.activa ? (
                      <OfertaCapas oferta={oferta} libreBytes={Number(medio.medidas.libreBytes)} onOferta={(o) => setOfertas((s) => ({ ...s, [medio.idVolumen]: o }))} />
                    ) : null}
                  </div>
                }
              />
            </div>
          );
        })}
      </div>

      <MapaCopias mapa={mapa} />

      <Card className="border-white/10 bg-white/[0.03] backdrop-blur-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base text-violet-50">
            <SlidersHorizontal className="h-4 w-4 text-cyan-300" aria-hidden="true" />
            Preferencias
          </CardTitle>
          <CardDescription className="text-white/55">Guardas del contrato; se pueden ajustar, no quitar.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <label className="flex items-center justify-between gap-3 text-sm text-white/80">
            <span>Avisar cuando algo fundamental tenga una sola copia</span>
            <Switch checked={avisarCopiaUnica} onCheckedChange={setAvisarCopiaUnica} aria-label="Avisar de copia única" className="cursor-pointer" />
          </label>
          <label className="flex items-center justify-between gap-3 text-sm text-white/80">
            <span>Pedir confirmación local antes de borrar</span>
            <Switch checked={confirmarBorrado} onCheckedChange={setConfirmarBorrado} aria-label="Confirmar borrado en local" className="cursor-pointer" />
          </label>
        </CardContent>
      </Card>
    </section>
  );
}
