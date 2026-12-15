/**
 * Genesis universal: tests de modelo de dispositivo controlable y Genesis.
 */
import { describe, it, expect } from "vitest";
import {
  type TipoAparato,
  type Via,
  type AccionMando,
  type Boton,
  type Genesis,
  validarGenesis,
  nuevoGenesis,
  viaPreferida,
} from "../mando-modelo";

describe("CRU1214A · mando-modelo", () => {
  describe("Tipos base", () => {
    it("define TipoAparato con los valores esperados", () => {
      const tipos: TipoAparato[] = [
        "tv",
        "robot",
        "impresora",
        "luces",
        "teclado",
        "trackpad",
        "proyector",
        "otro",
      ];
      expect(tipos).toHaveLength(8);
    });

    it("define Via con los valores esperados", () => {
      const vias: Via[] = [
        "infrarrojo",
        "bluetooth-hid",
        "wifi-local",
        "malla",
        "serie",
      ];
      expect(vias).toHaveLength(5);
    });
  });

  describe("validarGenesis", () => {
    it("valida un mando mínimo correcto", () => {
      const mando: Genesis = {
        id: "m1",
        nombre: "Mando TV",
        aparato: "tv",
        vias: ["infrarrojo", "wifi-local"],
        botones: [
          { id: "b1", etiqueta: "Power", accion: { tipo: "tecla", codigo: "POWER" } },
        ],
        version: 1,
      };
      const resultado = validarGenesis(mando);
      expect(resultado.ok).toBe(true);
      if (resultado.ok) {
        expect(resultado.mando).toEqual(mando);
      }
    });

    it("rechaza nombre vacío", () => {
      const mando = {
        id: "m1",
        nombre: "",
        aparato: "tv",
        vias: ["infrarrojo"],
        botones: [
          { id: "b1", etiqueta: "Power", accion: { tipo: "tecla", codigo: "POWER" } },
        ],
        version: 1,
      };
      const resultado = validarGenesis(mando);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) {
        expect(resultado.errores.some((e) => e.includes("nombre"))).toBe(true);
      }
    });

    it("rechaza nombre muy largo (>60)", () => {
      const mando = {
        id: "m1",
        nombre: "a".repeat(61),
        aparato: "tv",
        vias: ["infrarrojo"],
        botones: [
          { id: "b1", etiqueta: "Power", accion: { tipo: "tecla", codigo: "POWER" } },
        ],
        version: 1,
      };
      const resultado = validarGenesis(mando);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) {
        expect(resultado.errores.some((e) => e.includes("nombre"))).toBe(true);
      }
    });

    it("rechaza vías duplicadas", () => {
      const mando = {
        id: "m1",
        nombre: "Mando TV",
        aparato: "tv",
        vias: ["infrarrojo", "infrarrojo"],
        botones: [
          { id: "b1", etiqueta: "Power", accion: { tipo: "tecla", codigo: "POWER" } },
        ],
        version: 1,
      };
      const resultado = validarGenesis(mando);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) {
        expect(resultado.errores.some((e) => e.includes("vía") || e.includes("via"))).toBe(true);
      }
    });

    it("rechaza más de 6 vías", () => {
      const mando = {
        id: "m1",
        nombre: "Mando TV",
        aparato: "tv",
        vias: ["infrarrojo", "wifi-local", "malla", "bluetooth-hid", "serie", "infrarrojo", "wifi-local"],
        botones: [
          { id: "b1", etiqueta: "Power", accion: { tipo: "tecla", codigo: "POWER" } },
        ],
        version: 1,
      };
      const resultado = validarGenesis(mando);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) {
        expect(resultado.errores.some((e) => e.includes("vía") || e.includes("via"))).toBe(true);
      }
    });

    it("rechaza vía inválida", () => {
      const mando = {
        id: "m1",
        nombre: "Mando TV",
        aparato: "tv",
        vias: ["infrarrojo", "via-invalida"],
        botones: [
          { id: "b1", etiqueta: "Power", accion: { tipo: "tecla", codigo: "POWER" } },
        ],
        version: 1,
      };
      const resultado = validarGenesis(mando);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) {
        expect(resultado.errores.some((e) => e.includes("vía") || e.includes("via"))).toBe(true);
      }
    });

    it("rechaza mando sin botones", () => {
      const mando = {
        id: "m1",
        nombre: "Mando TV",
        aparato: "tv",
        vias: ["infrarrojo"],
        botones: [],
        version: 1,
      };
      const resultado = validarGenesis(mando);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) {
        expect(resultado.errores.some((e) => e.includes("botón") || e.includes("boton"))).toBe(true);
      }
    });

    it("rechaza más de 64 botones", () => {
      const botones = Array.from({ length: 65 }, (_, i) => ({
        id: `b${i}`,
        etiqueta: `Btn${i}`,
        accion: { tipo: "tecla" as const, codigo: "A" },
      }));
      const mando = {
        id: "m1",
        nombre: "Mando TV",
        aparato: "tv",
        vias: ["infrarrojo"],
        botones,
        version: 1,
      };
      const resultado = validarGenesis(mando);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) {
        expect(resultado.errores.some((e) => e.includes("botón") || e.includes("boton"))).toBe(true);
      }
    });

    it("rechaza botones con id duplicado", () => {
      const mando = {
        id: "m1",
        nombre: "Mando TV",
        aparato: "tv",
        vias: ["infrarrojo"],
        botones: [
          { id: "b1", etiqueta: "Power", accion: { tipo: "tecla", codigo: "POWER" } },
          { id: "b1", etiqueta: "Volume", accion: { tipo: "tecla", codigo: "VOL_UP" } },
        ],
        version: 1,
      };
      const resultado = validarGenesis(mando);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) {
        expect(resultado.errores.some((e) => e.includes("id") && e.includes("duplicad"))).toBe(true);
      }
    });

    it("rechaza id de botón con caracteres inválidos", () => {
      const mando = {
        id: "m1",
        nombre: "Mando TV",
        aparato: "tv",
        vias: ["infrarrojo"],
        botones: [
          { id: "b1!", etiqueta: "Power", accion: { tipo: "tecla", codigo: "POWER" } },
        ],
        version: 1,
      };
      const resultado = validarGenesis(mando);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) {
        expect(resultado.errores.some((e) => e.includes("id"))).toBe(true);
      }
    });

    it("rechaza id de botón muy largo (>32)", () => {
      const mando = {
        id: "m1",
        nombre: "Mando TV",
        aparato: "tv",
        vias: ["infrarrojo"],
        botones: [
          { id: "a".repeat(33), etiqueta: "Power", accion: { tipo: "tecla", codigo: "POWER" } },
        ],
        version: 1,
      };
      const resultado = validarGenesis(mando);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) {
        expect(resultado.errores.some((e) => e.includes("id"))).toBe(true);
      }
    });

    it("rechaza etiqueta vacía", () => {
      const mando = {
        id: "m1",
        nombre: "Mando TV",
        aparato: "tv",
        vias: ["infrarrojo"],
        botones: [
          { id: "b1", etiqueta: "", accion: { tipo: "tecla", codigo: "POWER" } },
        ],
        version: 1,
      };
      const resultado = validarGenesis(mando);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) {
        expect(resultado.errores.some((e) => e.includes("etiqueta"))).toBe(true);
      }
    });

    it("rechaza etiqueta muy larga (>24)", () => {
      const mando = {
        id: "m1",
        nombre: "Mando TV",
        aparato: "tv",
        vias: ["infrarrojo"],
        botones: [
          { id: "b1", etiqueta: "a".repeat(25), accion: { tipo: "tecla", codigo: "POWER" } },
        ],
        version: 1,
      };
      const resultado = validarGenesis(mando);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) {
        expect(resultado.errores.some((e) => e.includes("etiqueta"))).toBe(true);
      }
    });

    it("rechaza acción tecla con código muy largo (>32)", () => {
      const mando = {
        id: "m1",
        nombre: "Mando TV",
        aparato: "tv",
        vias: ["infrarrojo"],
        botones: [
          { id: "b1", etiqueta: "Power", accion: { tipo: "tecla" as const, codigo: "a".repeat(33) } },
        ],
        version: 1,
      };
      const resultado = validarGenesis(mando);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) {
        expect(resultado.errores.some((e) => e.includes("código") || e.includes("codigo"))).toBe(true);
      }
    });

    it("rechaza acción comando con salto de línea", () => {
      const mando = {
        id: "m1",
        nombre: "Mando TV",
        aparato: "tv",
        vias: ["infrarrojo"],
        botones: [
          { id: "b1", etiqueta: "Cmd", accion: { tipo: "comando" as const, texto: "hola\nmundo" } },
        ],
        version: 1,
      };
      const resultado = validarGenesis(mando);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) {
        expect(resultado.errores.some((e) => e.includes("comando") || e.includes("control"))).toBe(true);
      }
    });

    it("rechaza acción comando con caracteres de control", () => {
      const mando = {
        id: "m1",
        nombre: "Mando TV",
        aparato: "tv",
        vias: ["infrarrojo"],
        botones: [
          { id: "b1", etiqueta: "Cmd", accion: { tipo: "comando" as const, texto: "hola\u0000mundo" } },
        ],
        version: 1,
      };
      const resultado = validarGenesis(mando);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) {
        expect(resultado.errores.some((e) => e.includes("comando") || e.includes("control"))).toBe(true);
      }
    });

    it("rechaza acción comando muy largo (>200)", () => {
      const mando = {
        id: "m1",
        nombre: "Mando TV",
        aparato: "tv",
        vias: ["infrarrojo"],
        botones: [
          { id: "b1", etiqueta: "Cmd", accion: { tipo: "comando" as const, texto: "a".repeat(201) } },
        ],
        version: 1,
      };
      const resultado = validarGenesis(mando);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) {
        expect(resultado.errores.some((e) => e.includes("comando") || e.includes("texto"))).toBe(true);
      }
    });

    it("rechaza acción IR con código no hexadecimal", () => {
      const mando = {
        id: "m1",
        nombre: "Mando TV",
        aparato: "tv",
        vias: ["infrarrojo"],
        botones: [
          { id: "b1", etiqueta: "IR", accion: { tipo: "ir" as const, protocolo: "NEC", codigo: "GGGG" } },
        ],
        version: 1,
      };
      const resultado = validarGenesis(mando);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) {
        expect(resultado.errores.some((e) => e.includes("hexadecimal") || e.includes("hex"))).toBe(true);
      }
    });

    it("rechaza acción IR con código muy largo (>16)", () => {
      const mando = {
        id: "m1",
        nombre: "Mando TV",
        aparato: "tv",
        vias: ["infrarrojo"],
        botones: [
          { id: "b1", etiqueta: "IR", accion: { tipo: "ir" as const, protocolo: "NEC", codigo: "A".repeat(17) } },
        ],
        version: 1,
      };
      const resultado = validarGenesis(mando);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) {
        expect(resultado.errores.some((e) => e.includes("hexadecimal") || e.includes("hex") || e.includes("código"))).toBe(true);
      }
    });

    it("rechaza acción eje con min >= max", () => {
      const mando = {
        id: "m1",
        nombre: "Mando Robot",
        aparato: "robot",
        vias: ["bluetooth-hid"],
        botones: [
          { id: "b1", etiqueta: "Eje X", accion: { tipo: "eje" as const, eje: "x" as const, min: 10, max: 5 } },
        ],
        version: 1,
      };
      const resultado = validarGenesis(mando);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) {
        expect(resultado.errores.some((e) => e.includes("eje") && (e.includes("min") || e.includes("max") || e.includes("invert")))).toBe(true);
      }
    });

    it("rechaza acción eje con valores no finitos", () => {
      const mando = {
        id: "m1",
        nombre: "Mando Robot",
        aparato: "robot",
        vias: ["bluetooth-hid"],
        botones: [
          { id: "b1", etiqueta: "Eje X", accion: { tipo: "eje" as const, eje: "x" as const, min: Number.NaN, max: 10 } },
        ],
        version: 1,
      };
      const resultado = validarGenesis(mando);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) {
        expect(resultado.errores.some((e) => e.includes("eje") && (e.includes("finito") || e.includes("número")))).toBe(true);
      }
    });

    it("acumula múltiples errores", () => {
      const mando = {
        id: "m1",
        nombre: "",
        aparato: "tv",
        vias: [],
        botones: [],
        version: 1,
      };
      const resultado = validarGenesis(mando);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) {
        expect(resultado.errores.length).toBeGreaterThan(1);
      }
    });
  });

  describe("nuevoGenesis", () => {
    it("crea mando TV con vías por defecto", () => {
      const mando = nuevoGenesis("m1", "Mi TV", "tv");
      expect(mando.id).toBe("m1");
      expect(mando.nombre).toBe("Mi TV");
      expect(mando.aparato).toBe("tv");
      expect(mando.vias).toEqual(["infrarrojo", "wifi-local"]);
      expect(mando.botones).toEqual([]);
      expect(mando.version).toBe(1);
    });

    it("crea mando robot con vías por defecto", () => {
      const mando = nuevoGenesis("m2", "Mi Robot", "robot");
      expect(mando.vias).toEqual(["bluetooth-hid", "wifi-local", "malla"]);
    });

    it("crea mando teclado con vías por defecto", () => {
      const mando = nuevoGenesis("m3", "Mi Teclado", "teclado");
      expect(mando.vias).toEqual(["bluetooth-hid"]);
    });

    it("crea mando trackpad con vías por defecto", () => {
      const mando = nuevoGenesis("m4", "Mi Trackpad", "trackpad");
      expect(mando.vias).toEqual(["bluetooth-hid"]);
    });

    it("crea mando impresora con vías por defecto", () => {
      const mando = nuevoGenesis("m5", "Mi Impresora", "impresora");
      expect(mando.vias).toEqual(["wifi-local", "malla"]);
    });

    it("crea mando luces con vías por defecto", () => {
      const mando = nuevoGenesis("m6", "Mis Luces", "luces");
      expect(mando.vias).toEqual(["wifi-local", "malla"]);
    });

    it("crea mando proyector con vías por defecto", () => {
      const mando = nuevoGenesis("m7", "Mi Proyector", "proyector");
      expect(mando.vias).toEqual(["wifi-local", "malla"]);
    });

    it("crea mando otro con vías por defecto", () => {
      const mando = nuevoGenesis("m8", "Otro", "otro");
      expect(mando.vias).toEqual(["wifi-local", "malla"]);
    });
  });

  describe("viaPreferida", () => {
    it("devuelve la primera vía del mando que está disponible", () => {
      const mando: Genesis = {
        id: "m1",
        nombre: "Mando TV",
        aparato: "tv",
        vias: ["infrarrojo", "wifi-local", "bluetooth-hid"],
        botones: [],
        version: 1,
      };
      const disponibles: readonly Via[] = ["wifi-local", "bluetooth-hid"];
      expect(viaPreferida(mando, disponibles)).toBe("wifi-local");
    });

    it("devuelve null si ninguna vía está disponible", () => {
      const mando: Genesis = {
        id: "m1",
        nombre: "Mando TV",
        aparato: "tv",
        vias: ["infrarrojo", "wifi-local"],
        botones: [],
        version: 1,
      };
      const disponibles: readonly Via[] = ["bluetooth-hid", "serie"];
      expect(viaPreferida(mando, disponibles)).toBeNull();
    });

    it("respeta el orden de las vías del mando", () => {
      const mando: Genesis = {
        id: "m1",
        nombre: "Mando TV",
        aparato: "tv",
        vias: ["bluetooth-hid", "infrarrojo", "wifi-local"],
        botones: [],
        version: 1,
      };
      const disponibles: readonly Via[] = ["wifi-local", "infrarrojo", "bluetooth-hid"];
      expect(viaPreferida(mando, disponibles)).toBe("bluetooth-hid");
    });
  });
});