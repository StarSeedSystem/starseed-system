"use client";

// src/components/library/capas-cuenta-panel.tsx
// BIB1201B · Vista «Capas de mi cuenta» dentro de «Mi biblioteca».
// Cristal Trinity (glassmorphism) del sistema de diseño: paneles translúcidos,
// radios del OS y acentos de token. Muestra el registro de punteros de la
// cuenta y el árbol vivo categorías → proyectos → etapas → archivos. Sin nodo,
// lee el `manifiesto.json` de Drive con el token del usuario y resuelve aquí las
// insignias honestas; la página puede pasar un lector con el nodo para fusionar.

import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  ChevronRight,
  Cloud,
  FolderTree,
  HardDrive,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { AvisoSesion } from "@/components/auth/aviso-sesion";
import {
  cargarDocCapas,
  contarArchivos,
  etiquetaInsignia,
  normalizarEntradas,
  resolverEstadoCapa,
  type ArchivoNodo,
  type CapaCuenta,
  type CategoriaNodo,
  type EstadoCapa,
  type Insignia,
  type LecturaCapa,
} from "@/lib/library/capas-cuenta";
import { tokenVigente } from "@/lib/storage/carpetas-remotas";
import { descargar, listarArchivosDeCarpeta } from "@/lib/storage/gdrive-driver";

export interface CapasCuentaPanelProps {
  /** Si no se pasa, el panel lee el registro de la cuenta por su cuenta. */
  capas?: CapaCuenta[];
  /** Árbol ya resuelto por capa (lo arma la página con el transporte real). */
  estados?: Record<string, EstadoCapa>;
  /** Lecturas crudas por capa (nodo y/o Drive); el panel las resuelve aquí. */
  lecturas?: Record<string, LecturaCapa>;
  /** Lector opcional: si existe, el panel pide el árbol de cada capa. */
  cargarEstado?: (capa: CapaCuenta) => Promise<EstadoCapa>;
  cargando?: boolean;
  error?: string | null;
  onRefrescar?: () => void;
}

/**
 * Lector por defecto sin nodo: baja el `manifiesto.json` de la carpeta raíz de
 * la capa en Drive con el token del usuario (el mismo `tokenVigente` de
 * `carpetas-remotas.ts` que usa el resto del OS). Si no hay sesión o manifiesto
 * lo dice con su motivo real; nunca devuelve una lista vacía fingida.
 */
async function leerCapaPorDrive(capa: CapaCuenta): Promise<LecturaCapa> {
  const base: LecturaCapa = { nodoEnLinea: false, driveConectado: false, prefijo: capa.rutaRelativa };
  if (!capa.driveIdRaiz) return base;
  const token = await tokenVigente("google-drive").catch(() => null);
  if (!token) return base;
  const lista = await listarArchivosDeCarpeta(token, capa.driveIdRaiz);
  if (!lista.ok) {
    return { ...base, error: lista.error ?? "No se pudo listar la carpeta de Drive de la capa." };
  }
  const manifiesto = lista.archivos.find((archivo) => archivo.name === "manifiesto.json");
  if (!manifiesto) {
    return { ...base, driveConectado: true, entradasDrive: [] };
  }
  const bajado = await descargar(token, manifiesto.id);
  if (!bajado.ok || !bajado.contenido) {
    return { ...base, driveConectado: true, error: bajado.error ?? "No se pudo leer manifiesto.json de Drive." };
  }
  let crudo: unknown;
  try {
    crudo = JSON.parse(bajado.contenido);
  } catch {
    return { ...base, driveConectado: true, error: "El manifiesto.json de Drive no es JSON válido." };
  }
  return {
    ...base,
    driveConectado: true,
    entradasDrive: normalizarEntradas(crudo),
    actualizado: manifiesto.modifiedTime ?? null,
  };
}

const COLOR_INSIGNIA: Record<Insignia, string> = {
  maggabox: "border-violet-400/30 bg-violet-400/10 text-violet-200",
  drive: "border-sky-400/30 bg-sky-400/10 text-sky-200",
  ambos: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200",
  difiere: "border-amber-400/30 bg-amber-400/10 text-amber-200",
  "fuera-de-linea": "border-white/15 bg-white/5 text-white/50",
};

function InsigniaBadge({ insignia }: { insignia: Insignia }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${COLOR_INSIGNIA[insignia]}`}
    >
      {etiquetaInsignia(insignia)}
    </span>
  );
}

function ListaArchivos({ archivos }: { archivos: ArchivoNodo[] }) {
  return (
    <ul className="space-y-1 pl-5">
      {archivos.map((archivo) => (
        <li key={archivo.rutaRelativa} className="flex items-center gap-2 rounded-lg px-2 py-1 text-xs text-white/70">
          <span className="truncate" title={archivo.rutaRelativa}>
            {archivo.nombre}
          </span>
          <InsigniaBadge insignia={archivo.insignia} />
          {archivo.enlaceDrive && (
            <a
              href={archivo.enlaceDrive}
              target="_blank"
              rel="noreferrer"
              className="ml-auto shrink-0 text-sky-300/80 underline decoration-sky-300/30 underline-offset-2 hover:text-sky-200 cursor-pointer"
            >
              Abrir
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

function Rama({ titulo, children, abierta }: { titulo: string; children: ReactNode; abierta?: boolean }) {
  return (
    <details open={abierta} className="group">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-white/85 hover:bg-white/5">
        <ChevronRight className="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-90" />
        <span className="truncate">{titulo}</span>
      </summary>
      <div className="mt-1 space-y-1 border-l border-white/10 pl-2">{children}</div>
    </details>
  );
}

function ArbolCapa({ arbol }: { arbol: CategoriaNodo[] }) {
  return (
    <div className="space-y-1">
      {arbol.map((categoria, indice) => (
        <Rama key={categoria.rutaRelativa} titulo={categoria.nombre} abierta={indice === 0}>
          {categoria.archivos.length > 0 && <ListaArchivos archivos={categoria.archivos} />}
          {categoria.proyectos.map((proyecto) => (
            <Rama key={proyecto.rutaRelativa} titulo={proyecto.nombre}>
              {proyecto.archivos.length > 0 && <ListaArchivos archivos={proyecto.archivos} />}
              {proyecto.etapas.map((etapa) => (
                <Rama key={etapa.rutaRelativa} titulo={etapa.nombre}>
                  <ListaArchivos archivos={etapa.archivos} />
                </Rama>
              ))}
            </Rama>
          ))}
        </Rama>
      ))}
    </div>
  );
}

function Cargando() {
  return (
    <p className="flex items-center gap-2 px-2 py-3 text-xs text-white/50">
      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Leyendo el manifiesto de la capa…
    </p>
  );
}

function EstadoDeCapa({ estado }: { estado?: EstadoCapa }) {
  if (!estado || estado.tipo === "cargando") return <Cargando />;
  if (estado.tipo === "error") {
    return (
      <p className="flex items-start gap-2 rounded-xl border border-red-400/20 bg-red-400/5 px-3 py-2 text-xs text-red-200/90">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {estado.mensaje}
      </p>
    );
  }
  if (estado.tipo === "sin-datos") {
    return (
      <p className="flex items-start gap-2 rounded-xl border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-xs text-amber-100/85">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {estado.mensaje}
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-white/45">
        <span>{contarArchivos(estado.arbol)} archivos</span>
        {estado.actualizado && <span>Actualizado: {new Date(estado.actualizado).toLocaleString("es")}</span>}
      </div>
      {estado.aviso && <p className="text-[11px] text-amber-100/70">{estado.aviso}</p>}
      <ArbolCapa arbol={estado.arbol} />
    </div>
  );
}

function TarjetaCapa({ capa, estado }: { capa: CapaCuenta; estado?: EstadoCapa }) {
  return (
    <article className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xl">
      <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/10 bg-black/30 text-primary">
            <FolderTree className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-white">{capa.nombre}</h3>
            <p className="text-[11px] text-white/45">{capa.canal}</p>
          </div>
        </div>
        <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] uppercase tracking-wide text-white/55">
          {capa.estado}
        </span>
      </header>
      <dl className="mb-3 grid gap-1 text-[11px] text-white/45 sm:grid-cols-2">
        <div className="flex items-center gap-1.5">
          <HardDrive className="h-3 w-3" /> <dt className="sr-only">Nodo</dt>
          <dd className="truncate">{capa.nodo} · {capa.rutaRelativa}</dd>
        </div>
        <div className="flex items-center gap-1.5">
          <Cloud className="h-3 w-3" /> <dt className="sr-only">Drive</dt>
          <dd className="truncate">{capa.driveIdRaiz ? `Drive · ${capa.driveIdRaiz}` : "Sin espejo en Drive"}</dd>
        </div>
      </dl>
      <EstadoDeCapa estado={estado} />
    </article>
  );
}

export function CapasCuentaPanel({
  capas,
  estados,
  lecturas,
  cargarEstado,
  cargando,
  error,
  onRefrescar,
}: CapasCuentaPanelProps) {
  const [docCapas, setDocCapas] = useState<CapaCuenta[]>([]);
  const [cargandoLocal, setCargandoLocal] = useState(!capas);
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const [sinSesion, setSinSesion] = useState(false);
  const [estadosLocal, setEstadosLocal] = useState<Record<string, EstadoCapa>>({});

  const recargar = useCallback(async () => {
    if (capas) return;
    setCargandoLocal(true);
    const carga = await cargarDocCapas();
    setDocCapas(carga.doc.capas);
    setErrorLocal(carga.error);
    setSinSesion(!carga.sesion);
    setCargandoLocal(false);
  }, [capas]);

  useEffect(() => {
    void recargar();
  }, [recargar]);

  const lista = capas ?? docCapas;
  const idsClave = lista.map((capa) => capa.id).join("|");

  const resolverDeCapa = useCallback(
    async (capa: CapaCuenta): Promise<EstadoCapa> => {
      if (cargarEstado) {
        try {
          return await cargarEstado(capa);
        } catch {
          return { tipo: "error", mensaje: `No se pudo leer la capa «${capa.nombre}».` };
        }
      }
      const lectura = lecturas?.[capa.id] ?? (await leerCapaPorDrive(capa));
      return resolverEstadoCapa({ ...lectura, prefijo: lectura.prefijo ?? capa.rutaRelativa });
    },
    [cargarEstado, lecturas],
  );

  useEffect(() => {
    if (!idsClave) return;
    let vivo = true;
    const pendientes = lista.filter((capa) => !(estados?.[capa.id] ?? estadosLocal[capa.id]));
    if (pendientes.length === 0) return;
    void (async () => {
      for (const capa of pendientes) {
        const estado = await resolverDeCapa(capa);
        if (!vivo) return;
        setEstadosLocal((previo) => ({ ...previo, [capa.id]: estado }));
      }
    })();
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolverDeCapa, idsClave]);

  const refrescar = () => {
    setEstadosLocal({});
    void recargar();
    onRefrescar?.();
  };

  const cargandoAhora = cargando ?? cargandoLocal;
  const errorAhora = error ?? errorLocal;

  return (
    <section className="space-y-4 rounded-3xl border border-white/10 bg-gradient-to-br from-primary/10 via-white/5 to-transparent p-4 text-white shadow-[0_8px_32px_rgba(0,0,0,0.25)] backdrop-blur-xl">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-black/30 text-primary">
            <FolderTree className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-white">Capas de mi cuenta</h2>
            <p className="text-[11px] text-white/50">
              El árbol vivo de Producción StarSeed y de las áreas de StarSeed: categorías, proyectos, etapas y archivos.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={refrescar}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-white/80 transition-colors hover:bg-white/10 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refrescar
        </button>
      </header>

      {sinSesion && (
        <AvisoSesion
          compacto
          texto="Inicia sesión para que tus capas queden registradas en tu cuenta."
          detalle="Mientras tanto solo se muestra la semilla."
        />
      )}
      {errorAhora && (
        <p className="flex items-start gap-2 rounded-xl border border-red-400/20 bg-red-400/5 px-3 py-2 text-xs text-red-200/90">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {errorAhora}
        </p>
      )}

      {cargandoAhora ? (
        <Cargando />
      ) : lista.length === 0 ? (
        <p className="px-2 py-3 text-xs text-white/50">Tu cuenta aún no tiene capas registradas.</p>
      ) : (
        <div className="space-y-3">
          {lista.map((capa) => (
            <TarjetaCapa key={capa.id} capa={capa} estado={estados?.[capa.id] ?? estadosLocal[capa.id]} />
          ))}
        </div>
      )}
    </section>
  );
}

export default CapasCuentaPanel;
