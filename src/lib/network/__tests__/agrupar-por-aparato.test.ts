/**
 * RAD1129 — el radar POR APARATO: las señales de un mismo aparato (cada antena que lo oye) son UN grupo
 * y UNA marca; lo que no se puede atar a nadie va a UN grupo «sin identificar», nunca a N filas iguales.
 */
import { describe, expect, test } from "vitest";
import type { DetectedSignal } from "@/ai/astraura/mesh/signals";
import { AHORA, aparato, senal } from "@/lib/senales/__fixtures__/vivo";
import {
  agruparPorAparato, clavesDeSenal, grupoPorSenal, ID_GRUPO_YO, marcasPorAparato, recuentoAparatos, separarMarcas,
} from "../agrupar-por-aparato";
import { escenaRad1129, MI_NEURONA } from "./fixtures-rad1129";

const sector = { angleRad: 1, radiusFrac: 0.5, accuracyFrac: 0.3, mode: "sector" as const, distanceM: null, accuracyM: null, detail: "s" };

/** Faro de la red local (`senalesRedLocal`): sin vínculo no sabe qué neurona es. */
function lan(ip: string, o: { neurona?: string; nombre?: string | null; propia?: boolean; q?: number } = {}): DetectedSignal {
  return senal(`lan:${ip}`, {
    antenna: "ip", quality: o.q ?? 1, placement: sector,
    label: o.nombre ?? (o.propia === false ? "Neurona StarSeed en esta red" : "Neurona de tu cuenta en esta red"),
    metrics: [{ label: "Dirección en esta red", value: ip }, { label: "Tipo de aparato", value: "desktop" }],
    starseed: {
      via: "direct-link", sourceId: `lan:${ip}`, neuronId: o.neurona, name: o.nombre ?? null,
      ownAccount: o.propia !== false, capabilities: [], online: true,
    },
  });
}

function bleDirecto(id: string, o: { neurona?: string; nombre?: string | null; q?: number; m?: number } = {}): DetectedSignal {
  return senal(`ble-directo:${id}`, {
    antenna: "ble", quality: o.q ?? 0.77, label: o.nombre ?? "Neurona de tu cuenta, sin identificar (Bluetooth)",
    placement: { angleRad: 0.3, radiusFrac: 0.2, accuracyFrac: 0.1, mode: "rf", distanceM: o.m ?? 1, accuracyM: 0.5, detail: "rf" },
    starseed: { via: "direct-link", sourceId: `ble-directo:${id}`, ...(o.neurona ? { neuronId: o.neurona } : {}), name: o.nombre ?? null, ownAccount: true, capabilities: [] },
  });
}

describe("claves de identidad (solo campos reales)", () => {
  test("una fila del registro se identifica por su neurona y su aparato de sync", () => {
    expect(clavesDeSenal(aparato("box")).claves).toEqual(["neurona:box", "sync:sync-box"]);
  });
  test("un faro de la red local con vínculo se identifica por la neurona del vínculo", () => {
    expect(clavesDeSenal(lan("10.0.0.5", { neurona: "box", nombre: "Maggabox" })).claves).toEqual(["neurona:box"]);
  });
  test("un faro sin neurona ni nombre es «sin identificar» (por clase de cuenta)", () => {
    expect(clavesDeSenal(lan("10.0.0.6"))).toEqual({ claves: ["sin-identificar:propia"], sinIdentificar: true });
    expect(clavesDeSenal(lan("10.0.0.7", { propia: false }))).toEqual({ claves: ["sin-identificar:otra"], sinIdentificar: true });
  });
  test("un aparato hermano (comparte tu neurona) NO usa la neurona: usa su aparato", () => {
    const h = senal("aparato:yo:ap-eb89", {
      antenna: "account",
      starseed: { via: "neuron-registry", sourceId: "yo", neuronId: "yo", name: "macos", ownAccount: true, capabilities: [], syncDeviceId: "ap-eb89", aparatoHermano: true },
    });
    expect(clavesDeSenal(h).claves).toEqual(["sync:ap-eb89"]);
  });
  test("lo que oye otra neurona se ata a lo mismo que oyes tú (mismo id interno)", () => {
    expect(clavesDeSenal(senal("remoto:box:lora:7")).claves).toEqual(["senal:lora:7"]);
    expect(clavesDeSenal(senal("remoto:box:neuron:phone")).claves).toEqual(["neurona:phone"]);
  });
  test("BLE genérico y el router son su propio aparato", () => {
    expect(clavesDeSenal(senal("ble:aa", { antenna: "ble" })).claves).toEqual(["senal:ble:aa"]);
    expect(clavesDeSenal(senal("ip:external", { antenna: "ip" })).claves).toEqual(["senal:ip:external"]);
  });
});

describe("agruparPorAparato", () => {
  test("el mismo aparato por Wi-Fi, Bluetooth y registro es UNA fila con 3 antenas", () => {
    const g = agruparPorAparato([
      aparato("box", { label: "Maggabox", quality: 0.6, starseed: { via: "neuron-registry", sourceId: "box", name: "Maggabox", ownAccount: true, capabilities: [], syncDeviceId: "s-box", platform: "linux", deviceKind: "server", online: true } }),
      lan("10.0.0.5", { neurona: "box", nombre: "Maggabox" }),
      bleDirecto("x", { neurona: "box", q: 0.7, m: 2 }),
    ]);
    const box = g.find((x) => x.nombre === "Maggabox")!;
    expect(g.filter((x) => !x.esYo)).toHaveLength(1);
    expect(box.antenas.map((a) => a.medio)).toEqual(["lan", "ble", "cuenta"]);
    expect(box.mejorCalidad).toBe(1);
    expect(box.aparato).toBe("Linux · servidor");
    // Posición: la de su mejor antena conocida (Bluetooth, estimada por RF), no el sector del registro.
    expect(box.posicionDe!.id).toBe("ble-directo:x");
    // Identidad: la fila del registro.
    expect(box.representante!.id).toBe("neuron:box");
  });

  test("dos faros «Neurona de tu cuenta en esta red» sin identidad → UN grupo «Aparato sin identificar»", () => {
    const g = agruparPorAparato([lan("10.0.0.6", { q: 1 }), lan("10.0.0.7", { q: 0.92 })]);
    const sin = g.filter((x) => x.sinIdentificar);
    expect(sin).toHaveLength(1);
    expect(sin[0].nombre).toBe("Aparato sin identificar");
    expect(sin[0].antenas).toHaveLength(2);
    expect(recuentoAparatos(g)).toEqual({ aparatos: 0, sinIdentificar: 1, antenas: 2 });
  });

  test("un faro sin nombre pero con neurona SE FUNDE en su aparato (no queda suelto)", () => {
    const g = agruparPorAparato([aparato("phone", { label: "Maggaphone" }), bleDirecto("p", { neurona: "phone" })]);
    expect(g.filter((x) => !x.esYo)).toHaveLength(1);
    expect(g[1].nombre).toBe("Aparato phone");
    expect(g[1].antenas).toHaveLength(2);
  });

  test("la unión es transitiva: neurona ↔ sync ↔ otra señal con ese sync", () => {
    const viaSync = senal("local:z", { antenna: "account", starseed: { via: "direct-link", sourceId: "local:z", name: "Maggaphone", ownAccount: true, capabilities: [], syncDeviceId: "sync-phone" } });
    const g = agruparPorAparato([aparato("phone"), viaSync]);
    expect(g.filter((x) => !x.esYo)).toHaveLength(1);
  });

  test("lo de TU neurona es «Tú»: primero, con estado activo, y no cuenta como aparato oído", () => {
    const g = agruparPorAparato([lan("10.0.0.9", { neurona: "yo" }), aparato("box")], {
      miNeuronaId: "yo", nombreYo: "MaggaBook", plataformaYo: "macOS",
      perfilPropio: { nombre: "Maggasukha", usuario: "maggasukha", foto: null },
    });
    expect(g[0]).toMatchObject({ id: ID_GRUPO_YO, esYo: true, nombre: "MaggaBook", aparato: "macOS", estado: "activa", cuenta: "propia" });
    expect(g[0].perfil).toMatchObject({ nombre: "Maggasukha", usuario: "maggasukha", fuente: "tu-cuenta" });
    expect(g[0].antenas.map((a) => a.senal.id)).toEqual(["lan:10.0.0.9"]);
    expect(recuentoAparatos(g)).toEqual({ aparatos: 1, sinIdentificar: 0, antenas: 2 });
  });

  test("«Tú» existe aunque no haya ninguna señal tuya (es el centro)", () => {
    const g = agruparPorAparato([], { miNeuronaId: "yo" });
    expect(g).toHaveLength(1);
    expect(g[0].esYo).toBe(true);
  });

  test("el hermano se nombra por su neurona y su sistema, sin el id crudo «(@aparato-…)»", () => {
    const h = senal("aparato:yo:ap-eb89", {
      antenna: "account", label: "macos (@aparato-eb89)",
      metrics: [{ label: "Neurona (apellido)", value: "MaggaBook" }],
      starseed: {
        via: "neuron-registry", sourceId: "yo", neuronId: "yo", name: "macos", ownAccount: true, capabilities: [], syncDeviceId: "ap-eb89", aparatoHermano: true,
        aparatos: [{ id: "ap-eb89", nombre: "macos", idUnico: "aparato-eb89" }],
      },
    });
    const g = agruparPorAparato([h], { miNeuronaId: "yo" });
    expect(g[1]).toMatchObject({ hermano: true, nombre: "MaggaBook · macOS" });
    expect(g[1].nombre).not.toMatch(/@/);
  });

  test("el estado sale del vivo; si no hay, del latido declarado; si nada, null", () => {
    const vivo = { estados: new Map([["neuron:a", "segundo-plano" as const]]) };
    const off = aparato("b", { starseed: { via: "neuron-registry", sourceId: "b", name: "B", ownAccount: true, capabilities: [], online: false, lastSeenMs: AHORA - 3_600_000 } });
    const g = agruparPorAparato([aparato("a"), off, senal("ble:q", { antenna: "ble" })], { vivo });
    const por = (n: string) => g.find((x) => x.antenas.some((a) => a.senal.id === n))!;
    expect(por("neuron:a").estado).toBe("segundo-plano");
    expect(por("neuron:b").estado).toBe("desconectada");
    expect(por("ble:q").estado).toBeNull();
    expect(por("ble:q").cuenta).toBe("ninguna");
  });

  test("una cuenta ajena pública enseña SU nombre como perfil; una anónima, ninguno", () => {
    const pub = senal("beacon:p", { antenna: "relay", label: "Laura", starseed: { via: "relay-beacon", sourceId: "p", name: "Laura", ownAccount: false, capabilities: [], publico: true } });
    const anon = senal("beacon:q", { antenna: "relay", label: "Neurona de otra cuenta", starseed: { via: "relay-beacon", sourceId: "q", name: null, ownAccount: false, capabilities: [] } });
    const g = agruparPorAparato([pub, anon]);
    expect(g.find((x) => x.nombre === "Laura")!.perfil).toMatchObject({ nombre: "Laura", fuente: "publico" });
    const a = g.find((x) => x.antenas[0]?.senal.id === "beacon:q")!;
    expect(a.perfil).toBeNull();
    expect(a.sinIdentificar).toBe(false); // dos faros ajenos distintos no se mezclan
  });

  test("es estable: la misma entrada da los mismos ids de grupo en cualquier orden", () => {
    const s = escenaRad1129().senales;
    const a = agruparPorAparato(s, { miNeuronaId: MI_NEURONA }).map((g) => g.id);
    const b = agruparPorAparato([...s].reverse(), { miNeuronaId: MI_NEURONA }).map((g) => g.id);
    expect(b).toEqual(a);
  });
});

describe("la escena real de la captura (15 señales)", () => {
  const { senales, contexto } = escenaRad1129();
  const g = agruparPorAparato(senales, contexto);

  test("15 señales → «Tú» + 6 aparatos + 1 grupo sin identificar, y ninguna fila repetida", () => {
    expect(senales).toHaveLength(15);
    expect(recuentoAparatos(g)).toEqual({ aparatos: 6, sinIdentificar: 1, antenas: 15 });
    const nombres = g.map((x) => x.nombre);
    expect(new Set(nombres).size).toBe(nombres.length);
    expect(nombres.filter((n) => /Neurona de tu cuenta en esta red/.test(n))).toHaveLength(0);
  });

  test("cada señal está en exactamente un grupo", () => {
    const ids = g.flatMap((x) => x.antenas.map((a) => a.senal.id)).sort();
    expect(ids).toEqual(senales.map((s) => s.id).sort());
    expect(grupoPorSenal(g).size).toBe(15);
  });

  test("Maggabox junta Red IP + Bluetooth + registro; Maggaphone, Bluetooth + registro + Red IP", () => {
    const box = g.find((x) => x.nombre === "Maggabox")!;
    const phone = g.find((x) => x.nombre === "Maggaphone")!;
    expect(box.antenas.map((a) => a.medio).sort()).toEqual(["ble", "cuenta", "lan"]);
    expect(phone.antenas.map((a) => a.medio).sort()).toEqual(["ble", "cuenta", "lan"]);
    expect(phone.posicionDe!.placement.mode).toBe("rf");
  });
});

describe("marcasPorAparato — UNA marca por aparato", () => {
  const { senales, contexto } = escenaRad1129();
  const g = agruparPorAparato(senales, contexto);
  const marcas = senales.map((s, i) => ({ id: s.id, senal: s, x: i, z: -i, radioHalo: 0.1 * i, avatarUrl: null as string | null }));
  const una = marcasPorAparato(marcas, g);

  test("tantas marcas como aparatos con posición (sin «Tú»), ninguna repetida", () => {
    const conMarca = g.filter((x) => !x.esYo);
    expect(una).toHaveLength(conMarca.length);
    expect(new Set(una.map((m) => m.grupoId)).size).toBe(una.length);
    expect(new Set(una.map((m) => m.id)).size).toBe(una.length);
  });

  test("la marca conserva el id de su identidad (para sus medios y su enlace) y se pone donde su mejor antena", () => {
    const phone = g.find((x) => x.nombre === "Maggaphone")!;
    const m = una.find((x) => x.grupoId === phone.id)!;
    expect(m.id).toBe(phone.representante!.id);
    const pos = marcas.find((x) => x.id === phone.posicionDe!.id)!;
    expect([m.x, m.z]).toEqual([pos.x, pos.z]);
    expect(m.nAntenas).toBe(3);
    expect(m.senal.label).toBe("Maggaphone");
  });

  test("las etiquetas son nombres de neurona, nunca ids crudos", () => {
    for (const m of una) expect(m.senal.label).not.toMatch(/@aparato-|^neuron:|^lan:|^ble/);
  });

  test("con un filtro que deja una sola antena, el aparato sigue siendo UNA marca", () => {
    const soloBle = senales.filter((s) => s.antenna === "ble");
    const gb = agruparPorAparato(soloBle, contexto);
    const mb = marcasPorAparato(marcas.filter((m) => m.senal.antenna === "ble"), gb);
    expect(mb.length).toBe(gb.filter((x) => !x.esYo).length);
    expect(mb.every((m) => m.nAntenas >= 1)).toBe(true);
  });
});

describe("estado y perfil", () => {
  test("el registro dice «desconectada» pero su faro de la red local se oyó hace 15 s → en línea", () => {
    const off = aparato("b", { starseed: { via: "neuron-registry", sourceId: "b", name: "B", ownAccount: true, capabilities: [], online: false } });
    const faro = { ...lan("10.0.0.8", { neurona: "b", nombre: "B" }), lastHeard: AHORA - 15_000 };
    const vivo = { estados: new Map([["neuron:b", "desconectada" as const]]) };
    const g = agruparPorAparato([off, faro], { ahora: AHORA, vivo });
    expect(g[1].estado).toBe("en-linea");
    const viejo = { ...faro, lastHeard: AHORA - 20 * 60_000 };
    expect(agruparPorAparato([off, viejo], { ahora: AHORA, vivo })[1].estado).toBe("desconectada");
  });
  test("un grupo sin identificar no se atribuye el perfil activo (no se sabe qué aparato es)", () => {
    const g = agruparPorAparato([lan("10.0.0.6")], { perfilPropio: { nombre: "M", usuario: "m", foto: null } });
    expect(g.find((x) => x.sinIdentificar)!.perfil).toBeNull();
  });
  test("las marcas de tus aparatos no repiten tu foto (ya está en el centro); la de una cuenta pública sí", () => {
    const pub = senal("beacon:p", { antenna: "relay", label: "Laura", starseed: { via: "relay-beacon", sourceId: "p", name: "Laura", ownAccount: false, capabilities: [], publico: true } });
    const g = agruparPorAparato([aparato("a"), pub]);
    const marcas = [aparato("a"), pub].map((s) => ({ id: s.id, senal: s, x: 3, z: 3, radioHalo: 1, avatarUrl: "/foto.png" }));
    const m = marcasPorAparato(marcas, g);
    expect(m.find((x) => x.id === "neuron:a")!.avatarUrl).toBeNull();
    expect(m.find((x) => x.id === "beacon:p")!.avatarUrl).toBe("/foto.png");
  });
});

describe("separarMarcas — sin racimos", () => {
  const rf = (id: string, x: number, z: number, modo: "rf" | "sector" | "gps" = "rf") => ({
    id, x, z, senal: senal(id, { placement: { angleRad: 0, radiusFrac: 0.2, accuracyFrac: 0.1, mode: modo, distanceM: 2, accuracyM: 1, detail: "" } }),
  });
  const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

  test("tres aparatos a pocos metros en el mismo sector quedan separados, a la misma distancia del centro", () => {
    const entrada = [rf("a", 3, 0.1), rf("b", 3, 0.2), rf("c", 3.05, 0.15)];
    const out = separarMarcas(entrada);
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) expect(dist(out[i], out[j])).toBeGreaterThanOrEqual(2.05);
    for (let i = 0; i < out.length; i++) expect(Math.hypot(out[i].x, out[i].z)).toBeCloseTo(Math.hypot(entrada[i].x, entrada[i].z), 5);
  });
  test("lo que tiene GPS no se mueve; nada queda debajo de «Tú»", () => {
    const out = separarMarcas([rf("g", 3, 0, "gps"), rf("a", 3.1, 0), rf("c", 0.2, 0.1, "sector")]);
    expect(out[0]).toMatchObject({ x: 3, z: 0 });
    expect(dist(out[0], out[1])).toBeGreaterThanOrEqual(2.05);
    expect(Math.hypot(out[2].x, out[2].z)).toBeGreaterThanOrEqual(2 - 1e-9);
  });
  test("es determinista", () => {
    const e = [rf("a", 3, 0), rf("b", 3, 0.1), rf("c", 3, 0.05)];
    expect(separarMarcas(e)).toEqual(separarMarcas(e));
  });
});
