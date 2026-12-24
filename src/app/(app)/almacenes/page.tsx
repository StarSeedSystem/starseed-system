"use client";
import { EnlaceServidoresStarseed } from "@/components/servidores-starseed/enlace-servidores-starseed";
import StoragePanel from "@/components/storage/storage-panel";
import BackendsNetworkPanel from "@/components/storage/backends-network-panel";
import { TriSourceConfig } from "@/components/services/tri-source-config";
import { AlmacenesCuenta } from "@/components/almacenes/almacenes-cuenta";
import { PanelAlmacenes } from "@/components/almacenes/panel-almacenes";

export default function AlmacenesPage() {
  return (
    <main className="min-h-screen px-4 py-8 md:px-8">
      <div className="max-w-4xl mx-auto space-y-8">
        <AlmacenesCuenta />
        <details className="rounded-md border border-white/10 p-4">
          <summary className="cursor-pointer text-sm text-white/70">Probar el reparto de carpetas con medios de ejemplo</summary>
          <div className="mt-4">
            <PanelAlmacenes />
          </div>
        </details>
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
