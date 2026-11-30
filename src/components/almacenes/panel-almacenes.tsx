"use client";

/**
 * PanelAlmacenes — Cerebros › Almacenes: panel de medios, modalidades,
 * sincronía, carpetas, oferta y mapa de copias.
 * Contrato: architecture/almacenes-cerebros.md y petición del 25-11.
 * Datos simulados hasta que la neurona detecte los reales.
 */

import { useState, type DragEvent } from "react";
import { TarjetaAlmacen } from "@/components/almacenes/tarjeta-almacen";
import { AjustesSincronia } from "@/components/almacenes/ajustes-sincronia";
import { OfertaCapas } from "@/components/almacenes/oferta-capas";
import { MapaCopias, ubicarCarpeta } from "@/components/almacenes/mapa-copias";
import { ModalidadAlmacen, TipoAlmacen, esDiscoSistema, crearAlmacen, type Almacen } from "@/lib/almacenes";
import { crearOfertaAlmacen, type OfertaCapacidadAlmacen } from "@/lib/almacenes/oferta";
import { planPorDefecto, type PlanSincronia } from "@/lib/almacenes/sincronia";
import type { MapaUbicacionesCerebro } from "@/lib/almacenes/ubicaciones";

const GB = BigInt(1_073_741_824);
const CEREBRO = "cerebro-principal";
const CARPETAS_DEMO = ["fotos", "documentos", "musica"];

/** Medios de ejemplo: la detección nativa llega con la neurona; hasta entonces se rotulan como simulados. */
function mediosDemo(): Almacen[] {
  const medidas = { velocidadLecturaMbps: 400, velocidadEscrituraMbps: 250, salud: "buena" as const, enLinea: true, neuronaId: "neurona-local" };
  return [
    crearAlmacen({ idVolumen: "demo-usb", numeroSerie: "SN-demo-usb", tipo: TipoAlmacen.EXTRAIBLE, nombre: "USB de ejemplo", modalidad: ModalidadAlmacen.PARTE, medidas: { ...medidas, totalBytes: BigInt(128) * GB, libreBytes: BigInt(96) * GB, sistemaArchivos: "exfat" } }),
    crearAlmacen({ idVolumen: "demo-nas", numeroSerie: "SN-demo-nas", tipo: TipoAlmacen.RED, nombre: "NAS de ejemplo", modalidad: ModalidadAlmacen.RESPALDO_VIVO, medidas: { ...medidas, totalBytes: BigInt(2048) * GB, libreBytes: BigInt(1500) * GB, sistemaArchivos: "btrfs" } }),
  ];
}

export function PanelAlmacenes() {
  const [medios, setMedios] = useState<Almacen[]>(() => mediosDemo().filter((m) => !esDiscoSistema(m)));
  const [mapa, setMapa] = useState<MapaUbicacionesCerebro>({});
  const [planes, setPlanes] = useState<Record<string, PlanSincronia>>({});
  const [ofertas, setOfertas] = useState<Record<string, OfertaCapacidadAlmacen>>({});

  const soltar = (e: DragEvent, medio: Almacen) => {
    e.preventDefault();
    setMapa((m) => ubicarCarpeta(m, CEREBRO, e.dataTransfer.getData("text/plain"), medio));
  };

  return (
    <section className="space-y-4" aria-label="Medios de almacenamiento">
      <div>
        <h2 className="text-xl font-bold text-violet-50">Cerebros › Almacenes</h2>
        <p className="mt-1 text-sm text-white/50">
          Medios de ejemplo (simulados) hasta que la neurona detecte los reales. Arrastra una carpeta a un medio para guardarla ahí.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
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
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {medios.map((medio) => {
          const oferta = ofertas[medio.idVolumen] ?? crearOfertaAlmacen({ cuentaId: "mi-cuenta", bytesOfrecidos: Math.min(10 * Number(GB), Number(medio.medidas.libreBytes)) });
          const carpetas = Object.entries(mapa[CEREBRO]?.carpetas ?? {})
            .filter(([, c]) => c.copias.some((x) => x.almacenId === medio.idVolumen))
            .map(([ruta]) => ({ ruta, almacenId: medio.idVolumen, modalidad: medio.modalidad }));
          return (
            <div key={medio.idVolumen} onDragOver={(e) => e.preventDefault()} onDrop={(e) => soltar(e, medio)} className="min-w-0">
              <TarjetaAlmacen
                almacen={medio}
                carpetas={carpetas}
                oferta={oferta}
                onModalidad={(modalidad) => setMedios((l) => l.map((m) => (m.idVolumen === medio.idVolumen ? { ...m, modalidad } : m)))}
                onCarpeta={() => undefined}
                onOferta={(o) => setOfertas((s) => ({ ...s, [medio.idVolumen]: o }))}
                sincronia={
                  <div className="space-y-4">
                    <AjustesSincronia plan={planes[medio.idVolumen] ?? planPorDefecto(medio.idVolumen)} onPlan={(p) => setPlanes((s) => ({ ...s, [medio.idVolumen]: p }))} />
                    {oferta.activa ? <OfertaCapas oferta={oferta} libreBytes={Number(medio.medidas.libreBytes)} onOferta={(o) => setOfertas((s) => ({ ...s, [medio.idVolumen]: o }))} /> : null}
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