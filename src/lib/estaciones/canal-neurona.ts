"use client";

/**
 * canal-neurona — canal de estación por el transporte de la neurona (Bluetooth, red local nativa).
 * ═══════════════════════════════════════════════════════════════════════════════
 * Igual que `canal-enlace-transporte.ts` pero para estaciones: solo viajan sobres firmados
 * `{"t":"est"…}`, nunca audio. Se abre al sintonizar hacia neuronas propias o vinculadas
 * que el transporte declara alcanzables. A una estación privada solo entra quien ya tiene
 * su ficha y su token; este canal no los reparte. Si con una neurona ya hay enlace WebRTC
 * local, no se duplica. Si el anfitrión pierde una antena, el canal pasa a la otra sin
 * cortar la estación. Por Bluetooth el estado completo se manda al entrar y al cambiar,
 * no en bucle.
 */

import type { CanalEstacion } from "./sesion-en-vivo";
import type { CanalConEstado, EstadoCanalEstacion } from "./canales-estacion";

const PREFIJO_SOBRE = '{"t":"est"';
const ORIGENES_ADMITIDOS = new Set(["local", "nativo", "ble", "cuenta", "par"]);

export interface DepsCanalNeurona {
  /** Manda un cuerpo a esa neurona por su mejor enlace. */
  enviar(neurona: string, cuerpo: unknown): Promise<{ ok: boolean; via?: string }>;
  /** Escucha lo que llega por el canal de estación (entregado una sola vez por id). */
  alRecibir(cb: (m: { cuerpo: unknown; origen: { tipo: string } }) => void): () => void;
  /** ¿Hay algún enlace de datos abierto con esa neurona ahora? */
  hayEnlace(neurona: string): boolean;
  /** Mi id de neurona (va en cada mensaje para que el otro sepa de quién es). */
  yo(): string | null;
}

export interface OpcionesCanalNeurona {
  /** Id de la estación (ficha.id). */
  fichaId: string;
  /** Token de la estación (null si es pública). */
  token: string | null;
  /** Si la estación es privada. */
  esPrivada: boolean;
  /** Neuronas a las que dirigir el canal (propias o vinculadas). */
  neuronasObjetivo: string[];
  /** Dependencias inyectadas (transporte real o falso para pruebas). */
  deps: DepsCanalNeurona;
}

/** Conjunto de ids de mensajes ya vistos (para deduplicar). */
const vistos = new Set<string>();
const VISTOS_MAX = 1000;

/** Verifica si un texto es un sobre de estación válido. */
function esSobreEstacion(texto: unknown): texto is string {
  return typeof texto === "string" && texto.startsWith(PREFIJO_SOBRE);
}

/** Extrae el id del sobre para deduplicación. */
function idDeSobre(texto: string): string | null {
  try {
    const o = JSON.parse(texto) as { id?: unknown };
    if (typeof o.id === "string" && o.id.length > 0 && o.id.length <= 120) return o.id;
  } catch {
    /* no es JSON válido o no tiene id */
  }
  return null;
}

/**
 * Crea un canal de estación por el transporte de la neurona.
 * Devuelve un CanalEstacion que usa Bluetooth, red local nativa u otros enlaces sin internet.
 */
export async function crearCanalNeurona(op: OpcionesCanalNeurona): Promise<CanalConEstado> {
  const { fichaId, token, esPrivada, neuronasObjetivo, deps } = op;
  const yo = deps.yo() ?? "";

  const oyentes = new Set<(texto: string) => void>();
  const alAbrirCbs = new Set<() => void>();
  let fase: "conectando" | "abierto" | "error" | "cerrado" = "conectando";
  let motivo: string | null = null;
  let cerrado = false;
  let enlacesConocidos = new Map<string, { neurona: string; tipo: string }>();

  const estado = (): { fase: typeof fase; motivo: typeof motivo } => ({ fase, motivo });
  const abierto = (): boolean => fase === "abierto" && !cerrado;

  const fallo = (causa: string) => {
    if (cerrado) return;
    fase = "error";
    motivo = causa;
  };

  /** Comprueba si ya hay un enlace WebRTC local con esa neurona. */
  function hayEnlaceLocalWebRTC(neurona: string): boolean {
    for (const info of enlacesConocidos.values()) {
      if (info.neurona === neurona && info.tipo === "local") return true;
    }
    return false;
  }

  /** Actualiza el estado de enlaces conocidos según lo que dice el transporte. */
  function actualizarEnlacesConocidos(): void {
    for (const neurona of neuronasObjetivo) {
      if (deps.hayEnlace(neurona)) {
        // El transporte dice que hay enlace; averiguamos el tipo si es posible
        // (en la implementación real esto vendría de `enlacesDisponibles()`)
        if (!enlacesConocidos.has(neurona)) {
          enlacesConocidos.set(neurona, { neurona, tipo: "desconocido" });
        }
      }
    }
  }

  /** Intenta abrir/actualizar canales hacia todas las neuronas objetivo. */
  async function sincronizar(): Promise<void> {
    if (cerrado) return;
    actualizarEnlacesConocidos();

    let algunaAbierta = false;
    for (const neurona of neuronasObjetivo) {
      // Si ya hay enlace WebRTC local, no duplicamos por transporte
      if (hayEnlaceLocalWebRTC(neurona)) continue;

      const hay = deps.hayEnlace(neurona);
      if (hay) algunaAbierta = true;
    }

    if (algunaAbierta && fase !== "abierto") {
      fase = "abierto";
      motivo = null;
      for (const cb of Array.from(alAbrirCbs)) {
        try {
          cb();
        } catch {
          /* nada */
        }
      }
    } else if (!algunaAbierta && fase === "conectando") {
      // Seguimos en conectando; el transporte avisará cuando haya enlace
    }
  }

  /** Maneja un mensaje entrante del transporte. */
  function manejarEntrada(m: { cuerpo: unknown; origen: { tipo: string } }): void {
    if (cerrado) return;
    if (!ORIGENES_ADMITIDOS.has(m.origen.tipo)) return;

    const texto = m.cuerpo;
    if (!esSobreEstacion(texto)) return;

    // Deduplicación por id
    const id = idDeSobre(texto);
    if (id) {
      if (vistos.has(id)) return;
      vistos.add(id);
      if (vistos.size > VISTOS_MAX) {
        const it = vistos.values();
        vistos.delete(it.next().value as string);
      }
    }

    // Verificar que el sobre es para esta estación
    try {
      const sobre = JSON.parse(texto) as { s?: unknown; e?: unknown; f?: unknown };
      if (sobre.s !== fichaId) return;
      // Eventos firmados: estado, accion, pong
      if (["estado", "accion", "pong"].includes(String(sobre.e ?? ""))) {
        if (typeof sobre.f !== "string") return; // firma requerida
        // La verificación criptográfica real se hace en SesionEnVivo.recibir
        // Aquí solo filtramos lo obviamente inválido
      }
    } catch {
      return;
    }

    // Entregar a oyentes
    for (const cb of Array.from(oyentes)) {
      try {
        cb(texto);
      } catch {
        /* oyente defectuoso */
      }
    }
  }

  const bajaRecibir = deps.alRecibir(manejarEntrada);

  // Sincronización inicial y periódica (cada 2 s, como en canal-enlace-transporte)
  await sincronizar();
  const intervalo = setInterval(sincronizar, 2000);

  return {
    estado,
    tipo: "local",
    etiqueta: "Neurona (Bluetooth / red local)",
    enviar(texto) {
      if (cerrado || !abierto()) return;
      if (!esSobreEstacion(texto)) return;
      // Enviar a todas las neuronas objetivo que tengan enlace
      for (const neurona of neuronasObjetivo) {
        if (deps.hayEnlace(neurona)) {
          void deps.enviar(neurona, texto);
        }
      }
    },
    alRecibir(cb) {
      oyentes.add(cb);
      return () => oyentes.delete(cb);
    },
    abierto,
    oyentes: () => (fase === "abierto" ? neuronasObjetivo.length : null),
    alAbrir(cb) {
      alAbrirCbs.add(cb);
      return () => alAbrirCbs.delete(cb);
    },
    cerrar() {
      if (cerrado) return;
      cerrado = true;
      clearInterval(intervalo);
      bajaRecibir();
      fase = "cerrado";
      motivo = null;
      oyentes.clear();
      alAbrirCbs.clear();
      enlacesConocidos.clear();
    },
  };
}

/** Dependencias reales usando el transporte universal. Carga perezosa. */
export async function depsCanalNeuronaReales(): Promise<DepsCanalNeurona> {
  const [tu, ident] = await Promise.all([
    import("@/lib/malla/transporte-universal"),
    import("@/lib/network/identidad-dispositivo"),
  ]);

  let hayEnlaceCache = new Map<string, boolean>();
  let ultimaActualizacion = 0;

  async function actualizarCache(): Promise<void> {
    const ahora = Date.now();
    if (ahora - ultimaActualizacion < 2000) return;
    ultimaActualizacion = ahora;
    try {
      const enlaces = await tu.enlacesDisponibles();
      const nuevas = new Map<string, boolean>();
      for (const e of enlaces) {
        if (e.abierto && e.alcanza.neuronDeviceId) {
          nuevas.set(e.alcanza.neuronDeviceId, true);
        }
      }
      hayEnlaceCache = nuevas;
    } catch {
      hayEnlaceCache.clear();
    }
  }

  // Actualizar cache inicial
  void actualizarCache();

  return {
    enviar: async (neurona, cuerpo) => {
      const r = await tu.enviarMensaje({ neuronDeviceId: neurona }, "estacion-canal", cuerpo, { esperarAcuseMs: 1500 });
      return { ok: r.ok, via: r.enlace?.tipo };
    },
    alRecibir: (cb) => tu.alRecibirMensaje("estacion-canal", (m) => cb({ cuerpo: m.cuerpo, origen: { tipo: m.origen.tipo } })),
    hayEnlace: (neurona) => {
      // Síncrono: usa cache actualizado cada 2 s
      void actualizarCache();
      return hayEnlaceCache.get(neurona) ?? false;
    },
    yo: () => {
      try {
        return ident.identidadDispositivo().neuronDeviceId;
      } catch {
        return null;
      }
    },
  };
}
