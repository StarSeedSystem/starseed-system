import { describe, expect, it } from "vitest";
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
} from "../coleccion";

describe("mime colección", () => {
  it("el MIME es correcto", () => {
    expect(MIME_COLECCION).toBe("application/vnd.starseed.coleccion+json");
  });
});

describe("canal válido", () => {
  it("rechaza canales vacíos o mal formados", () => {
    expect(canalValido("")).toBe(false);
    expect(canalValido("app")).toBe(false);
    expect(canalValido("app/")).toBe(false);
    expect(canalValido("/sistema/can")).toBe(false);
    expect(canalValido("app/sistema/")).toBe(false);
  });

  it("rechaza mayúsculas y caracteres no válidos", () => {
    expect(canalValido("App/starseed-os/estable")).toBe(false);
    expect(canalValido("app/Starseed-OS/estable")).toBe(false);
    expect(canalValido("app/starseed-os/Estable")).toBe(false);
    expect(canalValido("app/starseed-os/estable-miércoles")).toBe(false);
  });

  it("acepta canales válidos", () => {
    expect(canalValido("app/starseed-os/estable")).toBe(true);
    expect(canalValido("app/mi-sistema/alpha")).toBe(true);
    expect(canalValido("app/sistema1/can2")).toBe(true);
    expect(canalValido("app/a-b/1")).toBe(true);
  });

  it("rechaza partes demasiado largas (más de 32 chars)", () => {
    const largo = "a".repeat(33);
    expect(canalValido("app/" + largo + "/estable")).toBe(false);
    expect(canalValido("app/starseed-os/" + largo)).toBe(false);
  });

  it("requiere exactamente 3 partes", () => {
    expect(canalValido("app/starseed-os")).toBe(false);
    expect(canalValido("app/starseed-os/estable/extra")).toBe(false);
  });
});

function crearItemManif(raizHex: string, nombre = "item-1", bytes = 100, mime?: string): ItemColeccion {
  const iman = `starseed:?xt=urn:ss256:${raizHex}`;
  return { nombre, iman, bytes, ...(mime ? { mime } : {}) };
}

function crearColeccionBasica(canal?: string): Coleccion {
  return {
    v: 1,
    titulo: "Mi Colección",
    ...(canal ? { canal } : {}),
    creada: 1700000000000,
    items: [
      crearItemManif("00".repeat(32), "app", 1000, "application/octet-stream"),
      crearItemManif("11".repeat(32), "lib", 2000),
    ],
  };
}

describe("validar colección", () => {
  it("acepta una colección válida", () => {
    const c = crearColeccionBasica();
    const r = validarColeccion(c);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.coleccion.v).toBe(1);
      expect(r.coleccion.titulo).toBe("Mi Colección");
      expect(r.coleccion.creada).toBe(1700000000000);
      expect(r.coleccion.items.length).toBe(2);
    }
  });

  it("acepta colección con canal válido", () => {
    const c = crearColeccionBasica("app/starseed-os/estable");
    const r = validarColeccion(c);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.coleccion.canal).toBe("app/starseed-os/estable");
    }
  });

  it("rechaza colección con canal inválido", () => {
    const c = crearColeccionBasica("App/x");
    const r = validarColeccion(c);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toContain("canal");
    }
  });

  it("rechaza título vacío o demasiado largo", () => {
    expect(validarColeccion({ ...crearColeccionBasica(), titulo: "" }).ok).toBe(false);
    expect(validarColeccion({ ...crearColeccionBasica(), titulo: "a".repeat(121) }).ok).toBe(false);
  });

  it("rechaza items con nombres inválidos", () => {
    const items = [
      { ...crearItemManif("00".repeat(32), ""), nombre: "item/1" },
      { ...crearItemManif("00".repeat(32), ".."), nombre: "item/1" },
      { ...crearItemManif("00".repeat(32), "item\x00evil"), nombre: "item/1" },
    ];
    for (const it of items) {
      const c = crearColeccionBasica();
      c.items = [it];
      expect(validarColeccion(c).ok).toBe(false);
    }
  });

  it("rechaza bytes negativos o demasiado grandes (más de 64 GiB)", () => {
    const item1: ItemColeccion = { nombre: "item1", iman: `starseed:?xt=urn:ss256:${"00".repeat(32)}`, bytes: -1 };
    const item2: ItemColeccion = { nombre: "item2", iman: `starseed:?xt=urn:ss256:${"00".repeat(32)}`, bytes: 2 ** 41 };
    const items = [item1, item2];
    for (const it of items) {
      const c = crearColeccionBasica();
      c.items = [it];
      expect(validarColeccion(c).ok).toBe(false);
    }
  });

  it("rechaza nombres repetidos", () => {
    const items = [
      crearItemManif("00".repeat(32), "app"),
      { ...crearItemManif("11".repeat(32), "app") },
    ];
    const c = crearColeccionBasica();
    c.items = items;
    const r = validarColeccion(c);
    expect(r.ok).toBe(false);
  });

  it("rechaza más de 500 items", () => {
    const items = Array.from({ length: 501 }, (_, i) => crearItemManif("00".repeat(32), `item${i}`));
    const c = crearColeccionBasica();
    c.items = items;
    expect(validarColeccion(c).ok).toBe(false);
  });

  it("acepta colección con 500 items", () => {
    const items = Array.from({ length: 500 }, (_, i) => crearItemManif("00".repeat(32), `item${i}`));
    const c = crearColeccionBasica();
    c.items = items;
    expect(validarColeccion(c).ok).toBe(true);
  });
});

describe("serializar y leer colección", () => {
  function crearItemManif(raizHex: string, nombre = "item-1", bytes = 100, mime?: string): ItemColeccion {
    const iman = `starseed:?xt=urn:ss256:${raizHex}`;
    return { nombre, iman, bytes, ...(mime ? { mime } : {}) };
  }

  function crearColeccionBasica(canal?: string): Coleccion {
    return {
      v: 1,
      titulo: "Mi Colección",
      ...(canal ? { canal } : {}),
      creada: 1700000000000,
      items: [
        crearItemManif("00".repeat(32), "app", 1000, "application/octet-stream"),
        crearItemManif("11".repeat(32), "lib", 2000),
      ],
    };
  }

  it("crea una representación bytes invertible", () => {
    const c = crearColeccionBasica();
    const b = serializarColeccion(c);
    const r = leerColeccion(b);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.coleccion).toEqual(c);
    }
  });

  it("dos serializaciones del mismo objeto son idénticas byte a byte", () => {
    const c = crearColeccionBasica();
    const b1 = serializarColeccion(c);
    const b2 = serializarColeccion(c);
    expect(b1).toEqual(b2);
  });

  it("rechaza bytes > 1 MiB", () => {
    const c = crearColeccionBasica();
    const b = serializarColeccion(c);
    const grande = new Uint8Array(1024 * 1024 + 1);
    grande.set(b);
    const r = leerColeccion(grande);
    expect(r.ok).toBe(false);
  });

  it("clave de orden fijas en JSON", () => {
    const c = crearColeccionBasica();
    const b = serializarColeccion(c);
    const s = new TextDecoder().decode(b);
    expect(s.startsWith('{"v":1,')).toBe(true);
    expect(s.includes('"titulo":"Mi Colección"')).toBe(true);
  });

  it("rechaza JSON inválido o con estructura incorrecta", () => {
    expect(leerColeccion(new Uint8Array(0)).ok).toBe(false);
    expect(leerColeccion(new TextEncoder().encode("not json"))).toMatchObject({
      ok: false,
    });
    expect(leerColeccion(new TextEncoder().encode('{"v":1}')).ok).toBe(false);
  });

  it("mantiene el campo opcional canal cuando está presente", () => {
    const c = crearColeccionBasica("app/starseed-os/estable");
    const b = serializarColeccion(c);
    const r = leerColeccion(b);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.coleccion.canal).toBe("app/starseed-os/estable");
    }
  });
});

describe("total bytes", () => {
  it("calcula la suma de bytes de todos los items", () => {
    const items = [
      crearItemManif("00".repeat(32), "a", 100),
      crearItemManif("11".repeat(32), "b", 200),
      crearItemManif("22".repeat(32), "c", 300),
    ];
    const c: Coleccion = {
      v: 1,
      titulo: "Test",
      creada: 1,
      items,
    };
    expect(totalBytes(c)).toBe(600);
  });

  it("devuelve 0 para colección vacía", () => {
    const c: Coleccion = {
      v: 1,
      titulo: "Test",
      creada: 1,
      items: [],
    };
    expect(totalBytes(c)).toBe(0);
  });
});

describe("diferencia de colecciones", () => {
  function item(nombre: string, iman: string, bytes = 100, mime?: string): ItemColeccion {
    return { nombre, iman, bytes, ...(mime ? { mime } : {}) };
  }

  it("detecta items nuevos", () => {
    const vieja: Coleccion = {
      v: 1,
      titulo: "Test",
      creada: 1,
      items: [item("a", `starseed:?xt=urn:ss256:${"00".repeat(32)}`)],
    };
    const nueva: Coleccion = {
      v: 1,
      titulo: "Test",
      creada: 1,
      items: [
        item("a", `starseed:?xt=urn:ss256:${"00".repeat(32)}`),
        item("b", `starseed:?xt=urn:ss256:${"11".repeat(32)}`),
      ],
    };
    const d = diferencia(vieja, nueva);
    expect(d.nuevos).toHaveLength(1);
    expect(d.nuevos[0].nombre).toBe("b");
    expect(d.cambiados).toHaveLength(0);
    expect(d.quitados).toHaveLength(0);
  });

  it("detecta items modificados (imán distinto)", () => {
    const vieja: Coleccion = {
      v: 1,
      titulo: "Test",
      creada: 1,
      items: [item("a", `starseed:?xt=urn:ss256:${"00".repeat(32)}`)],
    };
    const nueva: Coleccion = {
      v: 1,
      titulo: "Test",
      creada: 1,
      items: [item("a", `starseed:?xt=urn:ss256:${"11".repeat(32)}`)],
    };
    const d = diferencia(vieja, nueva);
    expect(d.nuevos).toHaveLength(0);
    expect(d.cambiados).toHaveLength(1);
    expect(d.cambiados[0].nombre).toBe("a");
    expect(d.quitados).toHaveLength(0);
  });

  it("detecta items quitados", () => {
    const vieja: Coleccion = {
      v: 1,
      titulo: "Test",
      creada: 1,
      items: [
        item("a", `starseed:?xt=urn:ss256:${"00".repeat(32)}`),
        item("b", `starseed:?xt=urn:ss256:${"11".repeat(32)}`),
      ],
    };
    const nueva: Coleccion = {
      v: 1,
      titulo: "Test",
      creada: 1,
      items: [item("a", `starseed:?xt=urn:ss256:${"00".repeat(32)}`)],
    };
    const d = diferencia(vieja, nueva);
    expect(d.nuevos).toHaveLength(0);
    expect(d.cambiados).toHaveLength(0);
    expect(d.quitados).toHaveLength(1);
    expect(d.quitados[0]).toBe("b");
  });

  it("detecta cambios combinados", () => {
    const vieja: Coleccion = {
      v: 1,
      titulo: "Test",
      creada: 1,
      items: [
        item("a", `starseed:?xt=urn:ss256:${"00".repeat(32)}`),
        item("b", `starseed:?xt=urn:ss256:${"11".repeat(32)}`),
      ],
    };
    const nueva: Coleccion = {
      v: 1,
      titulo: "Test",
      creada: 1,
      items: [
        item("a", `starseed:?xt=urn:ss256:${"22".repeat(32)}`),
        item("c", `starseed:?xt=urn:ss256:${"22".repeat(32)}`),
      ],
    };
    const d = diferencia(vieja, nueva);
    expect(d.nuevos).toHaveLength(1);
    expect(d.nuevos[0].nombre).toBe("c");
    expect(d.cambiados).toHaveLength(1);
    expect(d.cambiados[0].nombre).toBe("a");
    expect(d.quitados).toHaveLength(1);
    expect(d.quitados[0]).toBe("b");
  });

  it("colección idéntica no tiene diferencias", () => {
    const c: Coleccion = {
      v: 1,
      titulo: "Test",
      creada: 1,
      items: [
        item("a", `starseed:?xt=urn:ss256:${"00".repeat(32)}`),
        item("b", `starseed:?xt=urn:ss256:${"11".repeat(32)}`),
      ],
    };
    const d = diferencia(c, c);
    expect(d.nuevos).toHaveLength(0);
    expect(d.cambiados).toHaveLength(0);
    expect(d.quitados).toHaveLength(0);
  });
});

describe("validación de imanes en items", () => {
  function item(iman: string, nombre = "item-1", bytes = 100): ItemColeccion {
    return { nombre, iman, bytes };
  }

  const BASE_ITEMS: ItemColeccion[] = [
    item(`starseed:?xt=urn:ss256:${"00".repeat(32)}`),
  ];

  function coleccionBasica(items?: ItemColeccion[]): unknown {
    return {
      v: 1,
      titulo: "Test",
      creada: 1,
      items: items ?? BASE_ITEMS,
    };
  }

  it("acepta imanes válidos con prefijo starseed:", () => {
    const c = coleccionBasica([item(`starseed:?xt=urn:ss256:${"00".repeat(32)}`)]);
    expect(validarColeccion(c).ok).toBe(true);
  });

  it("rechaza imán sin prefijo starseed:", () => {
    const c = coleccionBasica([item(`urn:ss256:${"00".repeat(32)}`)]);
    expect(validarColeccion(c).ok).toBe(false);
  });

  it("rechaza imán mal formado", () => {
    const c = coleccionBasica([item(`starseed:?xt=urn:ss256:`)]);
    expect(validarColeccion(c).ok).toBe(false);
  });
});

describe("canal válido y estructura", () => {
  it("rechaza canal 'App/x' (mayúsculas)", () => {
    const c = validarColeccion({
      v: 1,
      titulo: "Test",
      creada: 1,
      canal: "App/x",
      items: [{ nombre: "a", iman: `starseed:?xt=urn:ss256:${"00".repeat(32)}`, bytes: 100 }],
    });
    expect(c.ok).toBe(false);
    if (!c.ok) {
      expect(c.error).toContain("canal");
    }
  });

  it("acepta canal 'app/starseed-os/estable'", () => {
    const c = validarColeccion({
      v: 1,
      titulo: "Test",
      creada: 1,
      canal: "app/starseed-os/estable",
      items: [{ nombre: "a", iman: `starseed:?xt=urn:ss256:${"00".repeat(32)}`, bytes: 100 }],
    });
    expect(c.ok).toBe(true);
  });
});