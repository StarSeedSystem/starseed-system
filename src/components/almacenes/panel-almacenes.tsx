"use client";
/**
 * PanelAlmacenes — Cerebros › Almacenes: medios, modalidades, sincronía,
 * carpetas, oferta y mapa de copias (architecture/almacenes-cerebros.md).
 * Datos simulados hasta que la neurona detecte los reales.
 */
import { useState, type DragEvent } from "react";
import { TarjetaAlmacen, type CarpetaDeTarjeta } from "./tarjeta-almacen";
import { AjustesSincronia } from "./ajustes-sincronia";
import { OfertaCapas } from "./oferta-capas";
import { MapaCopias, ubicarCarpeta } from "./mapa-copias";
import { ModalidadAlmacen, TipoAlmacen, crearAlmacen, esDiscoSistema, type Almacen } from "@/lib/almacenes";
import { crearOfertaAlmacen, type OfertaCapacidadAlmacen } from "@/lib/almacenes/oferta";
import { planPorDefecto, type PlanSincronia } from "@/lib/almacenes/sincronia";
import type { MapaUbicacionesCerebro } from "@/lib/almacenes/ubicaciones";

export { porcentajeUso, etiquetaSalud } from "./tarjeta-almacen";

const GB = BigInt(1_073_741_824);
const CEREBRO = "cerebro-principal";
const CARPETAS_DEMO = ["fotos", "documentos", "musica", "videos", "descargas"];

export function filtrarMediosNoSistema(medios: Almacen[]): Almacen[] {
  return medios.filter((m) => !esDiscoSistema(m));
}

export function ordenarMediosPorNombre(medios: Almacen[]): Almacen[] {
  return [...medios].sort((a, b) => a.nombre.localeCompare(b.nombre));
}

/** Carpetas del cerebro que viven en un medio, con la modalidad real de cada copia. */
export function carpetasDelMedio(mapa: MapaUbicacionesCerebro, cerebroId: string, medio: Almacen): CarpetaDeTarjeta[] {
  return Object.entries(mapa[cerebroId]?.carpetas ?? {})
    .filter(([, c]) => c.copias.some((x) => x.almacenId === medio.idVolumen))
    .map(([ruta, c]) => ({
      ruta,
      almacenId: medio.idVolumen,
      modalidad: c.copias.find((x) => x.almacenId === medio.idVolumen)?.modalidad ?? medio.modalidad,
    }));
}

export function agruparCarpetasPorMedio(carpetas: CarpetaDeTarjeta[]): Map<string, CarpetaDeTarjeta[]> {
  const grupos = new Map<string, CarpetaDeTarjeta[]>();
  for (const c of carpetas) grupos.set(c.almacenId, [...(grupos.get(c.almacenId) ?? []), c]);
  return grupos;
}

/** Cambia la modalidad de la copia de una carpeta en un medio, sin tocar las demás copias. */
export function conModalidadCarpeta(mapa: MapaUbicacionesCerebro, cerebroId: string, ruta: string, almacenId: string, modalidad: ModalidadAlmacen): MapaUbicacionesCerebro {
  const cerebro = mapa[cerebroId];
  const carpeta = cerebro?.carpetas[ruta];
  if (!cerebro || !carpeta) return mapa;
  const copias = carpeta.copias.map((c) => (c.almacenId === almacenId ? { ...c, modalidad } : c));
  return { ...mapa, [cerebroId]: { ...cerebro, carpetas: { ...cerebro.carpetas, [ruta]: { ...carpeta, copias } } } };
}

/** Medios de ejemplo: la detección nativa llega con la neurona. */
export function mediosDemo(): Almacen[] {
  const base = { velocidadLecturaMbps: 400, velocidadEscrituraMbps: 250, salud: "buena" as const, enLinea: true, neuronaId: "neurona-local" };
  return [
    crearAlmacen({ idVolumen: "demo-usb", numeroSerie: "SN-demo-usb", tipo: TipoAlmacen.EXTRAIBLE, nombre: "USB de ejemplo", modalidad: ModalidadAlmacen.PARTE, medidas: { ...base, totalBytes: BigInt(128) * GB, libreBytes: BigInt(96) * GB, sistemaArchivos: "exfat" } }),
    crearAlmacen({ idVolumen: "demo-nas", numeroSerie: "SN-demo-nas", tipo: TipoAlmacen.RED, nombre: "NAS de ejemplo", modalidad: ModalidadAlmacen.RESPALDO_VIVO, medidas: { ...base, totalBytes: BigInt(2048) * GB, libreBytes: BigInt(1500) * GB, sistemaArchivos: "btrfs" } }),
  ];
}

export function PanelAlmacenes() {
  const [medios, setMedios] = useState<Almacen[]>(() => ordenarMediosPorNombre(filtrarMediosNoSistema(mediosDemo())));
  const [mapa, setMapa] = useState<MapaUbicacionesCerebro>({});
  const [planes, setPlanes] = useState<Record<string, PlanSincronia>>({});
  const [ofertas, setOfertas] = useState<Record<string, OfertaCapacidadAlmacen>>({});

  const soltar = (e: DragEvent, medio: Almacen) => {
    e.preventDefault();
    setMapa((m) => ubicarCarpeta(m, CEREBRO, e.dataTransfer.getData("text/plain"), medio));
  };
  const ofertaDe = (medio: Almacen): OfertaCapacidadAlmacen =>
    ofertas[medio.idVolumen] ?? crearOfertaAlmacen({ cuentaId: "mi-cuenta", bytesOfrecidos: Math.min(10 * Number(GB), Number(medio.medidas.libreBytes)) });

  return (
    <section className="space-y-4" aria-label="Medios de almacenamiento">
      <div className="min-w-0">
        <h2 className="text-xl font-bold text-violet-50">Cerebros › Almacenes</h2>
        <p className="mt-1 text-sm text-white/50">
          Medios de ejemplo (simulados) hasta que la neurona detecte los reales. Arrastra una carpeta a un medio; lo fundamental avisa si solo tiene una copia.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {CARPETAS_DEMO.map((c) => (
            <span key={c} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", c)} className="cursor-grab rounded-md border border-white/15 bg-black/20 px-3 py-1.5 text-xs text-white/80 active:cursor-grabbing">
              {c}
            </span>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {medios.map((medio) => {
          const oferta = ofertaDe(medio);
          return (
            <div key={medio.idVolumen} onDragOver={(e) => e.preventDefault()} onDrop={(e) => soltar(e, medio)} className="min-w-0">
              <TarjetaAlmacen
                almacen={medio}
                carpetas={carpetasDelMedio(mapa, CEREBRO, medio)}
                oferta={oferta}
                onModalidad={(modalidad) => setMedios((l) => l.map((m) => (m.idVolumen === medio.idVolumen ? { ...m, modalidad } : m)))}
                onCarpeta={(ruta, modalidad) => setMapa((m) => conModalidadCarpeta(m, CEREBRO, ruta, medio.idVolumen, modalidad))}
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

export default PanelAlmacenes;
