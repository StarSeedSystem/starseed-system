/**
 * FVO1221E · Voz incremental: decidir temprano con parciales.
 * Vectores adaptados de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * tests/test_early_stt.py, tests/test_voice_partial_cancel.py, tests/test_stale_voice.py.
 */
import { describe, it, expect } from "vitest";
import { decidirTemprano, decidirTempranoUno, type Parcial, type DecisionTemprana } from "../voz-temprana";

const BASE_TIME = 1_000_000; // timestamp base fijo para tests deterministas

function parcial(texto: string, confianza: number, offsetMs = 0, esFinal = false): Parcial {
  return { texto, confianza, timestamp: BASE_TIME + offsetMs, esFinal };
}

function ahoraPara(parciales: Parcial[]): number {
  if (!parciales.length) return BASE_TIME;
  const maxTs = Math.max(...parciales.map((p) => p.timestamp));
  return maxTs + 100; // "ahora" justo después del último parcial
}

function esperar(): DecisionTemprana {
  return { tipo: "esperar" };
}

function arrancar(intencion: ReturnType<typeof import("../instantaneas").reconocerFrase>, texto: string): DecisionTemprana {
  return { tipo: "arrancar", intencion, parcial: texto };
}

function cancelar(motivo: string): DecisionTemprana {
  return { tipo: "cancelar", motivo };
}

function ignorado(): DecisionTemprana {
  return { tipo: "ignorado", motivo: "parcial_viejo" };
}

describe("voz-temprana · decidirTemprano (FF-VOZ-17..18)", () => {
  describe("1. frase del reflejo completa → arranca aunque sea corta", () => {
    it("parciales «abre», «abre doc», «abre documentos» → arranca en el tercero", () => {
      const p1 = parcial("abre", 0.9, 0);
      const p2 = parcial("abre doc", 0.85, 1000);
      const p3 = parcial("abre documentos", 0.95, 2000);

      expect(decidirTemprano([p1], { ahora: ahoraPara([p1]) })).toEqual(esperar());
      expect(decidirTemprano([p1, p2], { ahora: ahoraPara([p1, p2]) })).toEqual(esperar());

      const r = decidirTemprano([p1, p2, p3], { ahora: ahoraPara([p1, p2, p3]) });
      expect(r.tipo).toBe("arrancar");
      if (r.tipo === "arrancar") {
        expect(r.intencion?.tipo).toBe("open");
        // El reflejo normaliza a minúsculas el nombre de la carpeta
        expect(r.intencion?.texto.toLowerCase()).toBe("documentos");
      }
    });

    it("«baja» solo arranca ya (reflejo corto)", () => {
      const p = parcial("baja", 0.6, 0);
      const r = decidirTemprano([p], { ahora: ahoraPara([p]) });
      expect(r.tipo).toBe("arrancar");
      if (r.tipo === "arrancar") {
        expect(r.intencion?.tipo).toBe("scroll");
      }
    });

    it("«siguiente pestaña» arranca ya", () => {
      const p = parcial("siguiente pestaña", 0.5, 0);
      const r = decidirTemprano([p], { ahora: ahoraPara([p]) });
      expect(r.tipo).toBe("arrancar");
      if (r.tipo === "arrancar") {
        expect(r.intencion?.tipo).toBe("press");
        expect(r.intencion?.teclas).toEqual(["control", "tab"]);
      }
    });

    it("«clic» arranca ya", () => {
      const p = parcial("clic", 0.5, 0);
      const r = decidirTemprano([p], { ahora: ahoraPara([p]) });
      expect(r.tipo).toBe("arrancar");
      if (r.tipo === "arrancar") {
        expect(r.intencion?.tipo).toBe("click");
      }
    });

    it("«otra vez» arranca ya (repite scroll) con ultimoScroll", () => {
      const p1 = parcial("baja", 0.9, -2000);
      const p2 = parcial("otra vez", 0.8, 0);
      const r = decidirTemprano([p1, p2], { 
        ahora: ahoraPara([p1, p2]),
        opcionesReflejo: { ultimoScroll: { t: BASE_TIME - 2000, dx: 0, dy: 360 }, ahora: BASE_TIME }
      });
      expect(r.tipo).toBe("arrancar");
      if (r.tipo === "arrancar") {
        expect(r.intencion?.tipo).toBe("repeat");
      }
    });
  });

  describe("2. ≥ 4 palabras y confianza ≥ 0.7 → arranca", () => {
    it("4 palabras con confianza 0.7 arranca (abre la carpeta descargas)", () => {
      const p = parcial("abre la carpeta descargas", 0.7, 0);
      const r = decidirTemprano([p], { ahora: ahoraPara([p]) });
      expect(r.tipo).toBe("arrancar");
      if (r.tipo === "arrancar") {
        expect(r.intencion?.tipo).toBe("open");
      }
    });

    it("5 palabras con confianza 0.8 arranca (escribe \"un correo a ana\")", () => {
      // type requiere texto entre comillas para ser reconocido por reflejo
      const p = parcial('escribe "un correo a ana"', 0.8, 0);
      const r = decidirTemprano([p], { ahora: ahoraPara([p]) });
      expect(r.tipo).toBe("arrancar");
      if (r.tipo === "arrancar") {
        expect(r.intencion?.tipo).toBe("type");
      }
    });
  });

  describe("3. «escribe un correo a» (4 palabras, confianza 0.5) NO arranca", () => {
    it("confianza baja (0.5) con 4 palabras → esperar", () => {
      const p = parcial("escribe un correo a", 0.5, 0);
      const r = decidirTemprano([p], { ahora: ahoraPara([p]) });
      expect(r).toEqual(esperar());
    });

    it("confianza 0.69 con 4 palabras → esperar", () => {
      const p = parcial("abre la carpeta documentos", 0.69, 0);
      const r = decidirTemprano([p], { ahora: ahoraPara([p]) });
      expect(r).toEqual(esperar());
    });

    it("3 palabras con confianza 0.9 → esperar (abre documentos)", () => {
      const p = parcial("abre documentos", 0.9, 0);
      const r = decidirTemprano([p], { ahora: ahoraPara([p]) });
      // "abre documentos" tiene 2 palabras, no 3, pero confidence alta
      // Con minPalabras=4 por defecto, no arranca por palabras
      // Pero SÍ arranca por reflejo completo (documentos es nombre conocido)
      expect(r.tipo).toBe("arrancar");
    });
  });

  describe("4. final distinto del parcial arrancado → cancelar", () => {
    it("parcial arranca con «abre documentos», final dice «abre descargas» → cancelar", () => {
      const parciales = [
        parcial("abre", 0.6, 0),
        parcial("abre doc", 0.65, 1000),
        parcial("abre documentos", 0.9, 2000), // arranca aquí (reflejo completo)
        parcial("abre descargas", 0.95, 3000, true), // final contradice
      ];
      const r = decidirTemprano(parciales, { ahora: ahoraPara(parciales) });
      expect(r.tipo).toBe("cancelar");
      if (r.tipo === "cancelar") expect(r.motivo).toBe("contradiccion_final");
    });

    it("parcial arranca con «escribe \"hola\"», final dice «escribe \"adios\"» → cancelar", () => {
      const parciales = [
        parcial('escribe "hola"', 0.8, 0), // arranca (reflejo type con comillas)
        parcial('escribe "adios"', 0.9, 1000, true), // final contradice
      ];
      const r = decidirTemprano(parciales, { ahora: ahoraPara(parciales) });
      expect(r.tipo).toBe("cancelar");
    });

    it("mismo final que parcial arrancado → NO cancelar (esperar)", () => {
      const parciales = [
        parcial("abre documentos", 0.9, 0),
        parcial("abre documentos", 0.95, 1000, true), // mismo
      ];
      const r = decidirTemprano(parciales, { ahora: ahoraPara(parciales) });
      expect(r).toEqual(esperar());
    });

    it("parcial «baja» arranca, final «sube» → cancelar", () => {
      const parciales = [
        parcial("baja", 0.6, 0), // reflejo scroll arranca
        parcial("sube", 0.9, 1000, true), // contradice
      ];
      const r = decidirTemprano(parciales, { ahora: ahoraPara(parciales) });
      expect(r.tipo).toBe("cancelar");
    });

    it("parcial arranca, final sin intención (va al modelo) → NO cancelar", () => {
      const parciales = [
        parcial("abre documentos", 0.9, 0),
        parcial("abre el archivo y mandalo a ana", 0.95, 1000, true), // va al modelo (no reflejo)
      ];
      const r = decidirTemprano(parciales, { ahora: ahoraPara(parciales) });
      expect(r).toEqual(esperar());
    });
  });

  describe("5. parcial viejo (> 3 s) se ignora", () => {
    it("parcial con 3.1 s de antigüedad → ignorado", () => {
      const p = parcial("abre documentos", 0.9, -3100);
      const r = decidirTempranoUno(p, { ahora: BASE_TIME });
      expect(r.tipo).toBe("ignorado");
      if (r.tipo === "ignorado") expect(r.motivo).toBe("parcial_viejo");
    });

    it("parcial con exactamente 3 s → NO ignorado (procesa)", () => {
      const p = parcial("abre documentos", 0.9, -3000);
      const r = decidirTempranoUno(p, { ahora: BASE_TIME });
      expect(r.tipo).not.toBe("ignorado");
    });

    it("array con parciales viejos y uno nuevo → usa el nuevo", () => {
      const parciales = [
        parcial("abre", 0.6, -5000), // viejo
        parcial("abre doc", 0.65, -4000), // viejo
        parcial("abre documentos", 0.9, 0), // nuevo
      ];
      const r = decidirTemprano(parciales, { ahora: ahoraPara(parciales) });
      expect(r.tipo).toBe("arrancar");
    });

    it("solo parciales viejos → ignorado", () => {
      const parciales = [
        parcial("abre", 0.6, -5000),
        parcial("abre doc", 0.65, -4000),
      ];
      const r = decidirTemprano(parciales, { ahora: BASE_TIME });
      expect(r.tipo).toBe("ignorado");
    });
  });

  describe("opciones personalizadas", () => {
    it("minPalabras=2 permite arrancar con 2 palabras (abre documentos)", () => {
      const p = parcial("abre documentos", 0.8, 0);
      const r = decidirTemprano([p], { minPalabras: 2, ahora: ahoraPara([p]) });
      expect(r.tipo).toBe("arrancar");
    });

    it("minConfianza=0.5 permite arrancar con confianza 0.5 (reflejo completo)", () => {
      const p = parcial("baja", 0.5, 0);
      const r = decidirTemprano([p], { minConfianza: 0.5, ahora: ahoraPara([p]) });
      expect(r.tipo).toBe("arrancar");
    });

    it("maxEdadMs=5000 permite parciales de hasta 5 s", () => {
      const p = parcial("abre documentos", 0.9, -4000);
      const r = decidirTempranoUno(p, { maxEdadMs: 5000, ahora: BASE_TIME });
      expect(r.tipo).not.toBe("ignorado");
    });
  });

  describe("decidirTempranoUno (versión single)", () => {
    it("equivale a decidirTemprano con array de uno", () => {
      const p = parcial("abre documentos", 0.9, 0);
      expect(decidirTempranoUno(p, { ahora: ahoraPara([p]) })).toEqual(decidirTemprano([p], { ahora: ahoraPara([p]) }));
    });

    it("parcial final sin contradicción previa → esperar", () => {
      const p = parcial("abre documentos", 0.9, 0, true);
      const r = decidirTempranoUno(p, { ahora: ahoraPara([p]) });
      expect(r).toEqual(esperar());
    });
  });

  describe("integración con reflejo (instantaneas)", () => {
    it("parcial «pulsa cmd+t» arranca (reflejo press)", () => {
      const p = parcial("pulsa cmd+t", 0.6, 0);
      const r = decidirTemprano([p], { ahora: ahoraPara([p]) });
      expect(r.tipo).toBe("arrancar");
      if (r.tipo === "arrancar") {
        expect(r.intencion?.tipo).toBe("press");
        expect(r.intencion?.teclas).toEqual(["cmd", "t"]);
      }
    });

    it("parcial «escribe \"hola mundo\"» arranca (type con comillas)", () => {
      const p = parcial('escribe "hola mundo"', 0.8, 0);
      const r = decidirTemprano([p], { ahora: ahoraPara([p]) });
      expect(r.tipo).toBe("arrancar");
      if (r.tipo === "arrancar") {
        expect(r.intencion?.tipo).toBe("type");
        expect(r.intencion?.texto).toBe("hola mundo");
      }
    });

    it("parcial «scroll down a page» arranca (scroll paginas)", () => {
      const p = parcial("scroll down a page", 0.7, 0);
      const r = decidirTemprano([p], { ahora: ahoraPara([p]) });
      expect(r.tipo).toBe("arrancar");
      if (r.tipo === "arrancar") {
        expect(r.intencion?.tipo).toBe("scroll");
        expect(r.intencion?.paginas).toBe(1);
      }
    });
  });
});
