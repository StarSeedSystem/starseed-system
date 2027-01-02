"use client";

/**
 * AJUSTES DEL CONTROL DIRECTO Y PERFILES (FOR1221A · FFS1221-22)
 * ─────────────────────────────────────────────────────────────────────────────
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * la pantalla de ajustes de su compañero (modo, aprobaciones, modelos por capa,
 * «qué se envía» y perfiles), llevada a Ajustes → Astraura → Control directo.
 *
 * Todo se guarda con `guardarAjustesControl` (localStorage + evento) y viaja con la
 * cuenta (`starseed.control-directo.ajustes.v1`, sin claves). Lo que no se puede
 * apagar se enseña fijo: cerrar o salir siempre pregunta y Esc dos veces siempre para.
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { createPortal } from "react-dom";
import { Download, Lock, MousePointer2, ShieldCheck, Upload, Terminal, RefreshCw, BookOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  CAPAS_CONTROL,
  CLAVE_AJUSTES_CONTROL,
  ETIQUETA_CAPA,
  ETIQUETA_DESTINO,
  ETIQUETA_MODO,
  ETIQUETA_POLITICA,
  ETIQUETA_SERVIDOR,
  EVENTO_AJUSTES_CONTROL,
  MODOS_CONTROL,
  NIVELES_DESTINO_AJUSTE,
  NOTA_MODO,
  POLITICAS_CAPA,
  SERVIDORES_LOCALES,
  TIPOS_DESTINO_CONTROL,
  TRANSPORTES_CONTROL,
  URL_BASE_POR_DEFECTO,
  aceptarReceptores,
  aplicarParcheControl,
  exportarPerfilControl,
  guardarAjustesControl,
  guardarUrlsBase,
  importarPerfilControl,
  leerAjustesControl,
  leerUrlsBase,
  raizServidor,
  receptoresDe,
  receptoresSinConsentimiento,
  revisarUrlBase,
  urlSondaServidor,
  type AjustesControlDirecto,
  type AjustesEntradaControl,
  type AjustesVozControl,
  type AjustesAtajosControl,
  type CapaControl,
  type ParcheAjustesControl,
  type PoliticaCapa,
  type ServidorLocal,
  type ToleranciaEntrada,
  type VelocidadEntrada,
} from "@/lib/control-directo/perfil";
import { transporteVigilado, urlPermitida } from "@/lib/control-directo/privacidad";
import { urlBaseValida } from "@/lib/control-directo/planificador";
import {
  revisarCapas,
  arreglosPara,
  type CapaDiagnostico,
  type ResultadoDiagnostico,
  type ArregloDiagnostico,
} from "@/lib/control-directo/diagnostico";
import { estadoPreparacion } from "@/lib/control-directo/preparacion";
import { informeDiagnostico, type DatosInforme } from "@/lib/control-directo/informe";
import { PanelDiagnostico } from "@/components/aurora/control-directo/panel-diagnostico";
import { GuiaIntroControlDirecto } from "@/components/aurora/control-directo/guia-control-directo";
import type { EstadoGuiaControl } from "@/lib/control-directo/guia-estado";
import type { Invocar } from "@/lib/control-directo/puerta-propia";
import { ORDENES_LOCALDIVE, type PlanLocaldive } from "@/lib/agentes/taller";
import { planLocaldiveAqui } from "@/lib/astraura/chat-herramientas";
import { PuertaNativaPropia } from "./puerta-nativa-propia";

/** La práctica trae el motor del control: se carga solo al llegar a su paso. */
const EscenarioPractica = dynamic(() => import("@/components/aurora/control-directo/escenario-practica").then((m) => m.EscenarioPractica), { ssr: false });

const ETIQUETA_NIVEL: Record<string, string> = {
  ninguno: "Sin acceso",
  ver: "Ver",
  controlar: "Controlar",
  modificar: "Modificar",
  administrar: "Administrar",
};
const ETIQUETA_TRANSPORTE: Record<string, string> = {
  auto: "Automático (el mejor disponible)",
  bluetooth: "Bluetooth",
  "wifi-direct": "Wi-Fi directo",
  "red-local": "Red local",
  capa: "Capa StarSeed",
  servidor: "Servidor StarSeed",
};

const CAJA = "rounded-xl border border-[var(--aw-line,rgba(255,255,255,0.12))] bg-[var(--aw-surface,rgba(255,255,255,0.04))] p-3 backdrop-blur-md";
const CONTROL = "min-h-11 rounded-lg border border-[var(--aw-line,rgba(255,255,255,0.14))] bg-transparent px-2 text-sm text-[var(--aw-text,inherit)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400";

function Seccion({ titulo, nota, children }: { titulo: string; nota?: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={CAJA}>
      <h3 id={id} className="text-sm font-semibold text-[var(--aw-strong,inherit)]">{titulo}</h3>
      {nota && <p className="mt-0.5 text-xs opacity-75">{nota}</p>}
      <div className="mt-2 space-y-2">{children}</div>
    </section>
  );
}

type AvisoServidor = { tono: "bien" | "mal" | "espera"; texto: string; invalida?: boolean };

/** Dirección de un servidor local de esta neurona. «Probar» la guarda y la llama, con la misma lista de destinos que la sesión. */
function FilaServidor({ servidor, base, ajustes, alGuardar }: { servidor: ServidorLocal; base: string; ajustes: AjustesControlDirecto; alGuardar: (url: string) => void }) {
  const id = useId();
  const nombre = ETIQUETA_SERVIDOR[servidor];
  const [texto, setTexto] = useState(base);
  const [aviso, setAviso] = useState<AvisoServidor | null>(null);
  /** Solo cuenta la última prueba: escribir o probar otra vez descarta la anterior. */
  const turno = useRef(0);
  const guardar = (): string | null => {
    const r = revisarUrlBase(texto, urlBaseValida);
    if (!r.ok) {
      setAviso({ tono: "mal", texto: r.motivo, invalida: true });
      return null;
    }
    setTexto(r.url);
    if (r.url !== base) {
      alGuardar(r.url);
      setAviso({ tono: "bien", texto: "Guardada en este aparato." });
    }
    return r.url;
  };
  const probar = async () => {
    const mio = ++turno.current;
    const url = guardar();
    if (url === null) return;
    const sonda = urlSondaServidor(servidor, url);
    if (!urlPermitida(sonda, ajustes)) {
      setAviso({ tono: "mal", texto: "Guardada, pero sin probar: está fuera de este aparato y tus ajustes no permiten enviarle nada." });
      return;
    }
    setAviso({ tono: "espera", texto: "Probando…" });
    let fin: AvisoServidor;
    try {
      const t0 = performance.now();
      const r = await fetch(sonda, { signal: AbortSignal.timeout(3000) });
      fin = r.ok ? { tono: "bien", texto: `Responde en ${Math.round(performance.now() - t0)} ms.` } : { tono: "mal", texto: `Contesta con el error ${r.status}. Revisa la dirección.` };
    } catch {
      fin = { tono: "mal", texto: "No contesta. Puede estar apagado o no aceptar llamadas desde esta página." };
    }
    if (mio === turno.current) setAviso(fin);
  };
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block">Dirección de {nombre}</label>
      <div className="flex flex-wrap gap-2">
        <input
          id={id}
          type="url"
          autoComplete="off"
          spellCheck={false}
          className={cn(CONTROL, "min-w-0 flex-1 basis-48")}
          value={texto}
          placeholder={URL_BASE_POR_DEFECTO[servidor]}
          aria-invalid={aviso?.invalida}
          aria-describedby={aviso ? `${id}-aviso` : undefined}
          onChange={(e) => { turno.current++; setTexto(e.target.value); setAviso(null); }}
          onBlur={guardar}
        />
        <button type="button" className={cn(CONTROL, "cursor-pointer px-3")} aria-label={`Probar ${nombre}`} onClick={() => void probar()}>Probar</button>
      </div>
      {aviso && <p id={`${id}-aviso`} role="status" className={cn("break-words text-xs", aviso.tono === "bien" ? "text-emerald-300" : aviso.tono === "mal" ? "text-amber-300" : "opacity-75")}>{aviso.texto}</p>}
    </div>
  );
}

/** Localdive en este aparato: dice si cabe y da sus órdenes. No instala ni ejecuta nada. */
function LocaldiveAqui() {
  const [plan, setPlan] = useState<PlanLocaldive | null>(null);
  // El aparato solo se conoce en el navegador: se calcula al montar para no descuadrar la hidratación.
  useEffect(() => setPlan(planLocaldiveAqui()), []);
  if (!plan) return null;
  const pasos = [
    { que: plan.modo === "aqui" ? "Instalar" : "Instalar en el ordenador, según su sistema", ordenes: plan.instalar },
    { que: "Ver qué falta", ordenes: [ORDENES_LOCALDIVE.comprobar] },
    { que: "Descargar los modelos", ordenes: [ORDENES_LOCALDIVE.descargar] },
    { que: "Pedirle algo", ordenes: [ORDENES_LOCALDIVE.pedir] },
  ];
  return (
    <div data-testid="localdive-aqui" data-modo={plan.modo} className="space-y-2 text-xs">
      <p>{plan.texto}</p>
      <details>
        <summary className="flex min-h-11 cursor-pointer items-center">Ver las órdenes para la terminal</summary>
        <dl className="space-y-2">
          {pasos.map((p) => (
            <div key={p.que}>
              <dt className="opacity-75">{p.que}</dt>
              {p.ordenes.map((o) => <dd key={o}><code className="select-all break-words">{o}</code></dd>)}
            </div>
          ))}
        </dl>
      </details>
      <Link href="/library?q=localdive" className={cn(CONTROL, "inline-flex cursor-pointer items-center px-3")}>Ver su ficha en la Biblioteca</Link>
    </div>
  );
}

/** Lee un archivo como texto (FileReader cuando `Blob.text` no existe). */
function leerArchivo(f: File): Promise<string> {
  if (typeof f.text === "function") return f.text();
  return new Promise((ok, mal) => {
    const lector = new FileReader();
    lector.onload = () => ok(String(lector.result ?? ""));
    lector.onerror = () => mal(lector.error);
    lector.readAsText(f);
  });
}

export interface ControlDirectoSectionProps {
  compact?: boolean;
  /** Para pruebas: fecha fija del consentimiento y de los perfiles exportados. */
  ahora?: () => string;
  /** Para pruebas: qué hacer con el perfil exportado (por defecto, descargarlo). */
  alExportar?: (nombreArchivo: string, texto: string) => void;
  /** Para pruebas: qué hacer al hacer clic en "Probar voz" (por defecto, no-op). */
  alHablar?: () => void;
  /** Para pruebas: el `invoke` de Tauri de la puerta nativa propia (por defecto, el de la app; `null` = navegador). */
  invocarNativo?: Invocar | null;
}

export function ControlDirectoSection({ compact, ahora, alExportar, alHablar, invocarNativo }: ControlDirectoSectionProps) {
  const [a, setA] = useState<AjustesControlDirecto>(() => leerAjustesControl());
  const [pendienteSalida, setPendienteSalida] = useState<{ capa: CapaControl; politica: PoliticaCapa } | null>(null);
  const [nombrePerfil, setNombrePerfil] = useState("Mi perfil de control");
  const [avisoPerfil, setAvisoPerfil] = useState<{ ok: boolean; texto: string } | null>(null);
  const [grabandoAtajo, setGrabandoAtajo] = useState<"hablar" | "abrir" | null>(null);
  const [diagnosticoAbierto, setDiagnosticoAbierto] = useState(false);
  const [diagnosticoCargando, setDiagnosticoCargando] = useState(false);
  const [diagnosticoDatos, setDiagnosticoDatos] = useState<{
    capas: CapaDiagnostico[];
    revision: Record<string, ResultadoDiagnostico>;
    arreglos: ArregloDiagnostico[];
    permisos: Awaited<ReturnType<typeof estadoPreparacion>>;
    informe: string;
  } | null>(null);
  /** Introducción abierta (con el paso donde empieza), y la que espera a que se cierre Diagnóstico. */
  const [guia, setGuia] = useState<Partial<EstadoGuiaControl> | null>(null);
  const [guiaEnEspera, setGuiaEnEspera] = useState<EstadoGuiaControl | null>(null);
  /** Direcciones de los servidores locales: son de esta neurona, no viajan con la cuenta. */
  const [urlsBase, setUrlsBase] = useState(() => leerUrlsBase(urlBaseValida));
  const archivoRef = useRef<HTMLInputElement>(null);
  const fecha = useCallback(() => (ahora ? ahora() : new Date().toISOString()), [ahora]);

  const capasDiagnostico = useMemo<CapaDiagnostico[]>(() => [
    { nombre: "BitNet", url: raizServidor("bitnet", urlsBase.bitnet), objetivoMs: 100 },
    { nombre: "Needle WASM", url: "http://127.0.0.1:4470", objetivoMs: 100 },
    { nombre: "Laya", url: raizServidor("laya", urlsBase.laya), objetivoMs: 200 },
    { nombre: "Jev", url: "http://127.0.0.1:8080", objetivoMs: 500 },
    { nombre: "Bonsai", url: "http://127.0.0.1:3001", objetivoMs: 150 },
  ], [urlsBase]);

  const abrirDiagnostico = useCallback(async () => {
    setDiagnosticoCargando(true);
    setDiagnosticoAbierto(true);
    try {
      const transporte = { ping: async (url: string, _opts: { timeout: number }) => {
        try {
          const control = new AbortController();
          const timeout = setTimeout(() => control.abort(), 500);
          await transporteVigilado(fetch, a)(url.replace(/\/+$/, "") + "/health", { signal: control.signal, method: "HEAD" });
          clearTimeout(timeout);
          return true;
        } catch {
          return false;
        }
      }};
      const reloj = () => typeof performance !== "undefined" ? performance.now() : Date.now();
      const revision = await revisarCapas(capasDiagnostico, { transporte, reloj });
      const arreglos = arreglosPara(revision);
      const permisos = estadoPreparacion(null);
      const datosInforme: DatosInforme = {
        version: "1.2.3",
        plataforma: "macos",
        capas: capasDiagnostico.map((c) => ({ nombre: c.nombre, url: c.url, latenciaMs: revision[c.nombre]?.latenciaMs })),
        permisos: [
          { tipo: "Accesibilidad", concedido: permisos.permisos.accesibilidad === "si" },
          { tipo: "Grabación de pantalla", concedido: permisos.permisos.grabacion === "si" },
          { tipo: "Micrófono", concedido: permisos.permisos.microfono === "si" },
        ],
        ajustes: { modo: a.modo, soloLocal: true },
      };
      const informe = informeDiagnostico(datosInforme);
      setDiagnosticoDatos({ capas: capasDiagnostico, revision, arreglos, permisos, informe });
    } catch (error) {
      console.error("Error al cargar diagnóstico:", error);
    } finally {
      setDiagnosticoCargando(false);
    }
  }, [capasDiagnostico, a]);

  /** Si Diagnóstico se abrió desde la introducción, al cerrarlo se vuelve al mismo paso. */
  const cerrarDiagnostico = () => {
    setDiagnosticoAbierto(false);
    setGuia(guiaEnEspera);
    setGuiaEnEspera(null);
  };

  useEffect(() => {
    const recargar = () => setA(leerAjustesControl());
    const alStorage = (e: StorageEvent) => { if (e.key === CLAVE_AJUSTES_CONTROL) recargar(); };
    window.addEventListener(EVENTO_AJUSTES_CONTROL, recargar);
    window.addEventListener("storage", alStorage);
    return () => {
      window.removeEventListener(EVENTO_AJUSTES_CONTROL, recargar);
      window.removeEventListener("storage", alStorage);
    };
  }, []);

  useEffect(() => {
    if (!grabandoAtajo) return;
    const manejarTeclado = (e: KeyboardEvent) => {
      const modificadores: string[] = [];
      if (e.ctrlKey) modificadores.push("ctrl");
      if (e.shiftKey) modificadores.push("shift");
      if (e.metaKey) modificadores.push("cmd");
      if (e.altKey) modificadores.push("option");
      const tecla = e.key.toLowerCase();
      let combo = modificadores.length > 0 ? modificadores.join("+") + "+" + tecla : tecla;
      const otro = grabandoAtajo === "hablar" ? a.atajos.abrir : a.atajos.hablar;
      if (combo === otro) {
        setAvisoPerfil({ ok: false, texto: "Este atajo choca con el de " + (grabandoAtajo === "hablar" ? "abrir" : "hablar") });
      } else {
        guardar({ atajos: { ...a.atajos, [grabandoAtajo]: combo } });
      }
      setGrabandoAtajo(null);
    };
    window.addEventListener("keydown", manejarTeclado);
    return () => window.removeEventListener("keydown", manejarTeclado);
  }, [grabandoAtajo, a.atajos.hablar, a.atajos.abrir]);

  const guardar = useCallback((parche: ParcheAjustesControl) => setA(guardarAjustesControl(parche)), []);

  /** Subir la salida de una capa: si aparece un receptor externo sin aceptar, primero el aviso. */
  const cambiarCapa = (capa: CapaControl, politica: PoliticaCapa) => {
    const prueba = aplicarParcheControl(a, { capas: { [capa]: politica } });
    if (receptoresSinConsentimiento(prueba).length > 0) {
      setPendienteSalida({ capa, politica });
      return;
    }
    guardar({ capas: { [capa]: politica } });
  };
  const aceptarSalida = () => {
    if (!pendienteSalida) return;
    const nuevo = aceptarReceptores(aplicarParcheControl(a, { capas: { [pendienteSalida.capa]: pendienteSalida.politica } }), fecha());
    guardar({ capas: nuevo.capas, consentimiento: nuevo.consentimiento });
    setPendienteSalida(null);
  };

  const receptores = useMemo(() => receptoresDe(a), [a]);
  const receptoresPendientes = useMemo(
    () => (pendienteSalida ? receptoresSinConsentimiento(aplicarParcheControl(a, { capas: { [pendienteSalida.capa]: pendienteSalida.politica } })) : []),
    [a, pendienteSalida],
  );

  const exportar = () => {
    const texto = exportarPerfilControl(a, nombrePerfil, fecha());
    const archivo = `${(nombrePerfil || "perfil-control").trim().replace(/[^\p{L}\p{N}-]+/gu, "-").toLowerCase()}.perfil-control.json`;
    if (alExportar) {
      alExportar(archivo, texto);
    } else {
      try {
        const url = URL.createObjectURL(new Blob([texto], { type: "application/json" }));
        const enlace = document.createElement("a");
        enlace.href = url;
        enlace.download = archivo;
        enlace.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch {
        setAvisoPerfil({ ok: false, texto: "No se pudo descargar el perfil en este navegador." });
        return;
      }
    }
    setAvisoPerfil({ ok: true, texto: `Perfil «${nombrePerfil}» exportado. No lleva claves ni tu consentimiento.` });
  };

  const importarTexto = (texto: string) => {
    const r = importarPerfilControl(texto, a);
    if (!r.ok) {
      setAvisoPerfil({ ok: false, texto: r.motivo });
      return;
    }
    const { version: _v, ...resto } = r.ajustes;
    guardar(resto);
    setAvisoPerfil({
      ok: true,
      texto: r.retenidos.length
        ? `Perfil «${r.nombre}» importado. Se mantuvo lo más seguro en: ${r.retenidos.join(", ")}.`
        : `Perfil «${r.nombre}» importado.`,
    });
  };
  const alElegirArchivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try {
      importarTexto(await leerArchivo(f));
    } catch {
      setAvisoPerfil({ ok: false, texto: "No se pudo leer el archivo." });
    }
  };

  let portal = null;
  if (diagnosticoAbierto && diagnosticoDatos && typeof document !== "undefined") {
    portal = createPortal(
      <div
        className="ss-capa-modal fixed inset-0 z-[9999] flex justify-center bg-black/50 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
        onMouseDown={(e) => { if (e.target === e.currentTarget) cerrarDiagnostico(); }}
      >
        <PanelDiagnostico
          capas={diagnosticoDatos.capas}
          revision={diagnosticoDatos.revision}
          arreglos={diagnosticoDatos.arreglos}
          permisos={diagnosticoDatos.permisos}
          informe={diagnosticoDatos.informe}
          onRevisar={abrirDiagnostico}
        />
      </div>,
      document.body,
    );
  }

  return (
    <>
      <div data-testid="ajustes-control-directo" className={cn("space-y-3", compact ? "text-xs" : "text-sm")}>
        <header className="flex flex-wrap items-start gap-2">
          <MousePointer2 className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />
          <p className="min-w-0 flex-1 basis-48 text-xs opacity-80">
            Astraura puede actuar en tu pantalla cuando se lo pides. Aquí eliges cómo, con qué modelos, dónde y qué sale de este aparato.
            {a.primerUso === "pendiente" && " Tu primer uso será un ensayo: verás el plan sin que toque nada."}
          </p>
          <button type="button" className={cn(CONTROL, "inline-flex cursor-pointer items-center gap-1 px-3")} onClick={() => { setGuiaEnEspera(null); setGuia({ paso: "bienvenida" }); }}>
            <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
            Ver la introducción
          </button>
        </header>

        <Seccion titulo="Modo por defecto" nota="El primer uso siempre es un ensayo, elijas lo que elijas.">
          <div role="radiogroup" aria-label="Modo por defecto" className="grid grid-cols-2 gap-2">
            {MODOS_CONTROL.map((m) => {
              const bloqueado = m === "conducir" && !a.conducirPermitido;
              return (
                <label key={m} className={cn("flex min-h-11 cursor-pointer items-start gap-2 rounded-lg border p-2", a.modo === m ? "border-cyan-400/60 bg-cyan-400/10" : "border-white/10", bloqueado && "cursor-not-allowed opacity-50")}>
                  <input type="radio" name="modo-control" value={m} checked={a.modo === m} disabled={bloqueado} onChange={() => guardar({ modo: m })} className="mt-1" />
                  <span>
                    <span className="block font-medium">{ETIQUETA_MODO[m]}</span>
                    <span className="block text-xs opacity-75">{NOTA_MODO[m]}</span>
                  </span>
                </label>
              );
            })}
          </div>
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={a.conducirPermitido} onChange={(e) => guardar({ conducirPermitido: e.target.checked, ...(e.target.checked ? {} : a.modo === "conducir" ? { modo: "fondo" as const } : {}) })} />
            Permitir que Astraura conduzca (mueva el puntero y el teclado como tú)
          </label>
          {a.primerUso !== "pendiente" && (
            <button type="button" className={cn(CONTROL, "px-3")} onClick={() => guardar({ primerUso: "pendiente" })}>
              Volver a empezar con un ensayo
            </button>
          )}
        </Seccion>

        <Seccion titulo="Orbe" nota="Qué hace el orbe de Astraura al tocarlo o al mantenerlo pulsado.">
          <label className="flex flex-col gap-1">
            <span>Al tocar el orbe</span>
            <select className={CONTROL} value={a.orbe.pulsar} onChange={(e) => guardar({ orbe: { pulsar: e.target.value as AjustesControlDirecto["orbe"]["pulsar"] } })}>
              <option value="control-directo">Abrir el control directo</option>
              <option value="voz">Hablar con Astraura</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span>Al mantenerlo pulsado</span>
            <select className={CONTROL} value={a.orbe.mantener} onChange={(e) => guardar({ orbe: { mantener: e.target.value as AjustesControlDirecto["orbe"]["mantener"] } })}>
              <option value="menu-astraura">Menú de Astraura (chat, conversación en vivo, Exocórtex)</option>
              <option value="menu-starseed">Menú StarSeed (deslizar para abrir)</option>
              <option value="control-directo">Abrir el control directo</option>
            </select>
          </label>
        </Seccion>

        <Seccion titulo="Confirmaciones" nota="Si una acción tiene riesgo, Astraura pregunta antes. Puedes elegir dónde preguntar siempre.">
          {TIPOS_DESTINO_CONTROL.map((t) => (
            <label key={t} className="flex min-h-11 items-center gap-2">
              <input type="checkbox" checked={a.confirmaciones[t]} onChange={(e) => guardar({ confirmaciones: { [t]: e.target.checked } })} />
              Preguntar antes de acciones con riesgo en: {ETIQUETA_DESTINO[t]}
            </label>
          ))}
          <p className="flex min-h-11 items-center gap-2 text-xs opacity-85">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Cerrar o salir de una app siempre pregunta. No se puede apagar.
          </p>
          <p className="flex min-h-11 items-center gap-2 text-xs opacity-85">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Pulsar Esc dos veces seguidas siempre para a Astraura. Si tocas el ratón o el teclado mientras actúa, se pausa: tu entrada gana.
          </p>
          <label className="flex flex-col gap-1">
            <span>Tiempo para responder a una confirmación: {a.cuentaAtras} s (si no respondes, es «No»)</span>
            <input type="range" min={1} max={10} step={1} value={a.cuentaAtras} aria-label="Segundos para responder a una confirmación" onChange={(e) => guardar({ cuentaAtras: Number(e.target.value) })} className="min-h-11" />
          </label>
        </Seccion>

        <Seccion titulo="Atajos" nota="Graba combinaciones de teclas. No se pueden repetir.">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span>Hablar</span>
              <span className="flex-1">{a.atajos.hablar}</span>
              <button
                type="button"
                className={cn(CONTROL, "px-2 text-xs", { "bg-cyan-100 text-cyan-600": grabandoAtajo === "hablar" })}
                onClick={() => setGrabandoAtajo("hablar")}
                aria-label="Grabar nuevo atajo para hablar"
              >
                Grabar
              </button>
            </div>
            <div className="flex items-center gap-2">
              <span>Abri r</span>
              <span className="flex-1">{a.atajos.abrir}</span>
              <button
                type="button"
                className={cn(CONTROL, "px-2 text-xs", { "bg-cyan-100 text-cyan-600": grabandoAtajo === "abrir" })}
                onClick={() => setGrabandoAtajo("abrir")}
                aria-label="Grabar nuevo atajo para abrir"
              >
                Grabar
              </button>
            </div>
            {grabandoAtajo && (
              <p className="text-xs opacity-80">Presiona la combinación de teclas...</p>
            )}
            <p className="text-xs opacity-80">
              Esc dos veces lo para todo (no se puede cambiar)
            </p>
          </div>
        </Seccion>

        <Seccion titulo="Modelos por capa" nota="Hasta dónde puede salir cada capa. Las IAs locales instantáneas (BitNet, Bonsai, Needle) van siempre primero.">
          {CAPAS_CONTROL.map((c) => (
            <label key={c} className="flex flex-col gap-1">
              <span>{ETIQUETA_CAPA[c]}</span>
              <select
                className={CONTROL}
                value={a.capas[c]}
                disabled={c === "reflejo"}
                aria-describedby={c === "reflejo" ? "nota-reflejo" : undefined}
                onChange={(e) => cambiarCapa(c, e.target.value as PoliticaCapa)}
              >
                {POLITICAS_CAPA.map((p) => <option key={p} value={p}>{ETIQUETA_POLITICA[p]}</option>)}
              </select>
              {c === "reflejo" && <span id="nota-reflejo" className="text-xs opacity-70">El reflejo no usa modelo: siempre se resuelve en este aparato.</span>}
            </label>
          ))}
          {pendienteSalida && (
            <div role="alertdialog" aria-label="Qué sale de este aparato" className="rounded-lg border border-amber-400/50 bg-amber-400/10 p-2">
              <p className="text-xs font-medium">Con este cambio, estos datos saldrían de este aparato:</p>
              <ul className="mt-1 list-disc pl-4 text-xs">
                {receptoresPendientes.map((r) => <li key={r.id}><strong>{r.quien}</strong>: {r.que}</li>)}
              </ul>
              <div className="mt-2 flex gap-2">
                <button type="button" className={cn(CONTROL, "px-3")} onClick={aceptarSalida}>Aceptar y aplicar</button>
                <button type="button" className={cn(CONTROL, "px-3")} onClick={() => setPendienteSalida(null)}>Cancelar</button>
              </div>
            </div>
          )}
          <label className="flex flex-col gap-1">
            <span>Umbral de riesgo del decisor: {a.umbralDecisor.toFixed(2)} (más bajo pregunta más)</span>
            <input type="range" min={0.2} max={0.95} step={0.05} value={a.umbralDecisor} aria-label="Umbral de riesgo del decisor" onChange={(e) => guardar({ umbralDecisor: Number(e.target.value) })} className="min-h-11" />
          </label>
        </Seccion>

        <Seccion titulo="Servidores locales" nota="Dónde está cada servidor de IA de este aparato. Vacío: la dirección de fábrica. No viaja con tu cuenta ni con los perfiles. Astraura la usa desde tu próxima petición. Si está fuera de este aparato, solo la usa el planificador, y solo si le permites proveedores externos. La de vLLM, por ahora, solo la usa «Probar».">
          {SERVIDORES_LOCALES.map((s) => (
            <FilaServidor key={s} servidor={s} base={urlsBase[s]} ajustes={a} alGuardar={(url) => setUrlsBase(guardarUrlsBase({ [s]: url }, urlBaseValida))} />
          ))}
        </Seccion>

        <Seccion titulo="Qué sale de este aparato" nota="Quién recibe qué con los ajustes de ahora. Nunca se envían claves.">
          <ul className="space-y-1 text-xs" aria-label="Receptores de datos">
            {receptores.map((r) => (
              <li key={r.id} className="flex items-start gap-2">
                <ShieldCheck className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", r.externo ? "text-amber-300" : "text-emerald-300")} aria-hidden="true" />
                <span><strong>{r.quien}</strong>{r.externo && (a.consentimiento.receptores.includes(r.id) ? " (aceptado)" : " (sin aceptar)")}: {r.que}</span>
              </li>
            ))}
          </ul>
        </Seccion>

        <Seccion titulo="Límites" nota="Astraura se detiene al llegar a cualquiera de los dos.">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span>Turnos por petición</span>
              <input type="number" min={1} max={30} className={CONTROL} value={a.limites.turnos} onChange={(e) => guardar({ limites: { turnos: Number(e.target.value) } })} />
            </label>
            <label className="flex flex-col gap-1">
              <span>Segundos por petición</span>
              <input type="number" min={10} max={900} className={CONTROL} value={a.limites.segundos} onChange={(e) => guardar({ limites: { segundos: Number(e.target.value) } })} />
            </label>
          </div>
        </Seccion>

        <Seccion titulo="Destinos y permisos" nota="Dónde puede actuar Astraura y con cuánto permiso.">
          {TIPOS_DESTINO_CONTROL.map((t) => (
            <label key={t} className="flex flex-col gap-1">
              <span>{ETIQUETA_DESTINO[t]}</span>
              <select className={CONTROL} value={a.destinos[t]} onChange={(e) => guardar({ destinos: { [t]: e.target.value as AjustesControlDirecto["destinos"][typeof t] } })}>
                {NIVELES_DESTINO_AJUSTE.map((n) => <option key={n} value={n}>{ETIQUETA_NIVEL[n]}</option>)}
              </select>
            </label>
          ))}
          <label className="flex flex-col gap-1">
            <span>Cómo llegar a otras neuronas</span>
            <select className={CONTROL} value={a.transporte} onChange={(e) => guardar({ transporte: e.target.value as AjustesControlDirecto["transporte"] })}>
              {TRANSPORTES_CONTROL.map((t) => <option key={t} value={t}>{ETIQUETA_TRANSPORTE[t]}</option>)}
            </select>
          </label>
        </Seccion>

        <Seccion titulo="Entrada" nota="Sensibilidad y velocidad del puntero">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span>Tolerancia</span>
              <select className={CONTROL} aria-label="Tolerancia de entrada" value={a.entrada.tolerancia} onChange={(e) => guardar({ entrada: { tolerancia: e.target.value as ToleranciaEntrada, velocidad: a.entrada.velocidad } })} >
                <option value="sensible">Sensible: pequeños movimientos activan la acción rápidamente</option>
                <option value="estandar">Estándar: comportamiento normal</option>
                <option value="asistida">Asistida: el modelo ayuda a completar la intención</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span>Velocidad</span>
              <select className={CONTROL} aria-label="Velocidad de entrada" value={a.entrada.velocidad} onChange={(e) => guardar({ entrada: { tolerancia: a.entrada.tolerancia, velocidad: e.target.value as VelocidadEntrada } })} >
                <option value="lenta">Lenta</option>
                <option value="normal">Normal</option>
                <option value="rapida">Rápida</option>
              </select>
            </label>
          </div>
        </Seccion>

        <Seccion titulo="Este aparato" nota="Actuar fuera de StarSeed OS, en este aparato. Es un ajuste local: no viaja con tu cuenta ni con los perfiles.">
          <PuertaNativaPropia invocar={invocarNativo} />
        </Seccion>

        <Seccion titulo="Manejar el ordenador con la voz (localdive)" nota="Un programa aparte, para hablarle al ordenador sin abrir StarSeed OS. Nada se instala ni se descarga desde aquí.">
          <LocaldiveAqui />
        </Seccion>

        <Seccion titulo="Compañero en pantalla">
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={a.companero.mostrar} onChange={(e) => guardar({ companero: { mostrar: e.target.checked } })} />
            Mostrar el compañero que vuela hasta donde va a actuar
          </label>
          <label className="flex flex-col gap-1">
            <span>Velocidad del vuelo (con «reducir movimiento» no vuela: aparece)</span>
            <select className={CONTROL} value={a.companero.velocidad} onChange={(e) => guardar({ companero: { velocidad: e.target.value as AjustesControlDirecto["companero"]["velocidad"] } })}>
              <option value="lenta">Lenta</option>
              <option value="normal">Normal</option>
              <option value="rapida">Rápida</option>
            </select>
          </label>
        </Seccion>

        <Seccion titulo="Voz" nota="Configuración del motor de oído y salida de voz">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span>La voz no sale de esta neurona</span>
              <input
                type="checkbox"
                checked={a.voz.soloLocal}
                onChange={(e) => guardar({ voz: { ...a.voz, soloLocal: e.target.checked } })} />
            </label>
            <label className="flex flex-col gap-1">
              <span>Idioma</span>
              <select className={CONTROL} aria-label="Idioma de voz" value={a.voz.idioma} onChange={(e) => guardar({ voz: { ...a.voz, idioma: e.target.value as AjustesVozControl["idioma"] } })} >
                <option value="auto">Auto</option>
                <option value="es">Español</option>
                <option value="en">Inglés</option>
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span>Hablar respuestas</span>
            <input
              type="checkbox"
              checked={a.voz.hablarRespuestas}
              onChange={(e) => guardar({ voz: { ...a.voz, hablarRespuestas: e.target.checked } })} />
          </label>
          <label className="flex flex-col gap-1">
            <span>Motor de voz</span>
            <select className={CONTROL} aria-label="Motor de voz" disabled>
              <option value="">Ningún motor fijado (usará el por defecto)</option>
              <option value="parakeet-v3">parakeet-v3 (local)</option>
              <option value="vibeasr-158">vibeasr-158 (local)</option>
              <option value="moonshine">moonshine (local)</option>
              <option value="navegador">navegador (navegador)</option>
            </select>
            <span className="text-xs opacity-75">(solo muestra el motor actual; la selección viene de los ajustes de cuenta)</span>
          </label>
          <label className="flex flex-col gap-1">
            <span>Velocidad de voz</span>
            <select className={CONTROL} aria-label="Velocidad de voz" value={a.voz.velocidadVoz} onChange={(e) => guardar({ voz: { ...a.voz, velocidadVoz: Number(e.target.value) } })} >
              <option value={0.5}>0.5 (lenta)</option>
              <option value={1.0} selected>1.0 (normal)</option>
              <option value={1.5}>1.5 (rápida)</option>
              <option value={2.0}>2.0 (muy rápida)</option>
            </select>
          </label>
          <div className="mt-4 pt-4 border-t border-amber-500/20">
            <p className="text-xs opacity-80">Motores disponibles:</p>
            <p className="text-xs opacity-75" id="oido-disponible">
              {a.voz.soloLocal
                ? "• Ningún motor cumple los criterios (solo local)"
                : "• Motores disponibles: parakeet-v3, vibeasr-158, moonshine, navegador, malla"}
            </p>
          </div>
          {a.voz.soloLocal && (
            <>
              <p className="mt-2 text-xs text-amber-300" id="falta-oido-local">Falta un oído local</p>
              <button
                type="button"
                className={cn(CONTROL, "mt-2 px-3 text-xs", { "bg-cyan-100 text-cyan-600": true })} onClick={() => window.open("https://example.com/library", "_blank")}
                aria-label="Instalar motor de oído desde la Librería">
                Instalar desde la Librería
              </button>
            </>
          )}
          <button
            type="button"
            className={cn(CONTROL, "mt-2 px-3 text-xs", { "bg-cyan-100 text-cyan-600": true })} onClick={() => alHablar?.()} aria-label="Probar voz">
            Probar voz
          </button>
          <p className="mt-2 text-xs opacity-75">
            {a.voz.soloLocal ? " (solo motores locales disponibles)" : ""}
          </p>
        </Seccion>

        <Seccion titulo="Perfiles de control" nota="Guarda estos ajustes en un archivo o importa los de otra persona. Importar nunca baja la seguridad que ya tienes.">
          <label className="flex flex-col gap-1">
            <span>Nombre del perfil</span>
            <input className={CONTROL} value={nombrePerfil} onChange={(e) => setNombrePerfil(e.target.value)} maxLength={80} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={cn(CONTROL, "inline-flex items-center gap-1 px-3")} onClick={exportar}>
              <Download className="h-4 w-4" aria-hidden="true" /> Exportar perfil
            </button>
            <button type="button" className={cn(CONTROL, "inline-flex items-center gap-1 px-3")} onClick={() => archivoRef.current?.click()}>
              <Upload className="h-4 w-4" aria-hidden="true" /> Importar perfil
            </button>
            <input ref={archivoRef} type="file" accept="application/json,.json" className="sr-only" aria-label="Archivo de perfil de control" onChange={alElegirArchivo} />
          </div>
          {avisoPerfil && (
            <p role="status" className={cn("text-xs", avisoPerfil.ok ? "text-emerald-300" : "text-amber-300")}>{avisoPerfil.texto}</p>
          )}
        </Seccion>

        <Seccion titulo="Diagnóstico" nota="Revisa capas, permisos y prueba el control directo con herramientas de ensayo.">
          <button
            type="button"
            onClick={abrirDiagnostico}
            disabled={diagnosticoCargando}
            className={cn(CONTROL, "inline-flex items-center gap-1.5 px-3", diagnosticoCargando && "opacity-45 cursor-not-allowed")}
          >
            {diagnosticoCargando ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Terminal className="h-4 w-4" />}
            {diagnosticoCargando ? "Cargando…" : "Revisar control directo"}
          </button>
        </Seccion>
      </div>
      {portal}
      {/* La fase del primer uso la guarda el control tras un ensayo de verdad: leer la guía no cuenta. */}
      {guia && (
        <GuiaIntroControlDirecto
          estadoInicial={guia}
          practica={<EscenarioPractica />}
          alTerminar={() => setGuia(null)}
          alCerrar={() => setGuia(null)}
          alDiagnostico={(estado) => { setGuia(null); setGuiaEnEspera(estado); void abrirDiagnostico(); }}
        />
      )}
    </>
  );
}

export default ControlDirectoSection;
