"use client";
import { EnlaceServidoresStarseed } from "@/components/servidores-starseed/enlace-servidores-starseed";
import { useState, type DragEvent } from "react";
import StoragePanel from "@/components/storage/storage-panel";
import BackendsNetworkPanel from "@/components/storage/backends-network-panel";
import { TriSourceConfig } from "@/components/services/tri-source-config";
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

function PanelMedios() {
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
            <span key={c} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", c)} className="cursor-grab rounded-md border border-white/15 bg-black/20 px-3 py-1.5 text-xs text-white/80 active:cursor-grabbing">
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

export default function AlmacenesPage() {
  return (
    <main className="min-h-screen px-4 py-8 md:px-8">
      <div className="max-w-4xl mx-auto space-y-8">
        <PanelMedios />
        <div>
          <h1 className="text-2xl font-bold text-violet-50">Almacenes de datos</h1>
          <p className="text-sm text-white/50 mt-1 mb-6">
            Memoria multi-fuente con enrutado inteligente: el servidor StarSeed (limitado) para contexto y memorias
            fundamentales, tu Google Drive para ficheros grandes, almacenamiento local por dispositivo y fuentes ilimitadas
            (GitHub, WebDAV, S3…) como overflow.
          </p>
          <StoragePanel />
        </div>
        <EnlaceServidoresStarseed titulo="Almacén en la nube de StarSeed" />

        {/* Red descentralizada de servidores y almacenamiento (Adenda 66 §13):
            registra backends y elige primario + réplicas por tipo de recurso. */}
        <div>
          <h2 className="text-xl font-bold text-cyan-50">Servidores y almacenamiento</h2>
          <p className="text-sm text-white/50 mt-1 mb-4">
            Red descentralizada de backends: el servidor oficial StarSeed por defecto, más Supabase propio, Google
            Cloud, GitHub, Vercel Blob, S3, CasaOS/neurona, WebDAV o IPFS. Elige el primario y las réplicas por tipo de
            recurso (cuenta, perfil, página, folder, archivo, biblioteca, cerebro, publicación).
          </p>
          <BackendsNetworkPanel />
        </div>

        {/* Modelo tri-fuente para el dominio de almacenamiento */}
        <TriSourceConfig
          domain="storage"
          title="Fuentes de almacenamiento (propio · StarSeed · externo)"
          description="Elige y modula las fuentes de almacenamiento de alto nivel: tu servidor, StarSeed o un proveedor externo, a la vez si quieres."
          endpointPlaceholder="https://mi-almacen.ejemplo"
          paramHints={[
            { key: "bucket", label: "Bucket / folder", placeholder: "starseed-data" },
            { key: "region", label: "Región", placeholder: "us-east-1" },
          ]}
        />
      </div>
    </main>
  );
}
