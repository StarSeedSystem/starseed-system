/**
 * conectores/conector-reticulum — StarSeed dentro de la red Reticulum (DSM1222 · 2026-12-22).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Reticulum une medios distintos (Wi‑Fi, LoRa, HaLow, internet) en una sola malla cifrada de punta a
 * punta: un nodo intermedio pasa los datos de un medio a otro sin poder leerlos. Este conector lo
 * enchufa al registro como un medio más, con el motor inyectado (`motor-reticulum.ts`). El lector propio
 * de cabeceras y tramas (`reticulum-paquete.ts`, `reticulum-trama.ts`) sigue para diagnóstico y serie.
 *
 * Reglas:
 *  · APAGADO de fábrica: nada arranca ni se anuncia hasta que alguien llama a `arrancar()`.
 *  · El anuncio es público en toda la malla, así que no lleva nombre, cuenta ni aparato. A quién
 *    pertenece una dirección solo se sabe por `vinculos`, que se llenan al emparejar.
 *  · La dirección de vuelta de una trama la DECLARA quien envía: sirve para contestar, nunca para dar
 *    permisos. Quién es de verdad lo demuestra la capa sellada del OS, igual que en los demás medios.
 *  · Un medio que falla tres veces seguidas se apaga y lo dice; los demás siguen.
 *  · Nada lanza hacia arriba (contrato `ConectorMedio`).
 */

import type { AlcanceEnlace, EnlaceDisponible } from "@/lib/malla/eleccion-enlace";
import { fichaDeTipo } from "./fichas";
import {
  abrirTrama, aHex, CABECERA_TRAMA, deHex, envolver, MAX_PAQUETE,
  type EventoMotor, type MotorReticulum, type RutaMotor,
} from "./motor-reticulum";
import type { ConectorMedio } from "./tipos";

export const PREFIJO_RETICULUM = "reticulum:";
/** Por malla lenta un archivo grande tarda horas: tope prudente, se puede cambiar. */
export const MAX_RECURSO_BYTES = 256 * 1024;
export const FALLOS_PARA_APAGAR = 3;

export interface OpcionesReticulum {
  /** Crea el motor. Se llama una sola vez, al arrancar. */
  crearMotor: () => Promise<MotorReticulum>;
  /** Dirección Reticulum (32 hex) → a qué aparato o persona emparejada corresponde. */
  vinculos?: () => Record<string, AlcanceEnlace>;
  maxRecursoBytes?: number;
  /** Cuánto se espera a que la malla conteste por dónde se llega a alguien. */
  esperaRutaMs?: number;
}

export interface EstadoMedioReticulum {
  url: string;
  conectado: boolean;
  fallos: number;
  /** Motivo si se apagó solo tras varios fallos. */
  apagadoPor?: string;
}

export interface ConectorReticulum extends ConectorMedio {
  /** Arranca el motor y crea la dirección propia. false si no se pudo. */
  arrancar(): Promise<boolean>;
  /** Dirección propia (32 hex) para enseñarla en un código QR; null si está apagado. */
  direccion(): string | null;
  medios(): EstadoMedioReticulum[];
  detener(): Promise<void>;
}

const esUrlNodo = (s: string) => /^wss?:\/\/[^\s]+$/i.test(s);

export function crearConectorReticulum(op: OpcionesReticulum): ConectorReticulum {
  const tope = op.maxRecursoBytes ?? MAX_RECURSO_BYTES;
  const oyentes = new Set<(id: string, d: string | ArrayBuffer) => void>();
  const medios = new Map<string, EstadoMedioReticulum>();
  let motor: MotorReticulum | null = null;
  let propia: Uint8Array | null = null;
  let arranque: Promise<boolean> | null = null;

  const repartir = (b: Uint8Array) => {
    const t = abrirTrama(b);
    if (!t) return;
    for (const cb of Array.from(oyentes)) {
      try {
        cb(PREFIJO_RETICULUM + t.origen, t.datos);
      } catch {
        /* un oyente roto no afecta a los demás */
      }
    }
  };

  async function leerRecurso(ev: { resource: { totalBytes: bigint; claim(): { tag: string; data: unknown } } }): Promise<void> {
    if (ev.resource.totalBytes > BigInt(tope + CABECERA_TRAMA)) return;
    const flujo = ev.resource.claim();
    if (flujo.tag !== "Claimed") return;
    const trozos: Uint8Array[] = [];
    let n = 0;
    for await (const t of flujo.data as AsyncIterable<Uint8Array>) {
      trozos.push(t);
      n += t.length;
      if (n > tope + CABECERA_TRAMA) return;
    }
    const todo = new Uint8Array(n);
    let i = 0;
    for (const t of trozos) {
      todo.set(t, i);
      i += t.length;
    }
    repartir(todo);
  }

  async function escuchar(m: MotorReticulum): Promise<void> {
    const c = m.claimEvents();
    if (c.tag !== "Claimed") return;
    try {
      for await (const ev of c.data as AsyncIterable<EventoMotor>) {
        if (ev.tag === "SingleDelivery") repartir((ev.data as { plaintext: Uint8Array }).plaintext);
        else if (ev.tag === "ResourceAvailable") void leerRecurso(ev.data as Parameters<typeof leerRecurso>[0]).catch(() => {});
      }
    } catch {
      /* el motor se paró */
    }
  }

  async function arrancarDeVerdad(): Promise<boolean> {
    let m: MotorReticulum | null = null;
    try {
      m = await op.crearMotor();
      const d = m.registerSingleDestination({ appName: "starseed", aspects: ["malla"] });
      if (d.tag !== "Registered") throw new Error(d.tag);
      const dir = d.data as Uint8Array;
      const r = await m.setDestinationResourceStrategy(dir, {
        tag: "Accept",
        data: { maximumUncompressedBytes: tope + CABECERA_TRAMA, acceptCompressed: true },
      });
      if (r.tag !== "Succeeded") throw new Error(r.data.tag);
      motor = m;
      propia = dir;
      void escuchar(m);
      return true;
    } catch {
      await m?.stop().catch(() => {});
      return false;
    }
  }

  function rutas(): RutaMotor[] {
    const s = motor?.hostSnapshot();
    if (!s || s.tag !== "Captured") return [];
    return (s.data as { routes: RutaMotor[] }).routes;
  }

  const hayRuta = (hex: string) => rutas().some((r) => aHex(r.destination) === hex);

  /**
   * Quien se conectó después de un anuncio no conoce la ruta (visto en la prueba real: el otro lado recibía pero no
   * podía contestar). Se pregunta a la malla y se espera la respuesta un momento.
   */
  async function asegurarRuta(m: MotorReticulum, dir: Uint8Array): Promise<boolean> {
    const hex = aHex(dir);
    if (hayRuta(hex)) return true;
    if ((await m.requestPath(dir)).tag !== "Succeeded") return false;
    const fin = Date.now() + (op.esperaRutaMs ?? 5_000);
    while (!hayRuta(hex)) {
      if (Date.now() >= fin || motor !== m) return false;
      await new Promise((r) => setTimeout(r, 100));
    }
    return true;
  }

  async function conectarNodo(url: string): Promise<boolean> {
    const e = medios.get(url) ?? { url, conectado: false, fallos: 0 };
    medios.set(url, e);
    if (e.conectado) return true;
    if (e.apagadoPor || !motor || !propia) return false;
    let motivo = "";
    try {
      const r = await motor.attachInterface({ tag: "WebSocketClient", data: { target: url, framing: "Auto" } });
      if (r.tag === "Succeeded") {
        e.conectado = true;
        e.fallos = 0;
        await motor.announce(propia);
        return true;
      }
      motivo = r.data.tag;
    } catch (err) {
      motivo = err instanceof Error ? err.message : "error";
    }
    e.fallos++;
    if (e.fallos >= FALLOS_PARA_APAGAR) e.apagadoPor = `falló ${e.fallos} veces seguidas (${motivo})`;
    return false;
  }

  const con: ConectorReticulum = {
    id: "reticulum",
    tipo: "reticulum",
    etiqueta: "Red Reticulum",
    arrancar() {
      if (motor) return Promise.resolve(true);
      arranque ??= arrancarDeVerdad().finally(() => {
        arranque = null;
      });
      return arranque;
    },
    direccion: () => (propia ? aHex(propia) : null),
    medios: () => Array.from(medios.values(), (m) => ({ ...m })),
    async descubrir() {
      try {
        const vinculos = op.vinculos?.() ?? {};
        const out: EnlaceDisponible[] = [];
        for (const r of rutas()) {
          const hex = aHex(r.destination);
          const alcanza = vinculos[hex];
          if (!alcanza) continue; // otra gente de la red: se ve la ruta, no se inventa quién es
          out.push({
            id: PREFIJO_RETICULUM + hex,
            tipo: "reticulum",
            etiqueta: `Red Reticulum · ${r.hops} ${r.hops === 1 ? "salto" : "saltos"}`,
            alcanza,
            abierto: true,
            sinInternet: false, // el motor no dice por qué medios pasa la ruta: no se promete
            maxBytes: tope,
            admite: { mensaje: true, archivo: true, flujo: false },
            cifrado: "cifrado",
          });
        }
        return out;
      } catch {
        return [];
      }
    },
    /** `ws(s)://…` = conectar con un nodo; 32 hex = buscar la ruta hacia esa dirección. */
    async enlazar(destino) {
      try {
        if (esUrlNodo(destino)) return await conectarNodo(destino);
        const dir = deHex(destino.replace(PREFIJO_RETICULUM, ""));
        if (!dir || !motor) return false;
        return await asegurarRuta(motor, dir);
      } catch {
        return false;
      }
    },
    async enviar(enlaceId, datos) {
      const dir = enlaceId.startsWith(PREFIJO_RETICULUM) ? deHex(enlaceId.slice(PREFIJO_RETICULUM.length)) : null;
      if (!dir || !motor || !propia) return false;
      const m = motor;
      try {
        const trama = envolver(propia, datos);
        if (trama.length > tope + CABECERA_TRAMA) return false;
        if (!(await asegurarRuta(m, dir))) return false;
        if (trama.length <= MAX_PAQUETE) return (await m.sendSinglePacket(dir, trama)).tag === "Succeeded";
        const l = await m.establishLink(dir);
        if (l.tag !== "Succeeded") return false;
        const enlace = (l.data.data as { linkId: Uint8Array }).linkId;
        try {
          return (await m.sendResource(enlace, trama)).tag === "Succeeded";
        } finally {
          await m.closeLink(enlace).catch(() => {});
        }
      } catch {
        return false;
      }
    },
    alRecibir(cb) {
      oyentes.add(cb);
      return () => {
        oyentes.delete(cb);
      };
    },
    cerrar(enlaceId) {
      if (!enlaceId) void con.detener(); // una ruta suelta no se cierra: Reticulum no mantiene sesión por destino
    },
    async detener() {
      const m = motor;
      motor = null;
      propia = null;
      medios.clear();
      await m?.stop().catch(() => {});
    },
    ficha: (enlace) => fichaDeTipo("reticulum", enlace),
  };
  return con;
}
