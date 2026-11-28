"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import StoragePanel from "@/components/storage/storage-panel";
import BackendsNetworkPanel from "@/components/storage/backends-network-panel";
import { TriSourceConfig } from "@/components/services/tri-source-config";
import OfertaCapasPanel from "@/components/almacenes/oferta-capas";
import MapaCopiasPanel from "@/components/almacenes/mapa-copias";

export default function AlmacenesPage() {
  return (
    <main className="min-h-screen px-4 py-8 md:px-8">
      <div className="max-w-4xl mx-auto space-y-8">
        <div>
          <h1 className="text-2xl font-bold text-violet-50">Almacenes de datos</h1>
          <p className="text-sm text-white/50 mt-1 mb-6">
            Memoria multi-fuente con enrutado inteligente: el servidor StarSeed (limitado) para contexto y memorias
            fundamentales, tu Google Drive para ficheros grandes, almacenamiento local por dispositivo y fuentes ilimitadas
            (GitHub, WebDAV, S3…) como overflow.
          </p>
        </div>

        <Tabs defaultValue="almacenes" className="space-y-4">
          <TabsList className="grid w-full grid-cols-5 bg-white/5 border border-white/10">
            <TabsTrigger value="almacenes">Almacenes</TabsTrigger>
            <TabsTrigger value="red">Red de backends</TabsTrigger>
            <TabsTrigger value="oferta">Oferta a la malla</TabsTrigger>
            <TabsTrigger value="mapa">Mapa de copias</TabsTrigger>
            <TabsTrigger value="fuentes">Fuentes tri-fuente</TabsTrigger>
          </TabsList>

          <TabsContent value="almacenes" className="space-y-6">
            <StoragePanel />
          </TabsContent>

          <TabsContent value="red" className="space-y-6">
            <div>
              <h2 className="text-xl font-bold text-cyan-50">Servidores y almacenamiento</h2>
              <p className="text-sm text-white/50 mt-1 mb-4">
                Red descentralizada de backends: el servidor oficial StarSeed por defecto, más Supabase propio, Google
                Cloud, GitHub, Vercel Blob, S3, CasaOS/neurona, WebDAV o IPFS. Elige el primario y las réplicas por tipo de
                recurso (cuenta, perfil, página, folder, archivo, biblioteca, cerebro, publicación).
              </p>
            </div>
            <BackendsNetworkPanel />
          </TabsContent>

          <TabsContent value="oferta" className="space-y-6">
            <div>
              <h2 className="text-xl font-bold text-violet-50">Oferta de capas a la malla</h2>
              <p className="text-sm text-white/50 mt-1 mb-4">
                Comparte almacenamiento, internet o procesamiento con la red P2P. Reciprocidad: quien ofrece gana cupo.
                Lo que se reparte se cifra en tu neurona antes de salir (AES-GCM, WebCrypto). Reed-Solomon (k de n).
              </p>
            </div>
            <OfertaCapasPanel />
          </TabsContent>

          <TabsContent value="mapa" className="space-y-6">
            <div>
              <h2 className="text-xl font-bold text-cyan-50">Mapa de copias</h2>
              <p className="text-sm text-white/50 mt-1 mb-4">
                Dónde vive cada carpeta de tus cerebros, cuántas copias hay y avisos de copia única. Regla: lo fundamental
                tiene al menos dos copias en medios distintos; un medio extraíble nunca es la única copia salvo aviso claro.
              </p>
            </div>
            <MapaCopiasPanel />
          </TabsContent>

          <TabsContent value="fuentes" className="space-y-6">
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
          </TabsContent>
        </Tabs>
      </div>
    </main>
  );
}