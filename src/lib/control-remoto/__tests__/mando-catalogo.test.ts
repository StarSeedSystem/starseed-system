import { describe, it, expect } from "vitest";
import {
  PLANTILLAS,
  plantillaPorAparato,
  clonarPlantilla,
  buscarBotones,
} from "../mando-catalogo";
import { validarMando } from "../mando-modelo";

describe("mando-catalogo", () => {
  describe("PLANTILLAS", () => {
    it("tiene al menos 6 plantillas", () => {
      expect(PLANTILLAS.length).toBeGreaterThanOrEqual(6);
    });

    it("todas las plantillas pasan validarMando", () => {
      for (const p of PLANTILLAS) {
        const r = validarMando(p);
        expect(r.ok).toBe(true);
      }
    });

    it("todas las plantillas tienen IDs únicos", () => {
      const ids = PLANTILLAS.map((p) => p.id);
      const unicos = new Set(ids);
      expect(unicos.size).toBe(ids.length);
    });

    it("incluye tv-basico con botones IR NEC", () => {
      const tv = PLANTILLAS.find((p) => p.id === "tv-basico");
      expect(tv).toBeDefined();
      expect(tv?.botones.every((b) => b.accion.tipo === "ir")).toBe(true);
      expect(tv?.botones.every((b) => b.accion.tipo === "ir" && b.accion.protocolo === "NEC")).toBe(true);
      expect(tv?.botones.every((b) => b.accion.tipo === "ir" && b.accion.codigo)).toBe(true);
    });

    it("incluye luces con tipo comando", () => {
      const l = PLANTILLAS.find((p) => p.id === "luces");
      expect(l).toBeDefined();
      expect(l?.botones.every((b) => b.accion.tipo === "comando")).toBe(true);
    });

    it("incluye impresora con tipo comando", () => {
      const i = PLANTILLAS.find((p) => p.id === "impresora");
      expect(i).toBeDefined();
      expect(i?.botones.every((b) => b.accion.tipo === "comando")).toBe(true);
    });

    it("incluye robot-basico con ejes y comandos", () => {
      const r = PLANTILLAS.find((p) => p.id === "robot-basico");
      expect(r).toBeDefined();
      const tipos = r?.botones.map((b) => b.accion.tipo);
      expect(tipos).toContain("eje");
      expect(tipos).toContain("comando");
    });

    it("incluye teclado generado por código con tipo tecla", () => {
      const t = PLANTILLAS.find((p) => p.id === "teclado");
      expect(t).toBeDefined();
      expect(t?.botones.length).toBeGreaterThan(30);
      expect(t?.botones.every((b) => b.accion.tipo === "tecla")).toBe(true);
      expect(t?.botones.some((b) => b.accion.tipo === "tecla" && b.accion.codigo === "a")).toBe(true);
      expect(t?.botones.some((b) => b.accion.tipo === "tecla" && b.accion.codigo === "Enter")).toBe(true);
    });

    it("incluye trackpad con ejes y teclas", () => {
      const tp = PLANTILLAS.find((p) => p.id === "trackpad");
      expect(tp).toBeDefined();
      const tipos = tp?.botones.map((b) => b.accion.tipo);
      expect(tipos).toContain("eje");
      expect(tipos).toContain("tecla");
    });
  });

  describe("plantillaPorAparato", () => {
    it("devuelve tv-basico para tipo tv", () => {
      const r = plantillaPorAparato("tv");
      expect(r.map((p) => p.id)).toEqual(["tv-basico"]);
    });

    it("devuelve luces para tipo luces", () => {
      const r = plantillaPorAparato("luces");
      expect(r.map((p) => p.id)).toEqual(["luces"]);
    });

    it("devuelve impresora para tipo impresora", () => {
      const r = plantillaPorAparato("impresora");
      expect(r.map((p) => p.id)).toEqual(["impresora"]);
    });

    it("devuelve robot-basico para tipo robot", () => {
      const r = plantillaPorAparato("robot");
      expect(r.map((p) => p.id)).toEqual(["robot-basico"]);
    });

    it("devuelve teclado para tipo teclado", () => {
      const r = plantillaPorAparato("teclado");
      expect(r.map((p) => p.id)).toEqual(["teclado"]);
    });

    it("devuelve trackpad para tipo trackpad", () => {
      const r = plantillaPorAparato("trackpad");
      expect(r.map((p) => p.id)).toEqual(["trackpad"]);
    });
  });

  describe("clonarPlantilla", () => {
    it("crea clon con nuevo id y nombre opcional", () => {
      const clon = clonarPlantilla("tv-basico", "mi-tv", "Mi TV");
      expect(clon).not.toBeNull();
      expect(clon?.id).toBe("mi-tv");
      expect(clon?.nombre).toBe("Mi TV");
      expect(clon?.botones.length).toBe(PLANTILLAS.find((p) => p.id === "tv-basico")?.botones.length);
    });

    it("usa nombre original si no se pasa nombre", () => {
      const clon = clonarPlantilla("luces", "luces-2");
      expect(clon?.nombre).toBe("Luces");
    });

    it("devuelve null si la plantilla no existe", () => {
      expect(clonarPlantilla("no-existe", "x")).toBeNull();
    });

    it("clon no comparte referencias (mutar clon no cambia plantilla)", () => {
      const original = PLANTILLAS.find((p) => p.id === "impresora")!;
      const clon = clonarPlantilla("impresora", "imp-clon")!;
      clon.botones[0].etiqueta = "Cambiado";
      expect(original.botones[0].etiqueta).toBe("Pausar");
    });

    it("botones del clon son copias independientes", () => {
      const clon = clonarPlantilla("tv-basico", "tv-clon")!;
      expect(clon.botones).not.toBe(PLANTILLAS.find((p) => p.id === "tv-basico")!.botones);
      for (let i = 0; i < clon.botones.length; i++) {
        expect(clon.botones[i]).not.toBe(PLANTILLAS.find((p) => p.id === "tv-basico")!.botones[i]);
      }
    });
  });

  describe("buscarBotones", () => {
    it("encuentra botones por texto sin distinguir mayúsculas", () => {
      const tv = PLANTILLAS.find((p) => p.id === "tv-basico")!;
      const r = buscarBotones(tv, "VOLUMEN");
      expect(r.length).toBe(2);
      expect(r.map((b) => b.etiqueta)).toEqual(["Volumen +", "Volumen -"]);
    });

    it("encuentra botones ignorando tildes", () => {
      const luces = PLANTILLAS.find((p) => p.id === "luces")!;
      const r = buscarBotones(luces, "encender");
      expect(r.length).toBe(1);
      expect(r[0].etiqueta).toBe("Encender");
    });

    it("busca coincidencias parciales", () => {
      const tv = PLANTILLAS.find((p) => p.id === "tv-basico")!;
      const r = buscarBotones(tv, "canal");
      expect(r.length).toBe(2);
      expect(r.map((b) => b.etiqueta)).toEqual(["Canal +", "Canal -"]);
    });

    it("devuelve array vacío si no hay coincidencias", () => {
      const tv = PLANTILLAS.find((p) => p.id === "tv-basico")!;
      expect(buscarBotones(tv, "xyz")).toEqual([]);
    });
  });
});