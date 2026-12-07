"use client";

import { useEffect, useState, useCallback } from "react";
import { GlassCard } from "@/components/ui/glass-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Folder,
  FileText,
  ExternalLink,
  Download,
  Loader2,
  AlertTriangle,
  WifiOff,
  HardDrive,
  CheckCircle,
  ChevronRight,
  ChevronDown,
  Sparkles,
  Database,
  Cloud,
  Layers,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  obtenerCapasCuenta,
  asegurarCapaSemilla,
  leerManifiestoDesdeNeurona,
  leerManifiestoDesdeDrive,
  fusionarManifiestos,
  normalizarManifiesto,
  construirArbolArchivos,
  obtenerEstadoCapa,
  suscribirCapasCuenta,
  type CapaCuenta,
  type CategoriaManifiesto,
  type ProyectoManifiesto,
  type EtapaManifiesto,
  type ArchivoManifiesto,
  type TipoCapa,
  CAPA_SEMILLA_PRODUCCION,
} from "@/lib/library/capas-cuenta";
import { tokenVigente } from "@/lib/storage/carpetas-remotas";

const ETAPAS_ORDEN: EtapaProduccion[] = [
  "00-ficha",
  "01-guion",
  "02-storyboard",
  "03-plan-escenas",
  "04-bocetos-3d",
  "05-referencias",
  "06-assets",
  "07-higgsfield",
  "08-montaje",
  "09-publicacion",
];

const ETAPA_ETIQUETAS: Record<EtapaProduccion, string> = {
  "00-ficha": "Ficha y plan",
  "01-guion": "Guion",
  "02-storyboard": "Storyboard",
  "03-plan-escenas": "Plan de escenas",
  "04-bocetos-3d": "Bocetos 3D",
  "05-referencias": "Referencias",
  "06-assets": "Assets",
  "07-higgsfield": "Higgsfield",
  "08-montaje": "Montaje y finales",
  "09-publicacion": "Publicación y difusión",
};

const CATEGORIA_ICONOS: Record<string, React.ReactNode> = {
  peliculas: <span className="text-xl">🎬</span>,
  explicativos: <span className="text-xl">📖</span>,
  redes: <span className="text-xl">🔗</span>,
  identidad: <span className="text-xl">👤</span>,
  alcance: <span className="text-xl">🌍</span>,
  "banco-ideas": <span className="text-xl">💡</span>,
};

const CATEGORIA_NOMBRES: Record<string, string> = {
  peliculas: "Películas y ensayos",
  explicativos: "Explicativos del OS",
  redes: "Redes y piezas cortas",
  identidad: "Identidad y personajes",
  alcance: "Alcance y comunidad",
  "banco-ideas": "Banco de ideas",
};

type EtapaProduccion =
  | "00-ficha"
  | "01-guion"
  | "02-storyboard"
  | "03-plan-escenas"
  | "04-bocetos-3d"
  | "05-referencias"
  | "06-assets"
  | "07-higgsfield"
  | "08-montaje"
  | "09-publicacion";

interface CapaConDatos {
  capa: CapaCuenta;
  arbol: CategoriaManifiesto[] | null;
  error: string | null;
  cargando: boolean;
  origenDatos: "neurona" | "drive" | "cache" | null;
}

const BADGE_CONFIG: Record<TipoCapa, { label: string; color: string; icon: React.ReactNode }> = {
  maggabox: { label: "Maggabox", color: "bg-violet-500/20 text-violet-300 border-violet-500/30", icon: <Database className="w-3 h-3" /> },
  drive: { label: "Drive", color: "bg-blue-500/20 text-blue-300 border-blue-500/30", icon: <Cloud className="w-3 h-3" /> },
  ambas: { label: "En ambas", color: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30", icon: <Layers className="w-3 h-3" /> },
  difiere: { label: "Difiere", color: "bg-amber-500/20 text-amber-300 border-amber-500/30", icon: <AlertTriangle className="w-3 h-3" /> },
  "fuera-de-linea": { label: "Fuera de línea", color: "bg-red-500/20 text-red-300 border-red-500/30", icon: <WifiOff className="w-3 h-3" /> },
};

function BadgeOrigen({ origen }: { origen: TipoCapa }) {
  const cfg = BADGE_CONFIG[origen];
  return (
    <span className={cn("inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border", cfg.color)}>
      {cfg.icon}
      {cfg.label}
    </span>
  );
}

function NodoArchivo({
  archivo,
  nivel = 0,
}: {
  archivo: ArchivoManifiesto;
  nivel?: number;
}) {
  const esCarpeta = archivo.hijos && archivo.hijos.length > 0;
  const indent = nivel * 16;

  return (
    <div className={cn("flex items-center gap-2 py-1 px-2 rounded transition-colors cursor-pointer", esCarpeta ? "hover:bg-white/5" : "hover:bg-white/3")} style={{ paddingLeft: `${12 + indent}px` }}>
      {esCarpeta ? (
        <Folder className="w-4 h-4 text-amber-200/80 shrink-0" />
      ) : (
        <FileText className="w-4 h-4 text-cyan-200/80 shrink-0" />
      )}
      <span className="flex-1 truncate text-sm text-gray-200">{archivo.nombre}</span>
      <BadgeOrigen origen={archivo.origen} />
      {!esCarpeta && archivo.enlaceDrive && (
        <a
          href={archivo.enlaceDrive}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary hover:underline cursor-pointer text-xs flex items-center gap-1"
          title="Abrir en Drive"
        >
          <ExternalLink className="w-3 h-3" />
        </a>
      )}
      {!esCarpeta && (
        <button className="text-muted-foreground hover:text-white cursor-pointer text-xs" title="Descargar desde Maggabox">
          <Download className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}

function NodoEtapa({
  etapa,
  nivel = 0,
}: {
  etapa: EtapaManifiesto;
  nivel?: number;
}) {
  const [abierto, setAbierto] = useState(true);
  const etiqueta = ETAPA_ETIQUETAS[etapa.id] || etapa.id;

  return (
    <div style={{ paddingLeft: `${12 + nivel * 16}px` }}>
      <button
        onClick={() => setAbierto(!abierto)}
        className="flex items-center gap-2 w-full py-2 px-2 rounded hover:bg-white/5 transition-colors cursor-pointer text-left"
      >
        <ChevronRight className={cn("w-4 h-4 text-muted-foreground shrink-0 transition-transform", abierto && "rotate-90")} />
        <span className="text-sm font-medium text-gray-200">{etiqueta}</span>
        <span className="text-[10px] text-muted-foreground">({etapa.archivos?.length || 0} archivos)</span>
      </button>
      {abierto && (
        <div className="space-y-0.5 mt-1">
          {etapa.archivos?.map((archivo) => (
            <NodoArchivo key={archivo.id} archivo={archivo} nivel={nivel + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

function NodoProyecto({
  proyecto,
  nivel = 0,
}: {
  proyecto: ProyectoManifiesto;
  nivel?: number;
}) {
  const [abierto, setAbierto] = useState(true);

  return (
    <div style={{ paddingLeft: `${12 + nivel * 16}px` }}>
      <button
        onClick={() => setAbierto(!abierto)}
        className="flex items-center gap-2 w-full py-2 px-2 rounded hover:bg-white/5 transition-colors cursor-pointer text-left"
      >
        <ChevronRight className={cn("w-4 h-4 text-muted-foreground shrink-0 transition-transform", abierto && "rotate-90")} />
        <span className="text-sm font-semibold text-white truncate">{proyecto.nombre}</span>
        <Badge variant="outline" className="text-[10px] border-white/10 text-muted-foreground">
          {proyecto.estado}
        </Badge>
        <span className="text-[10px] text-muted-foreground">Fase {proyecto.fase}</span>
      </button>
      {abierto && (
        <div className="space-y-0.5 mt-1">
          {proyecto.etapas?.map((etapa) => (
            <NodoEtapa key={etapa.id} etapa={etapa} nivel={nivel + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

function NodoCategoria({
  categoria,
  nivel = 0,
}: {
  categoria: CategoriaManifiesto;
  nivel?: number;
}) {
  const [abierto, setAbierto] = useState(true);
  const icono = CATEGORIA_ICONOS[categoria.id] || <Layers className="w-5 h-5 text-primary" />;
  const nombre = CATEGORIA_NOMBRES[categoria.id] || categoria.nombre;

  return (
    <div style={{ paddingLeft: `${12 + nivel * 16}px` }}>
      <button
        onClick={() => setAbierto(!abierto)}
        className="flex items-center gap-2 w-full py-2 px-2 rounded hover:bg-white/5 transition-colors cursor-pointer text-left"
      >
        <ChevronRight className={cn("w-4 h-4 text-muted-foreground shrink-0 transition-transform", abierto && "rotate-90")} />
        <span className="flex items-center gap-2">{icono}</span>
        <span className="text-base font-bold text-white">{nombre}</span>
        <span className="text-[10px] text-muted-foreground">({categoria.proyectos?.length || 0} proyectos)</span>
      </button>
      {abierto && (
        <div className="space-y-1 mt-2">
          {categoria.proyectos?.map((proyecto) => (
            <NodoProyecto key={proyecto.id} proyecto={proyecto} nivel={nivel + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

function ArbolCapa({ arbol }: { arbol: CategoriaManifiesto[] | null }) {
  if (!arbol || arbol.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center text-muted-foreground border border-dashed border-white/10 rounded-2xl bg-white/5">
        <Folder className="w-10 h-10 mb-3 opacity-30" />
        <p className="text-sm">La capa no tiene contenido visible.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {arbol.map((categoria) => (
        <NodoCategoria key={categoria.id} categoria={categoria} />
      ))}
    </div>
  );
}

function CapaCard({ capa, arbol, error, cargando, origenDatos, onRecargar }: {
  capa: CapaCuenta;
  arbol: CategoriaManifiesto[] | null;
  error: string | null;
  cargando: boolean;
  origenDatos: "neurona" | "drive" | "cache" | null;
  onRecargar: () => void;
}) {
  const estado = obtenerEstadoCapa(capa, arbol, error);
  const esSemilla = capa.nombre === "Producción StarSeed";

  return (
    <GlassCard intensity="medium" className="overflow-hidden">
      <div className="p-4 border-b border-white/10 flex items-start justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className={cn("p-2.5 rounded-xl shrink-0", esSemilla ? "bg-violet-500/20 border border-violet-500/30" : "bg-white/5")}>
            {esSemilla ? <Sparkles className="w-5 h-5 text-violet-300" /> : <Layers className="w-5 h-5 text-primary" />}
          </div>
          <div className="min-w-0">
            <h3 className="text-lg font-semibold text-white truncate">{capa.nombre}</h3>
            <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground flex-wrap">
              <span className="flex items-center gap-1">
                <Database className="w-3 h-3" /> {capa.nodo}
              </span>
              <span className="flex items-center gap-1">
                <Folder className="w-3 h-3" /> {capa.rutaRelativa}
              </span>
              {capa.driveRootId && (
                <span className="flex items-center gap-1">
                  <Cloud className="w-3 h-3" /> Drive: {capa.driveRootId.slice(0, 12)}…
                </span>
              )}
              {capa.canal && (
                <span className="flex items-center gap-1">
                  <Layers className="w-3 h-3" /> {capa.canal}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {origenDatos && (
            <Badge variant="outline" className="text-[10px] border-white/10 text-muted-foreground flex items-center gap-1">
              {origenDatos === "neurona" && <Database className="w-3 h-3" />}
              {origenDatos === "drive" && <Cloud className="w-3 h-3" />}
              {origenDatos === "cache" && <Sparkles className="w-3 h-3" />}
              {origenDatos}
            </Badge>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={onRecargar}
            disabled={cargando}
            className="cursor-pointer"
            title="Recargar capa"
          >
            {cargando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Loader2 className="w-4 h-4" />}
          </Button>
        </div>
      </div>

      <div className="p-4">
        {cargando ? (
          <div className="flex flex-col items-center justify-center p-12 text-center text-muted-foreground">
            <Loader2 className="w-8 h-8 animate-spin text-primary/70 mb-3" />
            <p className="text-sm">Cargando árbol de la capa…</p>
          </div>
        ) : !estado.tieneDatos ? (
          <div className="flex flex-col items-center justify-center p-12 text-center text-muted-foreground border border-dashed border-white/10 rounded-2xl bg-white/5">
            {estado.icono === "wifi-off" && <WifiOff className="w-10 h-10 mb-3 opacity-50 text-amber-400" />}
            {estado.icono === "hard-drive" && <HardDrive className="w-10 h-10 mb-3 opacity-50 text-blue-400" />}
            {estado.icono === "alert-triangle" && <AlertTriangle className="w-10 h-10 mb-3 opacity-50 text-red-400" />}
            {estado.icono === "folder-open" && <Folder className="w-10 h-10 mb-3 opacity-30" />}
            {estado.icono === "check-circle" && <CheckCircle className="w-10 h-10 mb-3 opacity-50 text-emerald-400" />}
            <p className="text-sm font-medium text-white">{estado.mensaje || "Sin datos"}</p>
            {error && (
              <p className="text-[11px] text-muted-foreground mt-1 max-w-md text-center">
                Detalle: {error}
              </p>
            )}
          </div>
        ) : (
          <ArbolCapa arbol={arbol} />
        )}
      </div>
    </GlassCard>
  );
}

export function CapasCuentaPanel() {
  const [capas, setCapas] = useState<CapaCuenta[]>([]);
  const [datosCapas, setDatosCapas] = useState<Map<string, CapaConDatos>>(new Map());
  const [cargandoInicial, setCargandoInicial] = useState(true);

  const cargarCapas = useCallback(async () => {
    const capasUsuario = await asegurarCapaSemilla();
    setCapas(capasUsuario);
    setCargandoInicial(false);

    for (const capa of capasUsuario) {
      setDatosCapas((prev) => {
        const nueva = new Map(prev);
        nueva.set(capa.id, {
          capa,
          arbol: null,
          error: null,
          cargando: true,
          origenDatos: null,
        });
        return nueva;
      });
      void cargarManifiestoCapa(capa);
    }
  }, []);

  const cargarManifiestoCapa = async (capa: CapaCuenta) => {
    let manifiestoNeurona: ReturnType<typeof normalizarManifiesto> = null;
    let manifiestoDrive: ReturnType<typeof normalizarManifiesto> = null;
    let origenDatos: "neurona" | "drive" | "cache" | null = null;
    let error: string | null = null;

    const urlNeurona = process.env.NEXT_PUBLIC_NEURONA_URL || "http://localhost:8765";
    const neuronaUrl = `${urlNeurona}/${capa.rutaRelativa}`;

    try {
      manifiestoNeurona = await leerManifiestoDesdeNeurona(neuronaUrl);
      if (manifiestoNeurona) origenDatos = "neurona";
    } catch (e) {
      error = `Neurona: ${(e as Error).message}`;
    }

    if (capa.driveRootId) {
      try {
        const token = await tokenVigente("google-drive");
        if (token) {
          manifiestoDrive = await leerManifiestoDesdeDrive(capa.driveRootId, token);
          if (manifiestoDrive && !origenDatos) origenDatos = "drive";
        } else {
          error = (error ? error + "; " : "") + "Sesión de Drive caducada";
        }
      } catch (e) {
        error = (error ? error + "; " : "") + `Drive: ${(e as Error).message}`;
      }
    }

    const fusionado = fusionarManifiestos(manifiestoNeurona, manifiestoDrive);
    const arbol = fusionado ? construirArbolArchivos(fusionado) : null;

    if (!manifiestoNeurona && !manifiestoDrive) {
      error = error || "No se pudo leer el manifiesto ni de la neurona ni de Drive";
      origenDatos = null;
    } else if (!origenDatos) {
      origenDatos = "cache";
    }

    setDatosCapas((prev) => {
      const nueva = new Map(prev);
      nueva.set(capa.id, {
        capa,
        arbol,
        error,
        cargando: false,
        origenDatos,
      });
      return nueva;
    });
  };

  const recargarCapa = (capa: CapaCuenta) => {
    setDatosCapas((prev) => {
      const nueva = new Map(prev);
      const existente = nueva.get(capa.id);
      if (existente) {
        nueva.set(capa.id, { ...existente, cargando: true });
      }
      return nueva;
    });
    void cargarManifiestoCapa(capa);
  };

  useEffect(() => {
    cargarCapas();

    const unsub = suscribirCapasCuenta((nuevasCapas) => {
      setCapas(nuevasCapas);
      for (const capa of nuevasCapas) {
        setDatosCapas((prev) => {
          if (!prev.has(capa.id)) {
            const nueva = new Map(prev);
            nueva.set(capa.id, {
              capa,
              arbol: null,
              error: null,
              cargando: true,
              origenDatos: null,
            });
            return nueva;
          }
          return prev;
        });
        void cargarManifiestoCapa(capa);
      }
    });

    return () => unsub();
  }, [cargarCapas, cargarManifiestoCapa]);

  if (cargandoInicial) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center text-muted-foreground">
        <Loader2 className="w-8 h-8 animate-spin text-primary/70 mb-3" />
        <p className="text-sm">Cargando capas de tu cuenta…</p>
      </div>
    );
  }

  if (capas.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center text-muted-foreground border border-dashed border-white/10 rounded-2xl bg-white/5">
        <Layers className="w-10 h-10 mb-3 opacity-30" />
        <p className="text-sm">No hay capas configuradas en tu cuenta.</p>
        <p className="text-xs mt-1">La capa «Producción StarSeed» se creará automáticamente.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">Capas de mi cuenta</h2>
          <p className="text-sm text-muted-foreground">Árbol vivo sincronizado desde Maggabox y Drive</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={cargarCapas}
          className="cursor-pointer gap-2 border-white/10 hover:bg-white/5"
        >
          <Loader2 className="w-4 h-4" /> Recargar todo
        </Button>
      </div>

      <div className="space-y-4">
        {capas.map((capa) => {
          const datos = datosCapas.get(capa.id) ?? {
            capa,
            arbol: null,
            error: null,
            cargando: true,
            origenDatos: null,
          };
          return (
            <CapaCard
              key={capa.id}
              capa={datos.capa}
              arbol={datos.arbol}
              error={datos.error}
              cargando={datos.cargando}
              origenDatos={datos.origenDatos}
              onRecargar={() => recargarCapa(capa)}
            />
          );
        })}
      </div>

      <div className="pt-4 border-t border-white/10">
        <h3 className="text-sm font-semibold text-muted-foreground mb-3 flex items-center gap-2">
          <Badge variant="outline" className="text-[10px] border-white/10 text-muted-foreground">
            <Database className="w-3 h-3" /> Maggabox
          </Badge>
          <Badge variant="outline" className="text-[10px] border-white/10 text-muted-foreground">
            <Cloud className="w-3 h-3" /> Drive
          </Badge>
          <Badge variant="outline" className="text-[10px] border-white/10 text-muted-foreground">
            <Layers className="w-3 h-3" /> En ambas
          </Badge>
          <Badge variant="outline" className="text-[10px] border-white/10 text-muted-foreground">
            <AlertTriangle className="w-3 h-3" /> Difiere
          </Badge>
          <Badge variant="outline" className="text-[10px] border-white/10 text-muted-foreground">
            <WifiOff className="w-3 h-3" /> Fuera de línea
          </Badge>
        </h3>
        <p className="text-[11px] text-muted-foreground">
          Las insignias indican dónde existe cada archivo. «En ambas» = mismo contenido en Maggabox y Drive.
          «Difiere» = versiones distintas. «Fuera de línea» = solo en Maggabox y la neurona no responde.
        </p>
      </div>
    </div>
  );
}
