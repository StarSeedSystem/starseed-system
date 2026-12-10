// Tests puros de los datos de Política para grabar (EJM1207F).
import { describe, it, expect } from "vitest";
import { computeEffectiveWeights } from "@/lib/governance/delegations";
import { evaluate } from "@/lib/governance/engine";
import {
  propuestasEstudio,
  votosEjemploAgua,
  delegacionesEjemplo,
  pesosEfectivosEjemplo,
  evaluarAgua,
  propuestaAguaVencida,
  reunionEjemplo,
  presupuestoEjemplo,
  recalcularPresupuesto,
  CENSO_EJEMPLO,
} from "../politica";

describe("propuestas de ejemplo por estado", () => {
  it("cubre open, passed, executed, rejected, expired y failed", () => {
    const estados = new Set(propuestasEstudio.map((p) => p.status));
    for (const e of ["open", "passed", "executed", "rejected", "expired", "failed"]) {
      expect(estados.has(e)).toBe(true);
    }
  });

  it("incluye una propuesta territorial del mapa con geometría válida", () => {
    const mapa = propuestasEstudio.find((p) => p.kind === "map_zone");
    expect(mapa).toBeDefined();
    const zona = mapa?.command?.payload?.mapZone as { geometry?: { kind?: string } } | undefined;
    expect(zona?.geometry?.kind).toBe("circle");
  });

  it("todas las propuestas abiertas tienen opciones y umbral entre 1 y 100", () => {
    for (const p of propuestasEstudio) {
      expect(p.params.threshold).toBeGreaterThanOrEqual(1);
      expect(p.params.threshold).toBeLessThanOrEqual(100);
      if (p.status === "open" && p.kind !== "map_zone") expect(p.options.length).toBeGreaterThan(0);
    }
  });
});

describe("delegación líquida de ejemplo", () => {
  it("María Silva delega en Ana García y no vota directo: Ana pesa 2", () => {
    const pesos = pesosEfectivosEjemplo();
    expect(pesos["perfil-ana-garcia"]).toBe(2);
    expect(votosEjemploAgua.some((v) => v.voter === "perfil-maria-silva")).toBe(false);
  });

  it("si la delegante votara directo, recuperaría su voz (sin doble conteo)", () => {
    const conDirecto = [
      ...votosEjemploAgua,
      { ...votosEjemploAgua[0], voter: "perfil-maria-silva", choice: "no" },
    ];
    const pesos = pesosEfectivosEjemplo();
    // Con voto directo de María, Ana vuelve a pesar 1 (no 2): se usa el motor real.
    const recalculados = computeEffectiveWeights(conDirecto, delegacionesEjemplo);
    expect(recalculados["perfil-ana-garcia"]).toBe(1);
    expect(recalculados["perfil-maria-silva"]).toBe(1);
    expect(pesos["perfil-ana-garcia"]).toBe(2);
  });

  it("toda delegación tiene caducidad futura y revocación nula", () => {
    for (const d of delegacionesEjemplo) {
      expect(new Date(d.expires_at).getTime()).toBeGreaterThan(Date.now());
      expect(d.revoked_at).toBeNull();
      expect(d.delegator_user).not.toBe(d.delegate_user);
    }
  });
});

describe("decisión con las tres puertas (tiempo, participación, umbral)", () => {
  it("con el plazo abierto sigue abierta aunque haya líder y quórum parcial", () => {
    const { evaluacion } = evaluarAgua(false);
    expect(evaluacion.decided).toBe(false);
    expect(evaluacion.status).toBe("open");
  });

  it("al vencer el plazo, con participación y umbral, aprueba", () => {
    const { evaluacion, recuento } = evaluarAgua(true);
    expect(recuento.participants).toBe(votosEjemploAgua.length);
    expect(recuento.leader).toBe("si");
    expect(evaluacion.decided).toBe(true);
    expect(evaluacion.status).toBe("passed");
    expect(evaluacion.winningChoice).toBe("si");
  });

  it("sin quórum al vencer, expira en vez de aprobar", () => {
    // Pocos votos directos: por debajo del mínimo de participantes.
    const pocos = votosEjemploAgua.slice(0, 3);
    const ev = evaluate(propuestaAguaVencida(), pocos, null, CENSO_EJEMPLO, delegacionesEjemplo);
    expect(ev.status).toBe("expired");
  });
});

describe("reunión con acta y contador", () => {
  it("tiene orden del día, acuerdos con votación, tareas y acta no vacía", () => {
    expect(reunionEjemplo.ordenDelDia.length).toBeGreaterThanOrEqual(3);
    expect(reunionEjemplo.acuerdos.some((a) => a.votacion)).toBe(true);
    expect(reunionEjemplo.tareas.length).toBeGreaterThanOrEqual(2);
    expect(reunionEjemplo.acta.length).toBeGreaterThan(40);
    expect(reunionEjemplo.asistentes.length).toBeGreaterThanOrEqual(10);
  });
});

describe("presupuesto editable entre dos perfiles", () => {
  it("los totales cuadran con las líneas", () => {
    const r = recalcularPresupuesto(presupuestoEjemplo.lineas);
    expect(r.totalIngresos).toBe(presupuestoEjemplo.totalIngresos);
    expect(r.totalGastos).toBe(presupuestoEjemplo.totalGastos);
    expect(r.saldoFinal).toBe(r.totalIngresos - r.totalGastos);
    for (const l of r.lineas) expect(l.saldo).toBe(l.ingresos - l.gastos);
  });

  it("editar una línea recalcula totales (como al teclear entre perfiles)", () => {
    const editadas = presupuestoEjemplo.lineas.map((l) =>
      l.id === "ejm-pres-energia" ? { ...l, gastos: 4_680 } : l,
    );
    const r = recalcularPresupuesto(editadas);
    expect(r.totalGastos).toBe(presupuestoEjemplo.totalGastos + 500);
    expect(r.lineas.find((l) => l.id === "ejm-pres-energia")?.saldo).toBe(-4_680);
  });
});
