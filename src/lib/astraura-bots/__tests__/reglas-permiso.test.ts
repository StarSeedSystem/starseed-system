import { describe, expect, it } from "vitest";
import {
  agregarRegla,
  quitarRegla,
  resolverRegla,
  type Regla,
} from "../reglas-permiso";

const AHORA = 1_800_000_000_000;

const regla = (o: Partial<Regla> = {}): Regla => ({
  cuenta: "cuenta-A",
  bot: "bot-1",
  tipo: "permitir",
  nivel: "herramienta",
  objetivo: "navegar",
  ...o,
});

describe("resolverRegla", () => {
  it("sin reglas devuelve 'preguntar'", () => {
    expect(resolverRegla([], { cuenta: "cuenta-A", bot: "bot-1", herramienta: "navegar" })).toBe("preguntar");
  });

  it("regla de herramienta gana a conector y categoría", () => {
    const reglas = [
      regla({ tipo: "denegar", nivel: "categoria", objetivo: "navegacion" }),
      regla({ tipo: "permitir", nivel: "conector", objetivo: "web" }),
      regla({ tipo: "permitir", nivel: "herramienta", objetivo: "navegar" }),
    ];
    expect(resolverRegla(reglas, { cuenta: "cuenta-A", bot: "bot-1", herramienta: "navegar", conector: "web", categoria: "navegacion" })).toBe("permitir");
  });

  it("regla de conector gana a categoría", () => {
    const reglas = [
      regla({ tipo: "denegar", nivel: "categoria", objetivo: "navegacion" }),
      regla({ tipo: "permitir", nivel: "conector", objetivo: "web" }),
    ];
    expect(resolverRegla(reglas, { cuenta: "cuenta-A", bot: "bot-1", herramienta: "navegar", conector: "web", categoria: "navegacion" })).toBe("permitir");
  });

  it("en el mismo nivel, 'denegar' gana a 'permitir'", () => {
    const reglas = [
      regla({ tipo: "permitir", nivel: "herramienta", objetivo: "navegar" }),
      regla({ tipo: "denegar", nivel: "herramienta", objetivo: "navegar" }),
    ];
    expect(resolverRegla(reglas, { cuenta: "cuenta-A", bot: "bot-1", herramienta: "navegar" })).toBe("denegar");
  });

  it("reglas de otra cuenta no se aplican", () => {
    const reglas = [
      regla({ cuenta: "cuenta-B", tipo: "permitir", nivel: "herramienta", objetivo: "navegar" }),
    ];
    expect(resolverRegla(reglas, { cuenta: "cuenta-A", bot: "bot-1", herramienta: "navegar" })).toBe("preguntar");
  });

  it("reglas de otro bot no se aplican", () => {
    const reglas = [
      regla({ bot: "bot-2", tipo: "permitir", nivel: "herramienta", objetivo: "navegar" }),
    ];
    expect(resolverRegla(reglas, { cuenta: "cuenta-A", bot: "bot-1", herramienta: "navegar" })).toBe("preguntar");
  });

  it("acción crítica siempre devuelve 'preguntar' aunque haya regla de permitir", () => {
    const reglas = [
      regla({ tipo: "permitir", nivel: "herramienta", objetivo: "navegar" }),
    ];
    expect(resolverRegla(reglas, { cuenta: "cuenta-A", bot: "bot-1", herramienta: "navegar", critica: true })).toBe("preguntar");
  });

  it("acción crítica con regla de denegar devuelve 'preguntar'", () => {
    const reglas = [
      regla({ tipo: "denegar", nivel: "herramienta", objetivo: "navegar" }),
    ];
    expect(resolverRegla(reglas, { cuenta: "cuenta-A", bot: "bot-1", herramienta: "navegar", critica: true })).toBe("preguntar");
  });

  it("coincide por herramienta exacta", () => {
    const reglas = [
      regla({ tipo: "permitir", nivel: "herramienta", objetivo: "navegar" }),
    ];
    expect(resolverRegla(reglas, { cuenta: "cuenta-A", bot: "bot-1", herramienta: "navegar" })).toBe("permitir");
    expect(resolverRegla(reglas, { cuenta: "cuenta-A", bot: "bot-1", herramienta: "otra" })).toBe("preguntar");
  });

  it("coincide por conector cuando no hay regla de herramienta", () => {
    const reglas = [
      regla({ tipo: "permitir", nivel: "conector", objetivo: "web" }),
    ];
    expect(resolverRegla(reglas, { cuenta: "cuenta-A", bot: "bot-1", herramienta: "navegar", conector: "web" })).toBe("permitir");
    expect(resolverRegla(reglas, { cuenta: "cuenta-A", bot: "bot-1", herramienta: "navegar", conector: "otro" })).toBe("preguntar");
  });

  it("coincide por categoría cuando no hay regla de herramienta ni conector", () => {
    const reglas = [
      regla({ tipo: "permitir", nivel: "categoria", objetivo: "navegacion" }),
    ];
    expect(resolverRegla(reglas, { cuenta: "cuenta-A", bot: "bot-1", herramienta: "navegar", categoria: "navegacion" })).toBe("permitir");
    expect(resolverRegla(reglas, { cuenta: "cuenta-A", bot: "bot-1", herramienta: "navegar", categoria: "otra" })).toBe("preguntar");
  });
});

describe("agregarRegla", () => {
  it("agrega una regla nueva", () => {
    const reglas = agregarRegla([], regla());
    expect(reglas).toHaveLength(1);
    expect(reglas[0]).toEqual(regla());
  });

  it("no duplica regla existente (misma cuenta, bot, nivel, objetivo)", () => {
    const r = regla();
    const reglas = agregarRegla([r], r);
    expect(reglas).toHaveLength(1);
  });

  it("permite reglas con diferente objetivo", () => {
    const reglas = agregarRegla([regla({ objetivo: "navegar" })], regla({ objetivo: "escribir" }));
    expect(reglas).toHaveLength(2);
  });

  it("permite reglas con diferente nivel", () => {
    const reglas = agregarRegla([regla({ nivel: "herramienta" })], regla({ nivel: "conector" }));
    expect(reglas).toHaveLength(2);
  });

  it("respeta tope de 200 reglas por cuenta", () => {
    let reglas: Regla[] = [];
    for (let i = 0; i < 201; i++) {
      reglas = agregarRegla(reglas, regla({ objetivo: `herramienta-${i}` }));
    }
    expect(reglas).toHaveLength(200);
  });

  it("el tope es por cuenta, no global", () => {
    let reglas: Regla[] = [];
    for (let i = 0; i < 150; i++) {
      reglas = agregarRegla(reglas, regla({ cuenta: "cuenta-A", objetivo: `h-${i}` }));
    }
    for (let i = 0; i < 150; i++) {
      reglas = agregarRegla(reglas, regla({ cuenta: "cuenta-B", objetivo: `h-${i}` }));
    }
    expect(reglas.filter((r) => r.cuenta === "cuenta-A")).toHaveLength(150);
    expect(reglas.filter((r) => r.cuenta === "cuenta-B")).toHaveLength(150);
  });

  it("devuelve nuevo arreglo, no muta el original", () => {
    const original = [regla()];
    const nuevo = agregarRegla(original, regla({ objetivo: "otra" }));
    expect(original).toHaveLength(1);
    expect(nuevo).toHaveLength(2);
  });
});

describe("quitarRegla", () => {
  it("quita una regla existente", () => {
    const r = regla();
    const reglas = quitarRegla([r], r);
    expect(reglas).toHaveLength(0);
  });

  it("no falla si la regla no existe", () => {
    const reglas = quitarRegla([regla()], regla({ objetivo: "otra" }));
    expect(reglas).toHaveLength(1);
  });

  it("devuelve nuevo arreglo, no muta el original", () => {
    const original = [regla(), regla({ objetivo: "otra" })];
    const nuevo = quitarRegla(original, regla());
    expect(original).toHaveLength(2);
    expect(nuevo).toHaveLength(1);
  });
});