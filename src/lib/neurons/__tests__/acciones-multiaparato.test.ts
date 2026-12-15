import { describe, it, expect } from "vitest";
import {
  AccionNeurona,
  Alcance,
  AparatoCandidato,
  aparatosParaAccion,
  textoAlcance,
  sinDestino,
} from "../acciones-multiaparato";

describe("acciones-multiaparato", () => {
  const crearAparato = (
    id: string,
    overrides: Partial<AparatoCandidato> = {},
  ): AparatoCandidato => ({
    id,
    enLinea: true,
    enUso: false,
    capacidades: ["pantalla"],
    ...overrides,
  });

  describe("aparatosParaAccion", () => {
    describe('alcance "este"', () => {
      it("devuelve solo el aparato indicado si está en la lista y en línea", () => {
        const aparatos = [
          crearAparato("a1", { enLinea: true }),
          crearAparato("a2", { enLinea: true }),
        ];
        const r = aparatosParaAccion("notificar", "este", aparatos, "a1");
        expect(r.destino).toEqual(["a1"]);
        expect(r.omitidos).toHaveLength(0);
      });

      it("devuelve destino vacío si el aparato indicado no está en la lista", () => {
        const aparatos = [crearAparato("a1", { enLinea: true })];
        const r = aparatosParaAccion("notificar", "este", aparatos, "a2");
        expect(r.destino).toEqual([]);
        expect(r.omitidos).toEqual([{ id: "a2", motivo: "No está en la lista" }]);
      });

      it("omite el aparato indicado si está desconectado", () => {
        const aparatos = [crearAparato("a1", { enLinea: false })];
        const r = aparatosParaAccion("notificar", "este", aparatos, "a1");
        expect(r.destino).toEqual([]);
        expect(r.omitidos).toEqual([{ id: "a1", motivo: "Sin conexión" }]);
      });
    });

    describe('alcance "todos"', () => {
      it("devuelve todos los aparatos en línea", () => {
        const aparatos = [
          crearAparato("a1", { enLinea: true }),
          crearAparato("a2", { enLinea: true }),
          crearAparato("a3", { enLinea: false }),
        ];
        const r = aparatosParaAccion("notificar", "todos", aparatos, "a1");
        expect(r.destino).toEqual(["a1", "a2"]);
        expect(r.omitidos).toEqual([{ id: "a3", motivo: "Sin conexión" }]);
      });

      it("ninguno en línea → destino vacío y todos omitidos", () => {
        const aparatos = [
          crearAparato("a1", { enLinea: false }),
          crearAparato("a2", { enLinea: false }),
        ];
        const r = aparatosParaAccion("notificar", "todos", aparatos, "a1");
        expect(r.destino).toEqual([]);
        expect(r.omitidos).toEqual([
          { id: "a1", motivo: "Sin conexión" },
          { id: "a2", motivo: "Sin conexión" },
        ]);
      });
    });

    describe('alcance "mejor"', () => {
      it("elige exactamente un aparato: prioriza enUso", () => {
        const aparatos = [
          crearAparato("a1", { enLinea: true, enUso: false }),
          crearAparato("a2", { enLinea: true, enUso: true }),
        ];
        const r = aparatosParaAccion("notificar", "mejor", aparatos, "a1");
        expect(r.destino).toEqual(["a2"]);
        expect(r.omitidos).toEqual([{ id: "a1", motivo: "No es el mejor" }]);
      });

      it("si ninguno enUso, prioriza cargando o batería ≥ 30%", () => {
        const aparatos = [
          crearAparato("a1", { enLinea: true, bateriaPct: 20, cargando: false }),
          crearAparato("a2", { enLinea: true, bateriaPct: 50, cargando: false }),
        ];
        const r = aparatosParaAccion("notificar", "mejor", aparatos, "a1");
        expect(r.destino).toEqual(["a2"]);
      });

      it("cargando cuenta como batería suficiente aunque batería sea baja", () => {
        const aparatos = [
          crearAparato("a1", { enLinea: true, bateriaPct: 10, cargando: true }),
          crearAparato("a2", { enLinea: true, bateriaPct: 50, cargando: false }),
        ];
        const r = aparatosParaAccion("notificar", "mejor", aparatos, "a1");
        expect(r.destino).toEqual(["a1"]);
      });

      it("desempate por más capacidades", () => {
        const aparatos = [
          crearAparato("a1", { enLinea: true, capacidades: ["pantalla"] }),
          crearAparato("a2", { enLinea: true, capacidades: ["pantalla", "audio"] }),
        ];
        const r = aparatosParaAccion("notificar", "mejor", aparatos, "a1");
        expect(r.destino).toEqual(["a2"]);
      });

      it("desempate final por id (orden alfabético)", () => {
        const aparatos = [
          crearAparato("b", { enLinea: true }),
          crearAparato("a", { enLinea: true }),
        ];
        const r = aparatosParaAccion("notificar", "mejor", aparatos, "b");
        expect(r.destino).toEqual(["a"]);
      });

      it("ninguno en línea → destino vacío y todos omitidos", () => {
        const aparatos = [
          crearAparato("a1", { enLinea: false }),
          crearAparato("a2", { enLinea: false }),
        ];
        const r = aparatosParaAccion("notificar", "mejor", aparatos, "a1");
        expect(r.destino).toEqual([]);
        expect(r.omitidos).toEqual([
          { id: "a1", motivo: "Sin conexión" },
          { id: "a2", motivo: "Sin conexión" },
        ]);
      });

      it("aparato sin capacidad requerida → omitido", () => {
        const aparatos = [
          crearAparato("a1", { enLinea: true, capacidades: ["pantalla"] }),
          crearAparato("a2", { enLinea: true, capacidades: ["audio"] }),
        ];
        const r = aparatosParaAccion("llamar", "mejor", aparatos, "a1");
        expect(r.destino).toEqual(["a2"]);
        expect(r.omitidos).toEqual([{ id: "a1", motivo: "No puede hacerlo" }]);
      });

      it("sincronizar no exige capacidad", () => {
        const aparatos = [
          crearAparato("a1", { enLinea: true, capacidades: [] }),
          crearAparato("a2", { enLinea: true, capacidades: ["pantalla"] }),
        ];
        const r = aparatosParaAccion("sincronizar", "mejor", aparatos, "a1");
        expect(r.destino).toHaveLength(1);
        expect(r.omitidos).toHaveLength(1);
      });
    });

    describe("capacidades requeridas por acción", () => {
      it("llamar requiere 'audio'", () => {
        const aparatos = [
          crearAparato("a1", { enLinea: true, capacidades: ["pantalla"] }),
          crearAparato("a2", { enLinea: true, capacidades: ["audio"] }),
        ];
        const r = aparatosParaAccion("llamar", "todos", aparatos, "a1");
        expect(r.destino).toEqual(["a2"]);
        expect(r.omitidos).toEqual([{ id: "a1", motivo: "No puede hacerlo" }]);
      });

      it("recibir-archivo requiere 'almacenamiento'", () => {
        const aparatos = [
          crearAparato("a1", { enLinea: true, capacidades: ["pantalla"] }),
          crearAparato("a2", { enLinea: true, capacidades: ["almacenamiento"] }),
        ];
        const r = aparatosParaAccion("recibir-archivo", "todos", aparatos, "a1");
        expect(r.destino).toEqual(["a2"]);
        expect(r.omitidos).toEqual([{ id: "a1", motivo: "No puede hacerlo" }]);
      });

      it("abrir-app requiere 'pantalla'", () => {
        const aparatos = [
          crearAparato("a1", { enLinea: true, capacidades: ["audio"] }),
          crearAparato("a2", { enLinea: true, capacidades: ["pantalla"] }),
        ];
        const r = aparatosParaAccion("abrir-app", "todos", aparatos, "a1");
        expect(r.destino).toEqual(["a2"]);
        expect(r.omitidos).toEqual([{ id: "a1", motivo: "No puede hacerlo" }]);
      });

      it("notificar requiere 'pantalla'", () => {
        const aparatos = [
          crearAparato("a1", { enLinea: true, capacidades: ["audio"] }),
          crearAparato("a2", { enLinea: true, capacidades: ["pantalla"] }),
        ];
        const r = aparatosParaAccion("notificar", "todos", aparatos, "a1");
        expect(r.destino).toEqual(["a2"]);
        expect(r.omitidos).toEqual([{ id: "a1", motivo: "No puede hacerlo" }]);
      });
    });

    describe("resultado determinista con listas desordenadas", () => {
      it("mismo resultado independientemente del orden de entrada", () => {
        const base = [
          crearAparato("a", { enLinea: true, enUso: false, bateriaPct: 50, capacidades: ["pantalla"] }),
          crearAparato("b", { enLinea: true, enUso: false, bateriaPct: 50, capacidades: ["pantalla"] }),
          crearAparato("c", { enLinea: true, enUso: true, bateriaPct: 50, capacidades: ["pantalla"] }),
        ];
        const r1 = aparatosParaAccion("notificar", "mejor", [...base], "a");
        const r2 = aparatosParaAccion("notificar", "mejor", [...base].reverse(), "a");
        const r3 = aparatosParaAccion("notificar", "mejor", [base[1], base[0], base[2]], "a");
        expect(r1.destino).toEqual(r2.destino);
        expect(r1.destino).toEqual(r3.destino);
        expect(r1.destino).toEqual(["c"]);
      });
    });
  });

  describe("textoAlcance", () => {
    it('"todos" → "Se enviará a N aparatos."', () => {
      expect(textoAlcance("todos", 1)).toBe("Se enviará a 1 aparato.");
      expect(textoAlcance("todos", 3)).toBe("Se enviará a 3 aparatos.");
    });

    it('"mejor" → "Se enviará al mejor aparato."', () => {
      expect(textoAlcance("mejor", 1)).toBe("Se enviará al mejor aparato.");
      expect(textoAlcance("mejor", 5)).toBe("Se enviará al mejor aparato.");
    });

    it('"este" → "Se enviará a este aparato."', () => {
      expect(textoAlcance("este", 1)).toBe("Se enviará a este aparato.");
    });
  });

  describe("sinDestino", () => {
    it("true si destino está vacío", () => {
      expect(sinDestino({ destino: [], omitidos: [] })).toBe(true);
    });

    it("false si destino tiene elementos", () => {
      expect(sinDestino({ destino: ["a1"], omitidos: [] })).toBe(false);
    });
  });
});