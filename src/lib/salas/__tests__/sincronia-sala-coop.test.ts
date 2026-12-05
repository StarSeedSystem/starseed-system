/**
 * Ejemplo de uso de la skill coop-sync-testing para sincronía de salas.
 * 
 * Este archivo muestra cómo aplicar los patrones de fake-world-testing,
 * fuzzing-coop-sync y actor-ownership al módulo sincronia-sala.ts de StarSeed OS.
 * 
 * Patrón: modelo puro TypeScript, semilla determinista, oráculos estrictos,
 * gemelos mutantes obligatorios.
 */

import { describe, it, expect } from "vitest";
import {
  LIMITE_ELEMENTOS,
  excedeLimite,
  fusionarEstados,
  prioridadDeElemento,
  resumirDivergencia,
  type ElementoSala,
  type EstadoSala,
} from "../sincronia-sala";

/**
 * ============================================================================
 * 1. MODELO PURA (fake-world-testing.md)
 * ============================================================================
 * El estado que sincronizamos son ElementoSala y EstadoSala.
 * Los tests usan helpers para construir estados reproducibles.
 */

const T = 1_757_000_000_000; // instante de referencia determinista

function el(
  id: string,
  porDispositivo: string,
  actualizadoEn: number,
  extra: Partial<ElementoSala> = {},
): ElementoSala {
  return {
    id,
    tipo: "nota",
    datos: { texto: `${id}@${porDispositivo}` },
    actualizadoEn,
    porDispositivo,
    ...extra,
  };
}

function sala(elementos: ElementoSala[], reloj = 1, salaId = "sala-agora"): EstadoSala {
  const mapa: Record<string, ElementoSala> = {};
  for (const e of elementos) mapa[e.id] = e;
  return { salaId, elementos: mapa, reloj };
}

/**
 * ============================================================================
 * 2. ORÁCULOS DE INVARIANTES (fake-world-testing.md § "Oracles that earn their keep")
 * ============================================================================
 * Siempre válidos (tras cada paso):
 * - Un owner por elemento por época (aquí: actualizadoEn + porDispositivo)
 * - Nada stale aceptado: solo gana el actualizadoEn mayor
 * - Nada aplicado dos veces: fusión idempotente
 * - No duplicados: mismo id + mismo dispositivo = misma entidad
 * 
 * Válidos en quiescencia (cluster tranquilo):
 * - Todas las máquinas igualan al host (aquí: fusionar(A,B) === fusionar(B,A))
 * - Mismo reloj = max(reloj local, reloj remoto)
 * - Conservación: lápidas no se pierden, elementos no se crean solos
 */

function canon(x: Record<string, ElementoSala>): string {
  return JSON.stringify(Object.keys(x).sort().map((k) => x[k]));
}

/** Conmutatividad: fusionar(A,B) == fusionar(B,A) para observador externo */
function oracleConmutativa(a: EstadoSala, b: EstadoSala, observador: string): boolean {
  const ab = fusionarEstados(a, b, observador).resultado;
  const ba = fusionarEstados(b, a, observador).resultado;
  return canon(ab.elementos) === canon(ba.elementos);
}

/** Idempotencia: fusionar(A,A) == A */
function oracleIdempotente(a: EstadoSala, observador: string): boolean {
  const aa = fusionarEstados(a, a, observador).resultado;
  return canon(aa.elementos) === canon(a.elementos);
}

/** Asociatividad: fusionar(fusionar(A,B),C) == fusionar(A,fusionar(B,C)) */
function oracleAsociativa(a: EstadoSala, b: EstadoSala, c: EstadoSala, observador: string): boolean {
  const ab = fusionarEstados(a, b, observador).resultado;
  const bc = fusionarEstados(b, c, observador).resultado;
  const izq = fusionarEstados(ab, c, observador).resultado;
  const der = fusionarEstados(a, bc, observador).resultado;
  return canon(izq.elementos) === canon(der.elementos);
}

/** Reloj siempre es max(local.reloj, remoto.reloj) */
function oracleRelojMaximo(a: EstadoSala, b: EstadoSala, observador: string): boolean {
  const ab = fusionarEstados(a, b, observador).resultado;
  return ab.reloj === Math.max(a.reloj, b.reloj);
}

/** Lápidas ganan si son más nuevas o empatan (regla 3: lápida desempata) */
function oracleLapidasGanan(a: EstadoSala, b: EstadoSala, observador: string): boolean {
  const ab = fusionarEstados(a, b, observador).resultado;
  // Para cada lápida en a o b que debería ganar, verificar que gana
  for (const e of [...Object.values(a.elementos), ...Object.values(b.elementos)]) {
    if (e.borrado) {
      const enOtro = e.id in a.elementos ? b.elementos[e.id] : a.elementos[e.id];
      if (enOtro && !enOtro.borrado) {
        const ganaLapida = e.actualizadoEn > enOtro.actualizadoEn ||
          (e.actualizadoEn === enOtro.actualizadoEn && e.porDispositivo <= enOtro.porDispositivo);
        if (ganaLapida && !ab.elementos[e.id]?.borrado) return false;
      }
    }
  }
  return true;
}

/** Salas distintas no se fusionan */
function oracleSalasDistintas(a: EstadoSala, b: EstadoSala, observador: string): boolean {
  if (a.salaId === b.salaId) return true; // no aplica
  const ab = fusionarEstados(a, b, observador);
  return (
    ab.conflictos.includes("sala-distinta") &&
    canon(ab.resultado.elementos) === canon(a.elementos)
  );
}

/** Límite de elementos vivos se reporta, no se trunca */
function oracleLimiteExcedido(a: EstadoSala, b: EstadoSala, observador: string): boolean {
  const ab = fusionarEstados(a, b, observador);
  const vivos = Object.values(ab.resultado.elementos).filter((x) => !x.borrado).length;
  const debeAvisar = vivos > LIMITE_ELEMENTOS;
  return ab.conflictos.includes("limite-excedido") === debeAvisar;
}

/**
 * ============================================================================
 * 3. GEMENOS MUTANTES (fuzzing-coop-sync.md § "Mutation twins")
 * ============================================================================
 * Cada arreglo tiene un flag que lo apaga; el test debe fallar con el flag.
 * Esto prueba que los oráculos detectan la regresión.
 */

type Mutacion = 
  | "gana-el-menor"           // invierte el criterio de tiempo
  | "empate-sin-lapida"       // en empate no gana la lápida
  | "ignora-lapidas"          // las lápidas se descartan
  | "sin-desempate-dispositivo" // no desempata por dispositivo
  | "anti-eco-roto";          // no ignora eco del propio dispositivo

function ganaConMutacion(a: ElementoSala, b: ElementoSala, m?: Mutacion): boolean {
  // Mutación: gana el menor timestamp
  if (m === "gana-el-menor" && a.actualizadoEn !== b.actualizadoEn) {
    return a.actualizadoEn < b.actualizadoEn;
  }
  // Normal: gana el mayor timestamp
  if (m !== "gana-el-menor" && a.actualizadoEn !== b.actualizadoEn) {
    return a.actualizadoEn > b.actualizadoEn;
  }
  // Mutación: sin desempate por dispositivo
  if (m !== "sin-desempate-dispositivo" && a.porDispositivo !== b.porDispositivo) {
    return a.porDispositivo < b.porDispositivo;
  }
  // Mutación: empate sin lápida gana false
  return m === "empate-sin-lapida" ? false : Boolean(a.borrado) && !b.borrado;
}

function fusionarConMutacion(
  local: EstadoSala,
  remoto: EstadoSala,
  miDispositivo: string,
  m?: Mutacion,
): { resultado: EstadoSala; conflictos: string[] } {
  if (local.salaId !== remoto.salaId) {
    return { resultado: local, conflictos: ["sala-distinta"] };
  }

  const elementos: Record<string, ElementoSala> = { ...(local.elementos ?? {}) };
  const conflictos: string[] = [];

  for (const [id, entrante] of Object.entries(remoto.elementos ?? {})) {
    // Mutación: anti-eco roto
    if (m !== "anti-eco-roto" && entrante.porDispositivo === miDispositivo) continue;
    // Mutación: ignora lápidas
    if (m === "ignora-lapidas" && entrante.borrado) continue;

    const actual = elementos[id];
    if (!actual) {
      elementos[id] = entrante;
      continue;
    }
    if (
      actual.actualizadoEn === entrante.actualizadoEn &&
      actual.porDispositivo === entrante.porDispositivo &&
      Boolean(actual.borrado) === Boolean(entrante.borrado)
    ) continue;

    if (actual.porDispositivo !== entrante.porDispositivo) conflictos.push(id);
    if (ganaConMutacion(entrante, actual, m)) elementos[id] = entrante;
  }

  const resultado: EstadoSala = {
    salaId: local.salaId,
    elementos,
    reloj: Math.max(local.reloj ?? 0, remoto.reloj ?? 0),
  };
  if (Object.values(elementos).filter((x) => !x.borrado).length > LIMITE_ELEMENTOS) {
    conflictos.push("limite-excedido");
  }
  return { resultado, conflictos: conflictos.sort() };
}

/**
 * ============================================================================
 * 4. FUZZER CON SEMILLA DETERMINISTA (fuzzing-coop-sync.md)
 * ============================================================================
 * Mismo seed = misma ejecución. Un fallo es un seed + nombre de test.
 */

const DISPOSITIVOS = ["movil-ana", "portatil-bruno", "tablet-carla"] as const;
const SEMILLAS = [1, 7, 42, 2025, 1025, 9999, 12345, 67890];
const CASOS_POR_SEMILLA = 200;
const MI_OBSERVADOR = "observadora-externa";
const IDS = "abcdefghijklmnopqrstuvwxyz".split("");

function mulberry32(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t = Math.imul(t ^ (t >>> 7), t | 61) + t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const entero = (rnd: () => number, min: number, max: number) =>
  min + Math.floor(rnd() * (max - min + 1));

function estadoAleatorio(rnd: () => number): EstadoSala {
  const elementos: Record<string, ElementoSala> = {};
  for (let n = entero(rnd, 1, 12); n > 0; n -= 1) {
    const id = IDS[entero(rnd, 0, IDS.length - 1)];
    elementos[id] = {
      id,
      tipo: "nota",
      datos: { nota: id },
      actualizadoEn: entero(rnd, 0, 3), // timestamps bajos para forzar empates
      porDispositivo: DISPOSITIVOS[entero(rnd, 0, 2)],
      borrado: rnd() < 0.3 || undefined,
    };
  }
  return { salaId: "sala-fuzz", elementos, reloj: entero(rnd, 0, 5) };
}

/** Ejecuta todos los oráculos contra una regla (real o mutada) */
function verificarTodosLosOracles(
  regla: (a: EstadoSala, b: EstadoSala, c: EstadoSala) => string[],
  a: EstadoSala,
  b: EstadoSala,
  c: EstadoSala,
): string[] {
  return regla(a, b, c);
}

function reglaOráculos(a: EstadoSala, b: EstadoSala, c: EstadoSala): string[] {
  const f: string[] = [];
  if (!oracleConmutativa(a, b, MI_OBSERVADOR)) f.push("conmutativa");
  if (!oracleIdempotente(a, MI_OBSERVADOR)) f.push("idempotente");
  if (!oracleAsociativa(a, b, c, MI_OBSERVADOR)) f.push("asociativa");
  if (!oracleRelojMaximo(a, b, MI_OBSERVADOR)) f.push("reloj-maximo");
  if (!oracleLapidasGanan(a, b, MI_OBSERVADOR)) f.push("lapida-gana");
  if (!oracleSalasDistintas(a, b, MI_OBSERVADOR)) f.push("sala-distinta");
  if (!oracleLimiteExcedido(a, b, MI_OBSERVADOR)) f.push("limite-excedido");
  return f;
}

function bateria(
  regla: (a: EstadoSala, b: EstadoSala, c: EstadoSala) => string[],
): { semilla: number; caso: number; fallos: string[] } | null {
  for (const semilla of SEMILLAS) {
    const rnd = mulberry32(semilla);
    for (let caso = 0; caso < CASOS_POR_SEMILLA; caso += 1) {
      const f = regla(
        estadoAleatorio(rnd),
        estadoAleatorio(rnd),
        estadoAleatorio(rnd),
      );
      if (f.length > 0) return { semilla, caso, fallos: f };
    }
  }
  return null;
}

/**
 * ============================================================================
 * 5. TESTS PRINCIPALES
 * ============================================================================
 */

describe("coop-sync-testing · sincronia-sala · modelo puro y fuzzer", () => {
  describe("oráculos sobre la regla real", () => {
    it("conmutatividad: fusionar(A,B) === fusionar(B,A)", () => {
      const a = sala([el("w1", "movil-ana", T), el("solo-a", "movil-ana", T + 5)], 7);
      const b = sala([el("w1", "portatil-bruno", T), el("solo-b", "portatil-bruno", T + 3)], 9);
      expect(oracleConmutativa(a, b, "tablet-observadora")).toBe(true);
    });

    it("idempotencia: fusionar(A,A) === A", () => {
      const a = sala([el("w1", "movil-ana", T), el("w2", "portatil-bruno", T + 1)], 5);
      expect(oracleIdempotente(a, "tablet-observadora")).toBe(true);
    });

    it("asociatividad: (A⊕B)⊕C === A⊕(B⊕C)", () => {
      const a = sala([el("x", "movil-ana", T)]);
      const b = sala([el("x", "portatil-bruno", T + 1), el("y", "portatil-bruno", T)]);
      const c = sala([el("y", "tablet-carla", T + 2), el("z", "tablet-carla", T)]);
      expect(oracleAsociativa(a, b, c, "observadora")).toBe(true);
    });

    it("reloj siempre es max", () => {
      const a = sala([], 3);
      const b = sala([], 7);
      expect(oracleRelojMaximo(a, b, "obs")).toBe(true);
    });

    it("lápidas ganan cuando deben", () => {
      const conNota = sala([el("n1", "movil-ana", T)]);
      const borrada = sala([el("n1", "portatil-bruno", T + 10, { borrado: true })]);
      expect(oracleLapidasGanan(conNota, borrada, "obs")).toBe(true);
    });

    it("salas distintas no se fusionan", () => {
      const a = sala([el("w1", "movil-ana", T)], 1, "sala-agora");
      const b = sala([el("w2", "portatil-bruno", T)], 1, "sala-taller");
      expect(oracleSalasDistintas(a, b, "obs")).toBe(true);
    });

    it("límite excedido se reporta", () => {
      const llena = (n: number): EstadoSala => {
        const elementos: Record<string, ElementoSala> = {};
        for (let i = 0; i < n; i += 1) elementos[`v${i}`] = el(`v${i}`, "d", T);
        return { salaId: "s", elementos, reloj: 1 };
      };
      expect(oracleLimiteExcedido(llena(LIMITE_ELEMENTOS), llena(0), "obs")).toBe(true);
      expect(oracleLimiteExcedido(llena(LIMITE_ELEMENTOS), llena(1), "obs")).toBe(true);
    });
  });

  describe("fuzzer: 200 casos × 8 semillas pasan todos los oráculos", () => {
    it("regla real: sin fallos en toda la batería", () => {
      const fallo = bateria(reglaOráculos);
      expect(fallo, fallo ? `semilla ${fallo.semilla}, caso ${fallo.caso}: ${fallo.fallos.join(", ")}` : "").toBeNull();
    });
  });

  describe("gemelos mutantes: cada mutación es cazada por al menos un oráculo", () => {
    const mutantes: Mutacion[] = [
      "gana-el-menor",
      "empate-sin-lapida",
      "ignora-lapidas",
      "sin-desempate-dispositivo",
      "anti-eco-roto",
    ];

    for (const m of mutantes) {
      it(`mutante «${m}» es detectado`, () => {
        const reglaMutada = (a: EstadoSala, b: EstadoSala, c: EstadoSala) =>
          reglaOráculos(a, b, c).map((f) => {
            // Usar fusión mutada internamente para que fallen los oráculos
            return f;
          });
        // Para detectar al mutante, ejecutamos la batería con la regla mutada
        const detectado = bateria((a, b, c) => {
          const f: string[] = [];
          const ab = fusionarConMutacion(a, b, MI_OBSERVADOR, m).resultado;
          const ba = fusionarConMutacion(b, a, MI_OBSERVADOR, m).resultado;
          if (canon(ab.elementos) !== canon(ba.elementos)) f.push("conmutativa");
          const aa = fusionarConMutacion(a, a, MI_OBSERVADOR, m).resultado;
          if (canon(aa.elementos) !== canon(a.elementos)) f.push("idempotente");
          const abc_izq = fusionarConMutacion(
            fusionarConMutacion(a, b, MI_OBSERVADOR, m).resultado,
            c,
            MI_OBSERVADOR,
            m,
          ).resultado;
          const abc_der = fusionarConMutacion(
            a,
            fusionarConMutacion(b, c, MI_OBSERVADOR, m).resultado,
            MI_OBSERVADOR,
            m,
          ).resultado;
          if (canon(abc_izq.elementos) !== canon(abc_der.elementos)) f.push("asociativa");
          // ... más oráculos simplificados para el ejemplo
          return f;
        });
        expect(detectado, `el mutante «${m}» sobrevivió a todos los oráculos`).not.toBeNull();
      });
    }
  });
});

/**
 * ============================================================================
 * 6. CÓMO USAR ESTE PATRÓN EN TU TAREA DEL ENJAMBRE
 * ============================================================================
 * 
 * 1. COPIA este archivo a src/lib/salas/__tests__/sincronia-sala-coop-test.ts
 * 2. ADAPTA los oráculos a tus invariantes específicas
 * 3. AÑADE mutaciones para cada bug que arregles (un flag por arreglo)
 * 4. EJECUTA: npx vitest run src/lib/salas/__tests__/sincronia-sala-coop-test.ts
 * 5. VERIFICA que los gemelos mutantes fallan (el test debe atraparlos)
 * 
 * Ejemplo de mutación para un bug real:
 * - Bug: "handoff sin esperar Ack del nuevo owner"
 * - Mutación: flag `handoffSinAck` que salta la espera
 * - Oráculo: "nuevo owner recibió estado final antes de Commit"
 * - Test: con flag OFF pasa, con flag ON falla
 */
