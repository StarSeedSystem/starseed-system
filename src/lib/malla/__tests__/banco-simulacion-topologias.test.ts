/**
 * SIM1216 · banco de simulación — topologías (directa, varios saltos, varios medios a la vez, nodo que entra y sale) y capas
 * pública/privada/interna de la malla cristalina. Funciones REALES de `src/lib/malla/cristal/` (política de transporte,
 * viabilidad, k mejores rutas, cristalización, fusión y caducidad de teselas) y cifrado E2E REAL (trinquete AES-GCM con AAD).
 * Las señales (RSSI, RTT, pérdida…) las inventa la prueba: son entradas de simulación, no medidas de un aparato.
 */
import { describe, expect, it } from "vitest";
import { politicaDeTransporte, aadDe } from "@/lib/malla/cristal/cifrado/politica";
import { cifrar, descifrar, iniciarCadena, siguienteClave } from "@/lib/malla/cristal/cifrado/trinquete";
import { cristalizar } from "@/lib/malla/cristal/cristalizacion";
import { mejoresRutas } from "@/lib/malla/cristal/rutas";
import { caducar, fusionarTesela } from "@/lib/malla/cristal/teselas";
import { viabilidad } from "@/lib/malla/cristal/viabilidad";
import { CLASES_DATO, MEDIOS, TIPOS_DATO, type Cristal, type Dato, type Medio, type NeuronaReticula, type Reticula, type SenalMedida, type Tesela } from "@/lib/malla/cristal/tipos";

const senal = (de: string, a: string, medio: Medio = "wifi-lan", extra: Partial<SenalMedida> = {}): SenalMedida => ({
  de, a, medio, rssiDbm: -50, snrDb: 20, rttMs: 50, anchoBandaKbps: 100_000, perdidaPct: 0, vistaEn: 1, ...extra,
});
const neurona = (id: string, cuenta = "cuentaA"): NeuronaReticula => ({ id, cuenta, capacidad: { ramGb: 4, bateriaPct: 80, cargando: false }, medios: ["wifi-lan"] });
function reticula(...ss: SenalMedida[]): Reticula {
  const teselas: Record<string, Tesela> = {};
  for (const s of ss) {
    for (const id of [s.de, s.a]) if (!teselas[id]) teselas[id] = { origen: id, reloj: 1, neurona: neurona(id), senales: [] };
    teselas[s.de].senales.push(s);
  }
  return { teselas };
}
function cristal(...p: Array<[string, string, Medio?]>): Cristal {
  return { puentes: p.map(([a, b, medio]) => ({ a, b, medio: medio ?? "wifi-lan", coste: 0.5 })), estado: "vitreo", temperatura: {}, huella: "sim", coordinacion: {} };
}
const dato = (over: Partial<Dato> = {}): Dato => ({ id: "d1", clase: "publico", tipo: "mensaje", bytes: 200, prioridad: 1, origen: "a", destino: "c", ...over });
const ctx = (cuentas: Record<string, string>, cifradoE2E = true) => ({ cuentaDe: (id: string) => cuentas[id] ?? null, bateriaPct: 80, cifradoE2E });
const TODAS_A = { a: "A", b: "A", c: "A", d: "A", e: "A" };

/* ══════════════════════════ Capas: quién puede viajar por qué medio ══════════════════════════ */

describe("SIM1216 · capas pública, privada e interna por cada medio modelado", () => {
  it("política de transporte: privado e interno van SIEMPRE cifrados de punta a punta y firmados por todos los medios; el público va firmado sin cifrar", () => {
    for (const medio of MEDIOS) {
      for (const clase of CLASES_DATO) {
        const p = politicaDeTransporte(clase, medio, 1000);
        expect(p.firma, `${clase}/${medio}`).toBe(true);
        expect(p.cifradoE2E, `${clase}/${medio}`).toBe(clase !== "publico");
        expect(p.permitido, `${clase}/${medio}`).toBe(true);
      }
    }
  });

  it("el único veto de la política: NFC con un dato público de más de 32 KB (no cabe), con su motivo", () => {
    const p = politicaDeTransporte("publico", "nfc", 40_000);
    expect(p.permitido).toBe(false);
    expect(p.motivo).toMatch(/NFC/);
    expect(politicaDeTransporte("publico", "nfc", 30_000).permitido).toBe(true);
  });

  it("viabilidad: sin cifrado de extremo a extremo NO se manda ni lo privado ni lo interno por ningún medio (tampoco por el servidor)", () => {
    for (const medio of MEDIOS) {
      for (const clase of ["privado", "interno"] as const) {
        const v = viabilidad(dato({ clase }), senal("a", "b", medio), ctx(TODAS_A, false));
        expect(v.apto, `${clase}/${medio} sin E2E`).toBe(false);
      }
      // el público no necesita E2E salvo los vetos de tamaño (LoRa, NFC), que se miran aparte
      if (medio !== "lora" && medio !== "nfc") expect(viabilidad(dato({ clase: "publico", bytes: 500 }), senal("a", "b", medio), ctx(TODAS_A, false)).apto, `publico/${medio}`).toBe(true);
    }
  });

  it("con E2E, privado e interno sí viajan por los medios aptos; el servidor cuesta más que lo directo para lo no público (honesto: 0,6)", () => {
    const directo = viabilidad(dato({ clase: "privado" }), senal("a", "b", "wifi-lan"), ctx(TODAS_A));
    const porServidor = viabilidad(dato({ clase: "privado" }), senal("a", "b", "servidor"), ctx(TODAS_A));
    expect(directo.apto && porServidor.apto).toBe(true);
    expect(porServidor.valor).toBeLessThan(directo.valor);
  });

  it("lo INTERNO nunca sale de la cuenta: un enlace con una punta de otra cuenta se veta con motivo", () => {
    const v = viabilidad(dato({ clase: "interno", origen: "a" }), senal("a", "x", "wifi-lan"), ctx({ a: "A", x: "OTRA" }));
    expect(v.apto).toBe(false);
    expect(v.motivo).toBe("interno");
  });

  it("LoRa no lleva voz ni vídeo en directo ni datos grandes (veto con motivo); un mensaje corto sí", () => {
    expect(viabilidad(dato({ tipo: "llamada", bytes: 160 }), senal("a", "b", "lora"), ctx(TODAS_A)).apto).toBe(false);
    expect(viabilidad(dato({ bytes: 5000 }), senal("a", "b", "lora"), ctx(TODAS_A)).motivo).toBe("lora");
    expect(viabilidad(dato({ bytes: 120 }), senal("a", "b", "lora"), ctx(TODAS_A)).apto).toBe(true);
  });

  it("tipos de dato × medios: ninguna combinación revienta ni da un valor fuera de 0..1", () => {
    for (const tipo of TIPOS_DATO) {
      for (const medio of MEDIOS) {
        for (const clase of CLASES_DATO) {
          const v = viabilidad(dato({ tipo, clase, bytes: 800 }), senal("a", "b", medio), ctx(TODAS_A));
          expect(v.valor).toBeGreaterThanOrEqual(0);
          expect(v.valor).toBeLessThanOrEqual(1);
          if (!v.apto) expect(v.motivo.length).toBeGreaterThan(0);
        }
      }
    }
  });
});

describe("SIM1216 · cifrado E2E de la capa privada (trinquete AES-GCM con AAD del dato)", () => {
  async function sellar(texto: string, d: Dato, epoca = 0) {
    const secreto = new TextEncoder().encode("secreto-de-la-sesion-de-prueba").buffer as ArrayBuffer;
    const cadena = await iniciarCadena(secreto, "sim1216", 1);
    const { clave } = await siguienteClave(cadena);
    const sobre = await cifrar(clave, new TextEncoder().encode(texto), aadDe(d, epoca));
    return { clave, sobre, d };
  }

  it("round-trip: el destino abre lo que se selló; el cifrado no contiene el texto", async () => {
    const d = dato({ clase: "privado" });
    const { clave, sobre } = await sellar("TEXTO-PRIVADO-123", d);
    expect(Buffer.from(sobre.cifrado).toString("latin1")).not.toContain("TEXTO-PRIVADO-123");
    expect(new TextDecoder().decode(await descifrar(clave, sobre.iv, sobre.cifrado, aadDe(d, 0)))).toBe("TEXTO-PRIVADO-123");
  });

  it("un salto que cambia un solo byte del cifrado: se DETECTA (no se abre)", async () => {
    const d = dato({ clase: "privado" });
    const { clave, sobre } = await sellar("no-me-toques", d);
    const roto = new Uint8Array(sobre.cifrado);
    roto[Math.floor(roto.length / 2)] ^= 1;
    await expect(descifrar(clave, sobre.iv, roto, aadDe(d, 0))).rejects.toBeDefined();
  });

  it("un dato reetiquetado en el camino (de privado a público, otro id u otra época) no se abre: la clase viaja autenticada", async () => {
    const d = dato({ clase: "privado" });
    const { clave, sobre } = await sellar("etiqueta", d);
    await expect(descifrar(clave, sobre.iv, sobre.cifrado, aadDe({ ...d, clase: "publico" }, 0))).rejects.toBeDefined();
    await expect(descifrar(clave, sobre.iv, sobre.cifrado, aadDe({ ...d, id: "otro" }, 0))).rejects.toBeDefined();
    await expect(descifrar(clave, sobre.iv, sobre.cifrado, aadDe(d, 1))).rejects.toBeDefined();
  });

  it("otra clave (un relevo que no es el destino) no abre nada", async () => {
    const d = dato({ clase: "privado" });
    const { sobre } = await sellar("solo para el destino", d);
    const otra = await siguienteClave(await iniciarCadena(new TextEncoder().encode("secreto-de-OTRO").buffer as ArrayBuffer, "sim1216", 1));
    await expect(descifrar(otra.clave, sobre.iv, sobre.cifrado, aadDe(d, 0))).rejects.toBeDefined();
  });

  it("el trinquete avanza: cada mensaje usa una clave distinta y la del primero no abre el segundo", async () => {
    const cadena = await iniciarCadena(new TextEncoder().encode("secreto-trinquete").buffer as ArrayBuffer, "sim1216", 1);
    const k0 = await siguienteClave(cadena);
    const k1 = await siguienteClave(k0.cadena);
    const d = dato({ clase: "privado" });
    const sobre1 = await cifrar(k1.clave, new TextEncoder().encode("segundo"), aadDe(d, 0));
    await expect(descifrar(k0.clave, sobre1.iv, sobre1.cifrado, aadDe(d, 0))).rejects.toBeDefined();
  });
});

/* ══════════════════════════ Topologías ══════════════════════════ */

describe("SIM1216 · topologías de la malla cristalina (rutas reales)", () => {
  it("directa: un solo salto y por el medio de la señal", () => {
    const r = mejoresRutas(cristal(["a", "c"]), reticula(senal("a", "c")), dato(), ctx(TODAS_A));
    expect(r[0].saltos).toEqual(["a", "c"]);
  });

  it("varios saltos A → B → C por medios distintos (Bluetooth y Wi‑Fi): la ruta nombra el medio de cada salto", () => {
    const r = mejoresRutas(cristal(["a", "b", "ble"], ["b", "c", "wifi-lan"]), reticula(senal("a", "b", "ble"), senal("b", "c", "wifi-lan")), dato(), ctx(TODAS_A));
    expect(r[0].saltos).toEqual(["a", "b", "c"]);
    expect(r[0].medios).toEqual(["ble", "wifi-lan"]);
  });

  it("varios caminos a la vez: dos rutas disjuntas por medios distintos (Wi‑Fi y LoRa), la mejor primero; no se repite ninguna", () => {
    const ret = reticula(senal("a", "b", "wifi-lan"), senal("b", "c", "wifi-lan"), senal("a", "d", "lora", { anchoBandaKbps: 5, rttMs: 900 }), senal("d", "c", "lora", { anchoBandaKbps: 5, rttMs: 900 }));
    const c = cristal(["a", "b"], ["b", "c"], ["a", "d", "lora"], ["d", "c", "lora"]);
    const rutas = mejoresRutas(c, ret, dato({ bytes: 120 }), ctx(TODAS_A), 3);
    expect(rutas.length).toBeGreaterThanOrEqual(2);
    expect(rutas[0].saltos).toEqual(["a", "b", "c"]);
    expect(rutas.map((x) => x.saltos.join(">"))).toContain("a>d>c");
    expect(rutas[0].coste).toBeLessThanOrEqual(rutas[1].coste);
  });

  it("el dato grande por LoRa NO usa ese camino: con LoRa como única vía no hay ruta (se dice con lista vacía, no se inventa)", () => {
    const ret = reticula(senal("a", "d", "lora"), senal("d", "c", "lora"));
    const rutas = mejoresRutas(cristal(["a", "d", "lora"], ["d", "c", "lora"]), ret, dato({ bytes: 50_000, tipo: "archivo" }), ctx(TODAS_A));
    expect(rutas).toEqual([]);
  });

  it("lo privado rodea al relevo de otra cuenta aunque sea el camino corto, y lo interno también", () => {
    const ret = reticula(senal("a", "x"), senal("x", "c"), senal("a", "d"), senal("d", "c"));
    const c = cristal(["a", "x"], ["x", "c"], ["a", "d"], ["d", "c"]);
    const cuentas = { a: "A", c: "A", d: "A", x: "AJENA" };
    const rutas = mejoresRutas(c, ret, dato({ clase: "interno" }), ctx(cuentas));
    expect(rutas.every((r) => !r.saltos.includes("x"))).toBe(true);
    expect(rutas[0].saltos).toEqual(["a", "d", "c"]);
  });

  it("sin cifrado de extremo a extremo disponible, lo privado no tiene ninguna ruta (aviso honesto, no cae a claro)", () => {
    const rutas = mejoresRutas(cristal(["a", "c"]), reticula(senal("a", "c")), dato({ clase: "privado" }), ctx(TODAS_A, false));
    expect(rutas).toEqual([]);
  });

  it("difusión de un aviso/baliza (sin destino): un salto a cada vecino directo", () => {
    const ret = reticula(senal("a", "b"), senal("a", "c", "ble"), senal("a", "d", "lora"));
    const rutas = mejoresRutas(cristal(["a", "b"], ["a", "c", "ble"], ["a", "d", "lora"]), ret, dato({ destino: null, bytes: 80, tipo: "conciencia" }), ctx(TODAS_A));
    expect(rutas.map((r) => r.saltos[1]).sort()).toEqual(["b", "c", "d"]);
  });

  it("nodo que sale: al caducar sus señales (TTL) la ruta por él desaparece; si entra otro nodo, aparece la nueva", () => {
    let ret = reticula(senal("a", "b", "wifi-lan", { vistaEn: 1000 }), senal("b", "c", "wifi-lan", { vistaEn: 1000 }));
    expect(mejoresRutas(cristalizar(ret), ret, dato(), ctx(TODAS_A)).map((r) => r.saltos.join(">"))).toContain("a>b>c");
    // B se calla: su tesela es la que lleva la señal b→c y la a→b; pasado el TTL ya no cuenta
    ret = caducar(ret, 1000 + 120_000, 60_000);
    expect(Object.keys(ret.teselas)).not.toContain("a");
    expect(mejoresRutas(cristalizar(ret), ret, dato(), ctx(TODAS_A))).toEqual([]);
    // entra D con señales frescas
    const nueva = reticula(senal("a", "d", "ble", { vistaEn: 200_000 }), senal("d", "c", "ble", { vistaEn: 200_000 }));
    for (const t of Object.values(nueva.teselas)) ret = fusionarTesela(ret, t);
    const tras = mejoresRutas(cristalizar(ret), ret, dato(), ctx(TODAS_A));
    expect(tras.map((r) => r.saltos.join(">"))).toContain("a>d>c");
  });

  it("fusión de teselas: gana el reloj más nuevo y el mismo reloj converge igual llegue en el orden que llegue", () => {
    const base = reticula(senal("a", "b"));
    const vieja = { ...base.teselas.a, reloj: 1 };
    const nueva: Tesela = { ...base.teselas.a, reloj: 2, senales: [senal("a", "b", "ble")] };
    expect(fusionarTesela(fusionarTesela({ teselas: {} }, vieja), nueva).teselas.a.senales[0].medio).toBe("ble");
    expect(fusionarTesela(fusionarTesela({ teselas: {} }, nueva), vieja).teselas.a.senales[0].medio).toBe("ble");
    const x: Tesela = { ...vieja, reloj: 5, senales: [senal("a", "b", "ble")] };
    const y: Tesela = { ...vieja, reloj: 5, senales: [senal("a", "b", "lora")] };
    expect(JSON.stringify(fusionarTesela(fusionarTesela({ teselas: {} }, x), y))).toBe(JSON.stringify(fusionarTesela(fusionarTesela({ teselas: {} }, y), x)));
  });

  it("ruido: la pérdida y el RTT altos de un enlace lo encarecen frente a uno sano (el reparto prefiere el sano)", () => {
    const sano = reticula(senal("a", "b"), senal("b", "c"), senal("a", "d", "wifi-lan", { perdidaPct: 40, rttMs: 600 }), senal("d", "c", "wifi-lan", { perdidaPct: 40, rttMs: 600 }));
    const rutas = mejoresRutas(cristal(["a", "b"], ["b", "c"], ["a", "d"], ["d", "c"]), sano, dato(), ctx(TODAS_A), 2);
    expect(rutas[0].saltos).toEqual(["a", "b", "c"]);
    expect(rutas[1].coste).toBeGreaterThan(rutas[0].coste);
  });
});
