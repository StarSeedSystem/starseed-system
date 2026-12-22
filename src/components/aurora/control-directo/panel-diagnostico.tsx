"use client";

/**
 * Panel «Revisar control directo» con herramientas de prueba.
 * Se abre desde Ajustes › Control directo y desde el botón «Revisar» de los mensajes de FDI1221D.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `SettingsView.swift` (Permissions, About).
 */

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Copy, RefreshCw, Terminal, MousePointer2, Search, ClipboardCheck, AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  obtenerCapasYLatencias,
  obtenerPermisosDiagnostico,
  generarInformeDiagnostico,
  verTablaElementos,
  probarOrdenEnEnsayo,
  leerBajoPunto,
  type CapasYLatencias,
  type PermisosDiagnostico,
  type TablaElementosResultado,
  type OrdenEnsayoResultado,
  type InspectPuntoResultado,
} from "@/lib/control-directo/diagnostico-herramientas";

const CAJA = "rounded-xl border border-[var(--aw-line,rgba(255,255,255,0.12))] bg-[var(--aw-surface,rgba(255,255,255,0.04))] p-3 backdrop-blur-md";
const BOTON = "min-h-10 cursor-pointer rounded-lg border border-[var(--aw-line,rgba(255,255,255,0.14))] bg-transparent px-3 text-sm text-[var(--aw-text,inherit)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400 hover:bg-white/5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed";
const BOTON_PRIMARIO = "min-h-10 cursor-pointer rounded-lg bg-cyan-500/20 border-cyan-400/60 text-cyan-300 hover:bg-cyan-500/30";
const ENTRADA = "min-h-10 rounded-lg border border-[var(--aw-line,rgba(255,255,255,0.14))] bg-transparent px-2 text-sm text-[var(--aw-text,inherit)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400 w-full";
const MONO = "font-mono text-xs text-[var(--aw-muted,inherit)]";

let idCounter = 0;
function useIdFallback(): string {
  const [id, setId] = useState(() => `panel-diagnostico-${++idCounter}`);
  return id;
}
const useIdSafe = typeof useId === "function" ? useId : useIdFallback;

function Seccion({ titulo, children, nota }: { titulo: string; nota?: string; children: React.ReactNode }) {
  const id = useIdSafe();
  return (
    <section aria-labelledby={id} className={CAJA}>
      <h3 id={id} className="text-sm font-semibold text-[var(--aw-strong,inherit)] flex items-center gap-2">
        {titulo}
        {nota && <span className="text-xs opacity-75">({nota})</span>}
      </h3>
      <div className="mt-2 space-y-2">{children}</div>
    </section>
  );
}

function FilaEstado({ label, valor, estado }: { label: string; valor: string; estado: "ok" | "warn" | "error" | "unknown" }) {
  const iconos = { ok: CheckCircle2, warn: AlertTriangle, error: XCircle, unknown: Search };
  const Icono = iconos[estado];
  const colores = { ok: "text-emerald-300", warn: "text-amber-300", error: "text-rose-300", unknown: "text-sky-300" };
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="w-24 text-[var(--aw-muted,inherit)]">{label}</span>
      <Icono className={cn("h-4 w-4 shrink-0", colores[estado])} aria-hidden="true" />
      <span className={cn("font-mono", colores[estado])}>{valor}</span>
    </div>
  );
}

export interface PanelDiagnosticoProps {
  /** Para pruebas: versión fija. */
  version?: string;
  /** Para pruebas: puertos nativos simulados. */
  puertosNativo?: any;
  /** Callback cuando se copia el informe. */
  alCopiarInforme?: (texto: string) => void;
  /** Para pruebas: reloj mock. */
  ahora?: () => string;
}

export function PanelDiagnostico({ version = "0.3.0", puertosNativo, alCopiarInforme, ahora }: PanelDiagnosticoProps) {
  const [capas, setCapas] = useState<CapasYLatencias | null>(null);
  const [permisos, setPermisos] = useState<PermisosDiagnostico | null>(null);
  const [revisando, setRevisando] = useState(false);
  const [tabla, setTabla] = useState<TablaElementosResultado | null>(null);
  const [cargandoTabla, setCargandoTabla] = useState(false);
  const [ordenEnsayo, setOrdenEnsayo] = useState("");
  const [resultadoEnsayo, setResultadoEnsayo] = useState<OrdenEnsayoResultado | null>(null);
  const [probandoEnsayo, setProbandoEnsayo] = useState(false);
  const [inspectPunto, setInspectPunto] = useState<InspectPuntoResultado | null>(null);
  const [inspectModo, setInspectModo] = useState(false);
  const [informeCopiado, setInformeCopiado] = useState(false);
  const capaRef = useRef<HTMLDivElement>(null);

  const revisar = useCallback(async () => {
    setRevisando(true);
    try {
      const [c, p] = await Promise.all([
        obtenerCapasYLatencias(),
        Promise.resolve(obtenerPermisosDiagnostico(puertosNativo)),
      ]);
      setCapas(c);
      setPermisos(p);
    } finally {
      setRevisando(false);
    }
  }, [puertosNativo]);

  useEffect(() => {
    revisar();
  }, [revisar]);

  const copiarInforme = useCallback(async () => {
    if (!capas || !permisos) return;
    const datos = {
      version,
      plataforma: typeof navigator !== "undefined" ? navigator.platform : "desconocido",
      capas: Object.entries(capas.revision).map(([nombre, r]) => ({ nombre, latenciaMs: r.latenciaMs, pasa: r.pasa })),
      permisos: permisos.estado.permisos,
      ajustes: { modo: "ensayo", soloLocal: true },
    };
    const { texto, ok } = generarInformeDiagnostico(datos);
    if (ok) {
      try {
        await navigator.clipboard.writeText(texto);
        setInformeCopiado(true);
        alCopiarInforme?.(texto);
        setTimeout(() => setInformeCopiado(false), 2000);
      } catch {
        // Fallback: crear textarea temporal
        const ta = document.createElement("textarea");
        ta.value = texto;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        setInformeCopiado(true);
        alCopiarInforme?.(texto);
        setTimeout(() => setInformeCopiado(false), 2000);
      }
    }
  }, [capas, permisos, version, alCopiarInforme]);

  const cargarTabla = useCallback(async () => {
    setCargandoTabla(true);
    try {
      const t = verTablaElementos();
      setTabla(t);
    } finally {
      setCargandoTabla(false);
    }
  }, []);

  const ejecutarEnsayo = useCallback(async () => {
    if (!ordenEnsayo.trim() || probandoEnsayo) return;
    setProbandoEnsayo(true);
    try {
      const r = await probarOrdenEnEnsayo(ordenEnsayo);
      setResultadoEnsayo(r);
    } finally {
      setProbandoEnsayo(false);
    }
  }, [ordenEnsayo, probandoEnsayo]);

  const activarInspect = useCallback(() => {
    setInspectModo(true);
  }, []);

  useEffect(() => {
    if (!inspectModo) return;
    const manejarClick = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const r = leerBajoPunto(e.clientX, e.clientY);
      setInspectPunto(r);
      setInspectModo(false);
    };
    document.addEventListener("click", manejarClick, true);
    return () => document.removeEventListener("click", manejarClick, true);
  }, [inspectModo]);

  return (
    <div data-testid="panel-diagnostico" className="space-y-3" ref={capaRef}>
      <header className="flex items-center gap-2">
        <Terminal className="h-5 w-5 shrink-0 text-cyan-300" aria-hidden="true" />
        <h2 className="text-lg font-semibold">Revisar control directo</h2>
        <span className="text-xs opacity-75">Herramientas de diagnóstico y prueba</span>
      </header>

      <Seccion titulo="Capas y latencias" nota="Ping a los motores locales (BitNet, Needle, Laya, Bonsai, Jev)">
        {capas ? (
          <>
            <div className="space-y-1" role="list" aria-label="Estado de capas">
              {Object.entries(capas.revision).map(([nombre, r]) => (
                <FilaEstado
                  key={nombre}
                  label={nombre}
                  valor={r.responde ? `${r.latenciaMs} ms` : "sin respuesta"}
                  estado={r.pasa ? "ok" : r.responde ? "warn" : "error"}
                />
              ))}
              {capas.arreglos.length > 0 && (
                <div className="mt-2 p-2 rounded-lg bg-amber-400/10 border border-amber-400/30 text-xs">
                  <strong>Arreglos necesarios:</strong>
                  <ul className="mt-1 list-disc pl-4 space-y-0.5">
                    {capas.arreglos.map((a, i) => (
                      <li key={i} className={cn(a.bloqueaControlDirecto ? "text-rose-300" : "text-amber-300")}>
                        {a.accion} {a.bloqueaControlDirecto && "(bloquea el control directo)"}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                className={cn(BOTON, "flex-1 flex items-center justify-center gap-2", revisando && "cursor-wait")}
                onClick={revisar}
                disabled={revisando}
              >
                <RefreshCw className={cn("h-4 w-4", revisando && "animate-spin")} aria-hidden="true" />
                {revisando ? "Revisando…" : "Volver a revisar"}
              </button>
              <button
                type="button"
                className={cn(BOTON_PRIMARIO, "flex items-center gap-2")}
                onClick={copiarInforme}
                disabled={!capas}
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                {informeCopiado ? "¡Copiado!" : "Copiar informe"}
              </button>
            </div>
          </>
        ) : (
          <button type="button" className={BOTON} onClick={revisar} disabled={revisando}>
            {revisando ? "Revisando…" : "Revisar ahora"}
          </button>
        )}
      </Seccion>

      <Seccion titulo="Permisos" nota="Accesibilidad, grabación de pantalla y micrófono en macOS">
        {permisos ? (
          <>
            <div className="space-y-1" role="list" aria-label="Estado de permisos">
              {Object.entries(permisos.estado.permisos).map(([tipo, valor]) => (
                <FilaEstado
                  key={tipo}
                  label={tipo.charAt(0).toUpperCase() + tipo.slice(1)}
                  valor={valor === "si" ? "Concedido" : valor === "no" ? "Denegado" : valor === "desconocido" ? "Desconocido" : "No aplica"}
                  estado={valor === "si" ? "ok" : valor === "no" ? "error" : "unknown"}
                />
              ))}
              {!permisos.estado.puertaPropia && (
                <FilaEstado label="Puerta nativa" valor="No disponible" estado="warn" />
              )}
            </div>
            {permisos.arreglos.length > 0 && (
              <div className="mt-2 p-2 rounded-lg bg-amber-400/10 border border-amber-400/30 text-xs">
                <strong>Arreglos:</strong>
                <ul className="mt-1 list-disc pl-4 space-y-0.5">
                  {permisos.arreglos.map((a, i) => (
                    <li key={i} className={cn(a.bloqueaControlDirecto ? "text-rose-300" : "text-amber-300")}>
                      {a.accion} {a.bloqueaControlDirecto && "(bloquea el control directo)"}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : (
          <div className="text-xs opacity-75">Cargando…</div>
        )}
      </Seccion>

      <Seccion titulo="Herramientas de prueba" nota="Funciones de diagnóstico interactivas">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className={cn(CAJA, "space-y-2")}>
            <h4 className="font-medium flex items-center gap-2">
              <MousePointer2 className="h-4 w-4" aria-hidden="true" />
              Ver tabla de elementos (#N)
            </h4>
            <p className="text-xs opacity-75">Lista los botones y controles de la página actual con su número #N. No muestra valores de campos seguros.</p>
            <button
              type="button"
              className={cn(BOTON, "w-full justify-start")}
              onClick={cargarTabla}
              disabled={cargandoTabla}
            >
              {cargandoTabla ? "Cargando…" : "Cargar tabla"}
            </button>
            {tabla && (
              <div className="max-h-60 overflow-auto text-xs font-mono border border-[var(--aw-line,rgba(255,255,255,0.1))] rounded p-2 bg-black/20">
                <p className="mb-1 opacity-75">{tabla.total} elementos{tabla.recortada ? ` (mostrando ${tabla.lineas.length})` : ""}</p>
                <pre className="whitespace-pre-wrap">{tabla.lineas.join("\n")}</pre>
              </div>
            )}
          </div>

          <div className={cn(CAJA, "space-y-2")}>
            <h4 className="font-medium flex items-center gap-2">
              <Search className="h-4 w-4" aria-hidden="true" />
              Probar una orden en ensayo
            </h4>
            <p className="text-xs opacity-75">Ejecuta una orden en modo ensayo (nada toca el DOM real). Ejemplos: <code className={MONO}>click 100 200</code>, <code className={MONO}>type "hola"</code>, <code className={MONO}>press enter</code>.</p>
            <div className="flex gap-2">
              <input
                type="text"
                className={cn(ENTRADA, "flex-1")}
                value={ordenEnsayo}
                onChange={(e) => setOrdenEnsayo(e.target.value)}
                placeholder="click 100 100"
                onKeyDown={(e) => e.key === "Enter" && ejecutarEnsayo()}
                disabled={probandoEnsayo}
              />
              <button
                type="button"
                className={cn(BOTON_PRIMARIO, probandoEnsayo && "cursor-wait")}
                onClick={ejecutarEnsayo}
                disabled={!ordenEnsayo.trim() || probandoEnsayo}
              >
                {probandoEnsayo ? "Probando…" : "Probar"}
              </button>
            </div>
            {resultadoEnsayo && (
              <div className={cn("p-2 rounded text-xs font-mono", resultadoEnsayo.veredicto === "ok" ? "bg-emerald-400/10 border border-emerald-400/30 text-emerald-300" : "bg-rose-400/10 border border-rose-400/30 text-rose-300")}>
                <div className="flex items-center gap-2">
                  {resultadoEnsayo.veredicto === "ok" ? (
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Veredicto: {resultadoEnsayo.veredicto.toUpperCase()}</span>
                </div>
                {resultadoEnsayo.motivo && <div className="mt-1">Motivo: {resultadoEnsayo.motivo}</div>}
                {resultadoEnsayo.lineasPlan && resultadoEnsayo.lineasPlan.length > 0 && (
                  <div className="mt-2">
                    <strong>Plan:</strong>
                    <ul className="mt-1 list-disc pl-4 space-y-0.5">
                      {resultadoEnsayo.lineasPlan.map((l, i) => (
                        <li key={i}>{l}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className={cn(CAJA, "space-y-2", "sm:col-span-2")}>
            <h4 className="font-medium flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
              Leer lo que hay bajo un punto (inspect)
            </h4>
            <p className="text-xs opacity-75">Activa el modo inspect y haz clic en cualquier elemento de la página para ver su rol, nombre, marco y si es un campo seguro.</p>
            <button
              type="button"
              className={cn(BOTON, inspectModo && BOTON_PRIMARIO)}
              onClick={activarInspect}
            >
              {inspectModo ? (
                <>
                  <MousePointer2 className="h-4 w-4 animate-pulse mr-2" aria-hidden="true" />
                  Inspect activo — haz clic en un elemento
                </>
              ) : (
                "Activar inspect"
              )}
            </button>
            {inspectPunto && (
              <div className="p-2 rounded border border-[var(--aw-line,rgba(255,255,255,0.1))] bg-black/20 space-y-1 text-xs">
                <div className="font-medium">Elemento detectado:</div>
                <div className={cn(MONO, "font-mono")}>
                  <div>Rol: {inspectPunto.elemento?.rol ?? "—"}</div>
                  <div>Nombre: {inspectPunto.elemento?.nombre ?? "—"}</div>
                  <div>Marco: [{inspectPunto.elemento?.marco.map((n) => Math.round(n)).join(", ") ?? "—"}]</div>
                  <div>Habilitado: {inspectPunto.elemento?.habilitado ? "Sí" : "No"}</div>
                  <div className={cn(inspectPunto.seguro ? "text-rose-300" : "text-emerald-300")}>
                    Campo seguro: {inspectPunto.seguro ? "SÍ (no se lee ni escribe)" : "No"}
                  </div>
                  {inspectPunto.elemento && Object.keys(inspectPunto.elemento.textos).length > 0 && (
                    <details className="mt-1">
                      <summary className="cursor-pointer opacity-75">Textos completos</summary>
                      <pre className="mt-1 whitespace-pre-wrap">{JSON.stringify(inspectPunto.elemento.textos, null, 2)}</pre>
                    </details>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </Seccion>
    </div>
  );
}

export default PanelDiagnostico;
