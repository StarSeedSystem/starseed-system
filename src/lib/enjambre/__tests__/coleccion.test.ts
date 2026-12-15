import { describe, expect, it } from "vitest";
import {
  MIME_COLECCION,
  MAX_TAMANO_COLECCION,
  MAX_GIB,
  type ItemColeccion,
  type Coleccion,
  canalValido,
  validarColeccion,
  serializarColeccion,
  leerColeccion,
  totalBytes,
  diferencia,
} from "../coleccion";

const IMPL = "starseed:?xt=urn:ss256:" + "ab".repeat(32) + "&dn=test.bin&xl=1000&am=publico";

function coleccionBase(overrides: Partial<Coleccion> = {}): Coleccion {
  return {
    v: 1,
    titulo: "Test Collection",
    canal: "app/starseed-os/estable",
    creada: Date.now(),
    items: [{ nombre: "file.bin", iman: IMPL, bytes: 1000, mime: "application/octet-stream" }],
    ...overrides,
  };
}

function itemBase(overrides: Partial<ItemColeccion> = {}): ItemColeccion {
  return { nombre: "file.bin", iman: IMPL, bytes: 1000, mime: "application/octet-stream", ...overrides };
}

describe("MIME_COLECCION", () => {
  it("es la constante esperada", () => {
    expect(MIME_COLECCION).toBe("application/vnd.starseed.coleccion+json");
  });
});

describe("canalValido", () => {
  it("acepta canal válido app/starseed-os/estable", () => {
    expect(canalValido("app/starseed-os/estable")).toBe(true);
  });

  it("acepta canal con números y guiones", () => {
    expect(canalValido("app/sistema123/canal-456")).toBe(true);
  });

  it("rechaza mayúsculas", () => {
    expect(canalValido("App/starseed-os/estable")).toBe(false);
    expect(canalValido("app/STARSEED-OS/estable")).toBe(false);
    expect(canalValido("app/starseed-os/ESTABLE")).toBe(false);
  });

  it("rechaza partes vacías", () => {
    expect(canalValido("app//canal")).toBe(false);
    expect(canalValido("app/sistema/")).toBe(false);
    expect(canalValido("app/sistema")).toBe(false);
    expect(canalValido("app/")).toBe(false);
  });

  it("rechaza partes muy largas (>32)", () => {
    const largo = "a".repeat(33);
    expect(canalValido(`app/${largo}/canal`)).toBe(false);
    expect(canalValido(`app/sistema/${largo}`)).toBe(false);
  });

  it("rechaza caracteres no permitidos", () => {
    expect(canalValido("app/sistema_/canal")).toBe(false);
    expect(canalValido("app/sistema/canal.")).toBe(false);
    expect(canalValido("app/sistema/canal:extra")).toBe(false);
  });

  it("rechaza prefijos distintos", () => {
    expect(canalValido("http://app/sistema/canal")).toBe(false);
    expect(canalValido("sistema/canal")).toBe(false);
  });

  it("rechaza no-strings y strings vacíos", () => {
    expect(canalValido("")).toBe(false);
    expect(canalValido(null as unknown as string)).toBe(false);
    expect(canalValido(5 as unknown as string)).toBe(false);
  });
});

describe("validarColeccion", () => {
  it("valida una colección mínima correcta", () => {
    const c = coleccionBase({ canal: undefined });
    const r = validarColeccion(c);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.coleccion.titulo).toBe("Test Collection");
  });

  it("acepta colección con canal válido", () => {
    const r = validarColeccion(coleccionBase());
    expect(r.ok).toBe(true);
  });

  it("rechaza versión distinta de 1", () => {
    expect(validarColeccion({ ...coleccionBase(), v: 2 }).ok).toBe(false);
    expect(validarColeccion({ ...coleccionBase(), v: 0 }).ok).toBe(false);
  });

  it("rechaza título vacío", () => {
    expect(validarColeccion({ ...coleccionBase(), titulo: "" }).ok).toBe(false);
  });

  it("rechaza título > 120", () => {
    expect(validarColeccion({ ...coleccionBase(), titulo: "a".repeat(121) }).ok).toBe(false);
  });

  it("rechaza título con controles", () => {
    expect(validarColeccion({ ...coleccionBase(), titulo: "test\x00" }).ok).toBe(false);
    expect(validarColeccion({ ...coleccionBase(), titulo: "test\u202E" }).ok).toBe(false);
  });

  it("rechaza fecha inválida", () => {
    expect(validarColeccion({ ...coleccionBase(), creada: -1 }).ok).toBe(false);
    expect(validarColeccion({ ...coleccionBase(), creada: "x" }).ok).toBe(false);
  });

  it("rechaza canal inválido", () => {
    expect(validarColeccion({ ...coleccionBase(), canal: "App/x" }).ok).toBe(false);
    expect(validarColeccion({ ...coleccionBase(), canal: "app//x" }).ok).toBe(false);
  });

  it("acepta canal undefined", () => {
    expect(validarColeccion({ ...coleccionBase(), canal: undefined }).ok).toBe(true);
  });

  it("rechiza items vacío", () => {
    expect(validarColeccion({ ...coleccionBase(), items: [] }).ok).toBe(false);
  });

  it("rechaza items > 500", () => {
    const items = Array.from({ length: 501 }, (_, i) => itemBase({ nombre: `f${i}` }));
    expect(validarColeccion({ ...coleccionBase(), items }).ok).toBe(false);
  });

  it("acepta 500 items", () => {
    const items = Array.from({ length: 500 }, (_, i) => itemBase({ nombre: `f${i}` }));
    expect(validarColeccion({ ...coleccionBase(), items }).ok).toBe(true);
  });

  it("rechaza item sin nombre", () => {
    expect(validarColeccion({ ...coleccionBase(), items: [{ ...itemBase(), nombre: "" }] }).ok).toBe(false);
  });

  it("rechaza nombre > 200", () => {
    expect(validarColeccion({ ...coleccionBase(), items: [{ ...itemBase(), nombre: "a".repeat(201) }] }).ok).toBe(false);
  });

  it("rechaza nombre con /", () => {
    expect(validarColeccion({ ...coleccionBase(), items: [{ ...itemBase(), nombre: "a/b" }] }).ok).toBe(false);
  });

  it("rechaza nombre con ..", () => {
    expect(validarColeccion({ ...coleccionBase(), items: [{ ...itemBase(), nombre: "a..b" }] }).ok).toBe(false);
    expect(validarColeccion({ ...coleccionBase(), items: [{ ...itemBase(), nombre: ".." }] }).ok).toBe(false);
  });

  it("rechaza nombre con controles", () => {
    expect(validarColeccion({ ...coleccionBase(), items: [{ ...itemBase(), nombre: "a\x00b" }] }).ok).toBe(false);
  });

  it("rechaza nombres duplicados", () => {
    const items = [itemBase({ nombre: "dup" }), itemBase({ nombre: "dup" })];
    expect(validarColeccion({ ...coleccionBase(), items }).ok).toBe(false);
  });

  it("rechaza imán sin prefijo starseed:?", () => {
    expect(validarColeccion({ ...coleccionBase(), items: [{ ...itemBase(), iman: "magnet:?xt=..." }] }).ok).toBe(false);
    expect(validarColeccion({ ...coleccionBase(), items: [{ ...itemBase(), iman: "starseed:" }] }).ok).toBe(false);
  });

  it("rechaza imán mal formado", () => {
    expect(validarColeccion({ ...coleccionBase(), items: [{ ...itemBase(), iman: "starseed:?xt=urn:ss256:zz" }] }).ok).toBe(false);
  });

  it("rechaza bytes negativo", () => {
    expect(validarColeccion({ ...coleccionBase(), items: [{ ...itemBase(), bytes: -1 }] }).ok).toBe(false);
  });

  it("rechaza bytes no entero", () => {
    expect(validarColeccion({ ...coleccionBase(), items: [{ ...itemBase(), bytes: 1.5 }] }).ok).toBe(false);
  });

  it("rechaza bytes > 64 GiB", () => {
    expect(validarColeccion({ ...coleccionBase(), items: [{ ...itemBase(), bytes: Number(MAX_GIB) + 1 }] }).ok).toBe(false);
  });

  it("acepta bytes = 64 GiB", () => {
    expect(validarColeccion({ ...coleccionBase(), items: [{ ...itemBase(), bytes: Number(MAX_GIB) }] }).ok).toBe(true);
  });

  it("acepta mime válido", () => {
    expect(validarColeccion({ ...coleccionBase(), items: [{ ...itemBase(), mime: "application/pdf" }] }).ok).toBe(true);
  });

  it("rechaza mime con controles", () => {
    expect(validarColeccion({ ...coleccionBase(), items: [{ ...itemBase(), mime: "app\x00/pdf" }] }).ok).toBe(false);
  });

  it("acepta mime undefined", () => {
    expect(validarColeccion({ ...coleccionBase(), items: [{ ...itemBase(), mime: undefined }] }).ok).toBe(true);
  });
});

describe("serializarColeccion + leerColeccion (ida y vuelta)", () => {
  it("serializa y lee de vuelta igual", () => {
    const original = coleccionBase();
    const bytes = serializarColeccion(original);
    const leido = leerColeccion(bytes);
    expect(leido.ok).toBe(true);
    if (leido.ok) {
      expect(leido.coleccion.titulo).toBe(original.titulo);
      expect(leido.coleccion.canal).toBe(original.canal);
      expect(leido.coleccion.creada).toBe(original.creada);
      expect(leido.coleccion.items.length).toBe(original.items.length);
      expect(leido.coleccion.items[0].nombre).toBe(original.items[0].nombre);
      expect(leido.coleccion.items[0].iman).toBe(original.items[0].iman);
      expect(leido.coleccion.items[0].bytes).toBe(original.items[0].bytes);
      expect(leido.coleccion.items[0].mime).toBe(original.items[0].mime);
    }
  });

  it("dos serializaciones del mismo objeto son idénticas byte a byte", () => {
    const c = coleccionBase();
    const a = serializarColeccion(c);
    const b = serializarColeccion(c);
    expect(a.length).toBe(b.length);
    for (let i = 0; i < a.length; i++) expect(a[i]).toBe(b[i]);
  });

  it("orden de claves es determinista (título, canal, creada, items)", () => {
    const c = coleccionBase();
    const bytes = serializarColeccion(c);
    const txt = new TextDecoder().decode(bytes);
    const idxTitulo = txt.indexOf('"titulo"');
    const idxCanal = txt.indexOf('"canal"');
    const idxCreada = txt.indexOf('"creada"');
    const idxItems = txt.indexOf('"items"');
    expect(idxTitulo).toBeLessThan(idxCanal);
    expect(idxCanal).toBeLessThan(idxCreada);
    expect(idxCreada).toBeLessThan(idxItems);
  });

  it("sin canal no incluye la clave", () => {
    const c = coleccionBase({ canal: undefined });
    const txt = new TextDecoder().decode(serializarColeccion(c));
    expect(txt).not.toContain('"canal"');
  });

  it("rechaza > 1 MiB", () => {
    const items = Array.from({ length: 10000 }, (_, i) => itemBase({ nombre: `f${i}.bin`, bytes: 100 }));
    const grande = coleccionBase({ items });
    const bytes = serializarColeccion(grande);
    expect(bytes.length).toBeGreaterThan(MAX_TAMANO_COLECCION);
    const r = leerColeccion(bytes);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("1 MiB");
  });

  it("rechaza JSON inválido", () => {
    const r = leerColeccion(new TextEncoder().encode("{no json}"));
    expect(r.ok).toBe(false);
  });

  it("rechaza UTF-8 inválido", () => {
    const bytes = new Uint8Array([0xff, 0xfe, 0xfd]);
    const r = leerColeccion(bytes);
    expect(r.ok).toBe(false);
  });
});

describe("totalBytes", () => {
  it("suma los bytes de todos los items", () => {
    const c = coleccionBase({ items: [itemBase({ bytes: 100 }), itemBase({ nombre: "b", bytes: 200 }), itemBase({ nombre: "c", bytes: 300 })] });
    expect(totalBytes(c)).toBe(600);
  });

  it("devuelve 0 para items vacíos (aunque validarColeccion lo rechace)", () => {
    expect(totalBytes({ ...coleccionBase(), items: [] })).toBe(0);
  });
});

describe("diferencia", () => {
  it("detecta nuevos items", () => {
    const vieja = coleccionBase({ items: [itemBase({ nombre: "a" })] });
    const nueva = coleccionBase({ items: [itemBase({ nombre: "a" }), itemBase({ nombre: "b" })] });
    const d = diferencia(vieja, nueva);
    expect(d.nuevos.map((x) => x.nombre)).toEqual(["b"]);
    expect(d.cambiados).toHaveLength(0);
    expect(d.quitados).toHaveLength(0);
  });

  it("detecta items quitados", () => {
    const vieja = coleccionBase({ items: [itemBase({ nombre: "a" }), itemBase({ nombre: "b" })] });
    const nueva = coleccionBase({ items: [itemBase({ nombre: "a" })] });
    const d = diferencia(vieja, nueva);
    expect(d.nuevos).toHaveLength(0);
    expect(d.cambiados).toHaveLength(0);
    expect(d.quitados).toEqual(["b"]);
  });

  it("detecta items cambiados (imán distinto)", () => {
    const iman2 = "starseed:?xt=urn:ss256:" + "cd".repeat(32) + "&dn=test.bin&xl=1000&am=publico";
    const vieja = coleccionBase({ items: [itemBase({ nombre: "a", iman: IMPL })] });
    const nueva = coleccionBase({ items: [itemBase({ nombre: "a", iman: iman2 })] });
    const d = diferencia(vieja, nueva);
    expect(d.nuevos).toHaveLength(0);
    expect(d.cambiados.map((x) => x.nombre)).toEqual(["a"]);
    expect(d.quitados).toHaveLength(0);
  });

  it("no marca como cambiado si solo bytes o mime cambian", () => {
    const vieja = coleccionBase({ items: [itemBase({ nombre: "a", bytes: 100, mime: "a/b" })] });
    const nueva = coleccionBase({ items: [itemBase({ nombre: "a", bytes: 200, mime: "c/d" })] });
    const d = diferencia(vieja, nueva);
    expect(d.cambiados).toHaveLength(0);
  });

  it("combina nuevos, cambiados y quitados", () => {
    const iman2 = "starseed:?xt=urn:ss256:" + "cd".repeat(32) + "&dn=test.bin&xl=1000&am=publico";
    const vieja = coleccionBase({ items: [itemBase({ nombre: "a" }), itemBase({ nombre: "b" }), itemBase({ nombre: "c" })] });
    const nueva = coleccionBase({
      items: [
        itemBase({ nombre: "a", iman: iman2 }), // cambiado
        itemBase({ nombre: "d" }), // nuevo
        // b quitado
        itemBase({ nombre: "c" }), // igual
      ],
    });
    const d = diferencia(vieja, nueva);
    expect(d.nuevos.map((x) => x.nombre)).toEqual(["d"]);
    expect(d.cambiados.map((x) => x.nombre)).toEqual(["a"]);
    expect(d.quitados).toEqual(["b"]);
  });
});