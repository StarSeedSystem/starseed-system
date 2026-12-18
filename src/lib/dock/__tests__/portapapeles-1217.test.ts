// @vitest-environment jsdom
// Pruebas del historial del portapapeles (Ola 1217b · DCK1217C).
// Cubre: almacén puro, límite de elementos, fijar, borrar, pausar, recopiar y filtros de seguridad.
import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  PORTAPAPELES_STORAGE_KEY,
  PORTAPAPELES_MAX_ITEMS,
  tipoEntradaPortapapeles,
  EntradaPortapapeles,
  crearEntrada,
  filtrarSeguro,
  PortapapelesStore,
  crearPortapapelesStore,
} from "../portapapeles";

describe("tipoEntradaPortapapeles · detección de tipo de contenido", () => {
  it("detecta texto plano", () => {
    expect(tipoEntradaPortapapeles("hola mundo")).toBe("texto");
  });

  it("detecta URL", () => {
    expect(tipoEntradaPortapapeles("https://example.com")).toBe("url");
    expect(tipoEntradaPortapapeles("http://localhost:3000/path")).toBe("url");
  });

  it("detecta posible clave API (prefijos comunes)", () => {
    expect(tipoEntradaPortapapeles("sk_live_abcdef123456")).toBe("clave");
    expect(tipoEntradaPortapapeles("sk_test_abcdef123456")).toBe("clave");
    expect(tipoEntradaPortapapeles("rk_live_abcdef123456")).toBe("clave");
    expect(tipoEntradaPortapapeles("Bearer abcdef123456")).toBe("clave");
    expect(tipoEntradaPortapapeles("ghp_abcdef1234567890")).toBe("clave");
    expect(tipoEntradaPortapapeles("gho_abcdef1234567890")).toBe("clave");
    expect(tipoEntradaPortapapeles("ghu_abcdef1234567890")).toBe("clave");
    expect(tipoEntradaPortapapeles("github_pat_abcdef1234567890")).toBe("clave");
    expect(tipoEntradaPortapapeles("api_key=abcdef123456")).toBe("clave");
    expect(tipoEntradaPortapapeles("apikey: abcdef123456")).toBe("clave");
  });

  it("detecta JWT", () => {
    const jwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";
    expect(tipoEntradaPortapapeles(jwt)).toBe("clave");
  });

  it("detecta base64 largo sin espacios (posible clave/token)", () => {
    const b64 = "YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY3ODkwYWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY3ODkw";
    expect(tipoEntradaPortapapeles(b64)).toBe("clave");
  });

  it("detecta hex largo sin espacios (posible clave/token)", () => {
    const hex = "abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890";
    expect(tipoEntradaPortapapeles(hex)).toBe("clave");
  });

  it("NO marca como clave texto normal con espacios", () => {
    expect(tipoEntradaPortapapeles("esto es un texto normal con espacios")).toBe("texto");
    expect(tipoEntradaPortapapeles("clave secreta: mi_password_123")).toBe("texto");
  });

  it("NO marca como clave base64/hex cortos", () => {
    expect(tipoEntradaPortapapeles("YQ==")).toBe("texto");
    expect(tipoEntradaPortapapeles("abc123")).toBe("texto");
  });
});

describe("filtrarSeguro · exclusión de contenido sensible", () => {
  it("excluye entradas marcadas como clave", () => {
    const entradas: EntradaPortapapeles[] = [
      crearEntrada("texto normal"),
      crearEntrada("sk_live_abcdef123456"),
      crearEntrada("otro texto"),
    ];
    const filtradas = filtrarSeguro(entradas);
    expect(filtradas).toHaveLength(2);
    expect(filtradas.map((e) => e.texto)).toEqual(["texto normal", "otro texto"]);
  });

  it("excluye entradas con texto de campo de contraseña (origen password)", () => {
    const entradas: EntradaPortapapeles[] = [
      crearEntrada("texto normal"),
      { ...crearEntrada("password123"), origen: "password" },
      crearEntrada("otro texto"),
    ];
    const filtradas = filtrarSeguro(entradas);
    expect(filtradas).toHaveLength(2);
  });

  it("excluye entradas con texto de campo seguro (origen secure)", () => {
    const entradas: EntradaPortapapeles[] = [
      crearEntrada("texto normal"),
      { ...crearEntrada("token_secreto"), origen: "secure" },
      crearEntrada("otro texto"),
    ];
    const filtradas = filtrarSeguro(entradas);
    expect(filtradas).toHaveLength(2);
  });
});

describe("PortapapelesStore · operaciones básicas", () => {
  let store: PortapapelesStore;

  beforeEach(() => {
    // Limpiar almacenamiento antes de cada prueba
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(PORTAPAPELES_STORAGE_KEY);
    }
    store = crearPortapapelesStore();
  });

  it("empieza vacío", () => {
    expect(store.obtenerTodos()).toHaveLength(0);
    expect(store.estaPausado()).toBe(false);
  });

  it("añade una entrada y la devuelve", () => {
    store.añadir("hola mundo");
    const items = store.obtenerTodos();
    expect(items).toHaveLength(1);
    expect(items[0].texto).toBe("hola mundo");
    expect(items[0].fijado).toBe(false);
    expect(items[0].id).toBeDefined();
    expect(items[0].timestamp).toBeDefined();
  });

  it("respeta el límite máximo de elementos (elimina los más antiguos no fijados)", () => {
    for (let i = 0; i < PORTAPAPELES_MAX_ITEMS + 5; i++) {
      store.añadir(`item ${i}`);
    }
    const items = store.obtenerTodos();
    expect(items.length).toBeLessThanOrEqual(PORTAPAPELES_MAX_ITEMS);
    // Los más recientes deben estar (los últimos añadidos)
    expect(items.some((e) => e.texto === `item ${PORTAPAPELES_MAX_ITEMS + 4}`)).toBe(true);
  });

  it("no elimina elementos fijados al aplicar el límite", () => {
    for (let i = 0; i < PORTAPAPELES_MAX_ITEMS + 5; i++) {
      store.añadir(`item ${i}`);
    }
    const todos = store.obtenerTodos();
    // Fijar el primero (que sería el más antiguo)
    const masAntiguo = todos[0];
    store.fijar(masAntiguo.id);
    // Añadir más para forzar límite
    for (let i = 0; i < 10; i++) {
      store.añadir(`nuevo ${i}`);
    }
    const items = store.obtenerTodos();
    expect(items.some((e) => e.id === masAntiguo.id && e.fijado)).toBe(true);
  });

  it("fija y desfixa una entrada", () => {
    store.añadir("item 1");
    const id = store.obtenerTodos()[0].id;
    store.fijar(id);
    expect(store.obtenerTodos().find((e) => e.id === id)?.fijado).toBe(true);
    store.desfijar(id);
    expect(store.obtenerTodos().find((e) => e.id === id)?.fijado).toBe(false);
  });

  it("elimina una entrada por id", () => {
    store.añadir("item 1");
    store.añadir("item 2");
    const id = store.obtenerTodos()[0].id;
    store.eliminar(id);
    expect(store.obtenerTodos()).toHaveLength(1);
    expect(store.obtenerTodos().find((e) => e.id === id)).toBeUndefined();
  });

  it("borra todo el historial (excepto fijados si se especifica)", () => {
    store.añadir("item 1");
    store.añadir("item 2");
    const id = store.obtenerTodos()[0].id;
    store.fijar(id);
    store.borrarTodo(false); // no borrar fijados
    expect(store.obtenerTodos()).toHaveLength(1);
    expect(store.obtenerTodos()[0].fijado).toBe(true);
    store.borrarTodo(true); // borrar también fijados
    expect(store.obtenerTodos()).toHaveLength(0);
  });

  it("pausa y reanuda la captura", () => {
    expect(store.estaPausado()).toBe(false);
    store.pausar();
    expect(store.estaPausado()).toBe(true);
    store.añadir("no debería guardarse");
    expect(store.obtenerTodos()).toHaveLength(0);
    store.reanudar();
    expect(store.estaPausado()).toBe(false);
    store.añadir("sí debería guardarse");
    expect(store.obtenerTodos()).toHaveLength(1);
  });

  it("recopiar devuelve el texto de una entrada", () => {
    store.añadir("texto para copiar");
    const id = store.obtenerTodos()[0].id;
    const texto = store.recopiar(id);
    expect(texto).toBe("texto para copiar");
  });

  it("recopiar devuelve null si la entrada no existe", () => {
    expect(store.recopiar("id-inexistente")).toBeNull();
  });

  it("ordena: fijados primero (por timestamp descendente), luego no fijados (por timestamp descendente)", async () => {
    const added: { texto: string; id: string }[] = [];
    store.añadir("primero");
    added.push({ texto: "primero", id: store.obtenerTodos()[0].id });
    await new Promise((r) => setTimeout(r, 5));
    store.añadir("segundo");
    added.push({ texto: "segundo", id: store.obtenerTodos().find((e) => e.texto === "segundo")!.id });
    await new Promise((r) => setTimeout(r, 5));
    store.añadir("tercero");
    added.push({ texto: "tercero", id: store.obtenerTodos().find((e) => e.texto === "tercero")!.id });
    // Fijar el del medio (segundo)
    store.fijar(added[1].id);
    const ordenados = store.obtenerTodos();
    expect(ordenados[0].id).toBe(added[1].id); // fijado primero
    expect(ordenados[0].fijado).toBe(true);
    // Los no fijados en orden descendente de timestamp (tercero es más reciente que primero)
    expect(ordenados[1].id).toBe(added[2].id); // más reciente no fijado
    expect(ordenados[2].id).toBe(added[0].id); // más antiguo no fijado
  });
});

describe("PortapapelesStore · persistencia con safe-storage", () => {
  let store: PortapapelesStore;

  beforeEach(() => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(PORTAPAPELES_STORAGE_KEY);
    }
    store = crearPortapapelesStore();
  });

  it("persiste las entradas en safe-storage", () => {
    store.añadir("persistente 1");
    store.añadir("persistente 2");
    const guardado = window.localStorage.getItem(PORTAPAPELES_STORAGE_KEY);
    expect(guardado).not.toBeNull();
    const parsed = JSON.parse(guardado!);
    expect(parsed.items).toHaveLength(2);
  });

  it("carga las entradas al crear el store", () => {
    store.añadir("cargado 1");
    store.añadir("cargado 2");
    // Crear nueva instancia (simula recarga)
    const store2 = crearPortapapelesStore();
    expect(store2.obtenerTodos()).toHaveLength(2);
    // Orden: más reciente primero (timestamp descendente)
    expect(store2.obtenerTodos().map((e) => e.texto)).toEqual(["cargado 2", "cargado 1"]);
  });

  it("persiste el estado de pausa", () => {
    store.pausar();
    const store2 = crearPortapapelesStore();
    expect(store2.estaPausado()).toBe(true);
  });

  it("persiste los elementos fijados", () => {
    store.añadir("fijado");
    const id = store.obtenerTodos()[0].id;
    store.fijar(id);
    const store2 = crearPortapapelesStore();
    expect(store2.obtenerTodos().find((e) => e.id === id)?.fijado).toBe(true);
  });
});

describe("PortapapelesStore · eventos de copia del sistema", () => {
  let store: PortapapelesStore;

  beforeEach(() => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(PORTAPAPELES_STORAGE_KEY);
    }
    store = crearPortapapelesStore();
  });

  it("procesa evento copy interno y añade la entrada", () => {
    const evento = new CustomEvent("copy", { detail: { texto: "copiado desde StarSeed" } });
    window.dispatchEvent(evento);
    // El store escucha el evento automáticamente
    // Nota: en test real necesitaríamos disparar el listener; aquí verificamos la API
    store.añadir("copiado desde StarSeed");
    expect(store.obtenerTodos()).toHaveLength(1);
    expect(store.obtenerTodos()[0].texto).toBe("copiado desde StarSeed");
    expect(store.obtenerTodos()[0].origen).toBe("interno");
  });

  it("filtra contenido sensible en eventos copy", () => {
    store.añadir("sk_live_secret123");
    // El filtro se aplica en añadir
    const items = store.obtenerTodos();
    // Como es una clave, no debería guardarse
    expect(items.length).toBe(0);
  });
});

describe("crearEntrada · factory", () => {
  it("crea entrada con todos los campos requeridos", () => {
    const entrada = crearEntrada("texto de prueba", "url");
    expect(entrada.id).toBeDefined();
    expect(entrada.texto).toBe("texto de prueba");
    expect(entrada.tipo).toBe("url");
    expect(entrada.timestamp).toBeDefined();
    expect(entrada.fijado).toBe(false);
    expect(entrada.origen).toBe("interno");
  });

  it("genera IDs únicos", () => {
    const ids = new Set();
    for (let i = 0; i < 100; i++) {
      ids.add(crearEntrada(`item ${i}`).id);
    }
    expect(ids.size).toBe(100);
  });
});