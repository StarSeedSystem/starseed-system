"use client";

/*
 * ListaPermisos — la ventana de la lista de permisos de una neurona, SOLO pintura (PER1111S, 2026-11-11).
 * La pone `asistente-permisos.tsx` (que sabe hablar con la app) y la usan las pruebas y las capturas con datos
 * de macOS o Android sin la app. Contrato: architecture/permisos-y-control-del-dispositivo.md §5.
 *
 * Reglas de la ventana (VEN1111D): `ss-ventana-limite` + un único carril con scroll (`min-h-0 flex-1
 * overflow-y-auto`), cabecera y pie fijos, nada cortado a 360 px: el botón de cada permiso baja a su propia
 * línea antes que estrecharse, y los textos se parten antes que salirse.
 */

import { useEffect, useRef } from "react";
import { ArrowRight, Check, CircleAlert, CircleDashed, Clock, Loader2, Minus, ShieldCheck, X } from "lucide-react";
import { ORDEN_GRUPOS, TITULO_GRUPO, sinConfirmar, textoEstado, type AccionPermiso } from "@/lib/nativa/permisos-registro";
import { enlaceDe, textoEnlace } from "@/lib/nativa/permisos-enlaces";
import { TERMINOS } from "@/lib/malla/internet-gratuito/ajustes";
import { accionEn, esperaSinRespuesta, permisoActual, siguienteAutomatico, textoResultado, type DefPermiso, type EstadoAsistente } from "@/lib/nativa/permisos-inicio";
import { PanelEncendido } from "@/components/neurona/panel-encendido";
import { PanelWifiGratis } from "@/components/neurona/panel-wifi-gratis";
import { PanelPermisosLinux } from "@/components/neurona/permisos-linux";

const NOMBRE_SISTEMA: Record<string, string> = {
  macos: "macOS",
  android: "Android",
  windows: "Windows",
  "linux-x11": "Linux (X11)",
  "linux-wayland": "Linux (Wayland)",
};

export function textoBoton(d: DefPermiso, a: AccionPermiso): string {
  if (a === "guiar") return "Preparar la VPN";
  return a === "abrir-ajustes" ? "Abrir Ajustes" : ["arranque", "encendido", "emitir-wifi"].includes(d.id) ? "Activar" : "Permitir";
}

function Icono({ a, esperando }: { a: AccionPermiso; esperando: boolean }) {
  if (esperando) return <Loader2 className="size-4 animate-spin text-[#39FF14]" aria-hidden />;
  if (a === "listo") return <Check className="size-4 text-emerald-300" aria-hidden />;
  if (a === "mas-adelante") return <Clock className="size-4 text-white/35" aria-hidden />;
  if (a === "nada" || a === "por-uso") return <Minus className="size-4 text-white/40" aria-hidden />;
  if (a === "guiar") return <ArrowRight className="size-4 text-sky-300" aria-hidden />;
  if (a === "abrir-ajustes") return <CircleAlert className="size-4 text-amber-300" aria-hidden />;
  return <CircleDashed className="size-4 text-white/45" aria-hidden />;
}

function colorEstado(a: AccionPermiso): string {
  if (a === "listo") return "text-emerald-300/90";
  if (a === "abrir-ajustes") return "text-amber-300/90";
  if (a === "pedir" || a === "guiar") return "text-white/60";
  return "text-white/40";
}

export interface PropsListaPermisos {
  estado: EstadoAsistente;
  onEmpezar: () => void;
  onOmitir: () => void;
  onOmitirTodo: () => void;
  onPedir: (d: DefPermiso) => void;
  onCerrar: () => void;
  /** (INT1222-V) Lo que se le pregunta a la persona antes de emitir. Con esto puesto, solo se ve la pregunta. */
  onTerminos?: ((acepta: boolean) => void) | null;
  /** (PIN1224A) Los permisos se piden solos, uno detrás de otro. */
  automatico?: boolean;
  onAutomatico?: (encendido: boolean) => void;
}

export function ListaPermisos({ estado, onEmpezar, onOmitir, onOmitirTodo, onPedir, onCerrar, onTerminos, automatico = false, onAutomatico }: PropsListaPermisos) {
  const actual = permisoActual(estado);
  const esperando = estado.esperando !== null;
  // PRM1220A: si lo que se espera nunca lo confirma el sistema (Acceso total al disco), omitir y cerrar siguen activos.
  const bloqueado = esperando && !esperaSinRespuesta(estado);
  const esperado = estado.lista.find((d) => d.id === estado.esperando);
  const porPedir = estado.cola.length - estado.indice;
  const accionActual = actual ? accionEn(estado, actual) : null;
  // (PIN1224A) El que toca siempre a la vista: la cadena avanza sola por una lista más larga que la ventana.
  const carril = useRef<HTMLDivElement>(null);
  const idActual = actual?.id;
  useEffect(() => {
    if (idActual) carril.current?.querySelector(`[data-testid="permiso-${idActual}"]`)?.scrollIntoView?.({ block: "nearest" });
  }, [idActual]);
  // Mientras la cadena avanza sola sobra el botón de pedir; vuelve cuando la persona la para o cuando le toca decidir.
  const encadenando = automatico && !!actual && (estado.esperando === actual.id || !!siguienteAutomatico(estado));
  const decide = automatico && !!actual && !encadenando;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Permisos de tu neurona"
      data-testid="asistente-permisos"
      data-ss-primer-plano="1"
      // (PER1115A) Un pulso aquí es de ESTA ventana: no llega al «pulsar fuera» de un diálogo Radix que hubiera debajo.
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 backdrop-blur-sm ss-capa-modal"
    >
      {/* El fondo casi opaco es a propósito: en Linux el desenfoque no se pinta y se leía el escritorio a través de la lista. */}
      <div className="flex w-[min(36rem,94vw)] flex-col ss-ventana-limite !overflow-hidden rounded-3xl border border-white/10 bg-[#0b0d13]/95 bg-gradient-to-b from-white/[0.07] to-black/40 p-4 sm:p-5 text-white shadow-2xl backdrop-blur-xl">
        <header className="flex shrink-0 items-start gap-3">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border border-[#39FF14]/30 bg-[#39FF14]/10 text-[#39FF14]">
            <ShieldCheck className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold">Permisos de tu neurona</h2>
            <p className="mt-0.5 text-xs leading-relaxed text-white/60">
              {NOMBRE_SISTEMA[estado.sistema ?? ""] ?? "Este sistema"}: lo que StarSeed OS necesita, para qué y cómo está ahora. Se piden solos, uno detrás de otro; lo que omitas
              no se vuelve a preguntar solo y lo retomas aquí desde los ajustes de la neurona.
            </p>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            disabled={bloqueado}
            aria-label="Cerrar"
            className="cursor-pointer rounded-lg p-1 text-white/50 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
          >
            <X className="size-4" aria-hidden />
          </button>
        </header>

        {onTerminos ? (
          <TerminosGratuito onTerminos={onTerminos} />
        ) : (
          <>
          <div ref={carril} className="mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1" data-testid="carril-permisos">
            {ORDEN_GRUPOS.map((g) => {
              const items = estado.lista.filter((d) => d.grupo === g);
              if (!items.length) return null;
              return (
                <section key={g} className="mt-3 first:mt-0" aria-label={TITULO_GRUPO[g]} data-testid={`grupo-${g}`}>
                  <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-white/45">{TITULO_GRUPO[g]}</h3>
                  <ul className="space-y-1.5">
                    {items.map((d) => {
                      const a = accionEn(estado, d);
                      const esActual = actual?.id === d.id;
                      const espera = estado.esperando === d.id;
                      const r = estado.resultados[d.id];
                      // (FAC1116) Qué pantalla se abre y qué pulsar allí; donde el sistema no deja abrir nada, se dice y no hay botón.
                      const enlace = a === "abrir-ajustes" || a === "pedir" || a === "guiar" ? enlaceDe(estado.sistema, d.id) : null;
                      const sinEnlace = a === "abrir-ajustes" && enlace?.nivel === "sin-enlace";
                      const puedeBoton = estado.fase === "resumen" && (a === "pedir" || a === "abrir-ajustes" || a === "guiar") && !sinEnlace;
                      return (
                        <li
                          key={d.id}
                          data-testid={`permiso-${d.id}`}
                          data-accion={a}
                          className={`flex flex-wrap items-start gap-x-2.5 gap-y-1.5 rounded-xl border px-3 py-2 text-xs ${esActual ? "border-[#39FF14]/40 bg-[#39FF14]/5" : "border-white/10 bg-white/[0.02]"}`}
                        >
                          <span className="mt-0.5 shrink-0">
                            <Icono a={a} esperando={espera} />
                          </span>
                          <span className="min-w-0 flex-1 basis-48 break-words">
                            <span className="font-medium text-white/90">
                              {d.titulo}
                              {d.opcional && a !== "mas-adelante" && <span className="ml-1.5 text-[10px] font-normal text-white/40">opcional</span>}
                            </span>
                            <span className="block leading-relaxed text-white/55">{d.porQue}</span>
                            {d.nota && <span className="block text-[11px] leading-relaxed text-white/40">{d.nota}</span>}
                            {enlace && a !== "listo" && (a === "abrir-ajustes" || enlace.nivel === "aviso" || enlace.nivel === "guia" || enlace.nivel === "sin-enlace") && (
                              <span className="block text-[11px] leading-relaxed text-sky-200/80" data-testid={`enlace-${d.id}`} data-nivel={enlace.nivel}>
                                {textoEnlace(enlace)}
                              </span>
                            )}
                            <span className={`block ${colorEstado(a)}`} data-testid={`estado-${d.id}`}>
                              {textoEstado(d, estado.estados[d.id], a)}
                              {r && a !== "listo" && r !== "concedido" && !(r === "omitido" && sinConfirmar(d, estado.estados[d.id])) ? ` · ${textoResultado(r, estado.sistema)}` : ""}
                            </span>
                          </span>
                          {puedeBoton && (
                            <button
                              type="button"
                              disabled={esperando}
                              onClick={() => onPedir(d)}
                              className="ml-auto min-h-9 shrink-0 cursor-pointer rounded-lg border border-[#39FF14]/40 bg-[#39FF14]/10 px-3 py-1.5 text-[11px] font-medium text-[#39FF14] hover:bg-[#39FF14]/20 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              {textoBoton(d, a)}
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
            {estado.sistema?.startsWith("linux") && (
              <div className="mt-3">
                <PanelPermisosLinux key={estado.resultados["preparar-linux"] ?? "sin-dato"} plataforma="linux" />
              </div>
            )}
            <PanelWifiGratis key={`wifi-${estado.estados["emitir-wifi"] ?? estado.estados["compartir-wifi"] ?? "sin-dato"}`} />
            <PanelEncendido key={estado.estados.encendido ?? "sin-dato"} />
          </div>

          {esperando && (
            <p role="status" className="mt-3 shrink-0 text-xs text-[#39FF14]/90">
              {esperado && sinConfirmar(esperado, estado.estados[esperado.id])
                ? "Actívalo en Ajustes y vuelve. Esta versión de la app puede no notarlo: si ya lo encendiste, sigue adelante sin repetirlo."
                : "Esperando al sistema… Si se abrió Ajustes, actívalo allí y vuelve: lo notamos solos. Si no ves el aviso, mira detrás de esta ventana."}
            </p>
          )}
          {decide && (
            <p role="status" data-testid="decide-persona" className="mt-3 shrink-0 text-xs text-sky-200/90">
              Este lo decides tú, porque cambia algo más que un permiso. Puedes omitirlo sin perder nada de lo anterior.
            </p>
          )}

          <footer className="mt-3 flex shrink-0 flex-wrap items-center justify-end gap-2">
            {estado.fase === "presentacion" && (
              <>
                <span className="mr-auto text-[11px] text-white/45">{porPedir === 1 ? "1 permiso por pedir" : `${porPedir} permisos por pedir`}</span>
                <button type="button" onClick={onOmitirTodo} className="min-h-9 cursor-pointer rounded-lg px-3 py-1.5 text-xs text-white/60 hover:bg-white/10">
                  Ahora no
                </button>
                <button type="button" onClick={onEmpezar} className="min-h-9 cursor-pointer rounded-lg border border-[#39FF14]/40 bg-[#39FF14]/15 px-3.5 py-1.5 text-xs font-medium text-[#39FF14] hover:bg-[#39FF14]/25">
                  Permitir todo
                </button>
              </>
            )}
            {estado.fase === "pidiendo" && actual && accionActual && (
              <>
                <button type="button" disabled={bloqueado} onClick={onOmitirTodo} className="min-h-9 cursor-pointer rounded-lg px-3 py-1.5 text-xs text-white/60 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40">
                  Omitir todo
                </button>
                <button type="button" disabled={bloqueado} onClick={onOmitir} className="min-h-9 cursor-pointer rounded-lg border border-white/15 px-3 py-1.5 text-xs text-white/75 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40">
                  Omitir este
                </button>
                {encadenando ? (
                  <button type="button" onClick={() => onAutomatico?.(false)} className="min-h-9 cursor-pointer rounded-lg border border-[#39FF14]/40 bg-[#39FF14]/15 px-3.5 py-1.5 text-xs font-medium text-[#39FF14] hover:bg-[#39FF14]/25">
                    Pausar
                  </button>
                ) : (
                <>
                {!automatico && onAutomatico && (
                  <button type="button" onClick={() => onAutomatico(true)} className="min-h-9 cursor-pointer rounded-lg border border-white/15 px-3 py-1.5 text-xs text-white/75 hover:bg-white/10">
                    Seguir solo
                  </button>
                )}
                <button
                  type="button"
                  disabled={esperando}
                  onClick={() => onPedir(actual)}
                  data-testid="boton-pedir-actual"
                  className="min-h-9 max-w-full cursor-pointer break-words rounded-lg border border-[#39FF14]/40 bg-[#39FF14]/15 px-3.5 py-1.5 text-xs font-medium text-[#39FF14] hover:bg-[#39FF14]/25 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {accionActual === "guiar" ? textoBoton(actual, accionActual) : accionActual === "abrir-ajustes" ? `Abrir Ajustes: ${actual.titulo}` : `${textoBoton(actual, accionActual)} ${actual.titulo}`}
                </button>
                </>
                )}
              </>
            )}
            {estado.fase === "resumen" && (
              <button type="button" onClick={onCerrar} disabled={bloqueado} className="min-h-9 cursor-pointer rounded-lg border border-[#39FF14]/40 bg-[#39FF14]/15 px-3.5 py-1.5 text-xs font-medium text-[#39FF14] hover:bg-[#39FF14]/25 disabled:opacity-40">
                Listo
              </button>
            )}
          </footer>
          </>
        )}
      </div>
    </div>
  );
}

function TerminosGratuito({ onTerminos }: { onTerminos: (acepta: boolean) => void }) {
  return (
    <>
      <section aria-label="Internet gratuito para todos" data-testid="terminos-gratuito" className="mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1 text-xs leading-relaxed text-white/75">
        <h3 className="text-sm font-semibold text-white">Internet gratuito para todos</h3>
        <p className="mt-1 text-white/60">Emitir el Wi-Fi gratis comparte tu conexión. Antes de encenderlo, estos son sus términos:</p>
        <ul className="mt-2 list-disc space-y-1.5 pl-4">
          {TERMINOS.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </section>
      <footer className="mt-3 flex shrink-0 flex-wrap items-center justify-end gap-2">
        <button type="button" onClick={() => onTerminos(false)} className="min-h-9 cursor-pointer rounded-lg px-3 py-1.5 text-xs text-white/60 hover:bg-white/10">
          Ahora no
        </button>
        <button type="button" onClick={() => onTerminos(true)} className="min-h-9 cursor-pointer rounded-lg border border-[#39FF14]/40 bg-[#39FF14]/15 px-3.5 py-1.5 text-xs font-medium text-[#39FF14] hover:bg-[#39FF14]/25">
          Aceptar y seguir
        </button>
      </footer>
    </>
  );
}
