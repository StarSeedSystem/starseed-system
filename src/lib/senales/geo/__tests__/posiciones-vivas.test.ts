import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CanalPosicion, EstadoCanalPosicion } from "../canal-posicion";
import type { FuenteGeolocalizacion, PermisoVista, PosicionMedida } from "../fuente-posicion";
import type { PosicionCruda } from "../modelo-geo";
import { crearPosicionesVivas, iniciarPosicionDeCuenta, MEDIR_FONDO_CADA_MS, REINTENTO_CANAL_MS } from "../posiciones-vivas";

const AQUI: PosicionCruda = { lat: 19.4, lon: -99.1, precisionM: 8, t: 1 };
const medida: PosicionMedida = {
  coords: { latitude: 19.5, longitude: -99.2, accuracy: 12, altitude: null, altitudeAccuracy: null, heading: null, speed: null },
  timestamp: 2, fuente: "navegador",
};

function banco(o: { permiso?: PermisoVista } = {}) {
  const locales = new Set<() => void>();
  const permisos = new Set<(p: PermisoVista) => void>();
  const canales: { publicado: (PosicionCruda | null)[]; cerrado: boolean; poner: (e: Partial<EstadoCanalPosicion>) => void }[] = [];
  const b = {
    compartir: true, posicion: AQUI as PosicionCruda | null, permiso: o.permiso ?? ("concedido" as PermisoVista), guardadas: [] as PosicionCruda[],
    canales, vigilando: new Set<number>(), pedidas: 0, alFijar: null as null | ((p: PosicionMedida) => void),
    cambiar: () => locales.forEach((f) => f()),
    fijarPermiso: (p: PermisoVista) => { b.permiso = p; permisos.forEach((f) => f(p)); },
  };
  const fuente: FuenteGeolocalizacion = {
    origen: "navegador",
    getCurrentPosition: () => { b.pedidas++; },
    watchPosition: (ok) => { const id = b.vigilando.size + 1; b.vigilando.add(id); b.alFijar = ok; return id; },
    clearWatch: (id) => { b.vigilando.delete(id); },
  };
  const vivas = crearPosicionesVivas({
    abrir: async () => {
      let est: EstadoCanalPosicion = { union: "uniendo", motivo: null, posiciones: {}, desde: 0 };
      const oyentes = new Set<() => void>();
      const reg: (typeof canales)[number] = { publicado: [], cerrado: false, poner: (e) => { est = { ...est, ...e }; oyentes.forEach((f) => f()); } };
      canales.push(reg);
      const c: CanalPosicion = {
        estado: () => est,
        suscribir: (cb) => { oyentes.add(cb); return () => oyentes.delete(cb); },
        publicar: async (p) => { reg.publicado.push(p); return true; },
        cerrar: () => { reg.cerrado = true; oyentes.clear(); },
      };
      return c;
    },
    leerPosicion: () => b.posicion,
    leerCompartir: () => b.compartir,
    guardar: (p) => { b.posicion = p; b.guardadas.push(p); b.cambiar(); },
    alCambiarLocal: (cb) => { locales.add(cb); return () => locales.delete(cb); },
    observarPermiso: (cb) => { permisos.add(cb); cb(b.permiso); return () => permisos.delete(cb); },
    fuente: () => fuente,
  });
  return { b, vivas };
}
const pasar = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_800_000_000_000); });
afterEach(() => vi.useRealTimers());

describe("posiciones-vivas · un canal compartido (RAD1222)", () => {
  it("varios radares comparten UN canal, que se cierra con el último", async () => {
    const { b, vivas } = banco();
    const s1 = vivas.usar("n1");
    const s2 = vivas.usar("n1");
    await pasar();
    expect(b.canales).toHaveLength(1);
    s1(); s1();
    await pasar(5000);
    expect(b.canales[0].cerrado).toBe(false);
    s2();
    await pasar(5000);
    expect(b.canales[0].cerrado).toBe(true);
  });

  it("anuncia mi posición solo unido y solo compartiendo; al apagar el interruptor la retira", async () => {
    const { b, vivas } = banco();
    vivas.usar("n1");
    await pasar(5000);
    expect(b.canales[0].publicado).toEqual([]);
    b.canales[0].poner({ union: "unido" });
    await pasar();
    expect(b.canales[0].publicado).toEqual([AQUI]);
    b.compartir = false;
    b.cambiar();
    await pasar(5000);
    expect(b.canales[0].publicado).toEqual([AQUI, null]);
  });

  it("da las posiciones de los demás y se reintenta si lo rechazan", async () => {
    const { b, vivas } = banco();
    vivas.usar("n1");
    await pasar();
    b.canales[0].poner({ union: "rechazado", motivo: "sin migración" });
    expect(vivas.estado().motivo).toBe("sin migración");
    await pasar(REINTENTO_CANAL_MS);
    expect(b.canales).toHaveLength(2);
    b.canales[1].poner({ union: "unido", posiciones: { n2: { lat: 1, lon: 2, t: 3 } } });
    expect(vivas.estado().posiciones.n2.lat).toBe(1);
  });

  it("vigila solo con el permiso concedido y deja de medir al irse el último radar", async () => {
    const { b, vivas } = banco({ permiso: "por-pedir" });
    const s = vivas.vigilar();
    expect(b.vigilando.size).toBe(0);
    b.fijarPermiso("concedido");
    expect(b.vigilando.size).toBe(1);
    b.alFijar!(medida);
    expect(b.guardadas).toEqual([{ lat: 19.5, lon: -99.2, precisionM: 12, t: 2 }]);
    s();
    expect(b.vigilando.size).toBe(0);
    expect(b.pedidas).toBe(0);
  });
});

describe("iniciarPosicionDeCuenta · sin tener que abrir el Mapa", () => {
  it("una medida por ciclo, sin quedarse vigilando", async () => {
    const { b, vivas } = banco();
    const parar = iniciarPosicionDeCuenta(() => "n1", vivas, () => b.compartir);
    await pasar();
    expect(b.vigilando.size).toBe(1);
    b.alFijar!(medida);
    expect(b.vigilando.size).toBe(0);
    await pasar(MEDIR_FONDO_CADA_MS + 15_000);
    expect(b.vigilando.size).toBe(1);
    await pasar(30_000); // sin respuesta: se corta sola
    expect(b.vigilando.size).toBe(0);
    parar();
  });

  it("sin permiso, sin neurona o sin compartir no mide ni abre nada, y nunca pregunta", async () => {
    const sinPermiso = banco({ permiso: "por-pedir" });
    iniciarPosicionDeCuenta(() => "n1", sinPermiso.vivas, () => true);
    const sinNeurona = banco();
    iniciarPosicionDeCuenta(() => null, sinNeurona.vivas, () => true);
    const sinCompartir = banco();
    iniciarPosicionDeCuenta(() => "n1", sinCompartir.vivas, () => false);
    await pasar(MEDIR_FONDO_CADA_MS * 2);
    for (const x of [sinPermiso, sinNeurona, sinCompartir]) {
      expect(x.b.guardadas).toEqual([]);
      expect(x.b.vigilando.size).toBe(0);
      expect(x.b.pedidas).toBe(0);
    }
    expect(sinNeurona.b.canales).toHaveLength(0);
    expect(sinCompartir.b.canales).toHaveLength(0);
  });
});
