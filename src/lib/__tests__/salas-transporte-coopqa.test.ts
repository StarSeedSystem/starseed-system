/**
 * StarSeed OS · Salas · Prueba coop-qa de decisión de transporte (CAP1119).
 * -----------------------------------------------------------------------
 * Aplica la metodología coop-qa (skill `.agent/skills/coop-qa/`) a
 * `elegirTransporte` de `@/lib/salas/sala`:
 *   - Módulo PURO: sin red, sin disco, sin reloj.
 *   - Fuzzer determinista (mulberry32, semilla fija) para cubrir el espacio
 *     de combinaciones visibilidad × alcanzabilidad.
 *   - Invarianes: mismo input → mismo output (determinismo), motivo honesto.
 *   - Mutante: apagar la preferencia de privacidad → el test debe fallar.
 *
 * Ejecutar:
 *   bash scripts/enjambre/tsc-turno.sh
 *   npx vitest run src/lib/__tests__/salas-transporte-coopqa.test.ts
 */

import { describe, it, expect } from "vitest";
import {
  elegirTransporte,
  type Sala,
  type Alcanzabilidad,
  type DecisionTransporte,
  type TransporteSala,
  type TipoSala,
} from "@/lib/salas/sala";

/* ──────────────────────── Fuzzer determinista (mulberry32) ──────────────────────── */

function mulberry32(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t = Math.imul(t ^ (t >>> 7), t | 61) + t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TIPOS_SALA: readonly TipoSala[] = ["pizarra", "escritorio", "dashboard", "escena3d", "xr"];
const VISIBILIDADES: readonly Sala["visibilidad"][] = ["privada", "grupo", "publica"];
const TRANSPORTES: readonly TransporteSala[] = ["servidor-publico", "servidor-privado", "malla-p2p", "local"];

/** Genera una sala aleatoria con semilla. */
function salaAleatoria(rnd: () => number, override: Partial<Sala> = {}): Sala {
  const entero = (min: number, max: number) => min + Math.floor(rnd() * (max - min + 1));
  return {
    id: `sala-${entero(1, 10000)}`,
    tipo: TIPOS_SALA[entero(0, TIPOS_SALA.length - 1)],
    titulo: "Sala de prueba",
    visibilidad: VISIBILIDADES[entero(0, VISIBILIDADES.length - 1)],
    transporte: "local",
    miembros: { "u-dueno": "dueno" },
    creadaEn: 1_757_000_000_000,
    servidorUrl: rnd() < 0.5 ? "https://privado.starseed.local" : undefined,
    ...override,
  };
}

/** Genera alcanzabilidad aleatoria con semilla. */
function alcanzabilidadAleatoria(rnd: () => number): Alcanzabilidad {
  return {
    internet: rnd() < 0.7,
    servidorPrivado: rnd() < 0.5,
    malla: rnd() < 0.4,
  };
}

/* ──────────────────────── Canon para comparar decisiones ──────────────────────── */

const canonDecision = (d: DecisionTransporte) => `${d.transporte}|${d.motivo}`;

/* ──────────────────────── Tests coop-qa ──────────────────────── */

describe("elegirTransporte · coop-qa · determinismo con fuzzer (semilla 1119)", () => {
  const SEMILLA = 1119;
  const CASOS = 300;

  it("misma sala + misma alcanzabilidad → misma decisión (determinismo)", () => {
    const rnd = mulberry32(SEMILLA);
    for (let i = 0; i < CASOS; i += 1) {
      const sala = salaAleatoria(rnd);
      const a = alcanzabilidadAleatoria(rnd);
      const d1 = elegirTransporte(sala, a);
      const d2 = elegirTransporte(sala, a);
      expect(canonDecision(d1), `caso ${i}: determinismo`).toBe(canonDecision(d2));
    }
  });

  it("la decisión solo depende de (visibilidad, alcanzabilidad, servidorUrl), no del id/tipo/título", () => {
    const rnd = mulberry32(SEMILLA + 1);
    for (let i = 0; i < CASOS; i += 1) {
      const base = salaAleatoria(rnd);
      const a = alcanzabilidadAleatoria(rnd);

      const variante1 = { ...base, id: "otra-sala", tipo: "xr" as TipoSala, titulo: "Otro título" };
      const variante2 = { ...base, id: "tercera-sala", tipo: "pizarra" as TipoSala };

      const dBase = canonDecision(elegirTransporte(base, a));
      const d1 = canonDecision(elegirTransporte(variante1, a));
      const d2 = canonDecision(elegirTransporte(variante2, a));

      expect(d1, `caso ${i}: id/tipo/título no afectan`).toBe(dBase);
      expect(d2, `caso ${i}: id/tipo/título no afectan`).toBe(dBase);
    }
  });
});

describe("elegirTransporte · coop-qa · invariantes de privacidad (§6)", () => {
  const BASE_PRIVADA: Sala = {
    id: "sala-privada",
    tipo: "pizarra",
    titulo: "Privada",
    visibilidad: "privada",
    transporte: "local",
    miembros: { "u-dueno": "dueno" },
    creadaEn: 1_757_000_000_000,
    servidorUrl: "https://privado.starseed.local",
  };

  const BASE_GRUPO: Sala = { ...BASE_PRIVADA, id: "sala-grupo", visibilidad: "grupo" };
  const BASE_PUBLICA: Sala = { ...BASE_PRIVADA, id: "sala-publica", visibilidad: "publica" };

  const SIN_SERVIDOR: Sala = { ...BASE_PRIVADA, servidorUrl: undefined };

  it("sala privada/grupo con servidor privado → servidor-privado (privacidad primero)", () => {
    const a: Alcanzabilidad = { internet: true, servidorPrivado: true, malla: true };
    expect(elegirTransporte(BASE_PRIVADA, a).transporte).toBe("servidor-privado");
    expect(elegirTransporte(BASE_GRUPO, a).transporte).toBe("servidor-privado");
    // El motivo lo dice sin adornos
    expect(elegirTransporte(BASE_PRIVADA, a).motivo).toContain("no salen de tu servidor");
  });

  it("sala privada/grupo SIN servidor privado pero CON malla → malla-p2p", () => {
    const a: Alcanzabilidad = { internet: true, servidorPrivado: false, malla: true };
    expect(elegirTransporte(BASE_PRIVADA, a).transporte).toBe("malla-p2p");
    expect(elegirTransporte(BASE_GRUPO, a).transporte).toBe("malla-p2p");
    expect(elegirTransporte(BASE_PRIVADA, a).motivo).toContain("sin intermediarios");
  });

  it("sala privada/grupo SIN servidor privado NI malla → servidor-publico (último recurso)", () => {
    const a: Alcanzabilidad = { internet: true, servidorPrivado: false, malla: false };
    expect(elegirTransporte(BASE_PRIVADA, a).transporte).toBe("servidor-publico");
    expect(elegirTransporte(BASE_GRUPO, a).transporte).toBe("servidor-publico");
    expect(elegirTransporte(BASE_PRIVADA, a).motivo).toContain("menos reservado");
  });

  it("sala privada/grupo SIN ningún camino → local (honestidad: NO se sincroniza)", () => {
    const a: Alcanzabilidad = { internet: false, servidorPrivado: false, malla: false };
    expect(elegirTransporte(BASE_PRIVADA, a).transporte).toBe("local");
    expect(elegirTransporte(BASE_GRUPO, a).transporte).toBe("local");
    expect(elegirTransporte(BASE_PRIVADA, a).motivo).toContain("NO se está sincronizando");
  });

  it("sala pública con internet → servidor-publico (por eso es pública)", () => {
    const a: Alcanzabilidad = { internet: true, servidorPrivado: true, malla: true };
    expect(elegirTransporte(BASE_PUBLICA, a).transporte).toBe("servidor-publico");
    expect(elegirTransporte(BASE_PUBLICA, a).motivo).toContain("cualquiera puede encontrarla");
  });

  it("sala pública SIN internet pero CON servidor privado → servidor-privado", () => {
    const a: Alcanzabilidad = { internet: false, servidorPrivado: true, malla: false };
    expect(elegirTransporte(BASE_PUBLICA, a).transporte).toBe("servidor-privado");
  });

  it("sala pública SIN internet NI servidor privado PERO CON malla → malla-p2p", () => {
    const a: Alcanzabilidad = { internet: false, servidorPrivado: false, malla: true };
    expect(elegirTransporte(BASE_PUBLICA, a).transporte).toBe("malla-p2p");
  });

  it("servidorUrl vacía o undefined no cuenta como servidor privado usable → cae a público si hay internet y no hay malla", () => {
    const a: Alcanzabilidad = { internet: true, servidorPrivado: true, malla: false };
    // Sin URL de servidor privado usable, y sin malla, una sala privada usa servidor-publico (último recurso)
    expect(elegirTransporte(SIN_SERVIDOR, a).transporte).toBe("servidor-publico");
    expect(elegirTransporte(SIN_SERVIDOR, a).motivo).toContain("menos reservado");
    const conUrlVacia: Sala = { ...BASE_PRIVADA, servidorUrl: "   " };
    expect(elegirTransporte(conUrlVacia, a).transporte).toBe("servidor-publico");
  });

  it("servidorUrl vacía PERO con malla → malla-p2p (privacidad antes que público)", () => {
    const a: Alcanzabilidad = { internet: true, servidorPrivado: true, malla: true };
    expect(elegirTransporte(SIN_SERVIDOR, a).transporte).toBe("malla-p2p");
    expect(elegirTransporte(SIN_SERVIDOR, a).motivo).toContain("sin intermediarios");
  });
});

describe("elegirTransporte · coop-qa · mutante: apagar preferencia de privacidad", () => {
  /**
   * MUTANTE: versión modificada de elegirTransporte que IGNORA la visibilidad
   * y siempre prefiere internet → servidor-publico.
   * Este test DEBE FALLAR con la implementación correcta.
   * Si pasa, la protección de privacidad (§6) se ha roto.
   */
  function elegirTransporteMutante(sala: Sala, a: Alcanzabilidad): DecisionTransporte {
    if (a.internet) {
      return { transporte: "servidor-publico", motivo: "MUTANTE: internet disponible, uso público" };
    }
    if (a.servidorPrivado && sala.servidorUrl) {
      return { transporte: "servidor-privado", motivo: "MUTANTE: servidor privado" };
    }
    if (a.malla) {
      return { transporte: "malla-p2p", motivo: "MUTANTE: malla" };
    }
    return { transporte: "local", motivo: "MUTANTE: local" };
  }

  it("MUTANTE: sala privada con internet elige servidor-publico (¡INCORRECTO!)", () => {
    const salaPrivada: Sala = {
      id: "sala-privada",
      tipo: "pizarra",
      titulo: "Privada",
      visibilidad: "privada",
      transporte: "local",
      miembros: { "u-dueno": "dueno" },
      creadaEn: 1_757_000_000_000,
      servidorUrl: "https://privado.starseed.local",
    };
    const a: Alcanzabilidad = { internet: true, servidorPrivado: true, malla: true };

    // Implementación CORRECTA: elige servidor-privado (privacidad primero)
    const correcta = elegirTransporte(salaPrivada, a);
    expect(correcta.transporte).toBe("servidor-privado");

    // MUTANTE: elige servidor-publico (rompe §6)
    const mutante = elegirTransporteMutante(salaPrivada, a);
    expect(mutante.transporte).toBe("servidor-publico");

    // El test de regresión: la correcta NO debe coincidir con el mutante
    expect(correcta.transporte).not.toBe(mutante.transporte);
  });

  it("MUTANTE: sala de grupo con internet elige servidor-publico (¡INCORRECTO!)", () => {
    const salaGrupo: Sala = {
      ...({
        id: "sala-grupo",
        tipo: "escena3d",
        titulo: "Grupo",
        visibilidad: "grupo",
        transporte: "local",
        miembros: { "u-dueno": "dueno" },
        creadaEn: 1_757_000_000_000,
        servidorUrl: "https://privado.starseed.local",
      } as Sala),
    };
    const a: Alcanzabilidad = { internet: true, servidorPrivado: false, malla: true };

    const correcta = elegirTransporte(salaGrupo, a);
    expect(correcta.transporte).toBe("malla-p2p"); // prefiere malla antes que público

    const mutante = elegirTransporteMutante(salaGrupo, a);
    expect(mutante.transporte).toBe("servidor-publico");

    expect(correcta.transporte).not.toBe(mutante.transporte);
  });
});

describe("elegirTransporte · coop-qa · cobertura exhaustiva de la tabla de decisión", () => {
  /**
   * Genera TODAS las combinaciones de (visibilidad × internet × servidorPrivado × malla × tieneServidorUrl)
   * y verifica que cada una produce una decisión válida con motivo no vacío.
   * Esto es el equivalente coop-qa a "suite list + runner".
   */
  const TODAS_VISIBILIDADES: Sala["visibilidad"][] = ["privada", "grupo", "publica"];
  const BOOLEANS = [false, true];

  it("todas las 3 × 2⁴ = 48 combinaciones dan decisión válida con motivo", () => {
    let combinaciones = 0;
    for (const visibilidad of TODAS_VISIBILIDADES) {
      for (const internet of BOOLEANS) {
        for (const servidorPrivado of BOOLEANS) {
          for (const malla of BOOLEANS) {
            for (const conUrl of BOOLEANS) {
              const sala: Sala = {
                id: "sala-test",
                tipo: "pizarra",
                titulo: "Test",
                visibilidad,
                transporte: "local",
                miembros: { "u-dueno": "dueno" },
                creadaEn: 1_757_000_000_000,
                servidorUrl: conUrl ? "https://privado.starseed.local" : undefined,
              };
              const a: Alcanzabilidad = { internet, servidorPrivado, malla };
              const decision = elegirTransporte(sala, a);

              // Transporte válido
              expect(TRANSPORTES).toContain(decision.transporte);

              // Motivo honesto y no vacío
              expect(typeof decision.motivo).toBe("string");
              expect(decision.motivo.trim().length).toBeGreaterThan(10);

              // Si el transporte es local, el motivo debe avisar que NO sincroniza
              if (decision.transporte === "local") {
                expect(decision.motivo.toLowerCase()).toContain("no se está sincronizando");
              }

              combinaciones += 1;
            }
          }
        }
      }
    }
    expect(combinaciones).toBe(48);
  });
});