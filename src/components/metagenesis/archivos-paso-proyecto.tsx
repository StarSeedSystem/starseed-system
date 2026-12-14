"use client";

/**
 * MGX1213-H · Archivos del paso: en cada paso (00–09) del canal «Audiovisual y diseño» se ven las carpetas y los
 * archivos del proyecto elegido, leídos de la capa «Producción StarSeed» (/api/library/produccion) y abiertos DENTRO
 * de la app con `VisorArchivoCapa` (sin enlaces externos ni localhost).
 */

import { useEffect, useMemo, useState } from "react";
import { ChevronRight, FileText, Folder, Loader2 } from "lucide-react";
import { VisorArchivoCapa } from "@/components/library/visor-archivo-capa";
import type { EtapaProduccion } from "@/lib/library/store";
import { cn } from "@/lib/utils";

export interface ProyectoCapa {
  id: string; // ruta completa dentro de la capa
  nombre: string;
  categoria: string;
  modificado: string;
}

export interface ItemCarpeta {
  nombre: string;
  tipo: "folder" | "file";
  ruta: string;
  extension?: string;
  tamaño?: number;
  modificado?: string;
  driveLink?: string;
  conteoHijos?: number;
}

interface RespuestaCarpeta {
  items: ItemCarpeta[];
  ruta: string;
  actualizado?: string;
}

type Pedido = { estado: "ok"; datos: RespuestaCarpeta } | { estado: "sin-permiso" } | { estado: "error" };

/** Las categorías de la capa son las carpetas de la raíz numeradas («1 · Películas y ensayos», «3 · Redes…»). */
const ES_CATEGORIA = /^\d+\s*[·.\-)]/;
const CARPETA_NOTAS = "Notas de MetaGenesis";
const CLAVE_PROYECTO = "metagenesis-proyecto-seleccionado";
const TRES_DIAS_MS = 3 * 24 * 60 * 60 * 1000;
const MENSAJE_SIN_PERMISO = "Inicia sesión como dueño de la capa";

// ── Funciones puras (con pruebas) ──────────────────────────────────────────────────────────────

/** «03-plan-escenas» → «03». */
export function numeroDelPaso(etapa: string): string {
  return etapa.split("-")[0] ?? "";
}

/** ¿La carpeta es del paso? Empieza por su número y a continuación no hay otra cifra («03 Storyboard», «03-plan»). */
export function carpetaEsDelPaso(nombre: string, numero: string): boolean {
  return nombre.startsWith(numero) && !/^\d/.test(nombre.slice(numero.length));
}

/** Marca «nuevo»: modificado en los últimos 3 días. */
export function esNuevo(iso: string | undefined, ahora: number = Date.now()): boolean {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  return Number.isFinite(t) && ahora - t <= TRES_DIAS_MS && t <= ahora + TRES_DIAS_MS;
}

/** Lo más reciente primero; lo que no tiene fecha, al final y por nombre. */
export function ordenarPorReciente<T extends { nombre: string; modificado?: string }>(items: readonly T[]): T[] {
  const tiempo = (i: T) => {
    const t = i.modificado ? new Date(i.modificado).getTime() : NaN;
    return Number.isFinite(t) ? t : -Infinity;
  };
  return [...items].sort((a, b) => {
    const d = tiempo(b) - tiempo(a);
    if (d !== 0 && !Number.isNaN(d)) return d;
    return a.nombre.localeCompare(b.nombre, "es");
  });
}

function formatearFecha(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
}

function tamanoLegible(bytes?: number): string {
  if (!bytes) return "";
  const unidades = ["B", "KB", "MB", "GB"];
  let n = bytes;
  let i = 0;
  while (n >= 1024 && i < unidades.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(i === 0 ? 0 : 1)} ${unidades[i]}`;
}

function leerSeleccionGuardada(): string | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage.getItem(CLAVE_PROYECTO);
  } catch {
    return null;
  }
}

function guardarSeleccion(id: string): void {
  try {
    if (typeof window !== "undefined") window.localStorage.setItem(CLAVE_PROYECTO, id);
  } catch {
    // Sin almacenamiento (modo privado o bloqueado): se sigue sin recordar.
  }
}

async function pedirCarpeta(ruta: string): Promise<Pedido> {
  try {
    const r = await fetch(`/api/library/produccion?accion=carpeta&ruta=${encodeURIComponent(ruta)}`, { cache: "no-store" });
    if (r.status === 401 || r.status === 403) return { estado: "sin-permiso" };
    if (!r.ok) return { estado: "error" };
    const datos = (await r.json()) as RespuestaCarpeta;
    return { estado: "ok", datos: { ...datos, items: Array.isArray(datos.items) ? datos.items : [] } };
  } catch {
    return { estado: "error" };
  }
}

// ── Componente ─────────────────────────────────────────────────────────────────────────────────

interface Miga {
  nombre: string;
  ruta: string;
}

interface Vista {
  clave: string;
  cargando: boolean;
  items: ItemCarpeta[];
  error: "sin-permiso" | "fallo" | null;
}

export function ArchivosPasoProyecto({ etapaActiva }: { etapaActiva: EtapaProduccion }) {
  const [proyectos, setProyectos] = useState<ProyectoCapa[]>([]);
  const [cargandoProyectos, setCargandoProyectos] = useState(true);
  const [sinPermisoGlobal, setSinPermisoGlobal] = useState(false);
  const [proyectoId, setProyectoId] = useState<string | null>(null);
  // La pila de subcarpetas pertenece a un (proyecto, paso): si cambian, vuelve sola al nivel del paso.
  const [pilaDe, setPilaDe] = useState<{ clave: string; pila: Miga[] }>({ clave: "", pila: [] });
  const [vista, setVista] = useState<Vista>({ clave: "", cargando: true, items: [], error: null });
  const [archivoAbierto, setArchivoAbierto] = useState<string | null>(null);

  const numero = numeroDelPaso(etapaActiva);
  const claveBase = `${proyectoId ?? ""}|${etapaActiva}`;
  const pila = pilaDe.clave === claveBase ? pilaDe.pila : [];
  const rutaActual = pila.length > 0 ? pila[pila.length - 1].ruta : "";

  // 1) Proyectos de la capa: las carpetas «#NN · …» de cada categoría, el más reciente primero.
  useEffect(() => {
    let vivo = true;
    (async () => {
      const raiz = await pedirCarpeta("");
      if (!vivo) return;
      if (raiz.estado !== "ok") {
        setProyectos([]);
        setSinPermisoGlobal(raiz.estado === "sin-permiso");
        setCargandoProyectos(false);
        return;
      }
      const categorias = raiz.datos.items.filter((i) => i.tipo === "folder" && ES_CATEGORIA.test(i.nombre));
      const respuestas = await Promise.all(categorias.map((c) => pedirCarpeta(c.ruta).then((p) => ({ c, p }))));
      if (!vivo) return;
      const todos: ProyectoCapa[] = [];
      let permisos = 0;
      for (const { c, p } of respuestas) {
        if (p.estado === "sin-permiso") permisos++;
        if (p.estado !== "ok") continue;
        for (const it of p.datos.items) {
          if (it.tipo === "folder" && it.nombre.startsWith("#")) {
            todos.push({ id: it.ruta, nombre: it.nombre, categoria: c.nombre, modificado: it.modificado || p.datos.actualizado || "" });
          }
        }
      }
      const ordenados = ordenarPorReciente(todos);
      const guardado = leerSeleccionGuardada();
      const inicial = guardado && ordenados.some((p) => p.id === guardado) ? guardado : (ordenados[0]?.id ?? null);
      setProyectos(ordenados);
      setSinPermisoGlobal(ordenados.length === 0 && permisos > 0);
      setProyectoId(inicial);
      setCargandoProyectos(false);
    })();
    return () => {
      vivo = false;
    };
  }, []);

  // 2) Contenido: el nivel del paso (junta todas las carpetas «NN …») o la subcarpeta en la que se está.
  useEffect(() => {
    if (!proyectoId) return;
    let vivo = true;
    const clave = `${claveBase}|${rutaActual}`;
    setVista((v) => ({ ...v, clave, cargando: true, error: null }));
    (async () => {
      if (rutaActual) {
        const p = await pedirCarpeta(rutaActual);
        if (!vivo) return;
        setVista({
          clave,
          cargando: false,
          items: p.estado === "ok" ? p.datos.items : [],
          error: p.estado === "sin-permiso" ? "sin-permiso" : p.estado === "error" ? "fallo" : null,
        });
        return;
      }
      const raiz = await pedirCarpeta(proyectoId);
      if (!vivo) return;
      if (raiz.estado !== "ok") {
        setVista({ clave, cargando: false, items: [], error: raiz.estado === "sin-permiso" ? "sin-permiso" : "fallo" });
        return;
      }
      const delPaso = raiz.datos.items.filter((i) => i.tipo === "folder" && carpetaEsDelPaso(i.nombre, numero));
      const notas = raiz.datos.items.filter((i) => i.tipo === "folder" && i.nombre === CARPETA_NOTAS);
      const contenidos = await Promise.all(delPaso.map((c) => pedirCarpeta(c.ruta)));
      if (!vivo) return;
      if (contenidos.some((c) => c.estado === "sin-permiso")) {
        setVista({ clave, cargando: false, items: [], error: "sin-permiso" });
        return;
      }
      const juntos: ItemCarpeta[] = [];
      for (const c of contenidos) if (c.estado === "ok") juntos.push(...c.datos.items);
      juntos.push(...notas);
      setVista({ clave, cargando: false, items: ordenarPorReciente(juntos), error: null });
    })();
    return () => {
      vivo = false;
    };
  }, [proyectoId, claveBase, rutaActual, numero]);

  const alternarProyecto = (id: string) => {
    setProyectoId(id);
    guardarSeleccion(id);
  };

  const entrarEn = (item: ItemCarpeta) => setPilaDe({ clave: claveBase, pila: [...pila, { nombre: item.nombre, ruta: item.ruta }] });
  const irAMiga = (indice: number) => setPilaDe({ clave: claveBase, pila: pila.slice(0, indice + 1) });
  const irAlPaso = () => setPilaDe({ clave: claveBase, pila: [] });

  const ahora = useMemo(() => Date.now(), [vista.clave]); // eslint-disable-line react-hooks/exhaustive-deps

  if (cargandoProyectos) {
    return (
      <div className="flex items-center justify-center gap-2 p-8 text-sm text-white/60" role="status">
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
        Cargando proyectos…
      </div>
    );
  }

  if (sinPermisoGlobal) {
    return (
      <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-center text-sm text-rose-200">
        {MENSAJE_SIN_PERMISO}
      </div>
    );
  }

  if (proyectos.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-white/15 p-6 text-center text-sm text-white/60">
        No hay proyectos en la capa de producción.
      </div>
    );
  }

  const esperando = vista.cargando || vista.clave !== `${claveBase}|${rutaActual}`;

  return (
    <section aria-label={`Archivos del paso ${numero}`} className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="mgx-proyecto-selector" className="text-sm font-medium text-white/70">
          Proyecto
        </label>
        <select
          id="mgx-proyecto-selector"
          value={proyectoId ?? ""}
          onChange={(e) => alternarProyecto(e.target.value)}
          aria-label="Seleccionar proyecto"
          className="min-h-[44px] min-w-[200px] flex-1 cursor-pointer rounded-lg border border-white/10 bg-black/30 px-3 text-sm text-white/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-trinity-violet/60"
        >
          {proyectos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
              {p.modificado ? ` (${formatearFecha(p.modificado)})` : ""}
            </option>
          ))}
        </select>
      </div>

      <nav aria-label="Migas de carpetas" className="flex flex-wrap items-center gap-1 text-xs text-white/60">
        <button
          type="button"
          onClick={irAlPaso}
          aria-current={pila.length === 0 ? "page" : undefined}
          className={cn(
            "min-h-[44px] cursor-pointer rounded-md px-2 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trinity-violet/60",
            pila.length === 0 && "font-semibold text-white",
          )}
        >
          Paso {numero}
        </button>
        {pila.map((m, i) => (
          <span key={m.ruta} className="flex items-center gap-1">
            <ChevronRight className="h-3 w-3 shrink-0" aria-hidden />
            <button
              type="button"
              onClick={() => irAMiga(i)}
              aria-current={i === pila.length - 1 ? "page" : undefined}
              className={cn(
                "min-h-[44px] max-w-[180px] cursor-pointer truncate rounded-md px-2 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trinity-violet/60",
                i === pila.length - 1 && "font-semibold text-white",
              )}
            >
              {m.nombre}
            </button>
          </span>
        ))}
      </nav>

      {esperando ? (
        <div className="flex items-center justify-center gap-2 p-8 text-sm text-white/60" role="status">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
          Cargando archivos…
        </div>
      ) : vista.error ? (
        <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-center text-sm text-rose-200">
          {vista.error === "sin-permiso" ? MENSAJE_SIN_PERMISO : "No se pudieron cargar los archivos"}
        </div>
      ) : vista.items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/15 p-6 text-center text-sm text-white/60">
          Este paso aún no tiene archivos
        </div>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {vista.items.map((item) => {
            const esCarpeta = item.tipo === "folder";
            const Icono = esCarpeta ? Folder : FileText;
            return (
              <li key={item.ruta}>
                <button
                  type="button"
                  onClick={() => (esCarpeta ? entrarEn(item) : setArchivoAbierto(item.ruta))}
                  aria-label={`${esCarpeta ? "Abrir carpeta" : "Abrir archivo"} ${item.nombre}`}
                  className="flex min-h-[44px] w-full cursor-pointer items-start gap-3 rounded-xl border border-white/10 bg-black/20 p-3 text-left backdrop-blur transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trinity-violet/60"
                >
                  <Icono className={cn("mt-0.5 h-5 w-5 shrink-0", esCarpeta ? "text-trinity-violet/80" : "text-sky-400/80")} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-white/90">{item.nombre}</span>
                      {esNuevo(item.modificado, ahora) && (
                        <span className="ml-auto rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">nuevo</span>
                      )}
                    </span>
                    <span className="mt-0.5 flex flex-wrap gap-x-3 text-[11px] text-white/50">
                      {item.modificado && <span>{formatearFecha(item.modificado)}</span>}
                      {esCarpeta && item.conteoHijos !== undefined && <span>{item.conteoHijos} elementos</span>}
                      {!esCarpeta && item.tamaño ? <span>{tamanoLegible(item.tamaño)}</span> : null}
                    </span>
                  </span>
                  {esCarpeta && <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-white/30" aria-hidden />}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {archivoAbierto && <VisorArchivoCapa ruta={archivoAbierto} onCerrar={() => setArchivoAbierto(null)} />}
    </section>
  );
}

export default ArchivosPasoProyecto;
