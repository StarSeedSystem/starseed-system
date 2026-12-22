// @vitest-environment jsdom
/**
 * FRE1221B · Almacén local cifrado y borrable del registro
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 *   `src/freefall/datadir.py`, `src/freefall/telemetry.py` (permisos 0600, rotación)
 * Vectores portados: `tests/test_storage_paths.py`, `tests/test_data_dir.py`
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AlmacenRegistro, type BackendRegistro, type SesionGuardada, __setSubtleProvider } from "../registro-almacen";

// ── Backend en memoria para pruebas ────────────────────────────────────────────
function crearBackendMemoria(): BackendRegistro {
  const mapa = new Map<string, string>();
  return {
    async guardar(clave: string, valor: string): Promise<void> {
      mapa.set(clave, valor);
    },
    async leer(clave: string): Promise<string | null> {
      return mapa.get(clave) ?? null;
    },
    async borrar(clave: string): Promise<void> {
      mapa.delete(clave);
    },
    async listar(): Promise<string[]> {
      return Array.from(mapa.keys());
    },
  };
}

// ── Utilidades de prueba ───────────────────────────────────────────────────────
function sesionEjemplo(overrides: Partial<SesionGuardada> = {}): SesionGuardada {
  return {
    id: "sesion-1",
    fecha: new Date("2026-12-21T10:00:00.000Z").toISOString(),
    estadoFinal: "done",
    duracionMs: 5000,
    ...overrides,
  };
}

describe("AlmacenRegistro", () => {
  let backend: BackendRegistro;
  let almacen: AlmacenRegistro;

  beforeEach(() => {
    backend = crearBackendMemoria();
    almacen = new AlmacenRegistro({ backend, historial: { guardar: true, dias: 14 } });
  });

  afterEach(() => vi.restoreAllMocks());

  describe("guardar y leer", () => {
    it("guardar y leer devuelve las mismas líneas; el valor guardado no contiene el texto en claro", async () => {
      const s = sesionEjemplo();
      const res = await almacen.guardar(s);
      expect(res.ok).toBe(true);

      const leida = await almacen.leer(s.id);
      expect(leida).not.toBeNull();
      expect(leida!.id).toBe(s.id);
      expect(leida!.fecha).toBe(s.fecha);
      expect(leida!.estadoFinal).toBe(s.estadoFinal);
      expect(leida!.duracionMs).toBe(s.duracionMs);

      // El valor en el backend está cifrado: no contiene el estadoFinal en claro
      const clave = `sesion:${s.id}`;
      const valorGuardado = await backend.leer(clave);
      expect(valorGuardado).not.toBeNull();
      expect(valorGuardado).not.toContain("done");
      expect(valorGuardado).not.toContain("sesion-1");
    });

    it("sin crypto.subtle, guardar devuelve {ok:false, motivo} y no escribe nada", async () => {
      const s = sesionEjemplo();
      __setSubtleProvider(() => null);

      try {
        const almacenSinCrypto = new AlmacenRegistro({ backend, historial: { guardar: true, dias: 14 } });
        const res = await almacenSinCrypto.guardar(s);
        expect(res.ok).toBe(false);
        expect(res.motivo).toBeDefined();
        expect(typeof res.motivo).toBe("string");

        // No escribió nada en el backend
        const clave = `sesion:${s.id}`;
        const valor = await backend.leer(clave);
        expect(valor).toBeNull();
      } finally {
        __setSubtleProvider(null);
      }
    });
  });

  describe("listar con caducidad (historial.dias)", () => {
    it("con dias:1 y reloj +2 días, la sesión vieja desaparece al listar", async () => {
      let almacenCorto = new AlmacenRegistro({
        backend,
        historial: { guardar: true, dias: 1 },
        reloj: () => new Date("2026-12-21T10:00:00.000Z").getTime(),
      });

      const s1 = sesionEjemplo({ id: "vieja", fecha: "2026-12-20T10:00:00.000Z" });
      await almacenCorto.guardar(s1);

      const s2 = sesionEjemplo({ id: "nueva", fecha: "2026-12-22T10:00:00.000Z" });
      await almacenCorto.guardar(s2);

      // Avanzamos el reloj 2 días (a Dec 23)
      almacenCorto = new AlmacenRegistro({
        backend,
        historial: { guardar: true, dias: 1 },
        reloj: () => new Date("2026-12-23T10:00:00.000Z").getTime(),
      });

      const lista = await almacenCorto.listar();
      // vieja (Dec 20) tiene 3 días -> borrada
      // nueva (Dec 22) tiene 1 día -> se queda
      expect(lista.map((s) => s.id)).toEqual(["nueva"]);
    });
  });

  describe("borrar", () => {
    it("borrarTodo deja la lista vacía", async () => {
      await almacen.guardar(sesionEjemplo({ id: "a" }));
      await almacen.guardar(sesionEjemplo({ id: "b" }));

      await almacen.borrarTodo();

      const lista = await almacen.listar();
      expect(lista).toEqual([]);
    });

    it("borrar una sesión la quita de la lista", async () => {
      await almacen.guardar(sesionEjemplo({ id: "a" }));
      await almacen.guardar(sesionEjemplo({ id: "b" }));

      await almacen.borrar("a");

      const lista = await almacen.listar();
      expect(lista.map((s) => s.id)).toEqual(["b"]);
    });
  });

  describe("tope de sesiones", () => {
    it("respeta el máximo de sesiones (elimina las más antiguas)", async () => {
      const almacenConTope = new AlmacenRegistro({
        backend,
        historial: { guardar: true, dias: 14, maxSesiones: 2 },
        reloj: () => new Date("2026-12-21T10:00:00.000Z").getTime(),
      });

      await almacenConTope.guardar(sesionEjemplo({ id: "1", fecha: "2026-12-19T10:00:00.000Z" }));
      await almacenConTope.guardar(sesionEjemplo({ id: "2", fecha: "2026-12-20T10:00:00.000Z" }));
      await almacenConTope.guardar(sesionEjemplo({ id: "3", fecha: "2026-12-21T10:00:00.000Z" }));

      const lista = await almacenConTope.listar();
      // Orden: más reciente primero (3, 2), la más antigua (1) se borró
      expect(lista.map((s) => s.id)).toEqual(["3", "2"]);
    });
  });
});
