/**
 * Fake-world testing para sincronía de salas (skill coop-sync-testing).
 * Patrón de `referencias/fake-world-testing.md`: mundo virtual, reloj virtual,
 * red lossy sembrada, oráculos siempre válidos y gemelos mutantes.
 * PURO: sin red, sin disco, sin reloj real.
 */
import { describe, it, expect } from "vitest";
import {
  fusionarEstados,
  prioridadDeElemento,
  excedeLimite,
  type ElementoSala,
  type EstadoSala,
} from "../salas/sincronia-sala";
import {
  reclamar,
  traspasar,
  aceptarEscritura,
  fusionarPropiedades,
  puedeEscribir,
  forzarTraspaso,
  type Propiedades,
} from "../salas/propiedad-sala";
import { type Sala } from "../salas/sala";

/* ────────────────────── Generador determinista (mulberry32) ────────────────────── */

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

/* ────────────────────── Constantes del mundo falso ────────────────────── */

const DISPOSITIVOS = ["movil-ana", "portatil-bruno", "tablet-carla", "pc-dani"] as const;
const TIPOS = ["nota", "trazo", "posicion", "cursor", "historial", "avatar", "widget"] as const;
const IDS = "abcdefghijklmnopqrstuvwxyz".split("");

const MI_DISPOSITIVO = "observador-fake-world";

/* ────────────────────── Construcción de estados aleatorios ────────────────────── */

function elementoAleatorio(rnd: () => number, overrides: Partial<ElementoSala> = {}): ElementoSala {
  return {
    id: IDS[entero(rnd, 0, IDS.length - 1)],
    tipo: TIPOS[entero(rnd, 0, TIPOS.length - 1)],
    datos: { valor: rnd() },
    actualizadoEn: entero(rnd, 0, 1000),
    porDispositivo: DISPOSITIVOS[entero(rnd, 0, DISPOSITIVOS.length - 1)],
    borrado: rnd() < 0.2 || undefined,
    ...overrides,
  };
}

function estadoSalaAleatorio(rnd: () => number, salaId = "sala-fake"): EstadoSala {
  const elementos: Record<string, ElementoSala> = {};
  for (let n = entero(rnd, 1, 20); n > 0; n -= 1) {
    const el = elementoAleatorio(rnd);
    if (!elementos[el.id] || rnd() < 0.5) elementos[el.id] = el;
  }
  return { salaId, elementos, reloj: entero(rnd, 0, 10) };
}

/** Genera casos adversarios para pillar mutaciones específicas. */
function casosAdversariosEstados(): Array<[EstadoSala, EstadoSala]> {
  const casos: Array<[EstadoSala, EstadoSala]> = [];
  const T = 1000;

  // Caso 1: LÁPIDA ENTRA vs edición local (para empate-sin-lapida)
  // La lápida entrante debería ganar sobre la edición local
  casos.push([
    { salaId: "s", elementos: { x: { id: "x", tipo: "nota", datos: {}, actualizadoEn: T, porDispositivo: "d1" } }, reloj: 1 },
    { salaId: "s", elementos: { x: { id: "x", tipo: "nota", datos: {}, actualizadoEn: T, porDispositivo: "d1", borrado: true } }, reloj: 1 },
  ]);

  // Caso 2: mismo timestamp, dispositivos distintos (para sin-desempate-dispositivo)
  casos.push([
    { salaId: "s", elementos: { y: { id: "y", tipo: "nota", datos: {}, actualizadoEn: T, porDispositivo: "aaa" } }, reloj: 1 },
    { salaId: "s", elementos: { y: { id: "y", tipo: "nota", datos: {}, actualizadoEn: T, porDispositivo: "zzz" } }, reloj: 1 },
  ]);

  // Caso 3: timestamp distinto - mayor gana (para gana-el-menor)
  casos.push([
    { salaId: "s", elementos: { z: { id: "z", tipo: "nota", datos: {}, actualizadoEn: T, porDispositivo: "d1" } }, reloj: 1 },
    { salaId: "s", elementos: { z: { id: "z", tipo: "nota", datos: {}, actualizadoEn: T + 100, porDispositivo: "d2" } }, reloj: 1 },
  ]);

  return casos;
}

// Casos adversarios que rompen conmutatividad (solo para tests de mutación)
function casosAdversariosEstadosNoConmutativos(): Array<[EstadoSala, EstadoSala]> {
  const casos: Array<[EstadoSala, EstadoSala]> = [];
  const T = 1000;

  // Caso 4: anti-eco - elemento del MISMO dispositivo en remoto (para anti-eco-roto)
  // El real lo ignora, el mutado lo aplica - NO es conmutativo por diseño
  casos.push([
    { salaId: "s", elementos: { w: { id: "w", tipo: "nota", datos: {}, actualizadoEn: T, porDispositivo: MI_DISPOSITIVO } }, reloj: 1 },
    { salaId: "s", elementos: { w: { id: "w", tipo: "nota", datos: { eco: true }, actualizadoEn: T + 1000, porDispositivo: MI_DISPOSITIVO } }, reloj: 1 },
  ]);

  return casos;
}

function casosAdversariosPropiedades(): Array<[Propiedades, Propiedades]> {
  const casos: Array<[Propiedades, Propiedades]> = [];

  // Caso 1: misma época, dueños distintos (para desempate-dueno)
  casos.push([
    { p1: { dueno: "aaa", epoca: 3 } },
    { p1: { dueno: "zzz", epoca: 3 } },
  ]);

  // Caso 2: épocas distintas - epoch mayor debe ganar (para epoca-menor-gana)
  casos.push([
    { p2: { dueno: "a", epoca: 5 } },
    { p2: { dueno: "b", epoca: 2 } },
  ]);

  // Caso 3: épocas distintas, dueño con epoch menor es alfabéticamente primero
  // fusiona-sin-epoca elegiría "aaa" (alfabéticamente primero) aunque tenga epoch 1
  // mientras que el real elegiría "zzz" con epoch 5
  casos.push([
    { p3: { dueno: "aaa", epoca: 1 } },
    { p3: { dueno: "zzz", epoca: 5 } },
  ]);

  // Caso 4: epoch mayor con dueño alfabéticamente posterior
  // fusiona-sin-epoca elegiría "aaa" (epoch 2) vs "zzz" (epoch 5) -> "aaa"
  // real elegiría "zzz" (epoch 5 > 2)
  casos.push([
    { p4: { dueno: "aaa", epoca: 2 } },
    { p4: { dueno: "zzz", epoca: 5 } },
  ]);

  return casos;
}

function propiedadesAleatorias(rnd: () => number): Propiedades {
  const p: Propiedades = {};
  const PERSONAS = ["ana", "bruno", "carla", "dani", "elena"] as const;
  for (let n = entero(rnd, 1, 15); n > 0; n -= 1) {
    const id = IDS[entero(rnd, 0, IDS.length - 1)];
    p[id] = { dueno: PERSONAS[entero(rnd, 0, PERSONAS.length - 1)], epoca: entero(rnd, 1, 5) };
  }
  return p;
}

function salaBase(): Sala {
  return {
    id: "sala-fake",
    tipo: "escena3d",
    titulo: "Fake World Sala",
    visibilidad: "privada",
    transporte: "local",
    miembros: { ana: "dueno", bruno: "editor", carla: "comentarista", dani: "observador" },
    creadaEn: 1_757_000_000_000,
  };
}

/* ────────────────────── Oráculos (invariantes que siempre deben cumplirse) ────────────────────── */

const canonElementos = (e: Record<string, ElementoSala>) =>
  JSON.stringify(Object.keys(e).sort().map((k) => e[k]));
const canonPropiedades = (p: Propiedades) =>
  JSON.stringify(Object.keys(p).sort().map((k) => p[k]));

interface FalloOraculo {
  nombre: string;
  mensaje: string;
}

function oraculosFusionEstados(
  local: EstadoSala,
  remoto: EstadoSala,
  resultado: EstadoSala,
  conflictos: string[],
): FalloOraculo[] {
  const fallos: FalloOraculo[] = [];

  // 1. Conmutatividad: fusionar(A,B) === fusionar(B,A)
  const ab = fusionarEstados(local, remoto, MI_DISPOSITIVO);
  const ba = fusionarEstados(remoto, local, MI_DISPOSITIVO);
  if (canonElementos(ab.resultado.elementos) !== canonElementos(ba.resultado.elementos)) {
    fallos.push({ nombre: "conmutatividad", mensaje: "fusionar(A,B) ≠ fusionar(B,A)" });
  }
  if (JSON.stringify(ab.conflictos.sort()) !== JSON.stringify(ba.conflictos.sort())) {
    fallos.push({ nombre: "conmutatividad-conflictos", mensaje: "conflictos distintos en orden inverso" });
  }

  // 2. Idempotencia: fusionar(A,A) === A
  const aa = fusionarEstados(local, local, MI_DISPOSITIVO);
  if (canonElementos(aa.resultado.elementos) !== canonElementos(local.elementos)) {
    fallos.push({ nombre: "idempotencia", mensaje: "fusionar(A,A) ≠ A" });
  }
  if (aa.conflictos.length > 0) {
    fallos.push({ nombre: "idempotencia-conflictos", mensaje: "fusionar(A,A) genera conflictos" });
  }

  // 3. Reloj: siempre el máximo
  if (resultado.reloj !== Math.max(local.reloj, remoto.reloj)) {
    fallos.push({ nombre: "reloj-maximo", mensaje: `reloj ${resultado.reloj} ≠ max(${local.reloj}, ${remoto.reloj})` });
  }

  // 4. Lápidas: una lápida más nueva que todas las ediciones gana
  const lapidas = new Map<string, ElementoSala>();
  const ediciones = new Map<string, ElementoSala[]>();
  for (const e of [local, remoto]) {
    for (const el of Object.values(e.elementos)) {
      if (!el.borrado) ediciones.set(el.id, [...(ediciones.get(el.id) ?? []), el]);
      else if (!lapidas.has(el.id) || el.actualizadoEn > lapidas.get(el.id)!.actualizadoEn) {
        lapidas.set(el.id, el);
      }
    }
  }
  for (const [id, l] of Array.from(lapidas.entries())) {
    const ganaLapida = (ediciones.get(id) ?? []).every(
      (e) => l.actualizadoEn > e.actualizadoEn || (l.actualizadoEn === e.actualizadoEn && l.porDispositivo <= e.porDispositivo)
    );
    if (ganaLapida && !resultado.elementos[id]?.borrado) {
      fallos.push({ nombre: `lapida-${id}`, mensaje: "lápida ganadora no aplicada" });
    }
  }

  // 5. Sala distinta: no fusiona, devuelve local y avisa
  if (local.salaId !== remoto.salaId) {
    if (!conflictos.includes("sala-distinta")) {
      fallos.push({ nombre: "sala-distinta-conflicto", mensaje: "salas distintas sin conflicto" });
    }
    if (canonElementos(resultado.elementos) !== canonElementos(local.elementos)) {
      fallos.push({ nombre: "sala-distinta-no-fusiona", mensaje: "salas distintas fusionaron elementos" });
    }
  }

  // 6. Desempate por dispositivo: si actualizadoEn igual, porDispositivo menor gana
  for (const [id, el] of Object.entries(resultado.elementos)) {
    const enLocal = local.elementos[id];
    const enRemoto = remoto.elementos[id];
    if (enLocal && enRemoto && enLocal.actualizadoEn === enRemoto.actualizadoEn && enLocal.porDispositivo !== enRemoto.porDispositivo) {
      const esperado = enLocal.porDispositivo < enRemoto.porDispositivo ? enLocal : enRemoto;
      if (el.porDispositivo !== esperado.porDispositivo || el.actualizadoEn !== esperado.actualizadoEn) {
        fallos.push({ nombre: `desempate-dispositivo-${id}`, mensaje: "desempate por dispositivo no respetado" });
      }
    }
  }

  // 7. Desempate por lápida: si actualizadoEn y porDispositivo iguales, borrado=true gana
  for (const [id, el] of Object.entries(resultado.elementos)) {
    const enLocal = local.elementos[id];
    const enRemoto = remoto.elementos[id];
    if (enLocal && enRemoto && enLocal.actualizadoEn === enRemoto.actualizadoEn && enLocal.porDispositivo === enRemoto.porDispositivo && Boolean(enLocal.borrado) !== Boolean(enRemoto.borrado)) {
      const esperado = enLocal.borrado ? enLocal : enRemoto;
      if (el.borrado !== esperado.borrado) {
        fallos.push({ nombre: `desempate-lapida-${id}`, mensaje: "desempate por lápida no respetado" });
      }
    }
  }

  // 8. Anti-eco: elementos del propio dispositivo en remoto se ignoran
  for (const [id, el] of Object.entries(resultado.elementos)) {
    const enRemoto = remoto.elementos[id];
    const enLocal = local.elementos[id];
    if (enRemoto && enRemoto.porDispositivo === MI_DISPOSITIVO) {
      // El elemento en remoto es del propio dispositivo: debe ser ignorado
      // El resultado debe ser igual al local (si existía) o no tener el elemento (si no existía en local)
      if (enLocal) {
        if (el.actualizadoEn !== enLocal.actualizadoEn || el.porDispositivo !== enLocal.porDispositivo || Boolean(el.borrado) !== Boolean(enLocal.borrado)) {
          fallos.push({ nombre: `anti-eco-${id}`, mensaje: "eco del propio dispositivo no ignorado" });
        }
      } else {
        // No existía en local, no debería aparecer en resultado
        fallos.push({ nombre: `anti-eco-${id}`, mensaje: "eco del propio dispositivo creado de la nada" });
      }
    }
  }

  return fallos;
}

function oraculosFusionPropiedades(a: Propiedades, b: Propiedades, res: Propiedades, conflictos: string[]): FalloOraculo[] {
  const fallos: FalloOraculo[] = [];

  // 1. Conmutatividad
  const ab = fusionarPropiedades(a, b);
  const ba = fusionarPropiedades(b, a);
  if (canonPropiedades(ab.resultado) !== canonPropiedades(ba.resultado)) {
    fallos.push({ nombre: "conmutatividad", mensaje: "fusionarPropiedades(A,B) ≠ fusionarPropiedades(B,A)" });
  }
  if (JSON.stringify(ab.conflictos.sort()) !== JSON.stringify(ba.conflictos.sort())) {
    fallos.push({ nombre: "conmutatividad-conflictos", mensaje: "conflictos distintos en orden inverso" });
  }

  // 2. Idempotencia
  const aa = fusionarPropiedades(a, a);
  if (canonPropiedades(aa.resultado) !== canonPropiedades(a)) {
    fallos.push({ nombre: "idempotencia", mensaje: "fusionarPropiedades(A,A) ≠ A" });
  }
  if (aa.conflictos.length > 0) {
    fallos.push({ nombre: "idempotencia-conflictos", mensaje: "fusionarPropiedades(A,A) genera conflictos" });
  }

  // 3. Época mayor gana SIEMPRE (incluso cuando dueños son distintos)
  for (const [id, prop] of Object.entries(res)) {
    const enA = a[id];
    const enB = b[id];
    if (enA && enB) {
      const esperada = enA.epoca > enB.epoca ? enA : enB.epoca > enA.epoca ? enB : enA.dueno < enB.dueno ? enA : enB;
      if (prop.epoca !== esperada.epoca || prop.dueno !== esperada.dueno) {
        fallos.push({ nombre: `epoca-mayor-${id}`, mensaje: `época mayor no ganó para ${id}` });
      }
    }
  }

  // 4. Conflictos = dueños distintos en la fusión
  for (const [id, prop] of Object.entries(res)) {
    const enA = a[id];
    const enB = b[id];
    if (enA && enB && enA.dueno !== enB.dueno) {
      if (!conflictos.includes(id)) {
        fallos.push({ nombre: `conflicto-falta-${id}`, mensaje: `dueños distintos en ${id} sin conflicto` });
      }
    }
  }
  for (const id of conflictos) {
    const enA = a[id];
    const enB = b[id];
    if (!enA || !enB || enA.dueno === enB.dueno) {
      fallos.push({ nombre: `conflicto-falso-${id}`, mensaje: `conflicto reportado sin dueños distintos en ${id}` });
    }
  }

  // 5. Desempate por dueño alfabético cuando épocas iguales
  for (const [id, prop] of Object.entries(res)) {
    const enA = a[id];
    const enB = b[id];
    if (enA && enB && enA.epoca === enB.epoca && enA.dueno !== enB.dueno) {
      const esperado = enA.dueno < enB.dueno ? enA : enB;
      if (prop.dueno !== esperado.dueno || prop.epoca !== enA.epoca) {
        fallos.push({ nombre: `desempate-dueno-${id}`, mensaje: "desempate por dueño alfabético no respetado" });
      }
    }
  }

  // 6. Época estricta: si epocaA > epocaB, A gana SIN IMPORTAR dueños
  // Esto pilla "fusiona-sin-epoca" que ignora epoch y solo mira dueño
  for (const [id, prop] of Object.entries(res)) {
    const enA = a[id];
    const enB = b[id];
    if (enA && enB && enA.epoca !== enB.epoca) {
      const esperada = enA.epoca > enB.epoca ? enA : enB;
      if (prop.epoca !== esperada.epoca || prop.dueno !== esperada.dueno) {
        fallos.push({ nombre: `epoca-estricta-${id}`, mensaje: `época mayor ignorada en favor de dueño para ${id}` });
      }
    }
  }

  return fallos;
}

/* ────────────────────── Gemelos mutantes (cada uno rompe UNA regla) ────────────────────── */

type MutacionEstados =
  | "gana-el-menor"           // invierte la comparación de actualizadoEn
  | "ignora-lapidas"          // salta elementos borrados
  | "sin-desempate-dispositivo" // no desempata por porDispositivo
  | "empate-sin-lapida"       // no desempata por borrado (nombre interno)
  | "reloj-suma"              // suma relojes en vez de max
  | "anti-eco-roto"           // no ignora eco del propio dispositivo
  | "fusion-salas-distintas"; // fusiona salas con IDs distintos

function fusionarEstadosMutado(m: MutacionEstados) {
  return (local: EstadoSala, remoto: EstadoSala, mi: string) => {
    if (local.salaId !== remoto.salaId) {
      if (m === "fusion-salas-distintas") {
        // Mutación: fusiona aunque sean salas distintas
        const elementos: Record<string, ElementoSala> = { ...local.elementos };
        for (const [id, e] of Object.entries(remoto.elementos)) {
          if (!elementos[id] || e.actualizadoEn > elementos[id].actualizadoEn) elementos[id] = e;
        }
        return { resultado: { salaId: local.salaId, elementos, reloj: Math.max(local.reloj, remoto.reloj) }, conflictos: [] };
      }
      return { resultado: local, conflictos: ["sala-distinta"] };
    }
    const elementos: Record<string, ElementoSala> = { ...local.elementos };
    const conflictos: string[] = [];
    for (const [id, e] of Object.entries(remoto.elementos)) {
      if (m === "anti-eco-roto" && e.porDispositivo === mi) {
        // Mutación: no ignora eco
      } else if (e.porDispositivo === mi) {
        continue; // anti-eco normal
      }
      if (m === "ignora-lapidas" && e.borrado) continue;
      const actual = elementos[id];
      if (!actual) { elementos[id] = e; continue; }
      if (actual.actualizadoEn === e.actualizadoEn && actual.porDispositivo === e.porDispositivo && Boolean(actual.borrado) === Boolean(e.borrado)) continue;
      if (actual.porDispositivo !== e.porDispositivo) conflictos.push(id);
      let gana = false;
      if (m === "gana-el-menor") {
        gana = e.actualizadoEn < actual.actualizadoEn;
      } else if (e.actualizadoEn !== actual.actualizadoEn) {
        gana = e.actualizadoEn > actual.actualizadoEn;
      } else if (m !== "sin-desempate-dispositivo" && e.porDispositivo !== actual.porDispositivo) {
        gana = e.porDispositivo < actual.porDispositivo;
      } else if (m !== "empate-sin-lapida" && Boolean(e.borrado) && !actual.borrado) {
        gana = true;
      }
      if (gana) elementos[id] = e;
    }
    const reloj = m === "reloj-suma" ? local.reloj + remoto.reloj : Math.max(local.reloj, remoto.reloj);
    return { resultado: { salaId: local.salaId, elementos, reloj }, conflictos: conflictos.sort() };
  };
}

type MutacionPropiedades =
  | "epoca-menor-gana"      // época menor gana
  | "desempate-mayor"       // desempate por dueño mayor
  | "sin-conflictos"        // no reporta conflictos
  | "fusiona-sin-epoca";    // ignora época, solo dueño

function fusionarPropiedadesMutada(m: MutacionPropiedades) {
  return (a: Propiedades, b: Propiedades) => {
    const resultado: Propiedades = { ...a };
    const conflictos: string[] = [];
    for (const [id, otra] of Object.entries(b)) {
      const mia = resultado[id];
      if (!mia) { resultado[id] = otra; continue; }
      const dueñosDistintos = mia.dueno !== otra.dueno;
      if (dueñosDistintos && m !== "sin-conflictos") conflictos.push(id);
      let gana = false;
      if (m === "epoca-menor-gana") {
        gana = otra.epoca < mia.epoca;
      } else if (m === "fusiona-sin-epoca") {
        // Mutación: ignora época completamente, solo compara dueños
        gana = otra.dueno < mia.dueno;
      } else if (mia.epoca !== otra.epoca) {
        gana = otra.epoca > mia.epoca;
      } else if (m === "desempate-mayor") {
        gana = otra.dueno > mia.dueno;
      } else {
        gana = otra.dueno < mia.dueno;
      }
      if (gana) resultado[id] = otra;
    }
    return { resultado, conflictos: conflictos.sort() };
  };
}

/* ────────────────────── Ejecutor de batería de pruebas ────────────────────── */

function bateriaEstados(
  fusionar: (local: EstadoSala, remoto: EstadoSala, mi: string) => { resultado: EstadoSala; conflictos: string[] },
  semillas: number[],
  casosPorSemilla: number,
  opciones: { soloConmutativos?: boolean } = {},
): { semilla: number; caso: number; fallos: FalloOraculo[] } | null {
  // Primero: casos adversarios dirigidos (solo conmutativos para el test principal)
  const casosConmutativos = casosAdversariosEstados();
  for (const [a, b] of casosConmutativos) {
    const res = fusionar(a, b, MI_DISPOSITIVO);
    const fallos = oraculosFusionEstados(a, b, res.resultado, res.conflictos);
    if (fallos.length > 0) return { semilla: -1, caso: -1, fallos };
  }

  // Luego: fuzzing aleatorio
  for (const semilla of semillas) {
    const rnd = mulberry32(semilla);
    for (let caso = 0; caso < casosPorSemilla; caso += 1) {
      const a = estadoSalaAleatorio(rnd);
      const b = estadoSalaAleatorio(rnd);
      const c = estadoSalaAleatorio(rnd);
      const res = fusionar(a, b, MI_DISPOSITIVO);
      const fallos = oraculosFusionEstados(a, b, res.resultado, res.conflictos);
      // Asociatividad: (A∘B)∘C === A∘(B∘C)
      const izq = fusionar(fusionar(a, b, MI_DISPOSITIVO).resultado, c, MI_DISPOSITIVO).resultado;
      const der = fusionar(a, fusionar(b, c, MI_DISPOSITIVO).resultado, MI_DISPOSITIVO).resultado;
      if (canonElementos(izq.elementos) !== canonElementos(der.elementos)) {
        fallos.push({ nombre: "asociatividad", mensaje: "(A∘B)∘C ≠ A∘(B∘C)" });
      }
      if (fallos.length > 0) return { semilla, caso, fallos };
    }
  }
  return null;
}

// Batería para mutaciones: incluye casos no conmutativos
function bateriaEstadosMutacion(
  fusionar: (local: EstadoSala, remoto: EstadoSala, mi: string) => { resultado: EstadoSala; conflictos: string[] },
  semillas: number[],
  casosPorSemilla: number,
): { semilla: number; caso: number; fallos: FalloOraculo[] } | null {
  // Primero: todos los casos adversarios (incluyendo no conmutativos)
  for (const [a, b] of [...casosAdversariosEstados(), ...casosAdversariosEstadosNoConmutativos()]) {
    const res = fusionar(a, b, MI_DISPOSITIVO);
    const fallos = oraculosFusionEstados(a, b, res.resultado, res.conflictos);
    if (fallos.length > 0) return { semilla: -1, caso: -1, fallos };
  }

  // Luego: fuzzing aleatorio
  for (const semilla of semillas) {
    const rnd = mulberry32(semilla);
    for (let caso = 0; caso < casosPorSemilla; caso += 1) {
      const a = estadoSalaAleatorio(rnd);
      const b = estadoSalaAleatorio(rnd);
      const c = estadoSalaAleatorio(rnd);
      const res = fusionar(a, b, MI_DISPOSITIVO);
      const fallos = oraculosFusionEstados(a, b, res.resultado, res.conflictos);
      // Asociatividad: (A∘B)∘C === A∘(B∘C)
      const izq = fusionar(fusionar(a, b, MI_DISPOSITIVO).resultado, c, MI_DISPOSITIVO).resultado;
      const der = fusionar(a, fusionar(b, c, MI_DISPOSITIVO).resultado, MI_DISPOSITIVO).resultado;
      if (canonElementos(izq.elementos) !== canonElementos(der.elementos)) {
        fallos.push({ nombre: "asociatividad", mensaje: "(A∘B)∘C ≠ A∘(B∘C)" });
      }
      if (fallos.length > 0) return { semilla, caso, fallos };
    }
  }
  return null;
}

function bateriaPropiedades(
  fusionar: (a: Propiedades, b: Propiedades) => { resultado: Propiedades; conflictos: string[] },
  semillas: number[],
  casosPorSemilla: number,
): { semilla: number; caso: number; fallos: FalloOraculo[] } | null {
  // Primero: casos adversarios dirigidos
  for (const [a, b] of casosAdversariosPropiedades()) {
    const res = fusionar(a, b);
    const fallos = oraculosFusionPropiedades(a, b, res.resultado, res.conflictos);
    if (fallos.length > 0) return { semilla: -1, caso: -1, fallos };
  }

  // Luego: fuzzing aleatorio
  for (const semilla of semillas) {
    const rnd = mulberry32(semilla);
    for (let caso = 0; caso < casosPorSemilla; caso += 1) {
      const a = propiedadesAleatorias(rnd);
      const b = propiedadesAleatorias(rnd);
      const res = fusionar(a, b);
      const fallos = oraculosFusionPropiedades(a, b, res.resultado, res.conflictos);
      if (fallos.length > 0) return { semilla, caso, fallos };
    }
  }
  return null;
}

/* ────────────────────── Tests ────────────────────── */

const SEMILLAS = [1, 7, 42, 2025, 1025, 999, 12345];
const CASOS = 200;

describe("salas · fake-world testing: sincronía (fusionarEstados)", () => {
  it(`${CASOS} casos × ${SEMILLAS.length} semillas pasan todos los oráculos`, () => {
    const fallo = bateriaEstados(fusionarEstados, SEMILLAS, CASOS);
    expect(fallo, fallo ? `semilla ${fallo.semilla}, caso ${fallo.caso}: ${fallo.fallos.map(f => f.nombre).join(", ")}` : "").toBeNull();
  });

  const mutantes: MutacionEstados[] = [
    "gana-el-menor",
    "ignora-lapidas",
    "sin-desempate-dispositivo",
    "empate-sin-lapida",
    "reloj-suma",
    "anti-eco-roto",
    "fusion-salas-distintas",
  ];

  it("cada gemelo mutante es cazado por al menos un oráculo", () => {
    for (const m of mutantes) {
      const fallo = bateriaEstadosMutacion(fusionarEstadosMutado(m), SEMILLAS, CASOS);
      expect(fallo, `el mutante «${m}» sobrevivió a todos los oráculos`).not.toBeNull();
    }
  });
});

describe("salas · fake-world testing: propiedad (fusionarPropiedades)", () => {
  it(`${CASOS} casos × ${SEMILLAS.length} semillas pasan todos los oráculos`, () => {
    const fallo = bateriaPropiedades(fusionarPropiedades, SEMILLAS, CASOS);
    expect(fallo, fallo ? `semilla ${fallo.semilla}, caso ${fallo.caso}: ${fallo.fallos.map(f => f.nombre).join(", ")}` : "").toBeNull();
  });

  const mutantes: MutacionPropiedades[] = [
    "epoca-menor-gana",
    "desempate-mayor",
    "sin-conflictos",
    "fusiona-sin-epoca",
  ];

  it("cada gemelo mutante es cazado por al menos un oráculo", () => {
    for (const m of mutantes) {
      const fallo = bateriaPropiedades(fusionarPropiedadesMutada(m), SEMILLAS, CASOS);
      expect(fallo, `el mutante «${m}» sobrevivió a todos los oráculos`).not.toBeNull();
    }
  });
});

describe("salas · fake-world testing: red lossy simulada", () => {
  it("simula pérdida, duplicados y reorden; la fusión converge", () => {
    const rnd = mulberry32(4242);
    const base = estadoSalaAleatorio(rnd);
    const mensajes: ElementoSala[] = [];

    // Genera 50 "mensajes de red" con pérdida (30%), duplicados (20%), reorden
    for (let i = 0; i < 50; i += 1) {
      const el = elementoAleatorio(rnd, { actualizadoEn: i * 10 });
      if (rnd() < 0.3) continue; // pérdida
      mensajes.push(el);
      if (rnd() < 0.2) mensajes.push({ ...el, actualizadoEn: el.actualizadoEn + 1 }); // duplicado con marca distinta
    }
    // Reorden aleatorio
    for (let i = mensajes.length - 1; i > 0; i -= 1) {
      const j = entero(rnd, 0, i);
      [mensajes[i], mensajes[j]] = [mensajes[j], mensajes[i]];
    }

    // Aplica mensajes uno a uno como si llegaran de la red
    let estado = base;
    for (const msg of mensajes) {
      const remoto: EstadoSala = { salaId: base.salaId, elementos: { [msg.id]: msg }, reloj: estado.reloj };
      const fusion = fusionarEstados(estado, remoto, MI_DISPOSITIVO);
      // Oráculo: tras cada paso, la fusión es conmutativa con el estado actual
      const ida = fusionarEstados(estado, remoto, MI_DISPOSITIVO);
      const vuelta = fusionarEstados(remoto, estado, MI_DISPOSITIVO);
      expect(canonElementos(ida.resultado.elementos)).toBe(canonElementos(vuelta.resultado.elementos));
      estado = fusion.resultado;
    }

    // Estado final: oráculos completos
    const fallos = oraculosFusionEstados(base, estado, estado, []);
    expect(fallos).toEqual([]);
  });
});

describe("salas · fake-world testing: quiescencia y convergencia", () => {
  it("tras aplicar todos los mensajes de 4 dispositivos, la fusión es asociativa y conmutativa", () => {
    const rnd = mulberry32(777);
    const base: EstadoSala = { salaId: "convergencia", elementos: {}, reloj: 0 };

    // 4 dispositivos generan cambios independientes
    const dispositivos = DISPOSITIVOS;
    const estados: EstadoSala[] = [];

    for (const disp of dispositivos) {
      let e = base;
      for (let i = 0; i < 30; i += 1) {
        const el = elementoAleatorio(rnd, { porDispositivo: disp, actualizadoEn: i * 100 + entero(rnd, 0, 50) });
        const remoto: EstadoSala = { salaId: base.salaId, elementos: { [el.id]: el }, reloj: e.reloj + 1 };
        e = fusionarEstados(e, remoto, MI_DISPOSITIVO).resultado;
      }
      estados.push(e);
    }

    // Fusiona todos en orden: ((e0 ∘ e1) ∘ e2) ∘ e3
    let reducido = estados[0];
    for (let i = 1; i < estados.length; i += 1) {
      reducido = fusionarEstados(reducido, estados[i], MI_DISPOSITIVO).resultado;
    }

    // Verifica asociatividad: (e0 ∘ e1) ∘ (e2 ∘ e3) === reducido
    const izq = fusionarEstados(
      fusionarEstados(estados[0], estados[1], MI_DISPOSITIVO).resultado,
      fusionarEstados(estados[2], estados[3], MI_DISPOSITIVO).resultado,
      MI_DISPOSITIVO
    ).resultado;
    expect(canonElementos(izq.elementos)).toBe(canonElementos(reducido.elementos));

    // Verifica conmutatividad del resultado final con cualquier orden
    const der = fusionarEstados(
      fusionarEstados(estados[3], estados[2], MI_DISPOSITIVO).resultado,
      fusionarEstados(estados[1], estados[0], MI_DISPOSITIVO).resultado,
      MI_DISPOSITIVO
    ).resultado;
    expect(canonElementos(der.elementos)).toBe(canonElementos(reducido.elementos));
  });
});

describe("salas · fake-world testing: propiedad + rol (integración)", () => {
  it("un editor puede escribir lo suyo y lo sin dueño; no lo ajeno", () => {
    const s = salaBase();
    const p: Propiedades = {
      "avatar-1": { dueno: "bruno", epoca: 2 }, // del editor
      "widget-1": { dueno: "ana", epoca: 1 },   // de la dueña
      "libre-1": { dueno: "carla", epoca: 1 },  // de comentarista
    };

    expect(puedeEscribir(s, "bruno", p, "avatar-1")).toBe(true);  // suyo
    expect(puedeEscribir(s, "bruno", p, "widget-1")).toBe(false); // ajeno (dueña)
    expect(puedeEscribir(s, "bruno", {}, "nuevo-1")).toBe(true);  // sin dueño
    expect(puedeEscribir(s, "carla", p, "libre-1")).toBe(false);  // comentarista no edita
  });

  it("forzarTraspaso solo funciona para el dueño de la sala y registra quién/quién", () => {
    const s = salaBase();
    const p: Propiedades = { "objeto-1": { dueno: "bruno", epoca: 3 } };

    const no = forzarTraspaso(s, "bruno", p, "objeto-1", "carla");
    expect(no.ok).toBe(false);

    const si = forzarTraspaso(s, "ana", p, "objeto-1", "carla");
    expect(si.ok).toBe(true);
    if (si.ok) {
      expect(si.propiedades["objeto-1"]).toEqual({ dueno: "carla", epoca: 4 });
      expect(si.porQuien).toBe("ana");
      expect(si.aQuien).toBe("carla");
    }
    expect(p["objeto-1"]).toEqual({ dueno: "bruno", epoca: 3 }); // inmutabilidad
  });
});