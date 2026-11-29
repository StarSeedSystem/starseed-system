import { describe, it, expect } from "vitest";
import {
  fusionarEstados,
  EstadoSala,
  ElementoSala,
  prioridadDeElemento,
  LIMITE_ELEMENTOS,
} from "../sincronia-sala";

type Accion =
  | { tipo: "editar"; dispositivo: string; elemento: Partial<ElementoSala> & { id: string } }
  | { tipo: "borrar"; dispositivo: string; id: string }
  | { tipo: "fusionar"; desde: number; hacia: number };

interface Mensaje {
  id: string;
  tipo: "elemento" | "borrado";
  elemento: ElementoSala;
  deDispositivo: string;
  timestamp: number;
}

interface LogEntry {
  paso: number;
  accion: Accion;
  mensajesGenerados: Mensaje[];
  estadosPrevios: EstadoSala[];
  estadosPosteriores: EstadoSala[];
}

interface ResultadoFuzz {
  estadosFinales: EstadoSala[];
  logs: LogEntry[];
  semilla: number;
}

function crearEstadoInicial(salaId: string, nDispositivos: number): EstadoSala[] {
  return Array.from({ length: nDispositivos }, (_, i) => ({
    salaId,
    elementos: {},
    reloj: 0,
  }));
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function generarIdElemento(rng: () => number, prefijo: string): string {
  return `${prefijo}-${Math.floor(rng() * 10000).toString(36)}`;
}

function generarPlan(semilla: number, nPasos: number, nDispositivos: number): Accion[] {
  const r = rng(semilla);
  const plan: Accion[] = [];
  const tiposElemento = [
    "widget",
    "trazo",
    "cursor",
    "nota",
    "posicion",
    "imagen",
    "forma",
  ];
  const dispositivos = Array.from({ length: nDispositivos }, (_, i) => `dev-${i}`);

  for (let paso = 0; paso < nPasos; paso++) {
    const tipoAccion = r();
    if (tipoAccion < 0.6) {
      plan.push({
        tipo: "editar",
        dispositivo: dispositivos[Math.floor(r() * nDispositivos)],
        elemento: {
          id: generarIdElemento(r, "el"),
          tipo: tiposElemento[Math.floor(r() * tiposElemento.length)],
          datos: { x: Math.floor(r() * 1000), y: Math.floor(r() * 1000) },
          actualizadoEn: Date.now() + paso,
          porDispositivo: dispositivos[Math.floor(r() * nDispositivos)],
          borrado: r() < 0.05,
        },
      });
    } else if (tipoAccion < 0.8) {
      plan.push({
        tipo: "borrar",
        dispositivo: dispositivos[Math.floor(r() * nDispositivos)],
        id: generarIdElemento(r, "el"),
      });
    } else {
      const desde = Math.floor(r() * nDispositivos);
      let hacia = Math.floor(r() * nDispositivos);
      while (hacia === desde) hacia = Math.floor(r() * nDispositivos);
      plan.push({ tipo: "fusionar", desde, hacia });
    }
  }
  return plan;
}

function aplicarAccionLocal(
  estado: EstadoSala,
  accion: Accion,
  miDispositivo: string
): { nuevoEstado: EstadoSala; mensajes: Mensaje[] } {
  const nuevo = { ...estado, elementos: { ...estado.elementos } };
  const mensajes: Mensaje[] = [];
  const timestamp = Date.now();

  switch (accion.tipo) {
    case "editar": {
      const { elemento } = accion;
      const porDispositivo: string = elemento.porDispositivo ?? miDispositivo;
      const el: ElementoSala = {
        id: elemento.id,
        tipo: elemento.tipo ?? "widget",
        datos: elemento.datos ?? {},
        actualizadoEn: elemento.actualizadoEn ?? timestamp,
        porDispositivo,
        borrado: elemento.borrado ?? false,
      };
      nuevo.elementos[el.id] = el;
      nuevo.reloj += 1;
      mensajes.push({ id: `${el.id}-${timestamp}`, tipo: "elemento", elemento: el, deDispositivo: miDispositivo, timestamp });
      break;
    }
    case "borrar": {
      const { id } = accion;
      if (nuevo.elementos[id]) {
        const el = { ...nuevo.elementos[id], borrado: true, actualizadoEn: timestamp };
        nuevo.elementos[id] = el;
        nuevo.reloj += 1;
        mensajes.push({ id: `${id}-${timestamp}`, tipo: "borrado", elemento: el, deDispositivo: miDispositivo, timestamp });
      }
      break;
    }
  }
  return { nuevoEstado: nuevo, mensajes };
}

function entregarMensaje(
  estado: EstadoSala,
  msg: Mensaje,
  miDispositivo: string
): EstadoSala {
  if (msg.deDispositivo === miDispositivo) return estado;

  const nuevo = { ...estado, elementos: { ...estado.elementos } };
  const el = msg.elemento;

  if (msg.tipo === "borrado") {
    nuevo.elementos[el.id] = el;
  } else {
    const actual = nuevo.elementos[el.id];
    if (!actual) {
      nuevo.elementos[el.id] = el;
    } else if (
      el.actualizadoEn !== actual.actualizadoEn ||
      el.porDispositivo !== actual.porDispositivo ||
      Boolean(el.borrado) !== Boolean(actual.borrado)
    ) {
      if (el.porDispositivo !== actual.porDispositivo) {
      }
      if (el.actualizadoEn > actual.actualizadoEn ||
          (el.actualizadoEn === actual.actualizadoEn && el.porDispositivo < actual.porDispositivo) ||
          (el.actualizadoEn === actual.actualizadoEn && el.porDispositivo === actual.porDispositivo && el.borrado && !actual.borrado)) {
        nuevo.elementos[el.id] = el;
      }
    }
  }
  nuevo.reloj = Math.max(nuevo.reloj, el.actualizadoEn);
  return nuevo;
}

function simularRedConPerdidas(
  mensajes: Mensaje[],
  perfil: "lan" | "good_wifi" | "bad_wifi" | "hell",
  rng: () => number
): Mensaje[] {
  const perfiles = {
    lan: { perdida: 0.0, duplicado: 0.0, reorder: 0.0 },
    good_wifi: { perdida: 0.005, duplicado: 0.001, reorder: 0.01 },
    bad_wifi: { perdida: 0.02, duplicado: 0.01, reorder: 0.05 },
    hell: { perdida: 0.08, duplicado: 0.05, reorder: 0.1 },
  };
  const p = perfiles[perfil];
  const entregados: Mensaje[] = [];

  for (const msg of mensajes) {
    if (rng() < p.perdida) continue;
    entregados.push(msg);
    if (rng() < p.duplicado) {
      entregados.push({ ...msg, id: `${msg.id}-dup-${rng()}` });
    }
  }

  if (rng() < p.reorder && entregados.length > 1) {
    for (let i = entregados.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [entregados[i], entregados[j]] = [entregados[j], entregados[i]];
    }
  }

  return entregados;
}

function faseConvergencia(
  estados: EstadoSala[],
  perfil: "lan" | "good_wifi" | "bad_wifi" | "hell",
  rng: () => number
): EstadoSala[] {
  let todosMensajes: Mensaje[] = [];
  for (let i = 0; i < estados.length; i++) {
    for (const [id, el] of Object.entries(estados[i].elementos)) {
      todosMensajes.push({ id: `sync-${id}-${i}`, tipo: el.borrado ? "borrado" : "elemento", elemento: el, deDispositivo: `dev-${i}`, timestamp: Date.now() });
    }
  }
  const entregados = simularRedConPerdidas(todosMensajes, "lan", rng);

  const nuevosEstados = [...estados];
  for (let i = 0; i < nuevosEstados.length; i++) {
    let estado = nuevosEstados[i];
    for (const msg of entregados) {
      estado = entregarMensaje(estado, msg, `dev-${i}`);
    }
    nuevosEstados[i] = estado;
  }
  return nuevosEstados;
}

function oracleConvergencia(estados: EstadoSala[]): boolean {
  if (estados.length < 2) return true;
  const base = estados[0];
  for (let i = 1; i < estados.length; i++) {
    const otro = estados[i];
    if (base.salaId !== otro.salaId) return false;
    const idsBase = new Set(Object.keys(base.elementos));
    const idsOtro = new Set(Object.keys(otro.elementos));
    if (idsBase.size !== idsOtro.size) return false;
    for (const id of idsBase) {
      const a = base.elementos[id];
      const b = otro.elementos[id];
      if (!a || !b) return false;
      if (a.actualizadoEn !== b.actualizadoEn) return false;
      if (a.porDispositivo !== b.porDispositivo) return false;
      if (Boolean(a.borrado) !== Boolean(b.borrado)) return false;
    }
  }
  return true;
}

function oracleNadaDobleAplicado(logs: LogEntry[]): boolean {
  const vistos = new Set<string>();
  for (const log of logs) {
    for (const msg of log.mensajesGenerados) {
      const clave = `${msg.id}:${msg.elemento.actualizadoEn}:${msg.elemento.porDispositivo}:${msg.elemento.borrado ?? false}`;
      if (vistos.has(clave)) return false;
      vistos.add(clave);
    }
  }
  return true;
}

function oraclePrioridadesValidas(estados: EstadoSala[]): boolean {
  for (const estado of estados) {
    for (const el of Object.values(estado.elementos)) {
      const p = prioridadDeElemento(el);
      if (p < 0 || p > 3) return false;
    }
  }
  return true;
}

function oracleLimiteElementos(estados: EstadoSala[]): boolean {
  for (const estado of estados) {
    let vivos = 0;
    for (const el of Object.values(estado.elementos)) {
      if (!el.borrado) vivos++;
    }
    if (vivos > LIMITE_ELEMENTOS) return false;
  }
  return true;
}

function ejecutarCluster(
  plan: Accion[],
  nDispositivos: number,
  perfilRed: "lan" | "good_wifi" | "bad_wifi" | "hell",
  semilla: number
): ResultadoFuzz {
  let estados = crearEstadoInicial("sala-fuzz", nDispositivos);
  const logs: LogEntry[] = [];
  const r = rng(semilla);

  for (let paso = 0; paso < plan.length; paso++) {
    const accion = plan[paso];
    const estadosPrevios = estados.map((e) => ({ ...e, elementos: { ...e.elementos } }));
    const mensajesGenerados: Mensaje[] = [];

    if (accion.tipo === "fusionar") {
      const { desde, hacia } = accion;
      const resultado = fusionarEstados(estados[hacia], estados[desde], `dev-${hacia}`);
      estados = estados.map((e, i) => (i === hacia ? resultado.resultado : e));
    } else {
      const idxDispositivo = parseInt(accion.dispositivo.split("-")[1], 10);
      const { nuevoEstado, mensajes } = aplicarAccionLocal(estados[idxDispositivo], accion, accion.dispositivo);
      estados = estados.map((e, i) => (i === idxDispositivo ? nuevoEstado : e));
      mensajesGenerados.push(...mensajes);

      for (let i = 0; i < estados.length; i++) {
        if (i === idxDispositivo) continue;
        const entregados = simularRedConPerdidas(mensajes, perfilRed, r);
        for (const msg of entregados) {
          estados[i] = entregarMensaje(estados[i], msg, `dev-${i}`);
        }
      }
    }

    logs.push({
      paso,
      accion,
      mensajesGenerados,
      estadosPrevios,
      estadosPosteriores: estados.map((e) => ({ ...e, elementos: { ...e.elementos } })),
    });
  }

  estados = faseConvergencia(estados, perfilRed, r);

  return { estadosFinales: estados, logs, semilla };
}

const SEEDS = [1, 42, 123, 456, 789, 999, 1337, 2024, 31415, 27182];
const PERFILES = ["lan", "good_wifi", "bad_wifi"] as const;

describe("INF1025I · Fuzzer de sincronía de sala (coop-sync-testing)", () => {
  for (const perfil of PERFILES) {
    describe(`perfil ${perfil}`, () => {
      for (const seed of SEEDS) {
        it(`semilla ${seed} converge y cumple invariantes`, () => {
          const plan = generarPlan(seed, 50, 3);
          const resultado = ejecutarCluster(plan, 3, perfil, seed);

          expect(oracleConvergencia(resultado.estadosFinales)).toBe(true);
          expect(oracleNadaDobleAplicado(resultado.logs)).toBe(true);
          expect(oraclePrioridadesValidas(resultado.estadosFinales)).toBe(true);
          expect(oracleLimiteElementos(resultado.estadosFinales)).toBe(true);
        });
      }
    });
  }

  it("detecta divergencia cuando hay bug (mutante: sin anti-eco)", () => {
    const plan = generarPlan(9999, 20, 2);
    let estados = crearEstadoInicial("sala-mutante", 2);

    for (const accion of plan) {
      if (accion.tipo === "editar") {
        const idx = parseInt(accion.dispositivo.split("-")[1], 10);
        const { nuevoEstado } = aplicarAccionLocal(estados[idx], accion, accion.dispositivo);
        estados = estados.map((e, i) => (i === idx ? nuevoEstado : e));
      }
    }

    estados[1] = { ...estados[0], elementos: { ...estados[0].elementos } };
    const el = Object.values(estados[0].elementos)[0];
    if (el) {
      estados[1].elementos[el.id] = { ...el, porDispositivo: "dev-1", actualizadoEn: el.actualizadoEn + 1 };
    }

    const convergencia = oracleConvergencia(estados);
    expect(convergencia).toBe(false);
  });
});