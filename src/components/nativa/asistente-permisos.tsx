"use client";

/*
 * AsistentePermisos — la lista de permisos de cada neurona (PER1108A → PER1111S, 2026-11-11).
 * Contrato: architecture/permisos-y-control-del-dispositivo.md §5 · registro único: src/lib/nativa/permisos-registro.ts ·
 * máquina de estados: src/lib/nativa/permisos-inicio.ts · quien pide al sistema: permisos-inicio-ejecutor.ts ·
 * la ventana (solo pintura): ./lista-permisos.tsx.
 *
 * En las apps nativas de macOS, Android, Windows y Linux, global (layout raíz). Se abre sola la primera vez y
 * cuando una actualización AÑADE permisos (solo los nuevos y solo si no están ya concedidos); se reabre desde los
 * ajustes de la neurona (evento `starseed:permisos-inicio-abrir`). Lee el estado REAL de cada permiso al abrir, al
 * volver a la ventana (la persona regresa de Ajustes del Sistema) y mientras espera: así nota una concesión sin
 * reiniciar nada.
 *
 * ORDEN DE LAS VENTANAS DE PRIMER ARRANQUE (PER1115A, 2026-11-15) — una sola recibe los toques cada vez:
 *   1. las ventanas de la persona (acceso/crear cuenta y «Esta neurona», diálogos Radix de `PrimerArranque`: sin ellas
 *      no hay cuenta ni neurona y se terminan en 360 px),
 *   2. después, esta lista de permisos.
 * Esta ventana está hecha a mano y un diálogo Radix modal deja `pointer-events:none` en <body>: si se pintara encima, los
 * toques caerían en el diálogo de debajo (y lo cerrarían). Por eso espera a que el primer plano quede libre y, mientras
 * se ve, se marca con `data-ss-primer-plano` para que las demás esperen a que termine. No se pierde ninguna: solo se turnan.
 *
 * LA CADENA AUTOMÁTICA (PIN1224A, 2026-12-24): tras «Permitir todo» cada permiso se pide solo cuando el anterior tiene
 * respuesta. Se espera a que la persona tenga esta ventana delante, y se para en lo que decide ella (`decide`) y en lo
 * guiado (la VPN de todo el aparato), que quedan al final. La app NUNCA contesta por ella (contrato §1). Lo contestado se
 * guarda al momento: si el sistema obliga a reabrir la app, sigue por donde iba y sin repetir el toque (PIN1224C).
 * También aplica, una vez por versión, los defectos de antenas encendidas (`aplicarDefectosAntenas`).
 */

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { alLiberarsePrimerPlano } from "@/lib/ui/fullscreen-modal";
import { esAppNativa, puenteNativo } from "@/lib/nativa/puente";
import {
  ASISTENTE_OCULTO,
  CLAVE_PERMISOS_INICIO,
  EVENTO_ABRIR_ASISTENTE,
  abrirAsistente,
  accionEn,
  catalogoDe,
  debeAbrirseSolo,
  esperaSinRespuesta,
  guardadoTras,
  leerGuardadoPermisos,
  reducirAsistente,
  serializarGuardadoPermisos,
  siguienteAutomatico,
  sistemaDeAsistente,
  type DefPermiso,
  type EstadoAsistente,
} from "@/lib/nativa/permisos-inicio";
import { leerEstadosSistema, pedirPermisoInicio, type DepsEjecutor } from "@/lib/nativa/permisos-inicio-ejecutor";
import { CLAVE_CADENA, cadenaVigente, lineaPaso, lineasLista, marcarPermisoEnMarcha } from "@/lib/nativa/permisos-cadena";
import { aplicarDefectosAntenas } from "@/lib/nativa/defectos-antenas-aplicar";
import { gratuitoActivo, leerGratuito } from "@/lib/malla/internet-gratuito/ajustes";
import { ListaPermisos } from "./lista-permisos";

/** (PRM1220C) Relecturas extra al volver de Ajustes (Kotlin reescribe el estado un poco después). */
const RELECTURAS_AL_VOLVER_MS = [1_500, 4_000] as const;
/** (PIN1224A) Respiro entre un permiso y el siguiente, para que se lea cuál toca. */
const PAUSA_ENTRE_PERMISOS_MS = 1_200;
/** (PIN1224C) El registro del enlace tarda en arrancar: el estado de la lista se anota cuando ya puede viajar a la Mac. */
const DIAGNOSTICO_TRAS_ABRIR_MS = 45_000;
/** (PIN1224A) Dónde se prepara la VPN de todo el aparato. */
export const RUTA_VPN_APARATO = "/senales?ver=vpn&aparato=1";

const delante = () => document.visibilityState === "visible" && document.hasFocus();

function leerAlmacen(clave: string): string | null {
  try {
    return window.localStorage.getItem(clave);
  } catch {
    return null;
  }
}

function escribirAlmacen(clave: string, valor: string): void {
  try {
    window.localStorage.setItem(clave, valor);
  } catch {
    /* sin almacenamiento: se vuelve a preguntar la próxima vez */
  }
}

/** Añade a lo guardado lo contestado en este recorrido. */
function guardar(e: EstadoAsistente): void {
  const g = leerGuardadoPermisos(leerAlmacen(CLAVE_PERMISOS_INICIO));
  escribirAlmacen(CLAVE_PERMISOS_INICIO, serializarGuardadoPermisos(guardadoTras(g, e)));
}

/** Una línea en enlaces.log (el espejo la lleva a la Mac): así se ve en un aparato real qué contestó cada permiso. */
function anotarPermisos(lineas: string[]): void {
  void import("@/lib/llamadas/voz-datos/diagnostico").then((m) => lineas.forEach((l) => m.anotarLlamada("web-version", null, l))).catch(() => undefined);
}

async function plataformaDeLaApp(): Promise<string> {
  const r = await puenteNativo().llamar<{ plataforma?: unknown }>("permisos_inicio_estado");
  if (r.ok && r.valor && typeof r.valor.plataforma === "string") return r.valor.plataforma;
  // Una app anterior a PER1108A no tiene el comando: se deduce del agente.
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  return /Android/i.test(ua) ? "android" : /Mac/i.test(ua) ? "macos" : /Windows/i.test(ua) ? "windows" : /Linux/i.test(ua) ? "linux" : "otra";
}

function depsReales(): DepsEjecutor {
  const p = puenteNativo();
  const tauriNotif = () => (window as unknown as { __TAURI__?: { notification?: { requestPermission?: () => Promise<string>; isPermissionGranted?: () => Promise<boolean> } } }).__TAURI__?.notification;
  return {
    llamar: (c, a) => p.llamar(c, a),
    pedirMedio:
      typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia
        ? async (tipo) => {
            try {
              const flujo = await navigator.mediaDevices.getUserMedia(tipo === "audio" ? { audio: true } : { video: true });
              flujo.getTracks().forEach((t) => t.stop());
              return "ok";
            } catch (e) {
              const n = (e as { name?: string } | null)?.name;
              return n === "NotFoundError" || n === "OverconstrainedError" ? "no-hay" : "denegado";
            }
          }
        : null,
    pedirNotificaciones: async () => {
      const f = tauriNotif()?.requestPermission;
      if (typeof f === "function") return f();
      return typeof Notification !== "undefined" ? Notification.requestPermission() : null;
    },
    notificacionesConcedidas: async () => {
      const f = tauriNotif()?.isPermissionGranted;
      if (typeof f === "function") return f();
      return typeof Notification !== "undefined" ? Notification.permission === "granted" : null;
    },
    dormir: (ms) => new Promise((r) => setTimeout(r, ms)),
    ahora: () => Date.now(),
  };
}

/* El reductor puro no sabe «abrir»: este contenedor lo añade (el estado inicial lo calcula `abrirAsistente`). */
type Accion = Parameters<typeof reducirAsistente>[1] | { t: "abrir"; estado: EstadoAsistente };

function reductor(e: EstadoAsistente, a: Accion): EstadoAsistente {
  return a.t === "abrir" ? a.estado : reducirAsistente(e, a);
}

export function AsistentePermisos() {
  const [estado, enviar] = useReducer(reductor, ASISTENTE_OCULTO);
  /** La petición que espera respuesta (solo una). `salio`/`volvio`: la persona se fue a Ajustes y cuándo regresó. */
  const enCurso = useRef<{ cancelada: boolean; salio: boolean; volvio: number | null } | null>(null);
  const [automatico, setAutomatico] = useState(false);
  /** (PIN1224C) «Permitir todo» sigue valiendo si el sistema reabre la app a mitad; pausar o cerrar lo borra. */
  const cadena = useCallback((si: boolean) => {
    setAutomatico(si);
    escribirAlmacen(CLAVE_CADENA, si ? String(Date.now()) : "");
  }, []);
  const plataforma = useRef<{ plat: string; sesion: string | null } | null>(null);
  const visible = estado.fase !== "oculto";
  // (INT1222-V) Pregunta en pantalla: los términos del internet gratuito, y a quién se le contesta.
  const [terminos, setTerminos] = useState<{ responder: (acepta: boolean) => void } | null>(null);
  const aceptarGratuito = useCallback(async () => {
    if (gratuitoActivo(leerGratuito())) return true;
    const acepta = await new Promise<boolean>((responder) => setTerminos({ responder }));
    setTerminos(null);
    // A demanda: el servicio de la puerta es pesado y esta ventana cuelga del layout raíz.
    return acepta && (await import("@/lib/malla/puerta/servicio")).activarInternetGratuito(true);
  }, []);
  // Turno: la lista solo se pinta cuando el primer plano está libre (ver el orden arriba).
  const [turno, setTurno] = useState(false);
  useEffect(() => {
    if (!visible) {
      setTurno(false);
      return;
    }
    return alLiberarsePrimerPlano(() => setTurno(true), { intervaloMs: 600 });
  }, [visible]);

  /** Lee el estado real y la plataforma (un solo sitio). */
  const leer = useCallback(async () => {
    const plat = plataforma.current?.plat ?? (await plataformaDeLaApp());
    const sistema = sistemaDeAsistente(plat, plataforma.current?.sesion);
    const l = await leerEstadosSistema(sistema, depsReales());
    plataforma.current = { plat, sesion: l.sesion ?? plataforma.current?.sesion ?? null };
    return { plat, sesion: plataforma.current.sesion, estados: l.estados };
  }, []);

  // Arranque: defectos de antenas (una vez por versión) y, si toca, abrir la lista.
  useEffect(() => {
    if (!esAppNativa()) return;
    let vivo = true;
    let diagnostico: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      const p = puenteNativo();
      await aplicarDefectosAntenas({
        esNativa: esAppNativa,
        leerAlmacen,
        escribirAlmacen,
        bluetoothActivo: async () => {
          const r = await p.llamar<{ activo?: unknown }>("ble_estado");
          return r.ok && r.valor && typeof r.valor.activo === "boolean" ? r.valor.activo : null;
        },
        leerConfig: async () => {
          const r = await p.llamar<{ faro_apagado?: boolean }>("antenas_config");
          return r.ok && r.valor ? r.valor : null;
        },
        escribirConfig: async (c) => (await p.llamar("antenas_configurar", { config: c })).ok,
      });
      const { plat, sesion, estados } = await leer();
      if (!vivo) return;
      const g = leerGuardadoPermisos(leerAlmacen(CLAVE_PERMISOS_INICIO));
      const sistema = sistemaDeAsistente(plat, sesion);
      if (sistema) diagnostico = setTimeout(() => anotarPermisos(lineasLista(catalogoDe(sistema).map((d) => d.id), estados)), DIAGNOSTICO_TRAS_ABRIR_MS);
      if (!debeAbrirseSolo(plat, g, estados, sesion)) return;
      const abierto = abrirAsistente(plat, g, false, estados, sesion);
      enviar({ t: "abrir", estado: abierto });
      const sigue = cadenaVigente(leerAlmacen(CLAVE_CADENA), Date.now());
      anotarPermisos([`permisos-cadena abre=sola sigue=${sigue ? "si" : "no"} faltan=${abierto.cola.length}`]);
      if (sigue) {
        cadena(true);
        enviar({ t: "empezar" });
      }
    })();
    return () => {
      vivo = false;
      clearTimeout(diagnostico);
    };
  }, [leer, cadena]);

  // Desde los ajustes de la neurona: la lista entera, con todo lo pedible aún sin conceder.
  useEffect(() => {
    const abrir = () => {
      void (async () => {
        const { plat, sesion, estados } = await leer();
        enviar({ t: "abrir", estado: abrirAsistente(plat, leerGuardadoPermisos(leerAlmacen(CLAVE_PERMISOS_INICIO)), true, estados, sesion) });
      })();
    };
    window.addEventListener(EVENTO_ABRIR_ASISTENTE, abrir);
    return () => window.removeEventListener(EVENTO_ABRIR_ASISTENTE, abrir);
  }, [leer]);

  // Al volver a la ventana (de Ajustes del Sistema, por ejemplo) se relee el estado real: la concesión se nota sola.
  useEffect(() => {
    if (!visible) return;
    let vivo = true;
    const tiempos: ReturnType<typeof setTimeout>[] = [];
    const leerYa = () => {
      void leer().then((l) => {
        if (vivo) enviar({ t: "estados", estados: l.estados });
      });
    };
    // (PRM1220C) En Android la web vuelve a la vista ANTES de que Kotlin reescriba el estado (onActivityResumed):
    // se relee al momento y otra vez al rato, para no quedarse con lo que había antes de ir a Ajustes.
    const releer = () => {
      leerYa();
      for (const ms of RELECTURAS_AL_VOLVER_MS) tiempos.push(setTimeout(leerYa, ms));
    };
    const seFue = () => {
      if (enCurso.current) Object.assign(enCurso.current, { salio: true, volvio: null });
    };
    const regreso = () => {
      const c = enCurso.current;
      if (c?.salio && c.volvio === null) c.volvio = Date.now();
      releer();
    };
    const alVolver = () => {
      if (document.visibilityState === "visible") regreso();
      else seFue();
    };
    window.addEventListener("blur", seFue);
    window.addEventListener("focus", regreso);
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      vivo = false;
      for (const t of tiempos) clearTimeout(t);
      window.removeEventListener("blur", seFue);
      window.removeEventListener("focus", regreso);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [visible, leer]);

  const pedir = useCallback(
    async (def: DefPermiso, e: EstadoAsistente) => {
      if (enCurso.current || !e.sistema) return;
      const accion = accionEn(e, def);
      if (accion === "guiar") {
        // Cuenta como visto (no vuelve a salir sola), nunca como concedido.
        guardar({ ...e, resultados: { ...e.resultados, [def.id]: "omitido" } });
        enviar({ t: "cerrar" });
        window.location.assign(RUTA_VPN_APARATO);
        return;
      }
      const c = { cancelada: false, salio: false, volvio: null as number | null };
      enCurso.current = c;
      enviar({ t: "pedir", id: def.id });
      const deps = { ...depsReales(), aceptarGratuito, vuelta: () => c.volvio, cancelada: () => c.cancelada };
      const t0 = Date.now();
      marcarPermisoEnMarcha(t0);
      const r = await pedirPermisoInicio(def.id, e.sistema, deps, accion);
      const l = await leer();
      if (!c.cancelada) anotarPermisos([lineaPaso(def.id, accion, r, Date.now() - t0)]);
      if (enCurso.current === c) marcarPermisoEnMarcha(null);
      enviar({ t: "estados", estados: l.estados });
      if (c.cancelada) return;
      enCurso.current = null;
      enviar({ t: "resultado", id: def.id, r });
    },
    [leer, aceptarGratuito],
  );

  /** La persona deja de esperar: la petición en curso ya no cuenta y se puede pedir otra. */
  const soltar = () => {
    if (estado.esperando && !esperaSinRespuesta(estado)) return;
    if (enCurso.current) enCurso.current.cancelada = true;
    enCurso.current = null;
    marcarPermisoEnMarcha(null);
  };

  // (PIN1224A) Lo contestado se guarda al momento, no solo al cerrar.
  useEffect(() => {
    if (!visible) return;
    guardar(estado);
    // (PIN1224C) Cada respuesta alarga la vigencia de la cadena.
    if (automatico) escribirAlmacen(CLAVE_CADENA, String(Date.now()));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo cambia lo guardado cuando cambian estos dos.
  }, [visible, estado.resultados, estado.avisos]);

  // (PIN1224A) La cadena: el siguiente se pide solo, con esta ventana delante y sin nada pendiente.
  useEffect(() => {
    if (!automatico || !turno) return;
    const d = siguienteAutomatico(estado);
    if (!d) return;
    const reloj = setInterval(() => {
      if (enCurso.current || !delante()) return;
      clearInterval(reloj);
      void pedir(d, estado);
    }, PAUSA_ENTRE_PERMISOS_MS);
    return () => clearInterval(reloj);
  }, [automatico, turno, estado, pedir]);

  const cerrar = () => {
    soltar();
    guardar(estado);
    cadena(false);
    anotarPermisos(lineasLista(estado.lista.map((d) => d.id), estado.estados));
    enviar({ t: "cerrar" });
  };

  if (estado.fase === "oculto" || !estado.sistema || !turno) return null;
  return (
    <ListaPermisos
      estado={estado}
      onEmpezar={() => {
        cadena(true);
        enviar({ t: "empezar" });
      }}
      onOmitir={() => {
        soltar();
        enviar({ t: "omitir" });
      }}
      onOmitirTodo={() => {
        soltar();
        enviar({ t: "omitir-todo" });
      }}
      automatico={automatico}
      onAutomatico={cadena}
      onPedir={(d) => void pedir(d, estado)}
      onCerrar={cerrar}
      onTerminos={terminos?.responder}
    />
  );
}
