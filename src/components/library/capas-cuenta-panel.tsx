"use client";

// «Capas de mi cuenta» (BIB1201B) — árbol vivo de la biblioteca.
//
// Categorías → proyectos → etapas → archivos, leído del `manifiesto.json` de
// cada capa: primero por el transporte de neurona ya registrado (la Maggabox);
// si el nodo no está en línea, de Drive con el token del usuario y el driver
// existente. Cada archivo lleva su insignia de presencia. Si falta un medio se
// dice con claridad: nunca se muestra una lista vacía fingiendo que no hay nada.
import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Cloud,
  ExternalLink,
  FileText,
  FolderTree,
  Layers,
  Loader2,
  RefreshCw,
  Server,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { GlassCard } from "@/components/ui/glass-card";
import { transporteNeuronaRegistrado } from "@/lib/storage/backends";
import { crearDriverNeurona } from "@/lib/storage/neurona-driver";
import { tokenVigente } from "@/lib/storage/carpetas-remotas";
import { descargar, listarArchivosDeCarpeta } from "@/lib/storage/gdrive-driver";
import { currentUserRef } from "@/lib/sync/entity-state";
import {
  avisosDeEstado,
  contarArchivos,
  fusionarManifiestos,
  leerRegistroCapas,
  manifiestoVacio,
  normalizarManifiesto,
  registroPorDefecto,
  type CapaCuenta,
  type ManifiestoCapa,
  type Presencia,
  type RegistroCapas,
  type ResultadoCapa,
} from "@/lib/library/capas-cuenta";

export type FuenteCapa = (capa: CapaCuenta) => Promise<ResultadoCapa>;
export type FuenteRegistro = () => Promise<{ registro: RegistroCapas; error: string | null }>;

export type CapasCuentaPanelProps = {
  /** Registro ya cargado (pruebas o render de servidor). */
  registro?: RegistroCapas;
  cargarRegistro?: FuenteRegistro;
  cargarCapa?: FuenteCapa;
};

const ETIQUETA_PRESENCIA: Record<Presencia, string> = {
  maggabox: "Maggabox",
  drive: "Drive",
  ambos: "En ambos",
  difiere: "Difiere",
  "fuera-linea": "Fuera de línea",
};

const ESTILO_PRESENCIA: Record<Presencia, string> = {
  maggabox: "border-cyan-400/30 bg-cyan-400/10 text-cyan-200",
  drive: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200",
  ambos: "border-violet-400/30 bg-violet-400/10 text-violet-200",
  difiere: "border-amber-400/30 bg-amber-400/10 text-amber-200",
  "fuera-linea": "border-white/15 bg-white/5 text-muted-foreground",
};

function parsearManifiesto(texto: string): ManifiestoCapa | null {
  try {
    return normalizarManifiesto(JSON.parse(texto) as unknown);
  } catch {
    return null;
  }
}

type LecturaNodo = { enLinea: boolean; manifiesto: ManifiestoCapa | null; avisos: string[] };

async function leerManifiestoDeNodo(capa: CapaCuenta): Promise<LecturaNodo> {
  try {
    const transporte = transporteNeuronaRegistrado(capa.nodo);
    if (!transporte) return { enLinea: false, manifiesto: null, avisos: [] };
    const enLinea = await transporte.vivo().catch(() => false);
    if (!enLinea) return { enLinea: false, manifiesto: null, avisos: [] };
    const driver = crearDriverNeurona(transporte);
    const resultado = await driver.obtener(`${capa.ruta}/manifiesto.json`);
    if (!resultado.ok || !resultado.bytes) {
      return { enLinea: true, manifiesto: null, avisos: ["El nodo está en línea pero no publicó manifiesto.json de esta capa."] };
    }
    return { enLinea: true, manifiesto: parsearManifiesto(new TextDecoder().decode(resultado.bytes)), avisos: [] };
  } catch {
    return { enLinea: false, manifiesto: null, avisos: [] };
  }
}

type LecturaDrive = { conectado: boolean; manifiesto: ManifiestoCapa | null; avisos: string[] };

async function leerManifiestoDeDrive(capa: CapaCuenta): Promise<LecturaDrive> {
  if (!capa.driveId) return { conectado: false, manifiesto: null, avisos: [] };
  try {
    const token = await tokenVigente("google-drive");
    if (!token) return { conectado: false, manifiesto: null, avisos: [] };
    const lista = await listarArchivosDeCarpeta(token, capa.driveId);
    if (!lista.ok) return { conectado: false, manifiesto: null, avisos: [lista.error ?? "No se pudo listar la carpeta de Drive."] };
    const archivo = lista.archivos.find((a) => a.name === "manifiesto.json");
    if (!archivo) return { conectado: true, manifiesto: null, avisos: ["Drive está conectado pero la capa aún no publicó manifiesto.json."] };
    const bajado = await descargar(token, archivo.id);
    if (!bajado.ok || !bajado.contenido) return { conectado: true, manifiesto: null, avisos: [bajado.error ?? "No se pudo descargar el manifiesto de Drive."] };
    return { conectado: true, manifiesto: parsearManifiesto(bajado.contenido), avisos: [] };
  } catch {
    return { conectado: false, manifiesto: null, avisos: ["No se pudo leer el manifiesto de Drive."] };
  }
}

async function cargarCapaPorDefecto(capa: CapaCuenta): Promise<ResultadoCapa> {
  const nodo = await leerManifiestoDeNodo(capa);
  const drive = await leerManifiestoDeDrive(capa);
  return {
    manifiesto: fusionarManifiestos(nodo.manifiesto, drive.manifiesto),
    nodoEnLinea: nodo.enLinea,
    driveConectado: drive.conectado,
    avisos: [...avisosDeEstado({ nodoEnLinea: nodo.enLinea, driveConectado: drive.conectado }), ...nodo.avisos, ...drive.avisos],
  };
}

async function cargarRegistroDeCuenta(): Promise<{ registro: RegistroCapas; error: string | null }> {
  try {
    const ref = await currentUserRef();
    return await leerRegistroCapas(ref);
  } catch {
    return { registro: registroPorDefecto(), error: "No se pudo leer el registro de capas de tu cuenta." };
  }
}

function ContenidoCapa({ resultado }: { resultado: ResultadoCapa }) {
  const total = contarArchivos(resultado.manifiesto);
  return (
    <div className="mt-3 flex flex-col gap-3">
      {resultado.avisos.length > 0 && (
        <ul className="flex flex-col gap-1 text-xs text-amber-200/90">
          {resultado.avisos.map((aviso) => (
            <li key={aviso} className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>{aviso}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {resultado.nodoEnLinea ? <Badge variant="outline" className={ESTILO_PRESENCIA.maggabox}><Server className="mr-1 h-3 w-3" />Maggabox</Badge> : <Badge variant="outline" className={ESTILO_PRESENCIA["fuera-linea"]}>Maggabox fuera de línea</Badge>}
        {resultado.driveConectado ? <Badge variant="outline" className={ESTILO_PRESENCIA.drive}><Cloud className="mr-1 h-3 w-3" />Drive</Badge> : <Badge variant="outline" className={ESTILO_PRESENCIA["fuera-linea"]}>Drive sin sesión</Badge>}
        <span>{total} {total === 1 ? "archivo" : "archivos"}</span>
      </div>
      {total === 0 ? (
        <p className="rounded-md border border-dashed border-white/10 bg-white/[0.02] p-3 text-xs text-muted-foreground">
          Esta capa aún no tiene archivos sincronizados. No es una lista vacía fingida: el árbol aparecerá cuando el manifiesto de la capa publique su contenido.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {resultado.manifiesto.categorias.map((categoria) => (
            <details key={categoria.nombre} open className="rounded-md border border-white/10 bg-white/[0.02] p-2">
              <summary className="cursor-pointer text-sm font-semibold text-foreground">{categoria.nombre}</summary>
              <div className="mt-2 flex flex-col gap-2 pl-3">
                {categoria.proyectos.map((proyecto) => (
                  <details key={proyecto.nombre} className="rounded-md border border-white/5 p-2">
                    <summary className="cursor-pointer text-xs font-medium text-muted-foreground">{proyecto.nombre}</summary>
                    <div className="mt-2 flex flex-col gap-2 pl-3">
                      {proyecto.etapas.map((etapa) => (
                        <div key={etapa.nombre} className="flex flex-col gap-1">
                          <span className="text-[0.7rem] uppercase tracking-wide text-muted-foreground/80">{etapa.nombre}</span>
                          <ul className="flex flex-col gap-1">
                            {etapa.archivos.map((archivo) => {
                              const presencia = archivo.presencia ?? "fuera-linea";
                              return (
                                <li key={`${archivo.ruta}-${archivo.nombre}`} className="flex flex-wrap items-center gap-2 text-sm">
                                  <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                                  <span className="min-w-0 flex-1 truncate" title={archivo.ruta}>{archivo.nombre}</span>
                                  <Badge variant="outline" className={ESTILO_PRESENCIA[presencia]}>{ETIQUETA_PRESENCIA[presencia]}</Badge>
                                  {archivo.enlace && (
                                    <a href={archivo.enlace} target="_blank" rel="noopener noreferrer" className="inline-flex cursor-pointer items-center gap-1 text-xs text-cyan-300 hover:underline">
                                      Abrir <ExternalLink className="h-3 w-3" aria-hidden />
                                    </a>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </details>
                ))}
              </div>
            </details>
          ))}
        </div>
      )}
    </div>
  );
}

export function CapasCuentaPanel({ registro, cargarRegistro, cargarCapa }: CapasCuentaPanelProps) {
  const [reg, setReg] = useState<RegistroCapas | null>(registro ?? null);
  const [error, setError] = useState<string | null>(null);
  const [cargandoRegistro, setCargandoRegistro] = useState(!registro);
  const [resultados, setResultados] = useState<Record<string, ResultadoCapa>>({});
  const [cargandoCapas, setCargandoCapas] = useState(false);
  const [refresco, setRefresco] = useState(0);
  const fuenteCapa = useRef<FuenteCapa>(cargarCapa ?? cargarCapaPorDefecto);
  const fuenteRegistro = useRef<FuenteRegistro>(cargarRegistro ?? cargarRegistroDeCuenta);
  fuenteCapa.current = cargarCapa ?? cargarCapaPorDefecto;
  fuenteRegistro.current = cargarRegistro ?? cargarRegistroDeCuenta;

  useEffect(() => {
    let vivo = true;
    if (registro) {
      setReg(registro);
      setError(null);
      setCargandoRegistro(false);
      return () => { vivo = false; };
    }
    setCargandoRegistro(true);
    void fuenteRegistro.current()
      .then((r) => {
        if (!vivo) return;
        setReg(r.registro);
        setError(r.error);
        setCargandoRegistro(false);
      })
      .catch(() => {
        if (!vivo) return;
        setReg(registroPorDefecto());
        setError("No se pudo leer el registro de capas de tu cuenta.");
        setCargandoRegistro(false);
      });
    return () => { vivo = false; };
  }, [registro, refresco]);

  useEffect(() => {
    if (!reg) return;
    let vivo = true;
    setCargandoCapas(true);
    void Promise.all(
      reg.capas.map(async (capa) => {
        try {
          return [capa.id, await fuenteCapa.current(capa)] as const;
        } catch {
          const fallo: ResultadoCapa = { manifiesto: manifiestoVacio(), nodoEnLinea: false, driveConectado: false, avisos: ["No se pudo leer esta capa."] };
          return [capa.id, fallo] as const;
        }
      }),
    ).then((entradas) => {
      if (!vivo) return;
      setResultados(Object.fromEntries(entradas));
      setCargandoCapas(false);
    });
    return () => { vivo = false; };
  }, [reg, refresco]);

  return (
    <GlassCard className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <Layers className="mt-0.5 h-5 w-5 shrink-0 text-cyan-300" aria-hidden />
          <div>
            <h2 className="text-lg font-bold">Capas de mi cuenta</h2>
            <p className="text-xs text-muted-foreground">
              Producción StarSeed y las áreas de tu cuenta con su árbol vivo entre la Maggabox y Drive.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setRefresco((n) => n + 1)}
          disabled={cargandoRegistro || cargandoCapas}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-foreground transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw className={cargandoRegistro || cargandoCapas ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} aria-hidden />
          Actualizar
        </button>
      </div>

      {cargandoRegistro && (
        <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Cargando capas de tu cuenta…
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 flex items-start gap-2 rounded-md border border-amber-400/20 bg-amber-400/10 p-2 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {error}
        </p>
      )}

      <div className="mt-4 flex flex-col gap-4">
        {(reg?.capas ?? []).map((capa) => {
          const resultado = resultados[capa.id];
          return (
            <section key={capa.id} className="rounded-lg border border-white/10 bg-white/[0.03] p-4" aria-label={capa.nombre}>
              <div className="flex flex-wrap items-center gap-2">
                <FolderTree className="h-4 w-4 shrink-0 text-violet-300" aria-hidden />
                <h3 className="font-semibold text-foreground">{capa.nombre}</h3>
                {capa.canal && <span className="text-xs text-muted-foreground">{capa.canal}</span>}
                <span className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <Server className="h-3 w-3" aria-hidden /> {capa.nodo}
                </span>
              </div>
              {resultado ? (
                <ContenidoCapa resultado={resultado} />
              ) : (
                <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Cargando el árbol de {capa.nombre}…
                </p>
              )}
            </section>
          );
        })}
      </div>
    </GlassCard>
  );
}
