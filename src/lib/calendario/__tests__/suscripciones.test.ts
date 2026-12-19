/**
 * Tests de suscripciones.ts — solo funciones puras (sin red).
 * La lógica de red (fetchIcsTexto, leerSuscripcion) se prueba en el test de la ruta.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  cargarSuscripciones,
  guardarSuscripciones,
  agregarSuscripcion,
  actualizarSuscripcion,
  eliminarSuscripcion,
  alternarSuscripcion,
  necesitaRefresco,
  obtenerItemsExternos,
  type SuscripcionCalendario,
  type ResultadoLecturaSuscripcion,
} from "@/lib/calendario/suscripciones";

const STORAGE_KEY = "starseed.calendario.suscripciones.v1";

let storageStore: Map<string, string>;

function mockLocalStorage() {
  storageStore = new Map<string, string>();
  const mockStorage = {
    getItem: (key: string) => storageStore.get(key) ?? null,
    setItem: (key: string, value: string) => storageStore.set(key, value),
    removeItem: (key: string) => storageStore.delete(key),
    clear: () => storageStore.clear(),
  };
  Object.defineProperty(globalThis, "localStorage", {
    value: mockStorage,
    writable: true,
    configurable: true,
  });
  Object.defineProperty(globalThis, "window", {
    value: { localStorage: mockStorage },
    writable: true,
    configurable: true,
  });
}

function limpiarStorage() {
  storageStore?.clear();
}

describe("suscripciones — almacenamiento local", () => {
  beforeEach(() => {
    mockLocalStorage();
    limpiarStorage();
  });

  afterEach(() => {
    limpiarStorage();
    vi.unstubAllGlobals();
  });

  it("cargarSuscripciones devuelve array vacío si no hay nada guardado", () => {
    expect(cargarSuscripciones()).toEqual([]);
  });

  it("agregarSuscripcion crea una suscripción con id único y color aleatorio", () => {
    const sub = agregarSuscripcion("Mi calendario", "https://example.com/cal.ics");
    expect(sub.id).toMatch(/^sub-\d+-[a-z0-9]+$/);
    expect(sub.nombre).toBe("Mi calendario");
    expect(sub.url).toBe("https://example.com/cal.ics");
    expect(sub.habilitada).toBe(true);
    expect(sub.frecuenciaRefresh).toBe("manual");
    expect(sub.color).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("agregarSuscripcion respeta color y frecuencia personalizados", () => {
    const sub = agregarSuscripcion("Otro", "https://example.com/cal2.ics", {
      color: "#ff0000",
      frecuenciaRefresh: "6h",
    });
    expect(sub.color).toBe("#ff0000");
    expect(sub.frecuenciaRefresh).toBe("6h");
  });

  it("cargarSuscripciones recupera lo guardado", () => {
    agregarSuscripcion("Test", "https://example.com/test.ics");
    const cargadas = cargarSuscripciones();
    expect(cargadas.length).toBe(1);
    expect(cargadas[0].nombre).toBe("Test");
  });

  it("actualizarSuscripcion modifica campos y persiste", () => {
    const sub = agregarSuscripcion("Original", "https://example.com/orig.ics");
    const actualizada = actualizarSuscripcion(sub.id, { nombre: "Modificado", color: "#00ff00" });
    expect(actualizada).not.toBeNull();
    expect(actualizada!.nombre).toBe("Modificado");
    expect(actualizada!.color).toBe("#00ff00");
    expect(cargarSuscripciones()[0].nombre).toBe("Modificado");
  });

  it("actualizarSuscripcion devuelve null si no existe el id", () => {
    expect(actualizarSuscripcion("id-inexistente", { nombre: "X" })).toBeNull();
  });

  it("eliminarSuscripcion quita la suscripción y devuelve true", () => {
    const sub = agregarSuscripcion("A borrar", "https://example.com/del.ics");
    expect(eliminarSuscripcion(sub.id)).toBe(true);
    expect(cargarSuscripciones()).toHaveLength(0);
  });

  it("eliminarSuscripcion devuelve false si no existe", () => {
    expect(eliminarSuscripcion("no-existe")).toBe(false);
  });

  it("alternarSuscripcion invierte habilitada y limpia error", () => {
    const sub = agregarSuscripcion("Toggle", "https://example.com/tog.ics");
    const desactivada = alternarSuscripcion(sub.id);
    expect(desactivada).not.toBeNull();
    expect(desactivada!.habilitada).toBe(false);
    expect(desactivada!.error).toBeUndefined();

    const reactivada = alternarSuscripcion(sub.id);
    expect(reactivada!.habilitada).toBe(true);
  });

  it("alternarSuscripcion devuelve null si no existe", () => {
    expect(alternarSuscripcion("fantasma")).toBeNull();
  });
});

describe("necesitaRefresco — lógica de frecuencia", () => {
  beforeEach(() => {
    mockLocalStorage();
    limpiarStorage();
  });

  afterEach(() => {
    limpiarStorage();
    vi.unstubAllGlobals();
  });

  it("devuelve false si no está habilitada", () => {
    const sub: SuscripcionCalendario = {
      id: "1",
      nombre: "Test",
      url: "https://example.com/cal.ics",
      color: "#4285F4",
      frecuenciaRefresh: "1h",
      habilitada: false,
    };
    expect(necesitaRefresco(sub)).toBe(false);
  });

  it("devuelve false si frecuencia es manual", () => {
    const sub: SuscripcionCalendario = {
      id: "1",
      nombre: "Test",
      url: "https://example.com/cal.ics",
      color: "#4285F4",
      frecuenciaRefresh: "manual",
      habilitada: true,
    };
    expect(necesitaRefresco(sub)).toBe(false);
  });

  it("devuelve true si no hay ultimaLectura", () => {
    const sub: SuscripcionCalendario = {
      id: "1",
      nombre: "Test",
      url: "https://example.com/cal.ics",
      color: "#4285F4",
      frecuenciaRefresh: "1h",
      habilitada: true,
    };
    expect(necesitaRefresco(sub)).toBe(true);
  });

  it("devuelve true si pasó el intervalo", () => {
    const sub: SuscripcionCalendario = {
      id: "1",
      nombre: "Test",
      url: "https://example.com/cal.ics",
      color: "#4285F4",
      frecuenciaRefresh: "1h",
      habilitada: true,
      ultimaLectura: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    };
    expect(necesitaRefresco(sub)).toBe(true);
  });

  it("devuelve false si no pasó el intervalo", () => {
    const sub: SuscripcionCalendario = {
      id: "1",
      nombre: "Test",
      url: "https://example.com/cal.ics",
      color: "#4285F4",
      frecuenciaRefresh: "1h",
      habilitada: true,
      ultimaLectura: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
    };
    expect(necesitaRefresco(sub)).toBe(false);
  });
});

describe("obtenerItemsExternos — aplanar resultados", () => {
  it("combina items de múltiples resultados", () => {
    const resultados: ResultadoLecturaSuscripcion[] = [
      {
        suscripcionId: "sub-1",
        items: [
          { id: "evt-1", title: "Evento A", date: "2026-12-20", layer: "externa", visibility: "privado" },
          { id: "evt-2", title: "Evento B", date: "2026-12-21", layer: "externa", visibility: "privado" },
        ],
        leidaEn: new Date().toISOString(),
      },
      {
        suscripcionId: "sub-2",
        items: [
          { id: "evt-3", title: "Evento C", date: "2026-12-22", layer: "externa", visibility: "privado" },
        ],
        leidaEn: new Date().toISOString(),
      },
    ];
    const items = obtenerItemsExternos(resultados);
    expect(items).toHaveLength(3);
    expect(items.map((i) => i.title)).toEqual(["Evento A", "Evento B", "Evento C"]);
  });

  it("devuelve array vacío si no hay resultados", () => {
    expect(obtenerItemsExternos([])).toEqual([]);
  });

  it("ignora resultados sin items", () => {
    const resultados: ResultadoLecturaSuscripcion[] = [
      { suscripcionId: "sub-1", items: [], leidaEn: new Date().toISOString() },
      { suscripcionId: "sub-2", items: [], leidaEn: new Date().toISOString(), error: "fallo" },
    ];
    expect(obtenerItemsExternos(resultados)).toEqual([]);
  });
});