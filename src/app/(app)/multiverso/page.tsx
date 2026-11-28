import { Suspense } from "react";
import dynamic from "next/dynamic";
import { Metadata } from "next";
import { Compass, Info, Layers, Clock, Target, Users, User, Globe, Brain } from "lucide-react";
import { cn } from "@/lib/utils";

const Multiverso5DClient = dynamic(
  () => import("@/components/multiverso/multiverso-5d").then((m) => m.Multiverso5D),
  { ssr: false, loading: () => <MultiversoCarga /> },
);

export const metadata: Metadata = {
  title: "Multiverso 5D — StarSeed OS",
  description: "Universo vivo de StarSeed: todas las fuentes interconectadas en 5 dimensiones (espacio, tiempo, capa/perspectiva)",
  openGraph: {
    title: "Multiverso 5D — StarSeed OS",
    description: "Explora el universo vivo de StarSeed con perspectiva relativa",
    type: "website",
  },
};

function MultiversoCarga() {
  return (
    <div className="h-[70vh] w-full flex flex-col items-center justify-center gap-4 bg-background/30 backdrop-blur-sm rounded-xl border" role="status" aria-label="Cargando multiverso">
      <div className="relative w-16 h-16">
        <svg className="absolute inset-0 w-full h-full text-primary" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="45" fill="none" strokeWidth="3" strokeLinecap="round">
            <animateTransform attributeName="transform" type="rotate" from="0 50 50" to="360 50 50" dur="2s" repeatCount="indefinite" />
          </circle>
        </svg>
        <Compass className="absolute inset-0 m-auto h-8 w-8 text-muted-foreground/50" aria-hidden="true" />
      </div>
      <p className="text-sm text-muted-foreground">Preparando el multiverso 5D…</p>
      <p className="text-xs text-muted-foreground/70 text-center px-6">
        Cargando geometría sagrada, capas de conciencia y perspectivas relativas
      </p>
    </div>
  );
}

function VistaAccesible({ datos }: { datos: DatosPagina }) {
  return (
    <div className="space-y-6" role="region" aria-label="Vista accesible del multiverso">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold">Multiverso 5D — Vista accesible</h1>
        <p className="text-muted-foreground">
          Lista navegable con teclado y lector de pantalla. Misma información, sin WebGL.
        </p>
      </header>

      <section aria-labelledby="perspectiva-titulo" className="space-y-3">
        <h2 id="perspectiva-titulo" className="text-lg font-medium">Perspectiva actual: {datos.perspectiva.titulo}</h2>
        <p className="text-sm text-muted-foreground">{datos.perspectiva.descripcion}</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Cambiar perspectiva">
          {PERSPECTIVAS_ACCESIBLES.map((p) => (
            <button
              key={p.id}
              type="button"
              className={cn(
                "px-3 py-1.5 text-sm rounded-lg border transition-colors",
                datos.perspectiva.id === p.id
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-background hover:bg-accent border-input",
              )}
              aria-pressed={datos.perspectiva.id === p.id}
              onClick={() => window.location.href = `/multiverso?perspectiva=${p.id}`}
            >
              {p.titulo}
            </button>
          ))}
        </div>
      </section>

      <section aria-labelledby="capas-titulo" className="space-y-3">
        <h2 id="capas-titulo" className="text-lg font-medium">Capas activas ({datos.capasActivas.length}/{datos.capasTotales})</h2>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" role="list">
          {datos.capasActivas.map((capa) => (
            <li key={capa.id} className="p-3 bg-background/50 border rounded-lg">
              <div className="flex items-center gap-2">
                <span
                  className="w-3 h-3 rounded-full flex-shrink-0"
                  style={{ backgroundColor: capa.color }}
                  aria-hidden="true"
                />
                <span className="font-medium">{capa.titulo}</span>
              </div>
              <p className="text-xs text-muted-foreground mt-1">{capa.sistemas.join(", ")}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="sistemas-titulo" className="space-y-3">
        <h2 id="sistemas-titulo" className="text-lg font-medium">Sistemas conectados ({datos.sistemas.length})</h2>
        <ul className="flex flex-wrap gap-2" role="list">
          {datos.sistemas.map((s) => (
            <li key={s} className="px-2 py-1 bg-accent rounded-full text-sm">
              {s.replace(/-/g, " ")}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="nodos-titulo" className="space-y-3">
        <h2 id="nodos-titulo" className="text-lg font-medium">Nodos destacados ({datos.nodosDestacados.length})</h2>
        {datos.nodosDestacados.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay nodos visibles con la configuración actual.</p>
        ) : (
          <ul className="space-y-2" role="list">
            {datos.nodosDestacados.map((nodo) => (
              <li key={nodo.id} className="p-3 bg-background/50 border rounded-lg">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium truncate">{nodo.titulo}</span>
                      <span className="px-1.5 py-0.5 text-[10px] bg-primary/10 text-primary rounded-full">
                        {nodo.tipo}
                      </span>
                      <span className="px-1.5 py-0.5 text-[10px] bg-accent text-accent-foreground rounded-full">
                        {nodo.alcance}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      Capas: {nodo.capas.join(", ")}
                    </p>
                    {nodo.etiquetas.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {nodo.etiquetas.slice(0, 5).map((et) => (
                          <span key={et} className="px-1.5 py-0.5 text-[10px] bg-muted rounded-full">
                            {et}
                          </span>
                        ))}
                        {nodo.etiquetas.length > 5 && (
                          <span className="px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            +{nodo.etiquetas.length - 5} más
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <a
                    href={nodo.ref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-shrink-0 px-3 py-1.5 text-sm bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors"
                  >
                    Abrir
                  </a>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="ayuda-titulo" className="border-t pt-4">
        <h2 id="ayuda-titulo" className="text-lg font-medium mb-2">Navegación y atajos</h2>
        <dl className="grid gap-2 sm:grid-cols-2 text-sm">
          <dt className="font-medium"><kbd className="px-1.5 py-0.5 bg-muted rounded">Tab</kbd></dt>
          <dd className="text-muted-foreground">Navegar entre elementos</dd>
          <dt className="font-medium"><kbd className="px-1.5 py-0.5 bg-muted rounded">Enter</kbd></dt>
          <dd className="text-muted-foreground">Activar botón o abrir enlace</dd>
          <dt className="font-medium"><kbd className="px-1.5 py-0.5 bg-muted rounded">Espacio</kbd></dt>
          <dd className="text-muted-foreground">En vista 3D: centrar en nodo seleccionado</dd>
          <dt className="font-medium"><kbd className="px-1.5 py-0.5 bg-muted rounded">Rueda</kbd></dt>
          <dd className="text-muted-foreground">En vista 3D: acercar/alejar</dd>
          <dt className="font-medium"><kbd className="px-1.5 py-0.5 bg-muted rounded">Arrastrar</kbd></dt>
          <dd className="text-muted-foreground">En vista 3D: rotar cámara</dd>
          <dt className="font-medium"><kbd className="px-1.5 py-0.5 bg-muted rounded">C</kbd></dt>
          <dd className="text-muted-foreground">Alternar panel de capas</dd>
        </dl>
      </section>
    </div>
  );
}

const PERSPECTIVAS_ACCESIBLES = [
  { id: "yo", titulo: "Yo", descripcion: "Mi universo privado" },
  { id: "grupo", titulo: "Mi grupo", descripcion: "Círculo cercano y contactos" },
  { id: "comunidad", titulo: "Mi comunidad", descripcion: "Red ampliada y pública" },
  { id: "neurona", titulo: "Una neurona", descripcion: "Vista desde una neurona concreta" },
];

interface DatosPagina {
  grafo: any;
  capas: any[];
  sistemas: string[];
  plantillas: Record<string, any>;
  ahora: number;
  perspectiva: typeof PERSPECTIVAS_ACCESIBLES[0];
  capasActivas: any[];
  capasTotales: number;
  nodosDestacados: any[];
}

function obtenerPerspectivaDesdeQuery(searchParams: Promise<{ perspectiva?: string }>): Promise<typeof PERSPECTIVAS_ACCESIBLES[0]> {
  return searchParams.then((params) => {
    const p = params.perspectiva ?? "yo";
    return PERSPECTIVAS_ACCESIBLES.find((x) => x.id === p) ?? PERSPECTIVAS_ACCESIBLES[0];
  });
}

async function generarDatosSimulados(): Promise<DatosPagina> {
  const ahora = Date.now();
  const { crearGrafo, anadirNodo, anadirArista, type Grafo4D, type Nodo } = await import("@/lib/ramas4d/modelo");
  const { construirTodas } = await import("@/lib/ramas4d/plantillas/todas");

  const grafo = crearGrafo();

  const nodosSimulados: Partial<Nodo>[] = [
    { id: "neurona:yo", tipo: "neurona", titulo: "Mi neurona central", formato: "enlace", ref: "/neurona/yo", alcance: "privado", dueno: "yo", capas: ["cerebros", "neurona"], t_creado: ahora, t_actividad: ahora, peso: 1.0, etiquetas: ["central", "propia"] },
    { id: "cerebro:principal", tipo: "cerebro", titulo: "Cerebro principal", formato: "enlace", ref: "/cerebro/principal", alcance: "privado", dueno: "yo", capas: ["cerebros", "cerebro"], t_creado: ahora, t_actividad: ahora, peso: 0.9, etiquetas: ["principal"] },
    { id: "carpeta:proyectos", tipo: "carpeta", titulo: "Proyectos", formato: "enlace", ref: "/cerebro/proyectos", alcance: "privado", dueno: "yo", capas: ["cerebros", "carpeta"], t_creado: ahora, t_actividad: ahora, peso: 0.8, etiquetas: ["trabajo"] },
    { id: "memoria:reciente", tipo: "memoria", titulo: "Idea para nuevo proyecto", formato: "texto", ref: "/memorias/reciente", alcance: "privado", dueno: "yo", capas: ["cerebros", "memoria"], t_creado: ahora - 86400000, t_actividad: ahora - 3600000, peso: 0.7, etiquetas: ["idea", "reciente"] },
    { id: "edu:ruta-ts", tipo: "leccion", titulo: "TypeScript avanzado", formato: "enlace", ref: "/educacion/ts-avanzado", alcance: "publico", dueno: "yo", capas: ["educacion", "ruta", "leccion"], t_creado: ahora, t_actividad: ahora, peso: 0.85, etiquetas: ["educacion", "typescript"] },
    { id: "crea:proyecto-web", tipo: "proyecto", titulo: "Web personal", formato: "enlace", ref: "/creacion/proyecto-web", alcance: "grupo", dueno: "yo", capas: ["creacion", "nebulosa", "proyecto"], t_creado: ahora, t_actividad: ahora, peso: 0.9, etiquetas: ["creacion", "web", "activo"] },
    { id: "agente:astraura", tipo: "agente", titulo: "Astraura", formato: "enlace", ref: "/astraura", alcance: "privado", dueno: "yo", capas: ["ia", "agente"], t_creado: ahora, t_actividad: ahora, peso: 1.0, etiquetas: ["ia", "asistente"] },
    { id: "ola:mv1125", tipo: "ola", titulo: "Ola multiverso-1125", formato: "enlace", ref: "/metagenesis/ola/mv1125", alcance: "publico", dueno: "sistema", capas: ["metagenesis", "ola"], t_creado: ahora, t_actividad: ahora, peso: 0.95, etiquetas: ["metagenesis", "en-curso"] },
  ];

  for (const n of nodosSimulados) {
    if (n.id && n.titulo && n.ref) {
      anadirNodo(grafo, n as Nodo);
    }
  }

  anadirArista(grafo, { de: "neurona:yo", a: "cerebro:principal", tipo: "contiene", t: ahora, intensidad: 1 });
  anadirArista(grafo, { de: "cerebro:principal", a: "carpeta:proyectos", tipo: "contiene", t: ahora, intensidad: 1 });
  anadirArista(grafo, { de: "carpeta:proyectos", a: "memoria:reciente", tipo: "contiene", t: ahora, intensidad: 0.8 });
  anadirArista(grafo, { de: "neurona:yo", a: "edu:ruta-ts", tipo: "usa", t: ahora, intensidad: 0.7 });
  anadirArista(grafo, { de: "neurona:yo", a: "crea:proyecto-web", tipo: "usa", t: ahora, intensidad: 0.8 });
  anadirArista(grafo, { de: "neurona:yo", a: "agente:astraura", tipo: "sincroniza", t: ahora, intensidad: 0.9 });
  anadirArista(grafo, { de: "agente:astraura", a: "ola:mv1125", tipo: "participa", t: ahora, intensidad: 0.6 });

  const plantillas = construirTodas({});

  const capas = [
    { id: "cerebros", titulo: "Cerebros", activa: true, sistemas: ["brains"], color: "hsl(280, 70%, 50%)" },
    { id: "neurona", titulo: "Neurona", activa: true, sistemas: ["brains"], color: "hsl(280, 70%, 55%)" },
    { id: "carpeta", titulo: "Carpeta", activa: true, sistemas: ["brains"], color: "hsl(280, 70%, 60%)" },
    { id: "memoria", titulo: "Memoria", activa: true, sistemas: ["brains"], color: "hsl(280, 70%, 65%)" },
    { id: "educacion", titulo: "Educación", activa: true, sistemas: ["education"], color: "hsl(200, 70%, 50%)" },
    { id: "ruta", titulo: "Ruta", activa: true, sistemas: ["education"], color: "hsl(200, 70%, 55%)" },
    { id: "leccion", titulo: "Lección", activa: true, sistemas: ["education"], color: "hsl(200, 70%, 60%)" },
    { id: "creacion", titulo: "Creación", activa: true, sistemas: ["protomolecula", "canvas"], color: "hsl(45, 90%, 55%)" },
    { id: "nebulosa", titulo: "Nebulosa", activa: true, sistemas: ["protomolecula", "canvas"], color: "hsl(45, 90%, 60%)" },
    { id: "proyecto", titulo: "Proyecto", activa: true, sistemas: ["protomolecula", "canvas"], color: "hsl(45, 90%, 65%)" },
    { id: "ia", titulo: "IA", activa: true, sistemas: ["astraura", "agentes"], color: "hsl(190, 70%, 50%)" },
    { id: "agente", titulo: "Agente", activa: true, sistemas: ["astraura", "agentes"], color: "hsl(190, 70%, 55%)" },
    { id: "metagenesis", titulo: "MetaGenesis", activa: true, sistemas: ["metagenesis"], color: "hsl(320, 70%, 50%)" },
    { id: "ola", titulo: "Ola", activa: true, sistemas: ["metagenesis"], color: "hsl(320, 70%, 55%)" },
  ];

  const sistemas = ["brains", "education", "protomolecula", "canvas", "astraura", "agentes", "metagenesis"];

  const nodosDestacados = Array.from(grafo.nodos.values())
    .sort((a, b) => b.peso - a.peso)
    .slice(0, 10);

  return {
    grafo,
    capas,
    sistemas,
    plantillas,
    ahora,
    perspectiva: PERSPECTIVAS_ACCESIBLES[0],
    capasActivas: capas.filter((c) => c.activa),
    capasTotales: capas.length,
    nodosDestacados,
  };
}

export default async function MultiversoPage({
  searchParams,
}: {
  searchParams: Promise<{ perspectiva?: string }>;
}) {
  const perspectiva = await obtenerPerspectivaDesdeQuery(searchParams);
  const datos = await generarDatosSimulados();
  const datosConPerspectiva = { ...datos, perspectiva };

  return (
    <main className="min-h-screen bg-background" role="main">
      <div className="relative h-[calc(100vh-4rem)] w-full max-w-full mx-auto">
        <Suspense fallback={<MultiversoCarga />}>
          <Multiverso5DClient
            datos={{
              grafo: datos.grafo,
              capas: datos.capas,
              sistemas: datos.sistemas,
              plantillas: datos.plantillas,
              ahora: datos.ahora,
            }}
            perspectivaInicial={perspectiva.id as any}
          />
        </Suspense>
      </div>

      <div className="border-t bg-background/50 backdrop-blur-sm">
        <VistaAccesible datos={datosConPerspectiva} />
      </div>
    </main>
  );
}