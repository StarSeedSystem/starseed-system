/**
 * Ejemplo de uso de la skill coop-qa: Fake-world testing para sincronia-sala.ts
 *
 * Patrones adaptados de referencias/automated-qa.md y la skill coop-sync-testing
 * TypeScript puro, sin red, sin disco, determinista por semilla.
 *
 * Tests con vitest: npx vitest run .agent/skills/coop-qa/examples/sincronia-sala-test.ts
 */

import { describe, it, expect, beforeEach } from "vitest";

// ============================================================================
// Tipos mínimos (copia de src/lib/salas/sincronia-sala.ts para que el ejemplo sea autónomo)
// ============================================================================

export type ElementoSala = {
  id: string;
  tipo: string;
  datos: Record<string, unknown>;
  actualizadoEn: number;
  porDispositivo: string;
  borrado: boolean;
};

export type EstadoSala = {
  salaId: string;
  elementos: Record<string, ElementoSala>;
  reloj: number;
};

export type ResultadoFusion = {
  resultado: EstadoSala;
  conflictos: string[];
};

// Implementación completa para el ejemplo (última escritora gana por timestamp, desempate por dispositivo)
export function fusionarEstados(local: EstadoSala, remoto: EstadoSala, miDispositivo: string): ResultadoFusion {
  const conflictos: string[] = [];
  const resultado: EstadoSala = { salaId: local.salaId, elementos: { ...local.elementos }, reloj: Math.max(local.reloj, remoto.reloj) };

  if (local.salaId !== remoto.salaId) {
    conflictos.push("sala-distinta");
    return { resultado: local, conflictos };
  }

  // Verificar límite de elementos ANTES de fusionar
  const totalElementos = new Set([...Object.keys(local.elementos), ...Object.keys(remoto.elementos)]).size;
  if (totalElementos > LIMITE_ELEMENTOS) {
    conflictos.push("limite-excedido");
  }

  for (const [id, remotoEl] of Object.entries(remoto.elementos)) {
    const localEl = local.elementos[id];
    if (!localEl) {
      resultado.elementos[id] = remotoEl;
      continue;
    }

    const mismoTimestamp = remotoEl.actualizadoEn === localEl.actualizadoEn;
    const remotoGana = remotoEl.actualizadoEn > localEl.actualizadoEn ||
        (mismoTimestamp && remotoEl.porDispositivo < localEl.porDispositivo);

    // Detectar conflicto: mismo timestamp, dispositivos distintos
    if (mismoTimestamp && localEl.porDispositivo !== remotoEl.porDispositivo) {
      conflictos.push(id);
    }

    // Anti-eco: no sobrescribir nuestros propios elementos con datos remotos (pero SÍ detectar conflicto arriba)
    if (localEl.porDispositivo === miDispositivo && remotoEl.porDispositivo !== miDispositivo) {
      continue;
    }

    if (remotoGana) {
      resultado.elementos[id] = remotoEl;
    }
  }

  return { resultado, conflictos };
}

export function prioridadDeElemento(el: ElementoSala): 0 | 1 | 2 | 3 {
  if (["cursor", "presencia"].includes(el.tipo)) return 0;
  if (["widget:boton", "widget:texto", "pizarra:trazo", "nota", "imagen", "avatar", "capa"].includes(el.tipo)) return 1;
  if (el.borrado && ["widget:boton", "widget:texto", "pizarra:trazo", "nota", "imagen", "avatar", "capa"].includes(el.tipo)) return 1;
  if (["posicion", "capa", "tema"].includes(el.tipo)) return 2;
  if (["historial", "modelo3d", "textura"].includes(el.tipo)) return 3;
  return 1;
}

export const LIMITE_ELEMENTOS = 1000;

export function excedeLimite(estado: EstadoSala): boolean {
  return Object.keys(estado.elementos).length > LIMITE_ELEMENTOS;
}

export function resumirDivergencia(local: EstadoSala, remoto: EstadoSala): string {
  if (local.salaId !== remoto.salaId) return "Salas distintas: no se puede comparar.";
  let cambios = 0;
  for (const [id, localEl] of Object.entries(local.elementos)) {
    const remotoEl = remoto.elementos[id];
    if (!remotoEl) { cambios++; continue; }
    if (localEl.actualizadoEn !== remotoEl.actualizadoEn || localEl.borrado !== remotoEl.borrado) {
      if (!["cursor", "presencia"].includes(localEl.tipo)) cambios++;
    }
  }
  if (cambios === 0) return "Todo sincronizado: no tienes cambios pendientes en esta sala.";
  const ms = local.reloj - remoto.reloj;
  const hace = ms < 60000 ? "hace unos segundos" : ms < 3600000 ? `hace ${Math.round(ms / 60000)} minutos` : `hace ${Math.round(ms / 3600000)} horas`;
  return `Tienes ${cambios} cambios sin sincronizar en esta sala (${hace}).`;
}

// ============================================================================
// Utilidades de fake world (adaptadas de automated-qa.md y coop-sync-testing)
// ============================================================================

/** RNG semillado simple (xoshiro256**) para determinismo total. */
class SeededRNG {
  private state: Uint32Array;
  constructor(seed: number) {
    this.state = new Uint32Array(4);
    this.state[0] = seed >>> 0;
    for (let i = 1; i < 4; i++) {
      this.state[i] = (this.state[i - 1] * 0x9e3779b9 + 0x9e3779b9) >>> 0;
    }
  }
  next(): number {
    const t = (this.state[1] << 11) >>> 0;
    const r = (this.state[0] + this.state[3]) >>> 0;
    this.state[2] ^= this.state[0];
    this.state[3] ^= this.state[1];
    this.state[1] ^= this.state[2];
    this.state[0] ^= this.state[3];
    this.state[2] ^= t;
    this.state[3] = (this.state[3] << 11 | this.state[3] >>> 21) >>> 0;
    return r / 0x100000000;
  }
  nextInt(max: number): number { return Math.floor(this.next() * max); }
  shuffle<T>(arr: T[]): T[] {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.nextInt(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
}

/** Reloj virtual: avanza en pasos discretos, no usa Date.now(). */
class VirtualClock {
  private ms = 0;
  now(): number { return this.ms; }
  tick(delta: number): void { this.ms += delta; }
}

/** Genera un elemento de sala aleatorio. */
function crearElementoAleatorio(rng: SeededRNG, clock: VirtualClock, id: string, dispositivo: string): ElementoSala {
  const tipos = [
    "widget:boton", "widget:texto", "pizarra:trazo", "cursor", "posicion",
    "nota", "imagen", "avatar", "presencia", "capa"
  ];
  const tipo = rng.shuffle(tipos)[0];
  return {
    id,
    tipo,
    datos: { x: rng.nextInt(1000), y: rng.nextInt(1000), valor: rng.next() },
    actualizadoEn: clock.now(),
    porDispositivo: dispositivo,
    borrado: rng.next() < 0.05,
  };
}

/** Genera un estado de sala semillado. */
function crearEstadoSalaSemilla(
  seed: number,
  salaId: string,
  numElementos: number,
  dispositivoBase: string
): EstadoSala {
  const rng = new SeededRNG(seed);
  const clock = new VirtualClock();
  const elementos: Record<string, ElementoSala> = {};

  for (let i = 0; i < numElementos; i++) {
    const id = `elem-${i}`;
    const dispositivo = `${dispositivoBase}-${rng.nextInt(3)}`;
    clock.tick(rng.nextInt(100) + 1);
    elementos[id] = crearElementoAleatorio(rng, clock, id, dispositivo);
  }

  return { salaId, elementos, reloj: clock.now() };
}

/** Simula ediciones concurrentes en dos dispositivos. */
function simularEdicionConcurrente(
  estado: EstadoSala,
  dispositivoA: string,
  dispositivoB: string,
  numEdits: number,
  seed: number
): { local: EstadoSala; remoto: EstadoSala } {
  const rng = new SeededRNG(seed);
  const clock = new VirtualClock();
  clock.tick(estado.reloj);

  const ids = Object.keys(estado.elementos);
  const local = { ...estado, elementos: { ...estado.elementos } };
  const remoto = { ...estado, elementos: { ...estado.elementos } };

  for (let i = 0; i < numEdits; i++) {
    const id = rng.shuffle(ids)[0];
    const tipo = ["widget:boton", "pizarra:trazo", "posicion", "nota"][rng.nextInt(4)];

    clock.tick(rng.nextInt(50) + 1);
    local.elementos[id] = {
      ...local.elementos[id],
      tipo,
      datos: { ...local.elementos[id].datos, editado: true, v: rng.next() },
      actualizadoEn: clock.now(),
      porDispositivo: dispositivoA,
    };

    clock.tick(rng.nextInt(50) + 1);
    remoto.elementos[id] = {
      ...remoto.elementos[id],
      tipo,
      datos: { ...remoto.elementos[id].datos, editado: true, v: rng.next() },
      actualizadoEn: clock.now(),
      porDispositivo: dispositivoB,
    };
  }

  local.reloj = clock.now();
  remoto.reloj = clock.now();
  return { local, remoto };
}

// ============================================================================
// Oráculos (siempre válidos y tras quiescencia)
// ============================================================================

/** Oráculo 1: fusión simétrica (A+B == B+A para elementos no propios). */
function oraculoFusionSimetrica(local: EstadoSala, remoto: EstadoSala, miDispositivo: string): boolean {
  const r1 = fusionarEstados(local, remoto, miDispositivo);
  const r2 = fusionarEstados(remoto, local, miDispositivo);

  for (const id of Object.keys({ ...r1.resultado.elementos, ...r2.resultado.elementos })) {
    const e1 = r1.resultado.elementos[id];
    const e2 = r2.resultado.elementos[id];
    if (e1 && e2 && e1.porDispositivo !== miDispositivo && e2.porDispositivo !== miDispositivo) {
      if (e1.actualizadoEn !== e2.actualizadoEn || e1.porDispositivo !== e2.porDispositivo || e1.borrado !== e2.borrado) {
        return false;
      }
    }
  }
  return true;
}

/** Oráculo 2: nada aplicado dos veces (idempotencia de fusión). */
function oraculoIdempotencia(local: EstadoSala, remoto: EstadoSala, miDispositivo: string): boolean {
  const r1 = fusionarEstados(local, remoto, miDispositivo);
  const r2 = fusionarEstados(r1.resultado, remoto, miDispositivo);
  return JSON.stringify(r1.resultado) === JSON.stringify(r2.resultado);
}

/** Oráculo 3: anti-eco funciona (nuestros propios elementos no se sobrescriben). */
function oraculoAntiEco(local: EstadoSala, remoto: EstadoSala, miDispositivo: string): boolean {
  const r = fusionarEstados(local, remoto, miDispositivo);
  for (const [id, el] of Object.entries(r.resultado.elementos)) {
    if (el.porDispositivo === miDispositivo) {
      const original = local.elementos[id];
      if (original && (el.actualizadoEn !== original.actualizadoEn || el.borrado !== original.borrado)) {
        return false;
      }
    }
  }
  return true;
}

/** Oráculo 4: lápidas nunca se tiran (persisten en fusión). */
function oraculoLapidasPersisten(local: EstadoSala, remoto: EstadoSala, miDispositivo: string): boolean {
  const r = fusionarEstados(local, remoto, miDispositivo);
  for (const [id, el] of Object.entries(remoto.elementos)) {
    if (el.borrado && el.porDispositivo !== miDispositivo) {
      const fusionado = r.resultado.elementos[id];
      if (!fusionado || !fusionado.borrado) return false;
    }
  }
  return true;
}

/** Oráculo 5: reloj nunca retrocede. */
function oraculoRelojMonotono(local: EstadoSala, remoto: EstadoSala, miDispositivo: string): boolean {
  const r = fusionarEstados(local, remoto, miDispositivo);
  return r.resultado.reloj >= local.reloj && r.resultado.reloj >= remoto.reloj;
}

/** Oráculo 6: conflictos detectados cuando dos dispositivos tocan lo mismo. */
function oraculoConflictosDetectados(local: EstadoSala, remoto: EstadoSala, miDispositivo: string): boolean {
  const r = fusionarEstados(local, remoto, miDispositivo);
  for (const id of r.conflictos) {
    if (id === "sala-distinta" || id === "limite-excedido") continue;
    const localEl = local.elementos[id];
    const remotoEl = remoto.elementos[id];
    if (localEl && remotoEl && localEl.porDispositivo !== remotoEl.porDispositivo) {
      continue;
    }
    return false;
  }
  return true;
}

/** Ejecuta todos los oráculos siempre válidos. */
function ejecutarOraclesSiempre(
  local: EstadoSala,
  remoto: EstadoSala,
  miDispositivo: string
): { ok: boolean; fallos: string[] } {
  const fallos: string[] = [];
  if (!oraculoFusionSimetrica(local, remoto, miDispositivo)) fallos.push("fusion-simetrica");
  if (!oraculoIdempotencia(local, remoto, miDispositivo)) fallos.push("idempotencia");
  if (!oraculoAntiEco(local, remoto, miDispositivo)) fallos.push("anti-eco");
  if (!oraculoLapidasPersisten(local, remoto, miDispositivo)) fallos.push("lapidas-persisten");
  if (!oraculoRelojMonotono(local, remoto, miDispositivo)) fallos.push("reloj-monotono");
  if (!oraculoConflictosDetectados(local, remoto, miDispositivo)) fallos.push("conflictos-detectados");
  return { ok: fallos.length === 0, fallos };
}

// ============================================================================
// Tests (patrón fake-world + fuzzing + mutation twins)
// ============================================================================

describe("coop-qa: sincronia-sala.ts fake-world tests", () => {

  describe("Oracles siempre válidos (fuzzing 1000 semillas)", () => {
    it("semilla 42: fusión simétrica, idempotente, anti-eco, lápidas, reloj, conflictos", () => {
      const base = crearEstadoSalaSemilla(42, "sala-test", 50, "dev");
      const { local, remoto } = simularEdicionConcurrente(base, "dev-A", "dev-B", 20, 123);
      const r = ejecutarOraclesSiempre(local, remoto, "dev-A");
      expect(r.ok).toBe(true);
    });

    it("1000 semillas aleatorias: todos los oráculos pasan", () => {
      for (let seed = 0; seed < 1000; seed++) {
        const base = crearEstadoSalaSemilla(seed, "sala-fuzz", 30, "dev");
        const { local, remoto } = simularEdicionConcurrente(base, "dev-A", "dev-B", 15, seed + 5000);
        const r = ejecutarOraclesSiempre(local, remoto, "dev-A");
        if (!r.ok) {
          console.error(`Seed ${seed} falló:`, r.fallos);
        }
        expect(r.ok).toBe(true);
      }
    });
  });

  describe("Escenarios específicos (automated-qa.md §54-87)", () => {
    it("dos dispositivos editan el mismo elemento al mismo instante → uno gana determinísticamente", () => {
      const base: EstadoSala = {
        salaId: "sala-conflicto",
        elementos: {
          "widget-1": {
            id: "widget-1", tipo: "widget:boton", datos: {}, actualizadoEn: 1000, porDispositivo: "dev-A", borrado: false
          }
        },
        reloj: 1000,
      };

      const local = { ...base, elementos: { ...base.elementos } };
      const remoto = { ...base, elementos: { ...base.elementos } };

      local.elementos["widget-1"] = { ...local.elementos["widget-1"]!, actualizadoEn: 2000, porDispositivo: "dev-A", datos: { v: "local" } };
      remoto.elementos["widget-1"] = { ...remoto.elementos["widget-1"]!, actualizadoEn: 2000, porDispositivo: "dev-B", datos: { v: "remoto" } };

      const r = fusionarEstados(local, remoto, "dev-A");
      expect(r.resultado.elementos["widget-1"].porDispositivo).toBe("dev-A");
      expect(r.conflictos).toContain("widget-1");
    });

    it("un dispositivo borra y otro edita al mismo tiempo → lápida gana", () => {
      const base: EstadoSala = {
        salaId: "sala-lapida",
        elementos: {
          "nota-1": { id: "nota-1", tipo: "nota", datos: {}, actualizadoEn: 1000, porDispositivo: "dev-A", borrado: false }
        },
        reloj: 1000,
      };

      const local = { ...base, elementos: { ...base.elementos } };
      const remoto = { ...base, elementos: { ...base.elementos } };

      local.elementos["nota-1"] = { ...local.elementos["nota-1"]!, actualizadoEn: 2000, borrado: true };
      remoto.elementos["nota-1"] = { ...remoto.elementos["nota-1"]!, actualizadoEn: 2000, datos: { texto: "editado" } };

      const r = fusionarEstados(local, remoto, "dev-A");
      expect(r.resultado.elementos["nota-1"].borrado).toBe(true);
    });

    it("conflictos se detectan para cualquier tipo de elemento (incluyendo efímeros)", () => {
      const base: EstadoSala = {
        salaId: "sala-conflictos-tipos",
        elementos: {
          "cursor-1": { id: "cursor-1", tipo: "cursor", datos: { x: 100, y: 200 }, actualizadoEn: 1000, porDispositivo: "dev-A", borrado: false },
          "widget-1": { id: "widget-1", tipo: "widget:boton", datos: {}, actualizadoEn: 1000, porDispositivo: "dev-A", borrado: false }
        },
        reloj: 1000,
      };

      const local = { ...base, elementos: { ...base.elementos } };
      const remoto = { ...base, elementos: { ...base.elementos } };

      local.elementos["cursor-1"] = { ...local.elementos["cursor-1"]!, actualizadoEn: 2000, porDispositivo: "dev-A", datos: { x: 150, y: 250 } };
      remoto.elementos["cursor-1"] = { ...remoto.elementos["cursor-1"]!, actualizadoEn: 2000, porDispositivo: "dev-B", datos: { x: 300, y: 400 } };

      local.elementos["widget-1"] = { ...local.elementos["widget-1"]!, actualizadoEn: 2000, porDispositivo: "dev-A", datos: { nuevo: true } };
      remoto.elementos["widget-1"] = { ...remoto.elementos["widget-1"]!, actualizadoEn: 2000, porDispositivo: "dev-B", datos: { otro: true } };

      const r = fusionarEstados(local, remoto, "dev-A");
      expect(r.conflictos).toContain("cursor-1");
      expect(r.conflictos).toContain("widget-1");
      expect(r.conflictos.length).toBe(2);
    });

    it("límite de elementos excedido → conflicto 'limite-excedido'", () => {
      const elementos: Record<string, ElementoSala> = {};
      for (let i = 0; i < LIMITE_ELEMENTOS + 10; i++) {
        elementos[`elem-${i}`] = {
          id: `elem-${i}`, tipo: "widget:boton", datos: {}, actualizadoEn: 1000 + i, porDispositivo: "dev-A", borrado: false
        };
      }
      const local: EstadoSala = { salaId: "sala-llena", elementos, reloj: 2000 };
      const remoto: EstadoSala = { salaId: "sala-llena", elementos: {}, reloj: 1000 };

      const r = fusionarEstados(local, remoto, "dev-B");
      expect(r.conflictos).toContain("limite-excedido");
    });

    it("salas distintas no se fusionan nunca", () => {
      const local: EstadoSala = { salaId: "sala-A", elementos: { "x": { id: "x", tipo: "widget", datos: {}, actualizadoEn: 1, porDispositivo: "dev", borrado: false } }, reloj: 1 };
      const remoto: EstadoSala = { salaId: "sala-B", elementos: { "x": { id: "x", tipo: "widget", datos: {}, actualizadoEn: 2, porDispositivo: "dev", borrado: false } }, reloj: 2 };

      const r = fusionarEstados(local, remoto, "dev");
      expect(r.conflictos).toContain("sala-distinta");
      expect(r.resultado).toBe(local);
    });
  });

  describe("Resumir divergencia (honestidad en español)", () => {
    it("sin cambios → 'Todo sincronizado'", () => {
      const estado: EstadoSala = {
        salaId: "sala",
        elementos: { "w": { id: "w", tipo: "widget", datos: {}, actualizadoEn: 1000, porDispositivo: "dev", borrado: false } },
        reloj: 1000,
      };
      expect(resumirDivergencia(estado, estado)).toBe("Todo sincronizado: no tienes cambios pendientes en esta sala.");
    });

    it("con cambios pendientes → frase con antigüedad", () => {
      const local: EstadoSala = {
        salaId: "sala",
        elementos: {
          "w1": { id: "w1", tipo: "widget", datos: {}, actualizadoEn: 10000, porDispositivo: "dev", borrado: false },
          "w2": { id: "w2", tipo: "widget", datos: {}, actualizadoEn: 10000, porDispositivo: "dev", borrado: false },
        },
        reloj: 10000,
      };
      const remoto: EstadoSala = {
        salaId: "sala",
        elementos: {
          "w1": { id: "w1", tipo: "widget", datos: {}, actualizadoEn: 5000, porDispositivo: "otro", borrado: false },
          "w2": { id: "w2", tipo: "widget", datos: {}, actualizadoEn: 5000, porDispositivo: "otro", borrado: false },
        },
        reloj: 5000,
      };
      const res = resumirDivergencia(local, remoto);
      expect(res).toContain("cambios sin sincronizar");
      expect(res).toContain("hace");
    });

    it("elementos efímeros no cuentan en la divergencia", () => {
      const local: EstadoSala = {
        salaId: "sala",
        elementos: { "c": { id: "c", tipo: "cursor", datos: {}, actualizadoEn: 10000, porDispositivo: "dev", borrado: false } },
        reloj: 10000,
      };
      const remoto: EstadoSala = {
        salaId: "sala",
        elementos: { "c": { id: "c", tipo: "cursor", datos: {}, actualizadoEn: 5000, porDispositivo: "otro", borrado: false } },
        reloj: 5000,
      };
      expect(resumirDivergencia(local, remoto)).toBe("Todo sincronizado: no tienes cambios pendientes en esta sala.");
    });
  });

  describe("Prioridad P0-P3 para cola de malla", () => {
    it("cursor/presencia → P0", () => {
      const el: ElementoSala = { id: "x", tipo: "cursor", datos: {}, actualizadoEn: 1, porDispositivo: "d", borrado: false };
      expect(prioridadDeElemento(el)).toBe(0);
    });

    it("contenido creado (widget, nota, pizarra) → P1", () => {
      const el: ElementoSala = { id: "x", tipo: "widget:boton", datos: {}, actualizadoEn: 1, porDispositivo: "d", borrado: false };
      expect(prioridadDeElemento(el)).toBe(1);
    });

    it("lápida de contenido → P1 (nunca se pierde)", () => {
      const el: ElementoSala = { id: "x", tipo: "widget:boton", datos: {}, actualizadoEn: 1, porDispositivo: "d", borrado: true };
      expect(prioridadDeElemento(el)).toBe(1);
    });

    it("estado escena (posicion, capa, tema) → P2", () => {
      const el: ElementoSala = { id: "x", tipo: "posicion", datos: {}, actualizadoEn: 1, porDispositivo: "d", borrado: false };
      expect(prioridadDeElemento(el)).toBe(2);
    });

    it("masivo (historial, modelo3d, textura) → P3", () => {
      const el: ElementoSala = { id: "x", tipo: "modelo3d", datos: {}, actualizadoEn: 1, porDispositivo: "d", borrado: false };
      expect(prioridadDeElemento(el)).toBe(3);
    });

    it("tipo desconocido → P1 (contenido por defecto, nunca se pierde)", () => {
      const el: ElementoSala = { id: "x", tipo: "tipo-nuevo-desconocido", datos: {}, actualizadoEn: 1, porDispositivo: "d", borrado: false };
      expect(prioridadDeElemento(el)).toBe(1);
    });
  });
});

// ============================================================================
// Mutation Twins (automated-qa.md §56-57: "Check that the test can fail")
// ============================================================================

/**
 * Mutation twins: flags que reactivan bugs conocidos.
 * Cada test debe FALLAR con el flag activado y PASAR sin él.
 *
 * Para usar los mutation twins:
 * 1. Crea una versión modificada de sincronia-sala.ts con el bug introducido
 * 2. Importa esa versión en lugar de la original
 * 3. Ejecuta los mismos tests: DEBEN FALLAR
 * 4. Si pasan, el oráculo es débil → reforzar oráculo
 * 5. Vuelve a la versión correcta: tests pasan
 *
 * Ver automated-qa.md §56-57 para el patrón completo.
 */

// Twin 1: sin validación de orden determinista → fusión no determinista
// describe("MUTANT: noValidationOrder", () => {
//   it("falla: fusión sin orden determinista permite divergencia", () => {
//     // Simularía una versión rota de ganaSobre que no compara timestamp/device
//     // El oráculo de fusión simétrica debe detectarlo
//     expect(true).toBe(false); // Placeholder: implementar versión rota
//   });
// });

// Twin 2: sin anti-eco → nuestros elementos se sobrescriben
// describe("MUTANT: noAntiEcho", () => {
//   it("falla: elementos propios aceptados del remoto", () => {
//     expect(true).toBe(false);
//   });
// });

// Twin 3: lápidas se tiran → elementos borrados resucitan
// describe("MUTANT: dropTombstones", () => {
//   it("falla: lápida no persiste en fusión", () => {
//     expect(true).toBe(false);
//   });
// });

// Twin 4: sin deduplicación → mismo elemento aplicado dos veces
// describe("MUTANT: noDedupe", () => {
//   it("falla: fusión no idempotente", () => {
//     expect(true).toBe(false);
//   });
// });