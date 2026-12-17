/**
 * El modelo del Mapa 3D con datos de varias neuronas y varias antenas por neurona (señales vivas y
 * caídas) y con datos raros (NaN, infinitos, distancias enormes, ids repetidos, familias que no
 * conocemos, lista vacía). Cadena completa que usa la pestaña: anonimizar ajenas → reubicar a la
 * escala corta → vivo (aparatos, enlaces, medios) → modelo único. Se exige lo que la página promete:
 * nada se pinta con números inválidos, nada se sale del disco, nada se inventa y nada revienta.
 * Los datos son de mentira y están marcados como tales en los fixtures.
 */
import { describe, expect, it } from "vitest";
import type { AntennaKind, DetectedSignal } from "@/ai/astraura/mesh/signals";
import { construirVivo } from "../aparatos";
import { anonimizarAjenas } from "../cuentas";
import { anillosDeAlcance, factorError, reubicar } from "../escalas";
import { porcentaje } from "../fichas-base";
import { ALTURA_MAX, FAMILIAS, MODOS_ALTURA, RADIO_ESCENA, descripcionAccesible, idsConEtiqueta, lineaResumen, marcadoresNfc, textoDistancia, type FiltrosMapa, type ModoAltura } from "../mapa-3d";
import { construirModeloMapa } from "../modelo";
import { AHORA, aparato, contexto, fila, medioPresencia, senal } from "../__fixtures__/vivo";
import type { FiltroCuenta } from "../tipos-vivo";

const sin: FiltrosMapa = { ocultas: [], cuenta: "todas", ocultarDesconectados: false };
const MODOS: ModoAltura[] = MODOS_ALTURA.map((m) => m.id);

const ajena = (id: string, publico = false): DetectedSignal =>
  senal(id, { antenna: "relay", label: `Cuenta secreta ${id}`, starseed: { via: "relay-beacon", sourceId: `s-${id}`, name: `Cuenta secreta ${id}`, ownAccount: false, capabilities: [], publico } });

/** Tres neuronas de la cuenta (una caída) con varias antenas oídas cada una + señales ajenas y sueltas. */
function escenaRealista() {
  const base: DetectedSignal[] = [
    aparato("mac"), aparato("movil"), aparato("tablet"),
    senal("lora:1", { antenna: "lora", quality: 0.9, placement: { angleRad: -1, radiusFrac: 0.4, accuracyFrac: 0.02, mode: "gps", distanceM: 250, accuracyM: 30, detail: "gps" } }),
    senal("lora:2", { antenna: "lora", quality: 0.2 }),
    senal("ble:1", { antenna: "ble", quality: 0.7, placement: { angleRad: 0, radiusFrac: 0.16, accuracyFrac: 0.1, mode: "rf", distanceM: 4, accuracyM: 4, detail: "BLE. El rumbo es desconocido." } }),
    senal("ip:1", { antenna: "ip", quality: null, placement: { angleRad: 1, radiusFrac: 0.5, accuracyFrac: 0.1, mode: "rf", distanceM: 60, accuracyM: 30, detail: "Wi-Fi" } }),
    senal("serial:1", { antenna: "serial", quality: null, placement: { angleRad: 2, radiusFrac: 0.3, accuracyFrac: 0.2, mode: "sector", distanceM: null, accuracyM: null, detail: "sector" } }),
    ajena("beacon:a"), ajena("beacon:b"), ajena("beacon:c", true),
  ];
  const vivo = construirVivo(base, contexto({
    filas: [
      fila("mac", { esEsteDispositivo: true }),
      fila("movil", { enlace: { estado: "conectado", latenciaMs: 15 } }),
      fila("tablet", { online: false }),
    ],
    presencia: { conectado: true, medios: [medioPresencia("movil", "m-1"), medioPresencia("movil", "m-2", { visible: false }), medioPresencia("movil", "m-3"), medioPresencia("mac", "m-yo")] },
  }));
  const senales = anonimizarAjenas([...base, ...vivo.extras]).map(reubicar);
  return { senales, vivo };
}

function afirmarGeometriaSana(m: ReturnType<typeof construirModeloMapa>) {
  for (const k of m.marcadores) {
    for (const v of [k.x, k.z, k.y, k.radio, k.radioHalo]) expect(Number.isFinite(v)).toBe(true);
    expect(Math.hypot(k.x, k.z)).toBeLessThanOrEqual(RADIO_ESCENA + 1e-9);
    expect(k.y).toBeGreaterThanOrEqual(0);
    expect(k.y).toBeLessThanOrEqual(ALTURA_MAX + 1e-9);
    expect(k.radio).toBeGreaterThan(0);
    expect(k.radioHalo).toBeGreaterThan(0);
  }
  for (const md of m.medios) {
    for (const v of [md.x, md.z, md.y]) expect(Number.isFinite(v)).toBe(true);
  }
  for (const a of m.anillos) expect(Number.isFinite(a.fraccion)).toBe(true);
  for (const s of m.sectores) expect(Number.isFinite(s.thetaStart) && Number.isFinite(s.thetaLength)).toBe(true);
}

describe("varias neuronas con varias antenas, señales vivas y caídas", () => {
  const { senales, vivo } = escenaRealista();
  const entrada = (filtros: FiltrosMapa, altura: ModoAltura = "calidad") => construirModeloMapa({ senales, vivo, filtros, altura, ahora: AHORA });

  it("dibuja las tres neuronas, todas las antenas y los medios abiertos del móvil", () => {
    const m = entrada(sin);
    expect(m.marcadores.map((x) => x.id).sort()).toEqual([
      "beacon:a", "beacon:b", "beacon:c", "ble:1", "ip:1", "lora:1", "lora:2", "neuron:mac", "neuron:movil", "neuron:tablet", "serial:1",
    ]);
    expect(m.resumen.total).toBe(11);
    expect(m.resumen.porFamilia.lora).toBe(2);
    expect(m.resumen.porFamilia.account).toBe(3);
    // el móvil tiene 3 medios abiertos y «Tú» tiene el suyo; los medios cuelgan de su aparato
    expect(m.vivoVisible.aparatos).toBe(3);
    expect(m.medios.length).toBeGreaterThanOrEqual(3);
    afirmarGeometriaSana(m);
  });

  it("la neurona caída se dibuja tenue y no cuenta como conectada; con «ocultar desconectados» desaparece sola", () => {
    const m = entrada(sin);
    const tablet = m.marcadores.find((x) => x.id === "neuron:tablet")!;
    expect(tablet.estado).toBe("desconectada");
    expect(tablet.tenue).toBe(true);
    expect(m.vivoVisible.porEstado.desconectada).toBe(1);
    const oculto = entrada({ ...sin, ocultarDesconectados: true });
    expect(oculto.marcadores.some((x) => x.id === "neuron:tablet")).toBe(false);
    expect(oculto.marcadores.some((x) => x.id === "neuron:movil")).toBe(true);
    // ocultar desconectados no toca señales que no son aparatos de la cuenta
    expect(oculto.marcadores.some((x) => x.id === "lora:1")).toBe(true);
  });

  it("las señales de otras cuentas son anónimas salvo la que eligió mostrarse en el radar público", () => {
    const m = entrada(sin);
    const rotulos = JSON.stringify(m.marcadores.map((x) => x.senal.label));
    expect(rotulos).not.toContain("secreta beacon:a");
    expect(rotulos).not.toContain("secreta beacon:b");
    expect(rotulos).toContain("Cuenta secreta beacon:c");
    expect(m.marcadores.filter((x) => x.cuenta === "otra")).toHaveLength(3);
  });

  it.each<FiltroCuenta>(["todas", "propia", "otra", "ninguna"])("el filtro de cuenta «%s» deja solo lo que dice y los recuentos totales no se mueven", (cuenta) => {
    const m = entrada({ ...sin, cuenta });
    if (cuenta !== "todas") expect(m.marcadores.every((x) => x.cuenta === cuenta)).toBe(true);
    expect(m.resumen.total).toBe(11);
    expect(m.resumen.porCuenta.propia).toBe(3);
    expect(m.resumen.porCuenta.otra).toBe(3);
    expect(m.resumen.porCuenta.ninguna).toBe(5);
    expect(m.resumenVisible.total).toBe(m.marcadores.length);
  });

  it.each(FAMILIAS)("ocultar la familia «%s» quita sus marcadores y ninguno más", (fam) => {
    const todas = entrada(sin);
    const m = entrada({ ...sin, ocultas: [fam] });
    expect(m.marcadores.some((x) => x.senal.antenna === fam)).toBe(false);
    const esperadas = todas.marcadores.filter((x) => x.senal.antenna !== fam).length;
    expect(m.marcadores).toHaveLength(esperadas);
    afirmarGeometriaSana(m);
  });

  it("ocultar todas las familias deja el mapa vacío pero entero (sin romper nada)", () => {
    const m = entrada({ ...sin, ocultas: [...FAMILIAS] });
    expect(m.marcadores).toEqual([]);
    expect(m.medios).toEqual([]);
    expect(m.anillos).toEqual([]);
    expect(m.resumen.total).toBe(11);
    expect(m.resumenVisible.total).toBe(0);
  });

  it.each(MODOS)("el eje de altura «%s» mantiene todo dentro de la escena y dice cuándo no hay dato", (modo) => {
    const m = entrada(sin, modo);
    afirmarGeometriaSana(m);
    if (modo === "plano") expect(m.marcadores.every((x) => x.y === 0 && x.alturaMedida)).toBe(true);
    if (modo === "calidad") {
      // las señales sin calidad medida se quedan en el suelo y se marcan «no medida»; nunca se inventa una altura
      const ip = m.marcadores.find((x) => x.id === "ip:1")!;
      expect(ip.alturaMedida).toBe(false);
      expect(ip.y).toBe(0);
    }
    if (modo === "saltos") expect(m.marcadores.every((x) => x.alturaMedida === false)).toBe(true); // ninguna fuente dio «Saltos»
  });

  it("es determinista y no muta las señales de entrada", () => {
    const antes = JSON.stringify(senales);
    expect(entrada(sin)).toEqual(entrada(sin));
    expect(JSON.stringify(senales)).toBe(antes);
  });

  it("la descripción accesible y las etiquetas salen con cualquier filtro", () => {
    const m = entrada({ ...sin, cuenta: "otra" });
    const texto = descripcionAccesible(m.resumenVisible, "calidad", m.vivoVisible);
    expect(texto).not.toMatch(/NaN|undefined|Infinity/);
    const ids = idsConEtiqueta(m.marcadores, { modo: "todas", seleccionId: null, apuntadaId: null, max: 50 });
    expect(ids.size).toBe(m.marcadores.length);
    expect(idsConEtiqueta(m.marcadores, { modo: "seleccion", seleccionId: null, apuntadaId: null }).size).toBe(0);
  });
});

describe("datos raros: el mapa sigue en pie", () => {
  const raros: [string, Partial<DetectedSignal>][] = [
    ["ángulo NaN", { placement: { angleRad: NaN, radiusFrac: 0.5, accuracyFrac: 0.1, mode: "rf", distanceM: 10, accuracyM: 1, detail: "x" } }],
    ["radio infinito", { placement: { angleRad: 1, radiusFrac: Infinity, accuracyFrac: 0.1, mode: "rf", distanceM: 10, accuracyM: 1, detail: "x" } }],
    ["precisión negativa infinita", { placement: { angleRad: 1, radiusFrac: 0.5, accuracyFrac: -Infinity, mode: "rf", distanceM: 10, accuracyM: 1, detail: "x" } }],
    ["radio negativo", { placement: { angleRad: 1, radiusFrac: -3, accuracyFrac: 0.1, mode: "gps", distanceM: 10, accuracyM: 1, detail: "x" } }],
    ["radio enorme", { placement: { angleRad: 1, radiusFrac: 1e12, accuracyFrac: 1e12, mode: "gps", distanceM: 1e15, accuracyM: 1e15, detail: "x" } }],
    ["distancia infinita en BLE", { antenna: "ble", placement: { angleRad: 1, radiusFrac: 0.5, accuracyFrac: 0.1, mode: "rf", distanceM: Infinity, accuracyM: 1, detail: "BLE" } }],
    ["distancia negativa en Wi-Fi", { antenna: "ip", placement: { angleRad: 1, radiusFrac: 0.5, accuracyFrac: 0.1, mode: "rf", distanceM: -50, accuracyM: 1, detail: "Wi-Fi" } }],
    ["distancia NaN en LoRa", { placement: { angleRad: 1, radiusFrac: 0.5, accuracyFrac: 0.1, mode: "rf", distanceM: NaN, accuracyM: 1, detail: "x" } }],
    ["calidad NaN", { quality: NaN }],
    ["calidad fuera de rango", { quality: 7 }],
    ["calidad negativa", { quality: -2 }],
    ["lastHeard NaN", { lastHeard: NaN }],
    ["lastHeard en el futuro", { lastHeard: AHORA + 1e9 }],
    ["lastHeard nulo", { lastHeard: null }],
    ["familia desconocida", { antenna: "satelite-marciano" as unknown as AntennaKind }],
    ["métrica de saltos corrupta", { metrics: [{ label: "Saltos", value: "muchos" }] as DetectedSignal["metrics"] }],
    ["métrica de saltos negativa", { metrics: [{ label: "Saltos", value: "-3" }] as DetectedSignal["metrics"] }],
    ["sin métricas ni acciones", { metrics: [], actions: [] }],
  ];

  it.each(raros)("señal con %s: el modelo no revienta, no sale NaN y nada sale del disco", (_nombre, o) => {
    const base = [senal("rara:1", o), senal("lora:ok"), aparato("a")];
    const vivo = construirVivo(base, contexto({ filas: [fila("a")], presencia: { conectado: true, medios: [] } }));
    const senales = anonimizarAjenas([...base, ...vivo.extras]).map(reubicar);
    for (const modo of MODOS) {
      const m = construirModeloMapa({ senales, vivo, filtros: sin, altura: modo, ahora: AHORA });
      afirmarGeometriaSana(m);
      // la señal sana y el aparato siguen ahí pase lo que pase con la rara
      expect(m.marcadores.some((x) => x.id === "lora:ok")).toBe(true);
      expect(m.marcadores.some((x) => x.id === "neuron:a")).toBe(true);
      expect(descripcionAccesible(m.resumen, modo, m.vivoVisible)).not.toMatch(/NaN|undefined|Infinity/);
    }
  });

  it("una señal de familia desconocida no rompe el recuento ni los filtros", () => {
    const rara = senal("rara:2", { antenna: "satelite-marciano" as unknown as AntennaKind });
    const m = construirModeloMapa({ senales: [rara], vivo: null, filtros: { ...sin, ocultas: ["lora"] }, altura: "calidad", ahora: AHORA });
    expect(m.marcadores).toHaveLength(1);
    expect(m.marcadores[0].forma).toBe("esfera");
    expect(m.resumen.total).toBe(1);
  });

  it("lista vacía, sin vivo: todo vacío y honesto", () => {
    const m = construirModeloMapa({ senales: [], vivo: null, filtros: sin, altura: "frescura", ahora: AHORA });
    expect(m.marcadores).toEqual([]);
    expect(m.medios).toEqual([]);
    expect(m.anillos).toEqual([]);
    expect(m.antenas).toEqual([]);
    expect(m.resumen.total).toBe(0);
    expect(m.resumen.sinCalidad).toBe(0);
    expect(m.vivoVisible).toMatchObject({ aparatos: 0, conCanal: 0, medios: 0, oidas: 0 });
    expect(m.sectores).toHaveLength(6);
  });

  it("ids repetidos: el modelo no se cae (cada señal repetida cuenta como lo que entró)", () => {
    const a = senal("lora:dup");
    const m = construirModeloMapa({ senales: [a, { ...a }], vivo: null, filtros: sin, altura: "calidad", ahora: AHORA });
    expect(m.resumen.total).toBe(2);
    expect(m.marcadores).toHaveLength(2);
  });

  it("muchas señales (500) se construyen sin perder ninguna y sin salir del disco", () => {
    const muchas = Array.from({ length: 500 }, (_, i) => senal(`lora:${i}`, {
      quality: (i % 11) / 10,
      placement: { angleRad: i * 0.37, radiusFrac: (i % 97) / 100, accuracyFrac: (i % 13) / 40, mode: i % 3 === 0 ? "gps" : "rf", distanceM: i * 12, accuracyM: 10, detail: "x" },
    }));
    const m = construirModeloMapa({ senales: muchas, vivo: null, filtros: sin, altura: "calidad", ahora: AHORA });
    expect(m.marcadores).toHaveLength(500);
    afirmarGeometriaSana(m);
  });

  it("la escala de distancias no devuelve NaN con distancias raras", () => {
    const s = [
      senal("ble:x", { antenna: "ble", placement: { angleRad: 0, radiusFrac: 0.2, accuracyFrac: 0.1, mode: "rf", distanceM: NaN, accuracyM: null, detail: "BLE" } }),
      senal("ble:y", { antenna: "ble", placement: { angleRad: 0, radiusFrac: 0.2, accuracyFrac: 0.1, mode: "rf", distanceM: 1e9, accuracyM: null, detail: "BLE" } }),
    ];
    for (const x of s.map(reubicar)) {
      expect(Number.isFinite(x.placement.radiusFrac)).toBe(true);
      expect(Number.isFinite(x.placement.accuracyFrac)).toBe(true);
    }
    for (const a of anillosDeAlcance(s.map(reubicar))) expect(Number.isFinite(a.fraccion)).toBe(true);
  });

  it("textoDistancia dice «sin dato» y no inventa con nulos, NaN o infinitos", () => {
    for (const v of [null, NaN, Infinity, -Infinity]) expect(textoDistancia(v as number | null)).not.toMatch(/NaN|Infinity|undefined/);
  });
});

describe("encuentros NFC en el mapa con datos raros", () => {
  const base = { id: "e", nombre: "Encuentro", cuando: AHORA, propio: true };
  it("no coloca sin sitio, con NaN, ni los que no permitieron ubicación; recorta lo que cae fuera del disco", () => {
    const out = marcadoresNfc([
      { ...base, id: "a", ubicacion: "privada", x: 1, z: 1 },
      { ...base, id: "b", ubicacion: "privada" },
      { ...base, id: "c", ubicacion: "publica", x: NaN, z: 2 },
      { ...base, id: "d", ubicacion: "no", x: 1, z: 1 },
      { ...base, id: "e", ubicacion: "publica", x: 1e6, z: 0 },
      { ...base, id: "f", ubicacion: "privada", propio: false, x: 1, z: 1 },
      { ...base, id: "g", ubicacion: "publica", x: 1, z: 1, cuando: AHORA - 3_600_000 },
    ], AHORA);
    expect(out.map((x) => x.id)).toEqual(["a", "e"]);
    expect(Math.hypot(out[1].x, out[1].z)).toBeLessThanOrEqual(RADIO_ESCENA + 1e-9);
  });
});

describe("calidad que no es un número (NaN o infinita) en una señal de escala corta", () => {
  const ble = (q: number) => senal("ble:nan", {
    antenna: "ble", quality: q,
    placement: { angleRad: 0, radiusFrac: 0.2, accuracyFrac: 0.1, mode: "rf", distanceM: 10, accuracyM: 4, detail: "BLE" },
  });

  it.each([NaN, Infinity, -Infinity])("calidad %s: la línea de resumen, el factor de error y la ficha no escriben NaN", (q) => {
    const s = ble(q);
    expect(lineaResumen(s)).not.toMatch(/NaN|Infinity/);
    expect(lineaResumen(s)).toContain("sin métrica");
    expect(Number.isFinite(factorError("ble", q))).toBe(true);
    const re = reubicar(s);
    for (const v of [re.placement.radiusFrac, re.placement.accuracyFrac]) expect(Number.isFinite(v)).toBe(true);
    expect(porcentaje(q)).toBe("no medible");
    expect(JSON.stringify(anillosDeAlcance([re]))).not.toMatch(/null|NaN/);
  });
});
