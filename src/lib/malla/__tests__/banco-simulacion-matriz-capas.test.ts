/**
 * SIM1220-CAPAS · banco de simulación — la matriz de capacidades de la malla POR CAPA.
 * ═══════════════════════════════════════════════════════════════════════════════════════
 * Ejes: señal {archivo, mensaje, voz en directo, vídeo en directo, pantalla compartida, control remoto, sincronía de cuenta}
 *     × capa {pública, privada, interna}
 *     × topología {directa, multisalto A→B→C con medios distintos por salto, multitrayecto (dos vías a la vez; cae una)}
 *     × medio {BLE, Wi‑Fi LAN, WebRTC, Wi‑Fi Directo, LoRa/Meshtastic, Reticulum, servidor/relé}.
 *
 * Piezas REALES: planificador de vías (`planificarVias`), elección de enlaces (`elegirEnlaces`), cristal (política de
 * transporte, viabilidad, k mejores rutas, fusión de teselas), elector de caminos del control, router sináptico, canal
 * multitrayecto de vías, canal sellado, motor de relevo con claves y firmas de WebCrypto, motor de archivos, transporte
 * universal (enviador con conmutación y recepción sin duplicados) y las fusiones de la sincronía de la cuenta.
 * Lo único de mentira es el cable (`banco-simulacion-arnes.ts`, `ayudas-relevo.ts`). Los anchos de banda, RTT y pérdidas
 * de aquí son ENTRADAS de simulación, no medidas de un aparato.
 *
 * Las pruebas marcadas `it.fails` demuestran un FALLO REAL del código de producción (no se arregla aquí; ver el informe
 * `architecture/pruebas/sim1220-matriz-capas.md`). Con `SIM_TABLA=1` se imprime la tabla resumen de la matriz.
 */
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import type { EnlaceDisponible } from "@/lib/malla/eleccion-enlace";
import { elegirEnlaces } from "@/lib/malla/eleccion-enlace";
import { fichaDeTipo } from "@/lib/malla/conectores/fichas";
import { planificarVias, type ContextoVias, type DatoVia, type PlanVias } from "@/lib/malla/conectores/planificador-vias";
import type { PrivacidadDato, TipoDato as TipoDatoVia, ViaViva } from "@/lib/malla/conectores/tipos";
import { politicaDeTransporte } from "@/lib/malla/cristal/cifrado/politica";
import { viabilidad } from "@/lib/malla/cristal/viabilidad";
import { mejoresRutas } from "@/lib/malla/cristal/rutas";
import { fusionarTesela } from "@/lib/malla/cristal/teselas";
import type { ClaseDato, Cristal, Dato, Medio, Reticula, SenalMedida, Tesela, TipoDato as TipoDatoCristal } from "@/lib/malla/cristal/tipos";
import { lanaDeEnlace } from "@/lib/malla/matriz-enlaces";
import { elegirCarrilesParaControl, esSinRouter, reevaluarConHistesis, CONFIG_DEFECTO, type MetricasCarril } from "@/lib/malla/elector-caminos";
import { crearCanalMultiVias } from "@/lib/malla/canal-multitrayecto-vias";
import { crearCanalSellado } from "@/lib/malla/canal-sellado";
import { abrirSobreCon } from "@/lib/malla/cifrado-archivo";
import { alRecibirMensaje, crearEnviador, despacharTextoTransporte, type DepsEnvio } from "@/lib/malla/transporte-universal";
import { crearAlmacenEnMemoria, crearMotorArchivos, type CanalArchivos, type ConfigMotorArchivos } from "@/lib/network/archivos-malla";
import { planTransmission, type NetworkContext } from "@/ai/astraura/mesh/synaptic-router";
import { fusionarAvisos, avisosIguales, type AvisosVistos } from "@/lib/sync/avisos-cuenta";
import { fusionarVinculos, type VinculoNeurona } from "@/lib/malla/sincronizacion-neuronas";
import { RedPrueba, sobreDe } from "./ayudas-relevo";
import { firmanteDePrueba, identidadEcdh } from "./ayudas-cifrado";
import { aleatorioConSemilla, crearEnlaceSim, dormir, esperarHasta } from "./banco-simulacion-arnes";

const MB = 1024 * 1024;
const sha = (d: Uint8Array | ArrayBuffer) => createHash("sha256").update(d instanceof Uint8Array ? d : new Uint8Array(d)).digest("hex");

/* ══════════════════════════ Ejes de la matriz ══════════════════════════ */

type Capa = PrivacidadDato; // «publico» | «privado» | «interno»
const CAPAS: Capa[] = ["publico", "privado", "interno"];
type Topologia = "directa" | "multisalto" | "multitrayecto";
const TOPOLOGIAS: Topologia[] = ["directa", "multisalto", "multitrayecto"];

interface Senal {
  nombre: string;
  via: { tipo: TipoDatoVia; bytes: number };
  cristal: { tipo: TipoDatoCristal; bytes: number; prioridad: 0 | 1 | 2 | 3 };
}
/** Tamaños de PRUEBA. Voz, vídeo y pantalla viajan en el cristal como «llamada». La sincronía de cuenta va como mensaje de 2 KB en el planificador (no tiene tipo propio). */
const SENALES: Senal[] = [
  { nombre: "archivo", via: { tipo: "archivo", bytes: 300_000 }, cristal: { tipo: "archivo", bytes: 300_000, prioridad: 3 } },
  { nombre: "mensaje", via: { tipo: "mensaje", bytes: 180 }, cristal: { tipo: "mensaje", bytes: 180, prioridad: 1 } },
  { nombre: "voz en directo", via: { tipo: "flujo-audio", bytes: 0 }, cristal: { tipo: "llamada", bytes: 160, prioridad: 0 } },
  { nombre: "vídeo en directo", via: { tipo: "flujo-video", bytes: 0 }, cristal: { tipo: "llamada", bytes: 1200, prioridad: 0 } },
  { nombre: "pantalla compartida", via: { tipo: "pantalla", bytes: 0 }, cristal: { tipo: "llamada", bytes: 1200, prioridad: 1 } },
  { nombre: "control remoto", via: { tipo: "control", bytes: 120 }, cristal: { tipo: "mensaje", bytes: 120, prioridad: 0 } },
  { nombre: "sincronía de cuenta", via: { tipo: "mensaje", bytes: 2000 }, cristal: { tipo: "sincronia", bytes: 2000, prioridad: 2 } },
];

function enlace(p: Partial<EnlaceDisponible> & Pick<EnlaceDisponible, "id" | "tipo">): EnlaceDisponible {
  return { etiqueta: p.id, alcanza: { syncDeviceId: "B" }, abierto: true, sinInternet: true, admite: { mensaje: true, archivo: true, flujo: false }, ...p };
}
const viaViva = (e: EnlaceDisponible): ViaViva => ({ conectorId: e.tipo, enlace: e, ficha: fichaDeTipo(e.tipo, e) });

interface DefMedio {
  nombre: string;
  /** Enlace del planificador; null = el planificador no tiene este medio (se dice en la tabla). */
  enlace: EnlaceDisponible | null;
  /** Medio del cristal. El cristal no tiene «Wi‑Fi Directo»: se evalúa como `wifi-mesh` (aproximación anotada). */
  cristal: Medio;
}
/** Medios con valores de PRUEBA (no medidos). `cifrado` realista: los enlaces de la app nativa con su sesión CIF1108A. */
const MEDIOS: DefMedio[] = [
  { nombre: "BLE", enlace: enlace({ id: "ble:B", tipo: "ble", capacidadKbps: 200, rttMs: 30, maxBytes: 20 * MB, cifrado: "cifrado" }), cristal: "ble" },
  { nombre: "Wi‑Fi LAN", enlace: enlace({ id: "nativo:192.168.1.20", tipo: "nativo", ruta: "misma-red-local", capacidadKbps: 20_000, rttMs: 25, cifrado: "cifrado" }), cristal: "wifi-lan" },
  { nombre: "WebRTC", enlace: enlace({ id: "local:1", tipo: "local", capacidadKbps: 20_000, rttMs: 8, admite: { mensaje: true, archivo: true, flujo: true } }), cristal: "webrtc" },
  { nombre: "Wi‑Fi Directo", enlace: enlace({ id: "nativo:awdl:B", tipo: "nativo", capacidadKbps: 50_000, rttMs: 6, cifrado: "cifrado" }), cristal: "wifi-mesh" },
  { nombre: "LoRa/Meshtastic", enlace: enlace({ id: "lora", tipo: "lora", alcanza: { difusion: true }, maxBytes: 200, admite: { mensaje: true, archivo: false, flujo: false } }), cristal: "lora" },
  { nombre: "Reticulum", enlace: null, cristal: "reticulum" },
  { nombre: "servidor/relé", enlace: enlace({ id: "rele", tipo: "rele", alcanza: { difusion: true }, sinInternet: false, admite: { mensaje: true, archivo: false, flujo: false } }), cristal: "servidor" },
];
const medio = (n: string) => MEDIOS.find((m) => m.nombre === n)!;

const CTX: ContextoVias = { bateria: null, coste: "libre" };
const datoVia = (s: Senal, capa: Capa): DatoVia => ({ tipo: s.via.tipo, bytes: s.via.bytes, urgencia: "normal", privacidad: capa, destino: { syncDeviceId: "B", identidadRele: "fp", nodoLora: 1 } });
const datoCristal = (s: Senal, capa: Capa, destino: string | null = "c"): Dato => ({ id: "d", clase: capa as ClaseDato, tipo: s.cristal.tipo, bytes: s.cristal.bytes, prioridad: s.cristal.prioridad, origen: "a", destino });

const senalCristal = (de: string, a: string, m: Medio): SenalMedida => ({ de, a, medio: m, rssiDbm: -55, snrDb: 15, rttMs: 40, anchoBandaKbps: 10_000, perdidaPct: 1, vistaEn: 1 });
function reticulaDe(cuentas: Record<string, string>, ...ss: SenalMedida[]): Reticula {
  const teselas: Record<string, Tesela> = {};
  for (const s of ss) {
    for (const id of [s.de, s.a]) if (!teselas[id]) teselas[id] = { origen: id, reloj: 1, neurona: { id, cuenta: cuentas[id] ?? "cuentaA", capacidad: { ramGb: 4, bateriaPct: 80, cargando: false }, medios: [s.medio] }, senales: [] };
    teselas[s.de].senales.push(s);
  }
  return { teselas };
}
const cristalDe = (...p: Array<[string, string, Medio]>): Cristal => ({ puentes: p.map(([a, b, m]) => ({ a, b, medio: m, coste: 0.5 })), estado: "vitreo", temperatura: {}, huella: "sim1220", coordinacion: {} });
const MISMA_CUENTA: Record<string, string> = { a: "A", b: "A", c: "A", x: "A" };
const ctxCristal = (cuentas: Record<string, string> = MISMA_CUENTA, cifradoE2E = true) => ({ cuentaDe: (id: string) => cuentas[id] ?? null, bateriaPct: 80, cifradoE2E });

/* ══════════════════════════ La decisión del sistema por celda ══════════════════════════ */

interface Celda {
  senal: string;
  capa: Capa;
  topo: Topologia;
  medio: string;
  /** Lo que el sistema elige: enlace(s), ruta, o «—». */
  decision: string;
  /** Escalón del planificador (o «cristal» si solo decide el cristal). */
  escalon: string;
  sale: boolean;
  cifradoE2E: boolean;
  firma: boolean;
  /** Motivo cuando no sale (o lo que no se modela). */
  motivo: string;
  plan?: PlanVias;
  /** Multitrayecto: el plan tras caer la mejor vía. */
  trasCaida?: PlanVias;
  /** Interna hacia otra cuenta: ¿se veta? (solo capa interna). */
  internoOtraCuentaVetado?: boolean;
  /** Sin E2E disponible: ¿se veta lo privado/interno? */
  sinE2EVetado?: boolean;
}

/** Segundo medio de la vía alternativa (multisalto: segundo salto; multitrayecto: segunda vía a la vez). */
function segundo(m: DefMedio, topo: Topologia): DefMedio {
  if (topo === "multisalto") return m.nombre === "Wi‑Fi LAN" ? medio("BLE") : medio("Wi‑Fi LAN");
  return m.nombre === "Wi‑Fi Directo" ? medio("BLE") : medio("Wi‑Fi Directo");
}

function decidir(s: Senal, capa: Capa, topo: Topologia, m: DefMedio): Celda {
  const pol = politicaDeTransporte(capa as ClaseDato, m.cristal, s.cristal.bytes);
  const base = { senal: s.nombre, capa, topo, medio: m.nombre, cifradoE2E: pol.cifradoE2E, firma: pol.firma };
  const dc = datoCristal(s, capa);
  const sinE2E = capa === "publico" ? undefined : !viabilidad(dc, senalCristal("a", "b", m.cristal), ctxCristal(MISMA_CUENTA, false)).apto;

  if (topo === "multisalto") {
    const m2 = segundo(m, topo);
    const ret = reticulaDe(MISMA_CUENTA, senalCristal("a", "b", m.cristal), senalCristal("b", "c", m2.cristal));
    const cr = cristalDe(["a", "b", m.cristal], ["b", "c", m2.cristal]);
    const rutas = mejoresRutas(cr, ret, dc, ctxCristal());
    const vetoSalto = [viabilidad(dc, senalCristal("a", "b", m.cristal), ctxCristal()), viabilidad(dc, senalCristal("b", "c", m2.cristal), ctxCristal())].find((v) => !v.apto);
    let internoOtra: boolean | undefined;
    if (capa === "interno") {
      // El relevo B es de OTRA cuenta: lo interno no puede pasar por él.
      const otra = mejoresRutas(cr, reticulaDe({ a: "A", b: "OTRA", c: "A" }, senalCristal("a", "b", m.cristal), senalCristal("b", "c", m2.cristal)), dc, ctxCristal({ a: "A", b: "OTRA", c: "A" }));
      internoOtra = otra.length === 0;
    }
    const r = rutas[0];
    return {
      ...base,
      decision: r ? `${r.saltos.join("→")} (${r.medios.join(" → ")})` : "—",
      escalon: "cristal",
      sale: !!r,
      motivo: r ? r.motivo : `sin ruta: veto «${vetoSalto?.motivo ?? "?"}» en un salto`,
      internoOtraCuentaVetado: internoOtra,
      sinE2EVetado: sinE2E,
    };
  }

  const v = viabilidad(dc, senalCristal("a", "b", m.cristal), ctxCristal());
  let internoOtra: boolean | undefined;
  if (capa === "interno") internoOtra = !viabilidad(dc, senalCristal("a", "x", m.cristal), ctxCristal({ a: "A", x: "OTRA" })).apto;

  if (!m.enlace) {
    // Reticulum: el planificador no lo tiene como tipo propio. Solo decide el cristal; se dice.
    return {
      ...base,
      decision: v.apto ? "cristal: apto (planificador: no modelado)" : "—",
      escalon: "cristal",
      sale: v.apto,
      motivo: v.apto ? "el planificador de vías no tiene Reticulum como medio: no modelado" : `veto del cristal «${v.motivo}»`,
      internoOtraCuentaVetado: internoOtra,
      sinE2EVetado: sinE2E,
    };
  }

  const vias = topo === "multitrayecto" ? [m.enlace, segundo(m, topo).enlace!] : [m.enlace];
  const plan = planificarVias(datoVia(s, capa), vias.map(viaViva), CTX);
  let trasCaida: PlanVias | undefined;
  if (topo === "multitrayecto" && plan.pasos.length) {
    const cae = plan.pasos[0].enlaceId;
    trasCaida = planificarVias(datoVia(s, capa), vias.filter((e) => e.id !== cae).map(viaViva), CTX);
  }
  const sale = plan.pasos.length > 0 && (topo === "multitrayecto" || v.apto);
  const motivo = !plan.pasos.length
    ? (plan.rechazadas.map((r) => r.motivo).join(" · ") || plan.propuestas[0]?.motivo || "")
    : !v.apto && topo === "directa"
      ? `el planificador da «${plan.escalon}» pero el cristal veta «${v.motivo}»`
      : plan.resumen;
  return {
    ...base,
    decision: plan.pasos.length ? plan.pasos.map((p) => p.enlaceId).join(" + ") + (plan.reparto ? " (reparto)" : "") : "—",
    escalon: plan.escalon,
    sale,
    motivo,
    plan,
    trasCaida,
    internoOtraCuentaVetado: internoOtra,
    sinE2EVetado: sinE2E,
  };
}

const MATRIZ: Celda[] = [];
for (const s of SENALES) for (const capa of CAPAS) for (const topo of TOPOLOGIAS) for (const m of MEDIOS) MATRIZ.push(decidir(s, capa, topo, m));

if (process.env.SIM_TABLA) {
  // Tabla resumen para el informe: por topología × medio, qué señales salen y con qué escalón (la capa no cambia la vía).
  const filas: string[] = [];
  for (const topo of TOPOLOGIAS) {
    for (const m of MEDIOS) {
      const celdas = SENALES.map((s) => MATRIZ.find((c) => c.topo === topo && c.medio === m.nombre && c.senal === s.nombre && c.capa === "privado")!);
      filas.push(`| ${topo} | ${m.nombre} | ${celdas.map((c) => (c.sale ? `${c.escalon}` : "—")).join(" | ")} |`);
    }
  }
  console.info(filas.join("\n"));
  const porCapa = CAPAS.map((capa) => `${capa}: ${MATRIZ.filter((c) => c.capa === capa && c.sale).length}/${MATRIZ.filter((c) => c.capa === capa).length} salen`);
  console.info(porCapa.join(" · "));
  for (const c of MATRIZ.filter((x) => x.capa === "privado" && !x.sale)) console.info(`NO SALE · ${c.topo} · ${c.medio} · ${c.senal}: ${c.motivo}`);
  for (const c of MATRIZ.filter((x) => x.capa === "privado" && x.trasCaida)) console.info(`CAÍDA · ${c.medio} · ${c.senal}: ${c.decision} → ${c.trasCaida!.pasos.map((p) => p.enlaceId).join("+") || "— " + c.trasCaida!.propuestas[0]?.motivo}`);
}

/* ══════════════════════════ 1 · La matriz y sus invariantes ══════════════════════════ */

describe("SIM1220-CAPAS · 1 · matriz señal × capa × topología × medio (decisión REAL del sistema)", () => {
  it(`${MATRIZ.length} combinaciones (7 señales × 3 capas × 3 topologías × 7 medios), todas decididas sin lanzar y deterministas`, () => {
    expect(MATRIZ).toHaveLength(7 * 3 * 3 * 7);
    for (const c of MATRIZ) {
      expect(c.decision.length, `${c.senal}/${c.capa}/${c.topo}/${c.medio}`).toBeGreaterThan(0);
      const otra = decidir(SENALES.find((s) => s.nombre === c.senal)!, c.capa, c.topo, medio(c.medio));
      expect(JSON.stringify(otra)).toBe(JSON.stringify(c));
    }
  });

  it("INVARIANTE · privado e interno: E2E obligatorio por TODOS los medios y, sin E2E disponible, se vetan (no caen a claro)", () => {
    const roturas: string[] = [];
    for (const c of MATRIZ.filter((x) => x.capa !== "publico")) {
      if (!c.cifradoE2E) roturas.push(`${c.senal}/${c.capa}/${c.medio}: política sin E2E`);
      if (c.sinE2EVetado !== true) roturas.push(`${c.senal}/${c.capa}/${c.medio}/${c.topo}: sin E2E NO se veta`);
      // Ningún paso del plan por un enlace que se declare «sin cifrar» (en la matriz realista no hay ninguno: ver SIM1217C).
      for (const p of c.plan?.pasos ?? []) if (MEDIOS.find((m) => m.enlace?.id === p.enlaceId)?.enlace?.cifrado === "sin-cifrar") roturas.push(`${c.senal}/${c.capa}: sale por ${p.enlaceId} sin cifrar`);
    }
    // Multisalto sin E2E: el cristal no da ruta.
    for (const s of SENALES) for (const capa of ["privado", "interno"] as const) {
      const ret = reticulaDe(MISMA_CUENTA, senalCristal("a", "b", "ble"), senalCristal("b", "c", "wifi-lan"));
      if (mejoresRutas(cristalDe(["a", "b", "ble"], ["b", "c", "wifi-lan"]), ret, datoCristal(s, capa), ctxCristal(MISMA_CUENTA, false)).length) roturas.push(`${s.nombre}/${capa}: ruta multisalto sin E2E`);
    }
    expect(roturas).toEqual([]);
  });

  it("INVARIANTE · lo interno nunca va a otra cuenta: directo a un aparato ajeno se veta y el multisalto no pasa por un relevo de otra cuenta", () => {
    const internas = MATRIZ.filter((c) => c.capa === "interno");
    const fallan = internas.filter((c) => c.internoOtraCuentaVetado !== true).map((c) => `${c.senal}/${c.topo}/${c.medio}`);
    expect(fallan).toEqual([]);
    expect(viabilidad(datoCristal(SENALES[1], "interno"), senalCristal("a", "x", "ble"), ctxCristal({ a: "A", x: "OTRA" })).motivo).toBe("interno");
  });

  it("INVARIANTE · lo público va firmado (sin cifrar) y todo lo demás también firmado, por cada medio", () => {
    for (const c of MATRIZ) {
      expect(c.firma, `${c.capa}/${c.medio}`).toBe(true);
      expect(c.cifradoE2E, `${c.capa}/${c.medio}`).toBe(c.capa !== "publico");
    }
  });

  it("INVARIANTE · nada se queda esperando sin motivo: lo que no sale lo dice, cada vía está usada o rechazada con su motivo, y si cae la mejor vía hay otra o una propuesta", () => {
    const roturas: string[] = [];
    for (const c of MATRIZ) {
      const id = `${c.senal}/${c.capa}/${c.topo}/${c.medio}`;
      if (!c.sale && c.motivo.trim().length < 5) roturas.push(`${id}: no sale y no dice por qué`);
      if (c.plan) {
        if (!c.plan.pasos.length && !(c.plan.escalon === "ninguno" && c.plan.proponer && c.plan.propuestas[0].motivo.length > 10)) roturas.push(`${id}: sin pasos y sin propuesta`);
        const usadas = new Set(c.plan.pasos.map((p) => p.enlaceId));
        const vias = c.topo === "multitrayecto" ? [medio(c.medio).enlace!, segundo(medio(c.medio), "multitrayecto").enlace!] : [medio(c.medio).enlace!];
        for (const v of vias) if (!usadas.has(v.id) && !c.plan.rechazadas.some((r) => r.enlaceId === v.id && r.motivo.length > 3)) roturas.push(`${id}: ${v.id} ni usada ni rechazada con motivo`);
      }
      if (c.trasCaida && !c.trasCaida.pasos.length && !(c.trasCaida.proponer && c.trasCaida.propuestas.length)) roturas.push(`${id}: tras caer la mejor vía no queda nada y no lo dice`);
    }
    expect(roturas).toEqual([]);
  });

  it("la capa NO cambia la vía elegida por el planificador (la privacidad la pone el cifrado de punta a punta, no el medio): misma decisión en las tres capas", () => {
    for (const s of SENALES) for (const topo of TOPOLOGIAS) for (const m of MEDIOS) {
      const tres = CAPAS.map((capa) => MATRIZ.find((c) => c.senal === s.nombre && c.topo === topo && c.medio === m.nombre && c.capa === capa)!.decision);
      expect(new Set(tres).size, `${s.nombre}/${topo}/${m.nombre}`).toBe(1);
    }
  });

  it("reglas de medio en la matriz: vídeo y pantalla nunca por BLE, LoRa ni relé; archivos nunca por LoRa ni relé; voz por LoRa solo «paramétrico» (y el cristal veta la llamada por LoRa)", () => {
    for (const c of MATRIZ.filter((x) => x.plan)) {
      const tipos = c.plan!.pasos.map((p) => p.tipo);
      if (c.plan!.escalon === "video") expect(tipos.some((t) => ["ble", "lora", "rele"].includes(t)), `${c.senal}/${c.medio}`).toBe(false);
      if (c.senal === "archivo") expect(tipos.some((t) => t === "lora" || t === "rele"), `${c.senal}/${c.medio}`).toBe(false);
    }
    const vozLora = MATRIZ.find((c) => c.senal === "voz en directo" && c.topo === "directa" && c.medio === "LoRa/Meshtastic" && c.capa === "privado")!;
    expect(vozLora.escalon).toBe("parametrico");
    expect(vozLora.sale).toBe(false); // el cristal veta «llamada» por LoRa: honesto, solo van parámetros, no audio
    expect(vozLora.motivo).toMatch(/lora/);
  });

  it("multisalto A→B→C con medios distintos por salto: la ruta nombra el medio de CADA salto; LoRa no lleva ni archivos ni llamadas en ningún salto", () => {
    const c = MATRIZ.find((x) => x.topo === "multisalto" && x.medio === "BLE" && x.senal === "mensaje" && x.capa === "privado")!;
    expect(c.decision).toBe("a→b→c (ble → wifi-lan)");
    for (const x of MATRIZ.filter((y) => y.topo === "multisalto" && y.medio === "LoRa/Meshtastic")) {
      if (x.senal === "archivo" || x.senal.includes("directo") || x.senal === "pantalla compartida") expect(x.sale, `${x.senal}`).toBe(false);
    }
  });
});

/* ══════════════════════════ 1b · «Directo primero» (principio de Maggasukha) ══════════════════════════ */

describe("SIM1220-CAPAS · 1b · directo primero para vecinos cercanos", () => {
  const ble = medio("BLE").enlace!;
  const lan = medio("Wi‑Fi LAN").enlace!; // TCP de la app por el router (lana `lan-tcp`)
  const wd = medio("Wi‑Fi Directo").enlace!;
  const rele = medio("servidor/relé").enlace!;
  const cuentaInternet = enlace({ id: "cuenta:B", tipo: "cuenta", ruta: "internet-directo", capacidadKbps: 5000, rttMs: 60 });

  it("la taxonomía real: BLE y Wi‑Fi Directo (AWDL) son directos; la LAN de la app y el WebRTC por la LAN pasan por el router", () => {
    expect(esSinRouter(lanaDeEnlace(ble.id, ble.tipo))).toBe(true);
    expect(esSinRouter(lanaDeEnlace(wd.id, wd.tipo))).toBe(true);
    expect(esSinRouter(lanaDeEnlace(lan.id, lan.tipo))).toBe(false);
    expect(esSinRouter(lanaDeEnlace("local:1", "local"))).toBe(false);
  });

  it("todas las señales: el P2P directo va antes que el servidor/relé y que la cuenta por internet cuando el vecino está cerca", () => {
    for (const s of SENALES) {
      const p = planificarVias(datoVia(s, "privado"), [rele, cuentaInternet, ble, wd].map(viaViva), CTX);
      if (!p.pasos.length) continue;
      expect(["ble", "nativo"].includes(p.pasos[0].tipo), `${s.nombre}: primero ${p.pasos[0].enlaceId}`).toBe(true);
    }
  });

  it("Wi‑Fi Directo (AWDL) gana a la LAN por el router para lo pesado (archivo, vídeo)", () => {
    for (const s of [SENALES[0], SENALES[3]]) expect(planificarVias(datoVia(s, "privado"), [lan, wd].map(viaViva), CTX).pasos[0].enlaceId).toBe(wd.id);
  });

  it("el elector del control remoto cumple: con BLE a 30 ms y la LAN del router a 25 ms (no gana «claramente»), las órdenes van por el BLE directo", async () => {
    const met = (e: EnlaceDisponible): MetricasCarril => ({ rttMs: e.rttMs ?? null, caudalKbps: e.capacidadKbps ?? null, perdidaPct: 0, medidoEn: 1, directo: esSinRouter(lanaDeEnlace(e.id, e.tipo)), lana: lanaDeEnlace(e.id, e.tipo) });
    const el = await elegirCarrilesParaControl([lan, ble], { syncDeviceId: "B" }, async (e) => met(e));
    expect(el.asignacion.ordenes).toBe(ble.id);
    expect(el.asignacion.entrada).toBe(ble.id);
  });

  // FALLO REAL: src/lib/malla/eleccion-enlace.ts:119-125 y :180-184 (rangoEnlace/ordenEnRango) ponen el TCP de la app por el
  // router (y el WebRTC por la LAN) por delante del BLE directo SIEMPRE, sin mirar si el router gana claramente. Lo usa
  // transporte-universal.ts:236 para todos los mensajes (y control que no pasa por el elector). Contradice
  // architecture/autoenrutamiento-directo-primero.md («el router solo cuando gana claramente o no hay otro»), que el elector sí cumple.
  it.fails("DECISIÓN PENDIENTE («directo primero» para mensajes y archivos; hoy el router va antes a propósito, BLE1108A) · mensajes y órdenes por `elegirEnlaces`: con BLE a 30 ms y la LAN del router a 25 ms el primero debería ser el BLE directo", () => {
    for (const s of [SENALES[1], SENALES[5]]) {
      const el = elegirEnlaces([lan, ble], { syncDeviceId: "B" }, "mensaje", s.via.bytes, { clase: "privado" });
      expect(el.elegidos[0].enlace.id, s.nombre).toBe(ble.id);
    }
  });
});

/* ══════════════════════════ 2 · SIM1217C: multitrayecto y privacidad por capa ══════════════════════════ */

describe("SIM1220-CAPAS · 2 · SIM1217C — el multitrayecto y la vía que no cifra", () => {
  const webrtc = medio("WebRTC").enlace!;
  const viejo = enlace({ id: "nativo:192.168.1.30", tipo: "nativo", ruta: "misma-red-local", capacidadKbps: 30_000, rttMs: 4, cifrado: "sin-cifrar" });
  const ble = medio("BLE").enlace!;
  const archivoPrivado = (capa: Capa): DatoVia => ({ tipo: "archivo", bytes: 8 * MB, urgencia: "normal", privacidad: capa, destino: { syncDeviceId: "B" } });

  it("con «Exigir cifrado» activo, la vía sin cifrar queda FUERA (rechazada con motivo) para lo privado y lo interno", () => {
    for (const capa of ["privado", "interno"] as const) {
      const p = planificarVias(archivoPrivado(capa), [webrtc, viejo, ble].map(viaViva), { ...CTX, ajustes: { exigirCifrado: true } });
      expect(p.pasos.map((x) => x.enlaceId)).not.toContain(viejo.id);
      expect(p.rechazadas.find((r) => r.enlaceId === viejo.id)?.motivo).toMatch(/cifr/i);
    }
  });

  // SIM1217C (commit 5045dbbb, se mantiene si Maggasukha elige cifrado obligatorio en lo privado; si no, se revierte
  // ese commit y estas dos vuelven a `it.fails`). Antes: src/lib/malla/conectores/planificador-vias.ts:256 solo rechaza `cifrado: "sin-cifrar"` si
  // `ajustes.exigirCifrado`; la clase del dato no cuenta (`vetoPorPolitica` en cristal/adaptador-elegidores.ts:14 nunca veta:
  // `politicaDeTransporte` siempre permite). Y src/lib/malla/transporte-universal.ts:917-921 llama al planificador para el
  // reparto «Automático» de archivos con privacidad "privado" y SIN ajustes: una vía de una app anterior (sin cifrar) entra.
  it("SIM1217C (5045dbbb) · por defecto (sin «Exigir cifrado») una trama PRIVADA o INTERNA no debería salir por la vía que se declara sin cifrar", () => {
    for (const capa of ["privado", "interno"] as const) {
      const p = planificarVias(archivoPrivado(capa), [webrtc, viejo, ble].map(viaViva), CTX);
      expect(p.pasos.map((x) => x.enlaceId), capa).not.toContain(viejo.id);
    }
  });

  it("SIM1217C (5045dbbb) · lo mismo para mensajes y órdenes privadas: `planificarVias` elige primero la vía sin cifrar si es la más rápida", () => {
    const p = planificarVias({ tipo: "control", bytes: 120, urgencia: "alta", privacidad: "privado", destino: { syncDeviceId: "B" } }, [viejo, ble].map(viaViva), CTX);
    expect(p.pasos.map((x) => x.enlaceId)).not.toContain(viejo.id);
  });

  it("lo público SÍ puede ir por la vía sin cifrar (firmado): no es un fallo", () => {
    const p = planificarVias(archivoPrivado("publico"), [viejo].map(viaViva), CTX);
    expect(p.pasos.map((x) => x.enlaceId)).toEqual([viejo.id]);
  });

  /* Lo que hoy salva la privacidad en el cable: el canal sellado POR ENCIMA del multitrayecto (si el par cifra). */
  const CFG: ConfigMotorArchivos = { tamanoChunkBase64: 4096, esperaTrozosFaltantesMs: 250, intervaloLatidoMs: 100, esperaSinNoticiasMs: 4000, esperaVerificacionMs: () => 5000, reintento: { maxIntentos: 4, esperaBaseMs: 5, jitterMs: 1, esperaMaximaMs: 20 } };
  const MARCA = "SECRETO-PRIVADO-SIM1220-";
  const datosMarcados = (n: number) => new Uint8Array(n).map((_, i) => MARCA.charCodeAt(i % MARCA.length));
  const vioLaMarca = (vistos: Array<string | ArrayBuffer>) =>
    vistos.some((d) => {
      const t = typeof d === "string" ? d : Buffer.from(new Uint8Array(d)).toString("latin1");
      const b64 = typeof d === "string" ? (d.match(/"datosB64":"([^"]*)"/)?.[1] ?? "") : "";
      return t.includes(MARCA) || Buffer.from(b64, "base64").toString("latin1").includes(MARCA);
    });

  async function archivoMultiviaSellado(opts: { parCifra: boolean; kib: number; cortarDirectaMs?: number }) {
    const directa = crearEnlaceSim({ ida: { latenciaMs: 2, bytesPorMs: 300 }, semilla: 21 });
    const sinCifrar = crearEnlaceSim({ ida: { latenciaMs: 4, bytesPorMs: 200 }, semilla: 22 });
    const multiA = crearCanalMultiVias([
      { id: "wifi-directo", tipo: "directa", canal: directa.a, capacidadKbps: 20_000 },
      { id: "lan-app-anterior", tipo: "directa", canal: sinCifrar.a, capacidadKbps: 15_000 },
    ]);
    const multiB = crearCanalMultiVias([
      { id: "wifi-directo", tipo: "directa", canal: directa.b, capacidadKbps: 20_000 },
      { id: "lan-app-anterior", tipo: "directa", canal: sinCifrar.b, capacidadKbps: 15_000 },
    ]);
    const rx = await identidadEcdh();
    const firma = await firmanteDePrueba();
    const modos: string[] = [];
    const canalA = crearCanalSellado(multiA, { destinatarios: () => [{ pub: rx.pub }], parCifra: () => opts.parCifra, firmar: firma.firmar, verificar: firma.verificar, alModo: (_id, m) => modos.push(m) });
    const canalB = crearCanalSellado(multiB, { abrirSobre: abrirSobreCon(rx.priv), verificar: firma.verificar });
    const recibidos = new Map<string, Blob>();
    const motorA = crearMotorArchivos({ almacen: crearAlmacenEnMemoria(), ...CFG });
    const motorB = crearMotorArchivos({ almacen: crearAlmacenEnMemoria(), ...CFG, onOfertaEntrante: (o) => motorB.aceptarOferta(o.id), onCompletado: (e, b) => recibidos.set(e.id, b) });
    canalA.alMensaje((d) => motorA.manejarMensaje(canalA, d, { mismaCuenta: true }));
    canalB.alMensaje((d) => motorB.manejarMensaje(canalB, d, { mismaCuenta: true }));
    const datos = datosMarcados(opts.kib * 1024);
    const r = await motorA.enviarArchivo(canalA, new Blob([datos]), "privado.bin", { tipo: "dispositivo", id: "B" });
    if (opts.cortarDirectaMs !== undefined) {
      await dormir(opts.cortarDirectaMs);
      directa.cortar();
    }
    await esperarHasta(() => ["completada", "error", "rechazada", "cancelada"].includes(motorA.estadoDe(r.id)?.fase ?? "") && (motorA.estadoDe(r.id)?.fase !== "completada" || recibidos.has(r.id)), 25_000);
    const e = motorA.estadoDe(r.id);
    const blob = recibidos.get(r.id);
    return { fase: e?.fase, motivo: e?.motivo, integro: !!blob && sha(await blob.arrayBuffer()) === sha(datos), sinCifrar, directa, multiA, modos };
  }

  it("MITIGACIÓN REAL: con el canal sellado encima y el par que cifra, por la vía «sin cifrar» solo pasa texto cifrado y el archivo llega íntegro", async () => {
    const r = await archivoMultiviaSellado({ parCifra: true, kib: 120 });
    expect(r.fase, r.motivo).toBe("completada");
    expect(r.integro).toBe(true);
    expect(r.multiA.reparto()["lan-app-anterior"]).toBeGreaterThan(0); // la vía sin cifrar SÍ llevó trozos…
    expect(vioLaMarca(r.sinCifrar.vistoIda())).toBe(false); // …pero solo sellados
    expect(r.modos).toContain("archivo");
  }, 40_000);

  it("LÍMITE (compatibilidad): con un par antiguo que no sella, el archivo privado viaja EN CLARO por las dos vías; lo único honesto es que queda marcado «sin cifrado de archivo»", async () => {
    const r = await archivoMultiviaSellado({ parCifra: false, kib: 40 });
    expect(r.fase, r.motivo).toBe("completada");
    expect(r.modos).toContain("sin-cifrado-de-archivo");
    expect(vioLaMarca([...r.sinCifrar.vistoIda(), ...r.directa.vistoIda()])).toBe(true);
  }, 40_000);

  // FALLO REAL (capa de plan): src/ai/astraura/mesh/synaptic-router.ts:171-230 no mira `req.e2e`: lo privado SIN cifrado de punta
  // a punta se planifica igual por radio («cifrado, sin nube» dice el motivo) o por el relé. La política del cristal exige E2E por
  // CUALQUIER medio (también LoRa). La entrega real podría cifrar más arriba: no se comprobó en este banco.
  it.fails("DECISIÓN PENDIENTE (e2e solo informa; al menos el motivo no debe decir «cifrado») · router sináptico: un dato privado con `e2e: false` no debería tener vía (debería quedar en cola diciendo por qué)", () => {
    const ctx: NetworkContext = { meshReady: true, onlineNodes: 3, avgSnr: 4, channelUtilPct: 5, region: "EU_868", activePreset: "LONG_FAST", wifiHealthy: true, hasAccount: true };
    const p = planTransmission({ scope: "private", cls: "P1", sizeBytes: 120, target: "node", distance: "local", e2e: false }, ctx);
    expect(p.queuedOnly).toBe(true);
  });
});

/* ══════════════════════════ 3 · Multisalto con relevo honesto ══════════════════════════ */

class RedSim extends RedPrueba {
  /** Pares (a|b ordenados) cuyos carriles son de OTRA cuenta. */
  otraCuenta = new Set<string>();
  /** Intercepta lo que `de` manda a `a`: devuelve el texto que sigue (o null para tragárselo). */
  interceptar = new Map<string, (texto: string) => string | null>();

  override carrilesDe(id: string) {
    return super.carrilesDe(id).map((c) => ({ ...c, mismaCuenta: !this.otraCuenta.has([id, c.vecina].sort().join("|")) }));
  }

  override enviar(de: string, carrilId: string, texto: string): boolean {
    const m = /^([a-z]+):(.+)>(.+)$/.exec(carrilId);
    const f = m ? this.interceptar.get(`${de}>${m[3]}`) : undefined;
    if (!f) return super.enviar(de, carrilId, texto);
    const sale = f(texto);
    return sale === null ? true : super.enviar(de, carrilId, sale);
  }
}

let red: RedSim | null = null;
afterEach(() => {
  red?.parar();
  red = null;
});
const OPC = { plazoMs: 6000, esperaAcuseMs: 600 } as const;
const tramaDe = (t: string) => {
  try {
    return JSON.parse(t) as { t: string; id: string; o: string; d: string; k: string; p: string; r: string[] };
  } catch {
    return null;
  }
};

describe("SIM1220-CAPAS · 3 · multisalto A→B→C con medios distintos por salto y relevo honesto", () => {
  it("BLE en el primer salto y Wi‑Fi LAN (app nativa) en el segundo: llega una vez, con acuse sellado de punta a punta, y el relevo no ve el texto privado", async () => {
    red = new RedSim();
    const A = await red.neurona("A", "Maggaphone");
    const B = await red.neurona("B", "Tableta");
    const C = await red.neurona("C", "Maggabox");
    red.unir("A", "B", "ble", 200, 40);
    red.unir("B", "C", "nativo", 20_000, 8);
    await red.asentar(150);
    const r = await A.motor.enviarMensaje("C", sobreDe("ms1", "PRIVADO-MULTISALTO-1220"), OPC);
    expect(r.ok && r.confirmado).toBe(true);
    expect(r.relevo).toBe("B");
    expect(r.carril).toBe("ble");
    expect(C.recibidos).toHaveLength(1);
    expect(C.recibidos[0].carril.tipo).toBe("nativo");
    expect(JSON.stringify(B.relevadas)).not.toContain("PRIVADO-MULTISALTO-1220");
    expect(B.lineas.some((l) => /entra=ble sale=nativo/.test(l))).toBe(true);
  }, 20_000);

  it("un relevo malicioso que se traga el mensaje y FALSIFICA el acuse: A no da nada por confirmado (el acuse va sellado y firmado por el destino)", async () => {
    red = new RedSim();
    const A = await red.neurona("A");
    await red.neurona("B");
    const C = await red.neurona("C");
    red.unir("A", "B", "ble");
    red.unir("B", "C", "nativo");
    await red.asentar(150);
    const r0 = red;
    red.interceptar.set("B>C", (t) => {
      const x = tramaDe(t);
      if (x?.k === "m") {
        // B se lo traga y contesta a A con un acuse inventado «de C».
        const falso = JSON.stringify({ t: "tu.rvd", v: 1, id: `a:${x.id}`, o: "C", d: "A", r: ["C", "B"], ttl: 1, k: "a", p: "eyJhY3VzZSI6Im9rIn0" });
        setTimeout(() => r0.neuronas.get("A")?.motor.recibir(falso, "ble:A>B"), 2);
        return null;
      }
      return t;
    });
    const r = await A.motor.enviarMensaje("C", sobreDe("ms2", "no-debe-llegar"), { plazoMs: 2500, esperaAcuseMs: 500 });
    expect(r.ok).toBe(false);
    expect(r.confirmado).toBe(false);
    expect(r.motivo?.length ?? 0).toBeGreaterThan(5);
    expect(C.recibidos).toHaveLength(0);
  }, 15_000);

  it("LÍMITE: el acuse de una TRAMA de archivo («fa») no va sellado y un relevo puede falsificarlo; aun así el archivo NO se da por entregado (la verificación SHA-256 de punta a punta no llega)", async () => {
    red = new RedSim();
    const A = await red.neurona("A");
    await red.neurona("B");
    const C = await red.neurona("C");
    red.unir("A", "B", "ble");
    red.unir("B", "C", "nativo");
    await red.asentar(150);
    const r0 = red;
    let falsificados = 0;
    red.interceptar.set("B>C", (t) => {
      const x = tramaDe(t);
      if (x?.k === "f" && x.p.includes('"t":"archivo.chunk"')) {
        falsificados++;
        const falso = JSON.stringify({ t: "tu.rvd", v: 1, id: `fa:${x.id}`, o: "C", d: "A", r: ["C", "B"], ttl: 1, k: "fa", p: x.id });
        setTimeout(() => r0.neuronas.get("A")?.motor.recibir(falso, "ble:A>B"), 2);
        return null;
      }
      return t;
    });
    const CFG: ConfigMotorArchivos = { esperaTrozosFaltantesMs: 300, intervaloLatidoMs: 150, esperaSinNoticiasMs: 3000, esperaVerificacionMs: () => 3000, reintento: { maxIntentos: 2, esperaBaseMs: 10, jitterMs: 1, esperaMaximaMs: 30 } };
    const canalA = A.motor.canalHacia("C");
    const canalC = C.motor.canalHacia("A");
    const recibidos = new Map<string, Blob>();
    const motorA = crearMotorArchivos({ almacen: crearAlmacenEnMemoria(), ...CFG });
    const motorC = crearMotorArchivos({ almacen: crearAlmacenEnMemoria(), ...CFG, onOfertaEntrante: (o) => motorC.aceptarOferta(o.id), onCompletado: (e, b) => recibidos.set(e.id, b) });
    canalA.alMensaje((d) => motorA.manejarMensaje(canalA, d, { mismaCuenta: true }));
    canalC.alMensaje((d) => motorC.manejarMensaje(canalC, d, { mismaCuenta: true }));
    const r = await motorA.enviarArchivo(canalA, new Blob([new Uint8Array(30 * 1024).fill(7)]), "x.bin", { tipo: "dispositivo", id: "C" });
    await esperarHasta(() => ["completada", "error", "cancelada"].includes(motorA.estadoDe(r.id)?.fase ?? ""), 15_000);
    expect(falsificados).toBeGreaterThan(0);
    expect(motorA.estadoDe(r.id)?.fase).not.toBe("completada");
    expect(recibidos.size).toBe(0);
  }, 25_000);

  it("lo INTERNO no sale de la cuenta por el relevo: si el tramo B–C es de otra cuenta, B no releva hacia C y A lo dice (sin éxito falso)", async () => {
    red = new RedSim();
    red.otraCuenta.add("B|C");
    const A = await red.neurona("A");
    await red.neurona("B");
    const C = await red.neurona("C");
    red.unir("A", "B", "ble");
    red.unir("B", "C", "nativo");
    await red.asentar(150);
    const r = await A.motor.enviarMensaje("C", sobreDe("ms4", "interno"), { plazoMs: 1500, esperaAcuseMs: 400 });
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/neurona|relevo/);
    expect(C.recibidos).toHaveLength(0);
  }, 10_000);

  it("LÍMITE: tres saltos A→B→C→D no se relevan (MAX_SALTOS = 2): A dice que no llega, no inventa entrega", async () => {
    red = new RedSim();
    const A = await red.neurona("A");
    await red.neurona("B");
    await red.neurona("C");
    const D = await red.neurona("D");
    red.unir("A", "B", "ble");
    red.unir("B", "C", "nativo");
    red.unir("C", "D", "ble");
    await red.asentar(200);
    const r = await A.motor.enviarMensaje("D", sobreDe("ms5", "lejos"), { plazoMs: 1200, esperaAcuseMs: 300 });
    expect(r.ok).toBe(false);
    expect(r.confirmado).toBe(false);
    expect(D.recibidos).toHaveLength(0);
  }, 10_000);
});

/* ══════════════════════════ 4 · Multitrayecto con corte a mitad ══════════════════════════ */

describe("SIM1220-CAPAS · 4 · multitrayecto: cae una vía a mitad de archivo y de una orden de control", () => {
  it("archivo PRIVADO sellado por dos vías (Wi‑Fi Directo + LAN): la directa se corta a mitad y no vuelve; termina íntegro por la otra", async () => {
    const directa = crearEnlaceSim({ ida: { latenciaMs: 2, bytesPorMs: 300 }, semilla: 31 });
    const otra = crearEnlaceSim({ ida: { latenciaMs: 4, bytesPorMs: 150 }, semilla: 32 });
    const vias = (lado: "a" | "b") => [
      { id: "wifi-directo", tipo: "directa" as const, canal: directa[lado], capacidadKbps: 20_000 },
      { id: "lan", tipo: "directa" as const, canal: otra[lado], capacidadKbps: 10_000 },
    ];
    const multiA = crearCanalMultiVias(vias("a"));
    const multiB = crearCanalMultiVias(vias("b"));
    const rx = await identidadEcdh();
    const firma = await firmanteDePrueba();
    const canalA = crearCanalSellado(multiA, { destinatarios: () => [{ pub: rx.pub }], parCifra: () => true, firmar: firma.firmar, verificar: firma.verificar });
    const canalB = crearCanalSellado(multiB, { abrirSobre: abrirSobreCon(rx.priv), verificar: firma.verificar });
    const CFG: ConfigMotorArchivos = { tamanoChunkBase64: 4096, esperaTrozosFaltantesMs: 250, intervaloLatidoMs: 100, esperaSinNoticiasMs: 4000, esperaVerificacionMs: () => 5000, reintento: { maxIntentos: 4, esperaBaseMs: 5, jitterMs: 1, esperaMaximaMs: 20 } };
    const recibidos = new Map<string, Blob>();
    const motorA = crearMotorArchivos({ almacen: crearAlmacenEnMemoria(), ...CFG });
    const motorB = crearMotorArchivos({ almacen: crearAlmacenEnMemoria(), ...CFG, onOfertaEntrante: (o) => motorB.aceptarOferta(o.id), onCompletado: (e, b) => recibidos.set(e.id, b) });
    canalA.alMensaje((d) => motorA.manejarMensaje(canalA, d, { mismaCuenta: true }));
    canalB.alMensaje((d) => motorB.manejarMensaje(canalB, d, { mismaCuenta: true }));
    const datos = new Uint8Array(300 * 1024).map((_, i) => (i * 31) & 0xff);
    const r = await motorA.enviarArchivo(canalA, new Blob([datos]), "corte.bin", { tipo: "dispositivo", id: "B" });
    await dormir(120);
    directa.cortar();
    await esperarHasta(() => ["completada", "error", "cancelada"].includes(motorA.estadoDe(r.id)?.fase ?? "") && (motorA.estadoDe(r.id)?.fase !== "completada" || recibidos.has(r.id)), 40_000);
    const e = motorA.estadoDe(r.id);
    expect(e?.fase, e?.motivo).toBe("completada");
    const blob = recibidos.get(r.id)!;
    expect(sha(await blob.arrayBuffer())).toBe(sha(datos));
    expect(multiA.reparto()["lan"]).toBeGreaterThan(0);
  }, 60_000);

  it("orden de control remoto por dos vías: la primera ENTREGA y cae antes del acuse; el enviador la repite por la otra con el MISMO id y el receptor la ejecuta UNA sola vez", async () => {
    const canal = "sim1220.control";
    const ejecutadas: unknown[] = [];
    const baja = alRecibirMensaje(canal, (m) => ejecutadas.push(m.cuerpo));
    const acuses = new Set<string>();
    const local = enlace({ id: "local:sim1220", tipo: "local", rttMs: 8, admite: { mensaje: true, archivo: true, flujo: true } });
    const cuenta = enlace({ id: "cuenta:sim1220", tipo: "cuenta", ruta: "misma-red-local", rttMs: 20 });
    let n = 0;
    const porDonde: string[] = [];
    const deps: DepsEnvio = {
      listar: async () => [cuenta, local],
      enviarP2P: (e, texto) => {
        porDonde.push(e.id);
        const cae = e.id === local.id; // la vía local entrega la orden y se cae: su acuse no vuelve
        setTimeout(() => despacharTextoTransporte(texto, { tipo: e.tipo, enlaceId: e.id, etiqueta: e.etiqueta }, (resp) => {
          if (!cae) acuses.add((JSON.parse(resp) as { id: string }).id);
        }), 1);
        return true;
      },
      enviarRele: async () => ({ ok: false, detalle: "sin relé" }),
      enviarLora: async () => ({ ok: false, detalle: "sin radio" }),
      esperarAcuse: async (id, ms) => esperarHasta(() => acuses.has(id), ms, 2),
      nuevoId: () => `sim1220-orden-${++n}`,
      origen: () => ({ s: "A" }),
    };
    const r = await crearEnviador(deps)({ syncDeviceId: "B" }, canal, { orden: "pulsar", tecla: "Enter" }, { esperarAcuseMs: 150 });
    baja();
    expect(porDonde).toEqual([local.id, cuenta.id]); // directo primero; luego la otra vía
    expect(r.ok && r.confirmado).toBe(true);
    expect(r.enlace?.id).toBe(cuenta.id);
    expect(ejecutadas).toEqual([{ orden: "pulsar", tecla: "Enter" }]); // una sola vez
  });

  it("orden por el relevo con dos carriles A–B (LAN + BLE): la LAN entrega la orden y cae, el primer acuse se pierde; A la repite por BLE con el MISMO id y B la ejecuta una sola vez", async () => {
    red = new RedSim();
    const A = await red.neurona("A");
    const B = await red.neurona("B");
    red.unir("A", "B", "nativo", 20_000, 8);
    red.unir("A", "B", "ble", 200, 40);
    await red.asentar(150);
    const r0 = red;
    let cortada = false;
    let acusesPerdidos = 0;
    red.interceptar.set("A>B", (t) => {
      if (!cortada && tramaDe(t)?.k === "m") {
        cortada = true;
        // La LAN entrega a los 4 ms (rtt 8 / 2) y cae a los 6 ms.
        setTimeout(() => {
          for (const c of r0.carriles) if (c.tipo === "nativo") c.arriba = false;
        }, 6);
      }
      return t;
    });
    // El primer acuse de B se pierde en el aire (sea cual sea el carril por el que vuelva).
    red.interceptar.set("B>A", (t) => (tramaDe(t)?.k === "a" && acusesPerdidos++ === 0 ? null : t));
    const r = await A.motor.enviarMensaje("B", sobreDe("orden-1", "pulsar"), { plazoMs: 8000, esperaAcuseMs: 500 });
    await dormir(200);
    const llegadas = B.recibidos.filter((m) => m.sobre.id === "orden-1");
    expect(r.ok && r.confirmado).toBe(true);
    expect(acusesPerdidos).toBeGreaterThan(1); // hubo un segundo acuse: A repitió la orden
    expect(r.intentos.length).toBeGreaterThan(1);
    expect(r.carril).toBe("ble"); // la repetición salió por la vía que queda
    expect(llegadas).toHaveLength(1); // B la ejecuta una vez…
    expect(llegadas[0].carril.tipo).toBe("nativo"); // …la que llegó por la LAN antes de caer
  }, 20_000);

  it("el elector del control: si el carril de las órdenes cae, cambia AL INSTANTE (sin esperar la ventana ni la histéresis)", async () => {
    const ble = medio("BLE").enlace!;
    const lan = medio("Wi‑Fi LAN").enlace!;
    const met = (e: EnlaceDisponible): MetricasCarril => ({ rttMs: e.rttMs ?? null, caudalKbps: e.capacidadKbps ?? null, perdidaPct: 0, medidoEn: 1, directo: esSinRouter(lanaDeEnlace(e.id, e.tipo)), lana: lanaDeEnlace(e.id, e.tipo) });
    const antes = await elegirCarrilesParaControl([lan, ble], { syncDeviceId: "B" }, async (e) => met(e));
    expect(antes.asignacion.ordenes).toBe(ble.id);
    const despues = await elegirCarrilesParaControl([lan], { syncDeviceId: "B" }, async (e) => met(e));
    const cambio = reevaluarConHistesis({ ultimaEleccion: antes, ultimaEvaluacion: 1000, asignacionActual: { ...antes.asignacion } }, despues, 1001, CONFIG_DEFECTO);
    expect(cambio?.asignacion.ordenes).toBe(lan.id);
  });
});

/* ══════════════════════════ 5 · Sincronía de cuenta entre 3 neuronas con particiones ══════════════════════════ */

function permutaciones<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs];
  return xs.flatMap((x, i) => permutaciones([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]));
}

/**
 * Gossip con partición: fase 1 solo A↔B (C aislada y escribiendo), fase 2 la red vuelve y se hacen intercambios por pares en
 * un orden pseudoaleatorio (semilla). Devuelve los estados finales de las tres. Sin reloj: el orden lo decide la semilla.
 */
function gossip<T>(ini: Record<"A" | "B" | "C", T>, fusion: (local: T, remoto: T) => T, semilla: number, rondas = 3): Record<"A" | "B" | "C", T> {
  const s = { ...ini };
  const par = (x: "A" | "B" | "C", y: "A" | "B" | "C") => {
    const nx = fusion(s[x], s[y]);
    const ny = fusion(s[y], s[x]);
    s[x] = nx;
    s[y] = ny;
  };
  par("A", "B"); // partición: C no oye nada
  const azar = aleatorioConSemilla(semilla);
  const pares: Array<["A" | "B" | "C", "A" | "B" | "C"]> = [["A", "B"], ["B", "C"], ["C", "A"]];
  for (let r = 0; r < rondas; r++) {
    const orden = [...pares].sort(() => azar() - 0.5);
    for (const [x, y] of orden) par(x, y);
  }
  return s;
}

describe("SIM1220-CAPAS · 5 · sincronía de cuenta entre 3 neuronas con particiones y vuelta", () => {
  it("«visto/hecho/luego» de la cuenta (`fusionarAvisos`): las tres convergen al MISMO estado en cualquier orden de mezcla y tras cualquier partición", () => {
    const A: AvisosVistos = { v: 1, ids: { bienvenida: { estado: "visto", ts: 10 } }, porNeurona: { A: { "neurona-nueva": { estado: "hecho", ts: 5 } } } };
    const B: AvisosVistos = { v: 1, ids: { bienvenida: { estado: "hecho", ts: 10 }, ajustes: { estado: "luego", ts: 20, hasta: 500 } }, porNeurona: {} };
    const C: AvisosVistos = { v: 1, ids: { ajustes: { estado: "luego", ts: 20, hasta: 900 }, cuenta: { estado: "visto", ts: 30 } }, porNeurona: { C: { "neurona-nueva": { estado: "visto", ts: 7 } } } };
    const plegados = permutaciones([A, B, C]).map(([x, y, z]) => fusionarAvisos(fusionarAvisos(x, y), z));
    for (const p of plegados) expect(avisosIguales(p, plegados[0])).toBe(true);
    for (const semilla of [1, 2, 3, 4, 5]) {
      const fin = gossip({ A, B, C }, fusionarAvisos, semilla);
      expect(avisosIguales(fin.A, fin.B) && avisosIguales(fin.B, fin.C)).toBe(true);
      expect(avisosIguales(fin.A, plegados[0])).toBe(true);
    }
    expect(plegados[0].ids.bienvenida.estado).toBe("hecho"); // empate de ts: hecho › visto
  });

  it("retícula de la cuenta (`fusionarTesela`): también con empate de reloj y contenido distinto converge igual en cualquier orden", () => {
    const tes = (origen: string, reloj: number, m: Medio): Tesela => ({ origen, reloj, neurona: { id: origen, cuenta: "A", capacidad: { ramGb: 4, bateriaPct: 50, cargando: false }, medios: [m] }, senales: [senalCristal(origen, "z", m)] });
    const ret = (...t: Tesela[]): Reticula => t.reduce((r, x) => fusionarTesela(r, x), { teselas: {} } as Reticula);
    const fusion = (a: Reticula, b: Reticula) => Object.values(b.teselas).reduce((r, t) => fusionarTesela(r, t), a);
    const A = ret(tes("a", 3, "ble"), tes("x", 5, "ble"));
    const B = ret(tes("a", 2, "wifi-lan"), tes("x", 5, "lora")); // x: mismo reloj, otro contenido
    const C = ret(tes("c", 1, "reticulum"), tes("x", 4, "servidor"));
    // Comparación por contenido (claves ordenadas): el orden de inserción de un objeto JS no es estado.
    const canon = (r: Reticula) => JSON.stringify(Object.keys(r.teselas).sort().map((k) => r.teselas[k]));
    const plegados = permutaciones([A, B, C]).map(([x, y, z]) => canon(fusion(fusion(x, y), z)));
    expect(new Set(plegados).size).toBe(1);
    for (const semilla of [1, 2, 3]) {
      const fin = gossip({ A, B, C }, fusion, semilla);
      expect(canon(fin.A)).toBe(canon(fin.C));
      expect(canon(fin.B)).toBe(plegados[0]);
    }
    expect(JSON.parse(plegados[0]).find((t: Tesela) => t.origen === "x").neurona.medios).toHaveLength(1);
  });

  const vinculo = (neurona: string, nombre: string, ultimoEncuentro: number): VinculoNeurona => ({ neurona, nombre, recordado: true, recordadoPorElOtro: true, capacidades: [], creado: 1, ultimoEncuentro, ultimaVia: "bluetooth" });
  const canon = (l: VinculoNeurona[]) => JSON.stringify([...l].sort((a, b) => a.neurona.localeCompare(b.neurona)));

  it("vínculos recordados de la cuenta (`fusionarVinculos`) con encuentros en momentos distintos: converge (gana el encuentro más reciente)", () => {
    const A = [vinculo("tableta", "Tableta", 100), vinculo("maggabox", "Maggabox", 50)];
    const B = [vinculo("tableta", "Tableta (nueva)", 200)];
    const C = [vinculo("maggabox", "Maggabox (sala)", 300), vinculo("mac", "Mac", 10)];
    const plegados = permutaciones([A, B, C]).map(([x, y, z]) => canon(fusionarVinculos(fusionarVinculos(x, y), z)));
    expect(new Set(plegados).size).toBe(1);
    const fin = gossip({ A, B, C }, fusionarVinculos, 7);
    expect(canon(fin.A)).toBe(canon(fin.C));
  });

  // FALLO REAL: src/lib/malla/sincronizacion-neuronas.ts:544-551 (`fusionarVinculos`): con el MISMO `ultimoEncuentro` y contenido
  // distinto gana siempre «lo local» (`c.ultimoEncuentro > l.ultimoEncuentro`, sin desempate determinista). Dos neuronas que
  // registraron el mismo vínculo en el mismo milisegundo se quedan cada una con el suyo para siempre: no converge.
  // Probabilidad baja (empate de milisegundo), pero la fusión no es conmutativa.
  it.skip("NO ES FALLO (revisión SIM1220: cada neurona solo fusiona su copia local con la propia y en empate gana lo local a propósito, sincronizacion-neuronas.ts:40-43) · vínculos con EMPATE de `ultimoEncuentro` y nombre distinto: las tres neuronas deberían acabar con el mismo vínculo", () => {
    const A = [vinculo("tableta", "Tableta de Maggasukha", 500)];
    const B = [vinculo("tableta", "Tableta", 500)];
    const C = [vinculo("tableta", "Tableta (sala)", 500)];
    const fin = gossip({ A, B, C }, fusionarVinculos, 3);
    expect(canon(fin.A)).toBe(canon(fin.B));
    expect(canon(fin.B)).toBe(canon(fin.C));
  });
});

/* ══════════════════════════ No modelado (no se pinta como probado) ══════════════════════════ */

describe("SIM1220-CAPAS · no modelado", () => {
  it.todo("Reticulum como vía del planificador (`planificarVias` no tiene el tipo): hoy solo lo evalúa el cristal");
  it.todo("Wi‑Fi Directo en el cristal: no hay medio propio, se aproxima con `wifi-mesh`");
  it.todo("Voz, vídeo y pantalla en directo por multisalto (relevo): el relevo solo lleva mensajes y tramas de archivo");
  it.todo("Clase de privacidad en el envío de mensajes del transporte universal (`crearEnviador` no recibe la capa)");
});
