import { describe, expect, it } from "vitest";
import { modelosDeServidorPropio, elegirModeloPropio, type ModeloServidorPropio } from "../servidor-propio";
import type { DestinoIA } from "@/lib/recursos-ia/enrutado";

const destinoLocal: DestinoIA = {
  via: "local",
  neuronaId: "neurona-1",
  baseUrl: "http://127.0.0.1:4480/v1",
  motivo: "Servidor propio en esta neurona",
};

const destinoMalla: DestinoIA = {
  via: "malla-local",
  neuronaId: "neurona-2",
  baseUrl: "http://192.168.1.50:4480/v1",
  motivo: "Servidor propio en la malla local",
};

const destinoRed: DestinoIA = {
  via: "red-starseed",
  neuronaId: "neurona-3",
  baseUrl: "https://ia.starseed.example/v1",
  motivo: "Servidor propio por red StarSeed",
};

const destinoSinUrl: DestinoIA = {
  via: "local",
  neuronaId: "neurona-4",
  baseUrl: null,
  motivo: "Sin dirección conocida",
};

const destinoUrlInvalida: DestinoIA = {
  via: "local",
  neuronaId: "neurona-5",
  baseUrl: "ftp://servidor.invalido/v1",
  motivo: "Esquema no soportado",
};

const idsBasicos = ["modelo-a", "modelo-b", "modelo-c"];

describe("modelosDeServidorPropio", () => {
  it("devuelve [] si baseUrl es null", () => {
    const resultado = modelosDeServidorPropio(destinoSinUrl, idsBasicos);
    expect(resultado).toEqual([]);
  });

  it("devuelve [] si baseUrl es cadena vacía", () => {
    const destino: DestinoIA = { ...destinoLocal, baseUrl: "" };
    const resultado = modelosDeServidorPropio(destino, idsBasicos);
    expect(resultado).toEqual([]);
  });

  it("devuelve [] si baseUrl no es http ni https", () => {
    const resultado = modelosDeServidorPropio(destinoUrlInvalida, idsBasicos);
    expect(resultado).toEqual([]);
  });

  it("devuelve descriptores con prefijo servidor-propio/ y local=true para via local", () => {
    const resultado = modelosDeServidorPropio(destinoLocal, idsBasicos);
    expect(resultado).toHaveLength(3);
    for (const m of resultado) {
      expect(m.id).toMatch(/^servidor-propio\//);
      expect(m.local).toBe(true);
      expect(m.baseUrl).toBe(destinoLocal.baseUrl);
      expect(m.neuronaId).toBe(destinoLocal.neuronaId);
      expect(m.via).toBe(destinoLocal.via);
      expect(m.motivo).toBe(destinoLocal.motivo);
    }
    expect(resultado[0].id).toBe("servidor-propio/modelo-a");
    expect(resultado[0].nombre).toBe("modelo-a");
  });

  it("devuelve descriptores con local=true para via malla-local", () => {
    const resultado = modelosDeServidorPropio(destinoMalla, idsBasicos);
    expect(resultado).toHaveLength(3);
    for (const m of resultado) {
      expect(m.local).toBe(true);
    }
  });

  it("devuelve descriptores con local=false para via red-starseed", () => {
    const resultado = modelosDeServidorPropio(destinoRed, idsBasicos);
    expect(resultado).toHaveLength(3);
    for (const m of resultado) {
      expect(m.local).toBe(false);
    }
  });

  it("descarta ids vacíos", () => {
    const ids = ["modelo-a", "", "modelo-b"];
    const resultado = modelosDeServidorPropio(destinoLocal, ids);
    expect(resultado).toHaveLength(2);
    expect(resultado.map((m) => m.nombre)).toEqual(["modelo-a", "modelo-b"]);
  });

  it("descarta ids repetidos (solo la primera aparición)", () => {
    const ids = ["modelo-a", "modelo-b", "modelo-a", "modelo-c"];
    const resultado = modelosDeServidorPropio(destinoLocal, ids);
    expect(resultado).toHaveLength(3);
    expect(resultado.map((m) => m.nombre)).toEqual(["modelo-a", "modelo-b", "modelo-c"]);
  });

  it("descarta ids de más de 120 caracteres", () => {
    const idLargo = "a".repeat(121);
    const ids = ["modelo-a", idLargo, "modelo-b"];
    const resultado = modelosDeServidorPropio(destinoLocal, ids);
    expect(resultado).toHaveLength(2);
    expect(resultado.map((m) => m.nombre)).toEqual(["modelo-a", "modelo-b"]);
  });

  it("recorta a máximo 50 modelos", () => {
    const muchosIds = Array.from({ length: 60 }, (_, i) => `modelo-${i}`);
    const resultado = modelosDeServidorPropio(destinoLocal, muchosIds);
    expect(resultado).toHaveLength(50);
  });

  it("combina todas las reglas: vacíos, repetidos, largos, límite 50", () => {
    const ids = [
      "",
      "modelo-1",
      "modelo-2",
      "modelo-1", // repetido
      "a".repeat(121), // muy largo
      ...Array.from({ length: 55 }, (_, i) => `modelo-${i + 3}`), // 55 más
    ];
    const resultado = modelosDeServidorPropio(destinoLocal, ids);
    // 1 (modelo-1) + 1 (modelo-2) + 48 (de los 55, para llegar a 50) = 50
    expect(resultado).toHaveLength(50);
    expect(resultado[0].nombre).toBe("modelo-1");
    expect(resultado[1].nombre).toBe("modelo-2");
  });
});

describe("elegirModeloPropio", () => {
  const modelos: readonly ModeloServidorPropio[] = [
    {
      id: "servidor-propio/modelo-a",
      nombre: "modelo-a",
      baseUrl: "http://127.0.0.1:4480/v1",
      neuronaId: "neurona-1",
      via: "local",
      motivo: "test",
      local: true,
    },
    {
      id: "servidor-propio/modelo-b",
      nombre: "modelo-b",
      baseUrl: "http://127.0.0.1:4480/v1",
      neuronaId: "neurona-1",
      via: "local",
      motivo: "test",
      local: true,
    },
  ];

  it("devuelve el modelo preferido si existe en la lista", () => {
    const elegido = elegirModeloPropio(modelos, "modelo-b");
    expect(elegido).not.toBeNull();
    expect(elegido?.nombre).toBe("modelo-b");
  });

  it("devuelve el primer modelo si no hay preferido", () => {
    const elegido = elegirModeloPropio(modelos);
    expect(elegido).not.toBeNull();
    expect(elegido?.nombre).toBe("modelo-a");
  });

  it("devuelve null si la lista está vacía", () => {
    const elegido = elegirModeloPropio([], "modelo-a");
    expect(elegido).toBeNull();
  });

  it("devuelve el primer modelo si el preferido no existe en la lista", () => {
    const elegido = elegirModeloPropio(modelos, "modelo-inexistente");
    expect(elegido).not.toBeNull();
    expect(elegido?.nombre).toBe("modelo-a");
  });
});