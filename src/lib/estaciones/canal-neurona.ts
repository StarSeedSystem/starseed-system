"use client";

/**
 * canal-neurona — canal de estación por el transporte de la neurona (Bluetooth, red local nativa, malla).
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 * Cubre ES-02 y ES-10. Lleva solo sobres firmados {"t":"est"…}, nunca audio. Se abre al sintonizar
 * hacia las neuronas propias o vinculadas que el transporte declara alcanzables. A una estación
 * privada solo entra quien ya tiene su ficha y su token; este canal no los reparte. Si con una
 * neurona ya hay enlace WebRTC local, no se duplica. Si el anfitrión pierde una antena, el canal
 * pasa a la otra sin cortar la estación. Por Bluetooth el estado completo se manda al entrar y al
 * cambiar, no en bucle.
 */

import type { CanalEstacion, TipoCanal } from "./sesion-en-vivo";
import { enlacesDisponibles, alRecibirMensaje, enviarMensaje, type EnlaceDisponible } from "@/lib/malla/transporte-universal";
import { identidadDispositivo } from "@/lib/network/identidad-dispositivo";
import { verificar, aBase64Url } from "./cripto-estacion";

const CANAL_ESTACION = "estacion";
const PREFIJO_EST = '{"t":"est"';
const REPETICION_ESTADO_MS = 30_000;
const CADUCIDAD_PRESENCIA_MS = 30_000;

export interface DepsCanalNeurona {
  neuronasAlcanzables(): Promise<string[]>;
  enviar(neurona: string, cuerpo: unknown): Promise<{ ok: boolean; via?: string }>;
  alRecibir(cb: (m: { cuerpo: unknown; origen: { tipo: string; neurona: string } }) => void): () => void;
  hayEnlaceLocal(neurona: string): Promise<boolean>;
  yo(): string | null;
  ahora?(): number;
  esperar?(ms: number): Promise<void>;
}

let depsCache: Promise<DepsCanalNeurona> | null = null;

async function obtenerDeps(): Promise<DepsCanalNeurona> {
  if (!depsCache) {
    depsCache = (async () => {
      return {
        neuronasAlcanzables: async () => {
          const enlaces = await enlacesDisponibles();
          return enlaces
            .filter((e: EnlaceDisponible) => e.alcanza.neuronDeviceId && e.abierto)
            .map((e: EnlaceDisponible) => e.alcanza.neuronDeviceId!);
        },
        enviar: async (neurona, cuerpo) => {
          const r = await enviarMensaje({ neuronDeviceId: neurona }, CANAL_ESTACION, cuerpo, { esperarAcuseMs: 1500 });
          return { ok: r.ok, via: r.enlace?.tipo };
        },
        alRecibir: (cb) => alRecibirMensaje(CANAL_ESTACION, (m) => cb({ cuerpo: m.cuerpo, origen: { tipo: m.origen.tipo, neurona: m.origen.syncDeviceId ?? "" } })),
        hayEnlaceLocal: async (neurona) => {
          try {
            const { enlaceVivoMasNuevoCon } = await import("@/lib/malla/registro-enlaces-locales");
            return !!enlaceVivoMasNuevoCon(neurona);
          } catch {
            return false;
          }
        },
        yo: () => {
          try {
            return identidadDispositivo().neuronDeviceId;
          } catch {
            return null;
          }
        },
        ahora: () => Date.now(),
        esperar: (ms: number) => new Promise((r) => setTimeout(r, ms)),
      };
    })();
  }
  return depsCache!;
}

interface NeuronaConocida {
  id: string;
  ultimoEnvioEstado: number;
  enlaceTipo: string | null;
  presenciaRecibida: number;
}

export interface OpcionesCanalNeurona {
  intervaloRefrescoMs?: number;
}

export async function crearCanalNeurona(
  sesionId: string,
  privada: boolean,
  token: string | null,
  fichaPk?: CryptoKey | null,
  opciones: OpcionesCanalNeurona = {},
): Promise<CanalEstacion> {
  const deps = await obtenerDeps();
  const ahora = deps.ahora ?? (() => Date.now());
  const esperar = deps.esperar ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const intervaloRefresco = opciones.intervaloRefrescoMs ?? 5_000;

  const oyentes = new Set<(texto: string) => void>();
  const alAbrirCbs = new Set<() => void>();
  const neuronas = new Map<string, NeuronaConocida>();
  let cerrado = false;
  let fase: "conectando" | "abierto" | "cerrado" = "conectando";
  let pulso: ReturnType<typeof setInterval> | null = null;
  let refresco: ReturnType<typeof setTimeout> | null = null;

  const leerEstado = (): { fase: "conectando" | "abierto" | "cerrado"; motivo: string | null } => ({
    fase,
    motivo: fase === "conectando" ? "conectando con transporte de neurona" : null,
  });

  const abierto = (): boolean => fase === "abierto" && !cerrado;

  const notificarApertura = () => {
    for (const cb of Array.from(alAbrirCbs)) {
      try {
        cb();
      } catch {
        /* nada */
      }
    }
  };

  const entregar = (texto: string) => {
    for (const cb of Array.from(oyentes)) {
      try {
        cb(texto);
      } catch {
        /* nada */
      }
    }
  };

  const esSobreEstacionValido = (texto: string): boolean => {
    if (typeof texto !== "string" || !texto.startsWith(PREFIJO_EST)) return false;
    try {
      const msg = JSON.parse(texto);
      return msg.t === "est" && msg.s === sesionId;
    } catch {
      return false;
    }
  };

  let fichaPkB64: string | null = null;
  if (fichaPk) {
    try {
      fichaPkB64 = aBase64Url(await globalThis.crypto.subtle.exportKey("raw", fichaPk));
    } catch {
      fichaPkB64 = null;
    }
  }

  const verificarFirma = async (texto: string): Promise<boolean> => {
    if (!privada || !fichaPkB64) return true;
    try {
      const msg = JSON.parse(texto);
      if (msg.e === "estado" || msg.e === "accion" || msg.e === "pong") {
        if (typeof msg.f !== "string") return false;
        const carga = msg.x ?? msg.d;
        if (typeof carga !== "string") return false;
        return await verificar(fichaPkB64, `${msg.s}\n${msg.e}\n${carga}`, msg.f);
      }
      return true;
    } catch {
      return false;
    }
  };

  const mandarEstadoCompleto = async (neuronaId: string, forzar = false) => {
    const n = neuronas.get(neuronaId);
    if (!n) return;
    const ahoraMs = ahora();
    if (!forzar && ahoraMs - n.ultimoEnvioEstado < REPETICION_ESTADO_MS) return;
    // Notificar a la sesión que debe enviar estado completo por este canal
    notificarApertura();
    n.ultimoEnvioEstado = ahoraMs;
  };

  const refrescarNeuronas = async () => {
    if (cerrado) return;
    try {
      const alcanzables = await deps.neuronasAlcanzables();
      const yo = deps.yo();
      for (const id of alcanzables) {
        if (id === yo) continue;
        if (await deps.hayEnlaceLocal(id)) continue; // ya tenemos enlace WebRTC local, no duplicar
        if (!neuronas.has(id)) {
          // Por Bluetooth/nativo: detectar tipo de enlace con un ping
          const r = await deps.enviar(id, { t: "ping" });
          const enlaceTipo = r.via ?? null;
          neuronas.set(id, {
            id,
            ultimoEnvioEstado: 0,
            enlaceTipo,
            presenciaRecibida: ahora(),
          });
          // Por Bluetooth/nativo: mandar estado completo al entrar
          if (enlaceTipo && (enlaceTipo === "ble" || enlaceTipo === "nativo")) {
            await mandarEstadoCompleto(id, true);
          }
        } else {
          neuronas.get(id)!.presenciaRecibida = ahora();
        }
      }
      // Limpiar neuronas que ya no son alcanzables o cuya presencia caducó
      const ahoraMs = ahora();
      for (const [id, n] of Array.from(neuronas.entries())) {
        if (!alcanzables.includes(id) || ahoraMs - n.presenciaRecibida > CADUCIDAD_PRESENCIA_MS) {
          neuronas.delete(id);
        }
      }
    } catch {
      /* sin transporte disponible */
    }
    if (!cerrado) {
      refresco = setTimeout(refrescarNeuronas, intervaloRefresco);
    }
  };

  const bajaRecibir = deps.alRecibir((m) => {
    if (cerrado) return;
    const origen = m.origen;
    if (!ORIGENES_ADMITIDOS.has(origen.tipo)) return;
    const cuerpo = m.cuerpo;
    if (typeof cuerpo !== "string") return;
    if (!esSobreEstacionValido(cuerpo)) return;
    // Solo de neuronas que conocemos
    if (!neuronas.has(origen.neurona)) return;
    // Verificar firma si es privada (asíncrono, pero no bloquea)
    void (async () => {
      const firmaOk = await verificarFirma(cuerpo);
      if (!firmaOk) return;
      // Actualizar tipo de enlace conocido si no lo teníamos
      const n = neuronas.get(origen.neurona);
      if (n && !n.enlaceTipo) n.enlaceTipo = origen.tipo;
      entregar(cuerpo);
    })();
  });

  const ORIGENES_ADMITIDOS = new Set(["ble", "nativo", "cuenta", "local", "par"]);

  // Cuando se añade una neurona nueva por Bluetooth/nativo, notificar a la sesión para estado completo
  const originalSet = neuronas.set.bind(neuronas);
  neuronas.set = (id: string, value: NeuronaConocida) => {
    const esNueva = !neuronas.has(id);
    const resultado = originalSet(id, value);
    if (esNueva && (value.enlaceTipo === "ble" || value.enlaceTipo === "nativo")) {
      notificarApertura();
    }
    return resultado;
  };

  // Iniciar
  fase = "abierto";
  notificarApertura();
  await refrescarNeuronas();
  pulso = setInterval(refrescarNeuronas, REPETICION_ESTADO_MS);

  return {
    tipo: "neurona" as TipoCanal,
    etiqueta: "Neurona (Bluetooth / red local / malla)",
    enviar(texto) {
      if (cerrado || !abierto()) return;
      if (typeof texto !== "string" || !texto.startsWith(PREFIJO_EST)) return;
      // Difundir a todas las neuronas conocidas
      for (const id of Array.from(neuronas.keys())) {
        void deps.enviar(id, JSON.parse(texto)).catch(() => undefined);
      }
    },
    alRecibir(cb) {
      oyentes.add(cb);
      return () => oyentes.delete(cb);
    },
    abierto,
    oyentes: () => neuronas.size,
    alAbrir(cb) {
      alAbrirCbs.add(cb);
      return () => alAbrirCbs.delete(cb);
    },
    cerrar() {
      if (cerrado) return;
      cerrado = true;
      if (pulso) clearInterval(pulso);
      if (refresco) clearTimeout(refresco);
      bajaRecibir();
      neuronas.clear();
      oyentes.clear();
      alAbrirCbs.clear();
      fase = "cerrado";
    },
  };
}

export type { CanalEstacion } from "./sesion-en-vivo";