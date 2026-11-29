import { describe, it, expect } from "vitest";
import {
  ElementoSala,
  EstadoSala,
  fusionarEstados,
  prioridadDeElemento,
  resumirDivergencia,
  LIMITE_ELEMENTOS,
} from "../sincronia-sala";
import {
  Propiedades,
  reclamar,
  traspasar,
  aceptarEscritura,
  fusionarPropiedades,
  puedeEscribir,
  forzarTraspaso,
} from "../propiedad-sala";
import { puedeEditar, type Sala, type RolSala, type TipoSala } from "../sala";

type Accion =
  | { tipo: "crear"; id: string; tipoElem: string; dispositivo: string; t: number }
  | { tipo: "mover"; id: string; dispositivo: string; t: number }
  | { tipo: "borrar"; id: string; dispositivo: string; t: number }
  | { tipo: "reclamar"; id: string; quien: string }
  | { tipo: "ceder"; id: string; de: string; a: string }
  | { tipo: "forzar"; id: string; duenoSala: string; a: string };

interface Mundo {
  estado: EstadoSala;
  props: Propiedades;
  sala: Sala;
  dispositivo: string;
  log: Accion[];
}

function seedRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function crearSalaBase(dispositivo: string, seed: number, salaId: string): Mundo {
  const sala: Sala = {
    id: salaId,
    tipo: "pizarra",
    titulo: "Sala Fuzz",
    visibilidad: "grupo",
    transporte: "local",
    miembros: { [dispositivo]: "dueno" },
    creadaEn: 0,
  };
  return {
    estado: { salaId: sala.id, elementos: {}, reloj: 0 },
    props: {},
    sala,
    dispositivo,
    log: [],
  };
}

function aplicarAccion(m: Mundo, accion: Accion): void {
  m.log.push(accion);
  switch (accion.tipo) {
    case "crear": {
      const el: ElementoSala = {
        id: accion.id,
        tipo: accion.tipoElem,
        datos: {},
        actualizadoEn: accion.t,
        porDispositivo: accion.dispositivo,
        borrado: false,
      };
      m.estado.elementos[accion.id] = el;
      m.props = reclamar(m.props, accion.id, accion.dispositivo);
      m.estado.reloj = Math.max(m.estado.reloj, accion.t);
      break;
    }
    case "mover": {
      const el = m.estado.elementos[accion.id];
      if (el && !el.borrado && el.porDispositivo === accion.dispositivo) {
        m.estado.elementos[accion.id] = { ...el, actualizadoEn: accion.t };
        m.estado.reloj = Math.max(m.estado.reloj, accion.t);
      }
      break;
    }
    case "borrar": {
      const el = m.estado.elementos[accion.id];
      if (el && !el.borrado && el.porDispositivo === accion.dispositivo) {
        m.estado.elementos[accion.id] = { ...el, borrado: true, actualizadoEn: accion.t };
        m.estado.reloj = Math.max(m.estado.reloj, accion.t);
      }
      break;
    }
    case "reclamar": {
      m.props = reclamar(m.props, accion.id, accion.quien);
      break;
    }
    case "ceder": {
      m.props = traspasar(m.props, accion.id, accion.de, accion.a);
      break;
    }
    case "forzar": {
      const r = forzarTraspaso(m.sala, accion.duenoSala, m.props, accion.id, accion.a);
      if (r.ok) m.props = r.propiedades;
      break;
    }
  }
}

function generarPlan(rng: () => number, pasos: number, dispositivos: string[]): Accion[] {
  const plan: Accion[] = [];
  let t = 1;
  const idsExistentes: string[] = [];
  const tiposElem = ["widget", "nota", "trazo", "cursor", "posicion"];
  for (let i = 0; i < pasos; i++) {
    const r = rng();
    if (r < 0.3 || idsExistentes.length === 0) {
      const id = `e${idsExistentes.length}`;
      idsExistentes.push(id);
      plan.push({ tipo: "crear", id, tipoElem: tiposElem[Math.floor(rng() * tiposElem.length)], dispositivo: dispositivos[Math.floor(rng() * dispositivos.length)], t: t++ });
    } else if (r < 0.55) {
      const id = idsExistentes[Math.floor(rng() * idsExistentes.length)];
      plan.push({ tipo: "mover", id, dispositivo: dispositivos[Math.floor(rng() * dispositivos.length)], t: t++ });
    } else if (r < 0.7) {
      const id = idsExistentes[Math.floor(rng() * idsExistentes.length)];
      plan.push({ tipo: "borrar", id, dispositivo: dispositivos[Math.floor(rng() * dispositivos.length)], t: t++ });
    } else if (r < 0.85) {
      const id = idsExistentes[Math.floor(rng() * idsExistentes.length)];
      plan.push({ tipo: "reclamar", id, quien: dispositivos[Math.floor(rng() * dispositivos.length)] });
    } else if (r < 0.95) {
      const id = idsExistentes[Math.floor(rng() * idsExistentes.length)];
      const de = dispositivos[Math.floor(rng() * dispositivos.length)];
      const a = dispositivos[Math.floor(rng() * dispositivos.length)];
      if (de !== a) plan.push({ tipo: "ceder", id, de, a });
    } else {
      const id = idsExistentes[Math.floor(rng() * idsExistentes.length)];
      plan.push({ tipo: "forzar", id, duenoSala: dispositivos[0], a: dispositivos[Math.floor(rng() * dispositivos.length)] });
    }
  }
  return plan;
}

function clonarEstado(e: EstadoSala): EstadoSala {
  return { salaId: e.salaId, elementos: { ...e.elementos }, reloj: e.reloj };
}

function clonarProps(p: Propiedades): Propiedades {
  return { ...p };
}

function ejecutarPlanDeterminista(plan: Accion[], seed: number): Mundo[] {
  const dispositivos = ["A", "B", "C"];
  const salaId = `sala-${seed}`;
  const mundos = dispositivos.map((d, i) => crearSalaBase(d, seed + i, salaId));
  for (const accion of plan) {
    for (const m of mundos) aplicarAccion(m, accion);
  }
  return mundos;
}

function simularRedConverge(mundos: Mundo[]): void {
  let cambiado = true;
  for (let ronda = 0; ronda < 10 && cambiado; ronda++) {
    cambiado = false;
    for (let i = 0; i < mundos.length; i++) {
      for (let j = i + 1; j < mundos.length; j++) {
        const { resultado: r1, conflictos: c1 } = fusionarEstados(mundos[i].estado, mundos[j].estado, mundos[i].dispositivo);
        const { resultado: r2, conflictos: c2 } = fusionarEstados(mundos[j].estado, mundos[i].estado, mundos[j].dispositivo);
        const { resultado: p1 } = fusionarPropiedades(mundos[i].props, mundos[j].props);
        const { resultado: p2 } = fusionarPropiedades(mundos[j].props, mundos[i].props);
        if (JSON.stringify(r1) !== JSON.stringify(mundos[i].estado) || JSON.stringify(p1) !== JSON.stringify(mundos[i].props)) {
          mundos[i].estado = r1;
          mundos[i].props = p1;
          cambiado = true;
        }
        if (JSON.stringify(r2) !== JSON.stringify(mundos[j].estado) || JSON.stringify(p2) !== JSON.stringify(mundos[j].props)) {
          mundos[j].estado = r2;
          mundos[j].props = p2;
          cambiado = true;
        }
      }
    }
  }
}

function verificarConvergencia(mundos: Mundo[]): string[] {
  const errores: string[] = [];
  const ref = mundos[0];
  for (let i = 1; i < mundos.length; i++) {
    const m = mundos[i];
    if (m.estado.salaId !== ref.estado.salaId) errores.push(`Mundo ${i}: salaId distinto`);
    const claves = Array.from(new Set([...Object.keys(ref.estado.elementos), ...Object.keys(m.estado.elementos)]));
    for (const k of claves) {
      const a = ref.estado.elementos[k];
      const b = m.estado.elementos[k];
      if (a && b) {
        if (a.actualizadoEn !== b.actualizadoEn || a.porDispositivo !== b.porDispositivo || a.borrado !== b.borrado) {
          errores.push(`Mundo ${i}: elemento ${k} diverge`);
        }
      } else if (a || b) {
        errores.push(`Mundo ${i}: elemento ${k} existe solo en uno`);
      }
    }
    const propClaves = Array.from(new Set([...Object.keys(ref.props), ...Object.keys(m.props)]));
    for (const k of propClaves) {
      const a = ref.props[k];
      const b = m.props[k];
      if (a && b) {
        if (a.dueno !== b.dueno || a.epoca !== b.epoca) {
          errores.push(`Mundo ${i}: propiedad ${k} diverge (dueno/epoca)`);
        }
      } else if (a || b) {
        errores.push(`Mundo ${i}: propiedad ${k} existe solo en uno`);
      }
    }
  }
  return errores;
}

function verificarOraclesInternos(m: Mundo): string[] {
  const errores: string[] = [];
  for (const [id, prop] of Object.entries(m.props)) {
    if (prop.epoca < 1) errores.push(`Época < 1 en ${id}`);
  }
  const duenosPorElemento: Record<string, string[]> = {};
  for (const [id, prop] of Object.entries(m.props)) {
    if (!duenosPorElemento[id]) duenosPorElemento[id] = [];
    if (!duenosPorElemento[id].includes(prop.dueno)) duenosPorElemento[id].push(prop.dueno);
  }
  for (const [id, duenos] of Object.entries(duenosPorElemento)) {
    if (duenos.length > 1) errores.push(`Múltiples dueños para ${id}: ${duenos.join(", ")}`);
  }
  return errores;
}

describe("coop-sync-testing: fuzzer de sincronía de salas", () => {
  it("semilla fija: plan aleatorio converge tras simular red", () => {
    const seed = 0xabcdef12;
    const rng = seedRng(seed);
    const plan = generarPlan(rng, 50, ["A", "B", "C"]);
    const mundos = ejecutarPlanDeterminista(plan, seed);
    simularRedConverge(mundos);
    const erroresConvergencia = verificarConvergencia(mundos);
    expect(erroresConvergencia).toHaveLength(0);
    for (const m of mundos) {
      const erroresInternos = verificarOraclesInternos(m);
      expect(erroresInternos).toHaveLength(0);
    }
  });

  it("mutación: época que retrocede → falla oráculo interno", () => {
    const seed = 0xfeedface;
    const rng = seedRng(seed);
    const plan = generarPlan(rng, 30, ["A", "B"]);
    const mundos = ejecutarPlanDeterminista(plan, seed);
    for (const m of mundos) {
      const id = Object.keys(m.props)[0];
      if (id) {
        m.props[id] = { ...m.props[id], epoca: 0 };
      }
    }
    const erroresInternos = verificarOraclesInternos(mundos[0]);
    expect(erroresInternos.length).toBeGreaterThan(0);
  });

  it("mutación: fusión de propiedades con conflicto no resuelto → falla convergencia", () => {
    const seed = 0xbadf00d;
    const rng = seedRng(seed);
    const plan = generarPlan(rng, 30, ["A", "B"]);
    const mundos = ejecutarPlanDeterminista(plan, seed);
    const m0 = mundos[0];
    const m1 = mundos[1];
    const id = Object.keys(m0.props)[0];
    if (id) {
      m0.props[id] = { dueno: "A", epoca: 5 };
      m1.props[id] = { dueno: "B", epoca: 5 };
    }
    const { conflictos } = fusionarPropiedades(m0.props, m1.props);
    expect(conflictos).toContain(id);
  });

  it("prioridadDeElemento: cursores son P0, lápidas de contenido son P1", () => {
    const cursor: ElementoSala = { id: "c1", tipo: "cursor", datos: {}, actualizadoEn: 1, porDispositivo: "A" };
    const nota: ElementoSala = { id: "n1", tipo: "nota", datos: {}, actualizadoEn: 1, porDispositivo: "A" };
    const lapida: ElementoSala = { id: "l1", tipo: "nota", datos: {}, actualizadoEn: 1, porDispositivo: "A", borrado: true };
    expect(prioridadDeElemento(cursor)).toBe(0);
    expect(prioridadDeElemento(nota)).toBe(1);
    expect(prioridadDeElemento(lapida)).toBe(1);
  });

  it("fusionarEstados: anti-eco ignora lo que el propio dispositivo emitió", () => {
    const local: EstadoSala = { salaId: "s1", elementos: { e1: { id: "e1", tipo: "nota", datos: {}, actualizadoEn: 10, porDispositivo: "A" } }, reloj: 10 };
    const remoto: EstadoSala = { salaId: "s1", elementos: { e1: { id: "e1", tipo: "nota", datos: {}, actualizadoEn: 10, porDispositivo: "A" } }, reloj: 10 };
    const { resultado, conflictos } = fusionarEstados(local, remoto, "A");
    expect(conflictos).toHaveLength(0);
    expect(resultado.elementos.e1.actualizadoEn).toBe(10);
  });

  it("fusionarEstados: conflicto detectado cuando dos dispositivos tocan lo mismo", () => {
    const local: EstadoSala = { salaId: "s1", elementos: { e1: { id: "e1", tipo: "nota", datos: {}, actualizadoEn: 10, porDispositivo: "A" } }, reloj: 10 };
    const remoto: EstadoSala = { salaId: "s1", elementos: { e1: { id: "e1", tipo: "nota", datos: {}, actualizadoEn: 12, porDispositivo: "B" } }, reloj: 12 };
    const { conflictos } = fusionarEstados(local, remoto, "A");
    expect(conflictos).toContain("e1");
  });

  it("fusionarEstados: gana el actualizadoEn mayor", () => {
    const local: EstadoSala = { salaId: "s1", elementos: { e1: { id: "e1", tipo: "nota", datos: {}, actualizadoEn: 10, porDispositivo: "A" } }, reloj: 10 };
    const remoto: EstadoSala = { salaId: "s1", elementos: { e1: { id: "e1", tipo: "nota", datos: {}, actualizadoEn: 12, porDispositivo: "B" } }, reloj: 12 };
    const { resultado } = fusionarEstados(local, remoto, "A");
    expect(resultado.elementos.e1.actualizadoEn).toBe(12);
    expect(resultado.elementos.e1.porDispositivo).toBe("B");
  });

  it("fusionarEstados: a igual actualizadoEn, gana porDispositivo menor", () => {
    const local: EstadoSala = { salaId: "s1", elementos: { e1: { id: "e1", tipo: "nota", datos: {}, actualizadoEn: 10, porDispositivo: "B" } }, reloj: 10 };
    const remoto: EstadoSala = { salaId: "s1", elementos: { e1: { id: "e1", tipo: "nota", datos: {}, actualizadoEn: 10, porDispositivo: "A" } }, reloj: 10 };
    const { resultado } = fusionarEstados(local, remoto, "C");
    expect(resultado.elementos.e1.porDispositivo).toBe("A");
  });

  it("fusionarEstados: lápida gana a igual tiempo y dispositivo", () => {
    const local: EstadoSala = { salaId: "s1", elementos: { e1: { id: "e1", tipo: "nota", datos: {}, actualizadoEn: 10, porDispositivo: "A" } }, reloj: 10 };
    const remoto: EstadoSala = { salaId: "s1", elementos: { e1: { id: "e1", tipo: "nota", datos: {}, actualizadoEn: 10, porDispositivo: "A", borrado: true } }, reloj: 10 };
    const { resultado } = fusionarEstados(local, remoto, "B");
    expect(resultado.elementos.e1.borrado).toBe(true);
  });

  it("propiedad-sala: reclamar + ceder + aceptarEscritura funciona", () => {
    let props: Propiedades = {};
    props = reclamar(props, "e1", "A");
    expect(props.e1.dueno).toBe("A");
    expect(props.e1.epoca).toBe(1);
    props = traspasar(props, "e1", "A", "B");
    expect(props.e1.dueno).toBe("B");
    expect(props.e1.epoca).toBe(2);
    expect(aceptarEscritura(props, "e1", "B", 2).ok).toBe(true);
    expect(aceptarEscritura(props, "e1", "A", 2).ok).toBe(false);
    expect(aceptarEscritura(props, "e1", "B", 1).ok).toBe(false);
  });

  it("fusionarPropiedades: determinista y conmutativa", () => {
    const a: Propiedades = { e1: { dueno: "A", epoca: 2 }, e2: { dueno: "B", epoca: 1 } };
    const b: Propiedades = { e1: { dueno: "B", epoca: 3 }, e3: { dueno: "C", epoca: 1 } };
    const { resultado: r1 } = fusionarPropiedades(a, b);
    const { resultado: r2 } = fusionarPropiedades(b, a);
    expect(r1.e1.dueno).toBe("B");
    expect(r1.e1.epoca).toBe(3);
    expect(r1.e2.dueno).toBe("B");
    expect(r1.e3.dueno).toBe("C");
    expect(r2.e1.dueno).toBe("B");
    expect(r2.e1.epoca).toBe(3);
  });

  it("resumirDivergencia: frase honesta en español", () => {
    const local: EstadoSala = { salaId: "s1", elementos: { e1: { id: "e1", tipo: "nota", datos: {}, actualizadoEn: 1000, porDispositivo: "A" } }, reloj: 1000 };
    const remoto: EstadoSala = { salaId: "s1", elementos: { e1: { id: "e1", tipo: "nota", datos: {}, actualizadoEn: 2000, porDispositivo: "B" } }, reloj: 2000 };
    const res = resumirDivergencia(local, remoto);
    expect(typeof res).toBe("string");
    expect(res.length).toBeGreaterThan(0);
  });

  it("puedeEscribir: editor escribe lo suyo, no lo ajeno", () => {
    const sala: Sala = { id: "s1", tipo: "pizarra", titulo: "Test", visibilidad: "grupo", transporte: "local", miembros: { A: "editor", B: "editor" }, creadaEn: 0 };
    let props: Propiedades = {};
    props = reclamar(props, "e1", "A");
    expect(puedeEscribir(sala, "A", props, "e1")).toBe(true);
    expect(puedeEscribir(sala, "B", props, "e1")).toBe(false);
    props = reclamar(props, "e2", "B");
    expect(puedeEscribir(sala, "B", props, "e2")).toBe(true);
    expect(puedeEscribir(sala, "A", props, "e2")).toBe(false);
  });

  it("forzarTraspaso: solo el dueño de la sala puede forzar", () => {
    const sala: Sala = { id: "s1", tipo: "pizarra", titulo: "Test", visibilidad: "grupo", transporte: "local", miembros: { A: "dueno", B: "editor" }, creadaEn: 0 };
    let props: Propiedades = {};
    props = reclamar(props, "e1", "B");
    const r1 = forzarTraspaso(sala, "A", props, "e1", "A");
    expect(r1.ok).toBe(true);
    expect(r1.propiedades.e1.dueno).toBe("A");
    const r2 = forzarTraspaso(sala, "B", props, "e1", "A");
    expect(r2.ok).toBe(false);
  });
});