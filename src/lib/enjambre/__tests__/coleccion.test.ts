import { describe, it, expect } from "vitest";
import {
  MIME_COLECCION,
  ItemColeccion,
  Coleccion,
  canalValido,
  validarColeccion,
  serializarColeccion,
  leerColeccion,
  totalBytes,
  diferencia,
} from "../index";

const coleccionBase: Coleccion = {
  v: 1,
  titulo: "Colección de prueba",
  creada: Date.now(),
  items: [
    {
      nombre: "imán 1",
      iman: "starseed:?xt=urn:ss256:abc123def456",
      bytes: 1024,
    },
    {
      nombre: "imán 2",
      iman: "starseed:?xt=urn:ss256:abc123def456",
      bytes: 2048,
    },
  ],
};

describe("coleccion", () => {
  describe("MIME_COLECCION", () => {
    it("debe exportar el MIME correcto", () => {
      expect(MIME_COLECCION).toBe("application/vnd.starseed.coleccion+json");
    });
  });

  describe("canalValido", () => {
    it("debe validar un canal app/starseed-os/estable", () => {
      expect(canalValido("app/starseed-os/estable")).toBe(true);
    });

    it("debe validar canal con nombre y canal en minúsculas y dígitos", () => {
      expect(canalValido("app/starseed-os/beta")).toBe(true);
      expect(canalValido("app/starseed-os/estable/v2")).toBe(false);
    });

    it("debe rechazar App con mayúscula", () => {
      expect(canalValido("App/starseed-os/estable")).toBe(false);
    });

    it("debe rechazar canal con partes vacías", () => {
      expect(canalValido("app//estable")).toBe(false);
      expect(canalValido("app/starseed-os/")).toBe(false);
    });

    it("debe rechazar canal con parte muy larga (>32)", () => {
      expect(canalValido("app/starte-long-canal-name-that-exceeds-thirty-two-characters/estable")).toBe(false);
    });
  });

  describe("validarColeccion", () => {
    it("debe validar una colección correcta", () => {
      const resultado = validarColeccion(coleccionBase);
      expect(resultado.ok).toBe(true);
      expect((resultado as { ok: true; coleccion: Coleccion; }).coleccion.titulo).toBe("Colección de prueba");
    });

    it("debe rechazar título vacío", () => {
      const x: unknown = {
        ...coleccionBase,
        titulo: "",
      };
      const resultado = validarColeccion(x);
      expect(resultado.ok).toBe(false);
      expect(typeof (resultado as { ok: false; error: string; }).error).toBe("string");
    });

    it("debe rechazar título demasiado largo (>120)", () => {
      const x: unknown = {
        ...coleccionBase,
        titulo: "A".repeat(121),
      };
      const resultado = validarColeccion(x);
      expect(resultado.ok).toBe(false);
    });

    it("debe rechazar colección sin items", () => {
      const x: unknown = {
        ...coleccionBase,
        items: [],
      };
      const resultado = validarColeccion(x);
      expect(resultado.ok).toBe(false);
    });

    it("debe rechazar colección con más de 500 items", () => {
      const muchos = [...Array(501)].map((_, i) => ({ nombre: `imán ${i}`, iman: "starseed:?xt=urn:ss256:abc", bytes: 100 }));
      const x: unknown = { ...coleccionBase, items: muchos };
      const resultado = validarColeccion(x);
      expect(resultado.ok).toBe(false);
    });

    it("debe rechazar nombre vacío", () => {
      const x: unknown = {
        ...coleccionBase,
        items: [{ nombre: "", iman: "starseed:?xt=urn:ss256:abc", bytes: 100 }],
      };
      const resultado = validarColeccion(x);
      expect(resultado.ok).toBe(false);
    });

    it("debe rechazar nombre con '..'", () => {
      const x: unknown = {
        ...coleccionBase,
        items: [{ nombre: "a..b", iman: "starseed:?xt=urn:ss256:abc", bytes: 100 }],
      };
      const resultado = validarColeccion(x);
      expect(resultado.ok).toBe(false);
    });

    it("debe rechazar nombre con '/'", () => {
      const x: unknown = {
        ...coleccionBase,
        items: [{ nombre: "a/b", iman: "starseed:?xt=urn:ss256:abc", bytes: 100 }],
      };
      const resultado = validarColeccion(x);
      expect(resultado.ok).toBe(false);
    });

    it("debe rechazar nombre con caracteres de control", () => {
      const x: unknown = {
        ...coleccionBase,
        items: [{ nombre: "a\nb", iman: "starseed:?xt=urn:ss256:abc", bytes: 100 }],
      };
      const resultado = validarColeccion(x);
      expect(resultado.ok).toBe(false);
    });

    it("debe rechazar bytes negativo", () => {
      const x: unknown = {
        ...coleccionBase,
        items: [{ nombre: "imán", iman: "starseed:?xt=urn:ss256:abc", bytes: -1 }],
      };
      const resultado = validarColeccion(x);
      expect(resultado.ok).toBe(false);
    });

    it("debe rechazar bytes > 64 GiB", () => {
      const x: unknown = {
        ...coleccionBase,
        items: [{ nombre: "imán", iman: "starseed:?xt=urn:ss256:abc", bytes: 999999999999 }],
      };
      const resultado = validarColeccion(x);
      expect(resultado.ok).toBe(false);
    });

    it("debe rechazar imán sin prefijo starseed:", () => {
      const x: unknown = {
        ...coleccionBase,
        items: [{ nombre: "imán", iman: "ut:?xt=urn:ss256:abc", bytes: 100 }],
      };
      const resultado = validarColeccion(x);
      expect(resultado.ok).toBe(false);
    });

    it("debe rechazar imán vacío", () => {
      const x: unknown = {
        ...coleccionBase,
        items: [{ nombre: "imán", iman: "", bytes: 100 }],
      };
      const resultado = validarColeccion(x);
      expect(resultado.ok).toBe(false);
    });

    it("debe rechazar nombres repetidos", () => {
      const x: unknown = {
        ...coleccionBase,
        items: [
          { nombre: "repetido", iman: "starseed:?xt=urn:ss256:abc", bytes: 100 },
          { nombre: "repetido", iman: "starseed:?xt=urn:ss256:def", bytes: 200 },
        ],
      };
      const resultado = validarColeccion(x);
      expect(resultado.ok).toBe(false);
    });

    it("debe rechazar colección nula", () => {
      const resultado = validarColeccion(null);
      expect(resultado.ok).toBe(false);
    });

    it("debe rechazar colección sin título", () => {
      const x: unknown = {
        ...coleccionBase,
        titulo: undefined as unknown as string,
      };
      const resultado = validarColeccion(x);
      expect(resultado.ok).toBe(false);
    });

    it("debe aceptar colección sin canal", () => {
      const x: unknown = {
        ...coleccionBase,
        canal: undefined,
      };
      const resultado = validarColeccion(x);
      expect(resultado.ok).toBe(true);
    });

    it("debe aceptar colección con canal válido", () => {
      const x: unknown = {
        ...coleccionBase,
        canal: "app/starseed-os/estable",
      };
      const resultado = validarColeccion(x);
      expect(resultado.ok).toBe(true);
    });

    it("debe rechazar canal inválido tipo App/x", () => {
      const x: unknown = {
        ...coleccionBase,
        canal: "App/x",
      };
      const resultado = validarColeccion(x);
      expect(resultado.ok).toBe(false);
    });
  });

  describe("serializarColeccion", () => {
    it("debe serializar una colección a Uint8Array", () => {
      const resultado = serializarColeccion(coleccionBase);
      expect(resultado).toBeInstanceOf(Uint8Array);
    });

    it("debe ser determinista: dos serializaciones idénticas byte a byte", () => {
      const s1 = serializarColeccion(coleccionBase);
      const s2 = serializarColeccion(coleccionBase);
      expect(s1).toEqual(s2);
    });

    it("debe producir JSON con claves en orden fijo", () => {
      const s = serializarColeccion(coleccionBase);
      const texto = new TextDecoder("utf-8").decode(s);
      const obj = JSON.parse(texto);
      // Las claves deben aparecer en orden: v, titulo, items, creada (creada es obligatorio en Coleccion)
      expect(Object.keys(obj)).toEqual(["v", "titulo", "items", "creada"]);
    });
  });

  describe("leerColeccion", () => {
    it("debe leer una colección serializada con éxito", () => {
      const serializado = serializarColeccion(coleccionBase);
      const resultado = leerColeccion(serializado);
      expect(resultado.ok).toBe(true);
      expect((resultado as { ok: true; coleccion: Coleccion; }).coleccion.titulo).toBe("Colección de prueba");
    });

    it("debe rechazar colección > 1 MiB", () => {
      const grande = new Uint8Array(1_048_577); // 1 MiB + 1 byte
      const resultado = leerColeccion(grande);
      expect(resultado.ok).toBe(false);
      expect(typeof (resultado as { ok: false; error: string; }).error).toBe("string");
    });

    it("debe rechargar JSON inválido", () => {
      const resultado = leerColeccion(new TextEncoder().encode("no es json"));
      // Esto fallaría en la decodificación
      expect(resultado.ok).toBe(false);
    });
  });

  describe("totalBytes", () => {
    it("debe sumar los bytes de todos los items", () => {
      expect(totalBytes(coleccionBase)).toBe(3072);
    });

    it("debe devolver 0 para colección sin items (aunque no pasa validación)", () => {
      const sinItems: Coleccion = { v: 1, titulo: "sin items", creada: Date.now(), items: [] };
      expect(totalBytes(sinItems)).toBe(0);
    });
  });

  describe("diferencia", () => {
    it("debe detectar nuevos items, items cambiados y quitados", () => {
      const vieja: Coleccion = {
        v: 1,
        titulo: "Antigua",
        creada: 1000,
        items: [
          { nombre: "a", iman: "starseed:?xt=urn:ss256:aaa", bytes: 100 },
          { nombre: "b", iman: "starseed:?xt=urn:ss256:bbb", bytes: 200 },
        ],
      };

      const nueva: Coleccion = {
        v: 1,
        titulo: "Nueva",
        creada: 2000,
        items: [
          { nombre: "a", iman: "starseed:?xt=urn:ss256:aaa", bytes: 100 },
          { nombre: "c", iman: "starseed:?xt=urn:ss256:ccc", bytes: 300 },
        ],
      };

      const { nuevos, cambiados, quitados } = diferencia(vieja, nueva);

      expect(nuevos).toHaveLength(1);
      expect(nuevos[0].nombre).toBe("c");
      expect(cambiados).toHaveLength(0);
      expect(quitados).toHaveLength(1);
      expect(quitados[0]).toBe("b");
    });

    it("debe detectar solo nuevos cuando todos son nuevos", () => {
      const vieja: Coleccion = {
        v: 1,
        titulo: "Antigua",
        creada: 1000,
        items: [],
      };

      const nueva: Coleccion = {
        v: 1,
        titulo: "Nueva",
        creada: 2000,
        items: [
          { nombre: "nuevo", iman: "starseed:?xt=urn:ss256:abc", bytes: 500 },
        ],
      };

      const { nuevos, cambiados, quitados } = diferencia(vieja, nueva);
      expect(nuevos).toHaveLength(1);
      expect(cambiados).toHaveLength(0);
      expect(quitados).toHaveLength(0);
    });

    it("debe detectar solo quitados cuando todos quitados", () => {
      const vieja: Coleccion = {
        v: 1,
        titulo: "Antigua",
        creada: 1000,
        items: [
          { nombre: "a", iman: "starseed:?xt=urn:ss256:aaa", bytes: 100 },
          { nombre: "b", iman: "starseed:?xt=urn:ss256:bbb", bytes: 200 },
        ],
      };

      const nueva: Coleccion = {
        v: 1,
        titulo: "Nueva",
        creada: 2000,
        items: [],
      };

      const { quitados } = diferencia(vieja, nueva);
      expect(quitados).toHaveLength(2);
    });
  });

  describe("criterios de ida y vuelta", () => {
  it("serializar→leer debe devolver la misma colección", () => {
    const serializado = serializarColeccion(coleccionBase);
    const resultado = leerColeccion(serializado);
    expect(resultado.ok).toBe(true);
    expect((resultado as { ok: true; coleccion: Coleccion; }).coleccion.titulo).toBe(coleccionBase.titulo);
    expect((resultado as { ok: true; coleccion: Coleccion; }).coleccion.items.length).toBe(coleccionBase.items.length);
  });

    it("debe rechazar nombre con '..' en validación", () => {
      const x: unknown = {
        titulo: "Test",
        items: [{ nombre: "a..b", iman: "starseed:?xt=urn:ss256:abc", bytes: 100 }],
        creada: Date.now(),
      };
      const resultado = validarColeccion(x);
      expect(resultado.ok).toBe(false);
    });

    it("debe aceptar canal 'app/starseed-os/estable'", () => {
      expect(canalValido("app/starseed-os/estable")).toBe(true);
    });

    it("debe rechazar canal 'App/x'", () => {
      expect(canalValido("App/x")).toBe(false);
    });
  });
});
