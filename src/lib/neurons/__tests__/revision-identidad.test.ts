import { describe, expect, it } from "vitest";
import { revisarIdentidadCompartida, VENTANA_APARATO_VIVO_MS, VENTANA_APARATO_VINCULADO_MS, claveRevisionVista, claveRevisionPospuesto } from "../revision-identidad";

const ahora = 1_750_000_000_000;

// Los ids de aparato deben tener 6 o más caracteres (`leerMapaAparatos` descarta los cortos).
function capabilities(aparatos: Record<string, { n?: string; equipo?: string; so?: string; ts: number; fuera?: number; huella?: string; desde?: number; idUnico?: string }>) {
  return { aparatos };
}

const base = (cap: unknown, yoId: string) => ({
  idNeurona: "e0b9faf2",
  nombreNeurona: "e0b9faf2",
  capabilities: cap,
  yoId,
  ahora,
});

describe("revisarIdentidadCompartida", () => {
  it("dos aparatos de la misma neurona con huella distinta: cada uno ve la ventana", () => {
    const cap = capabilities({
      apar_a: { n: "Maggaboard", equipo: "SM-X205", so: "android", ts: ahora - 200_000 },
      apar_b: { n: "Maggadroid", equipo: "SM-X710", so: "android", ts: ahora - 100_000 },
    });
    const rTabla = revisarIdentidadCompartida(base(cap, "apar_a"));
    expect(rTabla).not.toBeNull();
    expect(rTabla!.yoSeUnioDespues).toBe(false); // la primera conserva la neurona
    expect(rTabla!.nombrePropuesto).toBe("Maggaboard");
    expect(rTabla!.otros.map((o) => o.nombre)).toEqual(["Maggadroid"]);
    expect(rTabla!.otrosNombres).toEqual(["Maggadroid"]);

    const rMovil = revisarIdentidadCompartida(base(cap, "apar_b"));
    expect(rMovil).not.toBeNull();
    expect(rMovil!.yoSeUnioDespues).toBe(true); // se unió después: le toca crear la suya
    expect(rMovil!.nombrePropuesto).toBe("Maggadroid");
    expect(rMovil!.otros.map((o) => o.nombre)).toEqual(["Maggaboard"]);
  });

  it("un solo aparato: no hay ventana", () => {
    const r = revisarIdentidadCompartida(base(capabilities({ apar_a: { n: "A", equipo: "E1", so: "android", ts: ahora } }), "apar_a"));
    expect(r).toBeNull();
  });

  it("dos medios del mismo aparato (mismo equipo y sistema): no hay ventana", () => {
    const r = revisarIdentidadCompartida(base(capabilities({
      apar_a: { n: "A", equipo: "Mismo", so: "android", ts: ahora - 100_000 },
      apar_b: { n: "A", equipo: "Mismo", so: "android", ts: ahora - 50_000 },
    }), "apar_a"));
    expect(r).toBeNull();
  });

  it("sin señal que distinga los aparatos: no hay ventana", () => {
    const r = revisarIdentidadCompartida(base(capabilities({
      apar_a: { n: "A", ts: ahora - 100_000 },
      apar_b: { n: "B", ts: ahora - 50_000 },
    }), "apar_a"));
    expect(r).toBeNull();
  });

  // (DIR1128D) El caso real de la Mac: Chrome, la app y el navegador integrado de la MISMA máquina, cada uno con su
  // ID único y solo la app con huella. No hay prueba de que sean aparatos distintos: no se propone separar nada.
  it("tres medios de la misma Mac (cada uno con su ID único, uno con huella): no hay ventana", () => {
    const cap = capabilities({
      neu_chrome: { so: "macOS", idUnico: "aparato-neuh", ts: ahora },
      neu_panel: { so: "macos", idUnico: "aparato-neub", ts: ahora - 30_000 },
      neu_nativa: { so: "macos", idUnico: "aparato-neu0", equipo: "MaggaBook", huella: "abc123", ts: ahora - 60_000 },
    });
    expect(revisarIdentidadCompartida(base(cap, "neu_chrome"))).toBeNull();
    expect(revisarIdentidadCompartida(base(cap, "neu_panel"))).toBeNull();
    expect(revisarIdentidadCompartida(base(cap, "neu_nativa"))).toBeNull();
  });

  it("teléfono y tableta del mismo sistema con modelos distintos: sí hay ventana (el caso de Maggaboard)", () => {
    const cap = capabilities({
      apa_tableta: { so: "android", equipo: "samsung SM-X900", idUnico: "samsung-sm-x900-5e7d", ts: ahora - VENTANA_APARATO_VIVO_MS * 3 },
      apa_telefono: { so: "android", equipo: "samsung SM-A165M", idUnico: "samsung-sm-a165m-095a", ts: ahora },
    });
    expect(revisarIdentidadCompartida(base(cap, "apa_telefono"))?.otros.map((o) => o.id)).toEqual(["apa_tableta"]);
  });

  it("sistemas de familias distintas en la misma neurona: sí hay ventana", () => {
    const cap = capabilities({ apa_mac: { so: "macOS", ts: ahora }, apa_android: { so: "android", ts: ahora } });
    expect(revisarIdentidadCompartida(base(cap, "apa_android"))).not.toBeNull();
  });

  it("dos unidades del mismo modelo de móvil se distinguen por la huella", () => {
    const cap = capabilities({
      apa_uno: { so: "android", equipo: "SM-A165M", huella: "h1", ts: ahora },
      apa_dos: { so: "android", equipo: "SM-A165M", huella: "h2", ts: ahora },
    });
    expect(revisarIdentidadCompartida(base(cap, "apa_uno"))).not.toBeNull();
  });

  it("yo no está entre los aparatos vivos: no hay ventana", () => {
    const r = revisarIdentidadCompartida(base(capabilities({
      apar_a: { n: "A", equipo: "E1", so: "android", ts: ahora },
      apar_b: { n: "B", equipo: "E2", so: "android", ts: ahora },
    }), "apar_z"));
    expect(r).toBeNull();
  });

  it("tres aparatos: dos comparten señal y uno es distinto", () => {
    const cap = capabilities({
      apar_a: { n: "Maggaboard", equipo: "SM-X205", so: "android", ts: ahora - 300_000 },
      apar_b: { n: "Otro medio de la tableta", equipo: "SM-X205", so: "android", ts: ahora - 200_000 },
      apar_c: { n: "Maggadroid", equipo: "SM-X710", so: "android", ts: ahora - 100_000 },
    });
    const rC = revisarIdentidadCompartida(base(cap, "apar_c"));
    expect(rC!.yoSeUnioDespues).toBe(true);
    expect(rC!.otros.map((o) => o.nombre).sort()).toEqual(["Maggaboard", "Otro medio de la tableta"]);

    const rA = revisarIdentidadCompartida(base(cap, "apar_a"));
    expect(rA!.yoSeUnioDespues).toBe(false);
    expect(rA!.otros.map((o) => o.nombre)).toEqual(["Maggadroid"]);
  });

  it("entrada con lápida no cuenta como vivo", () => {
    const r = revisarIdentidadCompartida(base(capabilities({
      apar_a: { n: "A", equipo: "E1", so: "android", ts: ahora - 100_000, fuera: ahora },
      apar_b: { n: "B", equipo: "E2", so: "android", ts: ahora - 50_000 },
    }), "apar_b"));
    expect(r).toBeNull();
  });

  // (DIR1128C) La tableta apagada sigue vinculada: el teléfono debe ver la ventana aunque no estén encendidos a la vez.
  it("el otro aparato está apagado (fuera de la ventana de presencia) pero vinculado: SÍ hay ventana", () => {
    const r = revisarIdentidadCompartida(base(capabilities({
      apar_a: { n: "Tableta", equipo: "samsung sm-x900", so: "android", ts: ahora - VENTANA_APARATO_VIVO_MS - 1 },
      apar_b: { n: "Teléfono", equipo: "samsung sm-a165m", so: "android", ts: ahora },
    }), "apar_b"));
    expect(r).not.toBeNull();
    expect(r?.otrosNombres).toEqual(["Tableta"]);
    expect(r?.otros[0]?.vivo).toBe(false);
  });

  it("un aparato que no se ve desde hace más de 30 días ya no cuenta", () => {
    const r = revisarIdentidadCompartida(base(capabilities({
      apar_a: { n: "A", equipo: "E1", so: "android", ts: ahora - VENTANA_APARATO_VINCULADO_MS - 1 },
      apar_b: { n: "B", equipo: "E2", so: "android", ts: ahora },
    }), "apar_b"));
    expect(r).toBeNull();
  });

  it("quién estaba primero lo dice `desde`, no el último latido", () => {
    const caps = capabilities({
      // La tableta se vinculó hace un mes y acaba de latir; el teléfono se vinculó ayer y latió hace un rato.
      apar_a: { n: "Tableta", equipo: "E1", so: "android", ts: ahora, desde: ahora - 30 * 86_400_000 },
      apar_b: { n: "Teléfono", equipo: "E2", so: "android", ts: ahora - 60_000, desde: ahora - 86_400_000 },
    });
    expect(revisarIdentidadCompartida(base(caps, "apar_b"))?.yoSeUnioDespues).toBe(true);
    expect(revisarIdentidadCompartida(base(caps, "apar_a"))?.yoSeUnioDespues).toBe(false);
  });

  it("nombre propuesto es el del aparato y la primera conserva la neurona", () => {
    const cap = capabilities({
      apar_primera: { n: "Primera", equipo: "E1", so: "android", ts: ahora - 500_000 },
      apar_segunda: { n: "Segunda", equipo: "E2", so: "android", ts: ahora - 100_000 },
    });
    const r = revisarIdentidadCompartida({ ...base(cap, "apar_segunda"), nombreNeurona: "Neurona compartida" });
    expect(r!.nombrePropuesto).toBe("Segunda");
    expect(r!.yoSeUnioDespues).toBe(true);
    expect(r!.otros[0].nombre).toBe("Primera");
  });

  it("claves de almacenamiento son estables por versión y neurona", () => {
    expect(claveRevisionVista("0.5.1", "e0b9faf2")).toBe("starseed.neuron.revision-identidad.vista.0.5.1.e0b9faf2");
    expect(claveRevisionPospuesto(null, "e0b9faf2")).toBe("starseed.neuron.revision-identidad.pospuesto.desconocida.e0b9faf2");
    expect(claveRevisionVista("0.5.1", "e0b9faf2")).not.toBe(claveRevisionVista("0.5.2", "e0b9faf2"));
  });
});

// (DIR1128C) `desde` sobrevive a los latidos: cada latido reescribe la entrada entera.
describe("aparatos de neurona · `desde` se conserva al fundir", () => {
  it("la entrada nueva hereda el `desde` más antiguo mientras siga vinculada", async () => {
    const { fusionarAparatos, entradaViva } = await import("../aparatos-de-neurona");
    const t0 = 1_000_000;
    const remotas = { aparato_1: entradaViva({ equipo: "E1" }, t0) };
    const fundido = fusionarAparatos(remotas, { aparato_1: entradaViva({ equipo: "E1" }, t0 + 5_000) });
    expect(fundido.aparato_1.ts).toBe(t0 + 5_000);
    expect(fundido.aparato_1.desde).toBe(t0);
  });

  it("tras una lápida, volver a vincularse empieza de nuevo", async () => {
    const { fusionarAparatos, entradaViva, lapida } = await import("../aparatos-de-neurona");
    const t0 = 1_000_000;
    const conLapida = { aparato_1: lapida(entradaViva({ equipo: "E1" }, t0), t0 + 1_000) };
    const fundido = fusionarAparatos(conLapida, { aparato_1: entradaViva({ equipo: "E1" }, t0 + 9_000) });
    expect(fundido.aparato_1.desde).toBe(t0 + 9_000);
  });
});
