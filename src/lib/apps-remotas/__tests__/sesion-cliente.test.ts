import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adjuntarAnfitrionMalla, type ConfigAnfitrion } from "../anfitrion-malla";
import type { OrdenVentana } from "../anfitrion";
import { crearCliente } from "../cliente";
import { abrirSesionRemota, ESPERA_PRESTAR_MS, fuenteDeFotograma } from "../sesion-cliente";
import { parDeMallas } from "./malla-falsa";

/** Una captura de unos 300 KB: por el canal no cabe en un solo mensaje. */
const IMAGEN = "A".repeat(300_000);

function escenario(abrir?: () => Promise<ConfigAnfitrion | null>) {
  const mallas = parDeMallas();
  const ordenes: OrdenVentana[] = [];
  const { servidor } = adjuntarAnfitrionMalla(mallas.mac, {
    cuentaActual: () => "cuenta-1",
    cuentaDe: () => "cuenta-1",
    prestable: (app) => app === "Notas",
    abrir: abrir ?? (async () => ({
      capturar: (o) => { ordenes.push(o); return o.comando === "capturar_ventana" ? { ancho: 800, alto: 500, datos: IMAGEN } : { aceptada: true }; },
      crearPista: () => ({ stop() {} }),
      sesionNativa: () => true,
    })),
    fps: 30, anchoMax: 1280,
  });
  return { mallas, servidor, ordenes, pedir: (app = "Notas") => abrirSesionRemota(mallas.tableta, { destino: "mac", app, id: "s1" }) };
}
const vaciar = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("usar en la tableta una app de la Mac, de punta a punta", () => {
  it("pide, ve la imagen partida en trozos, hace clic y corta", async () => {
    const e = escenario();
    const s = e.pedir();
    expect(s.estado().fase).toBe("pidiendo");
    await vaciar();
    expect(s.estado().fase).toBe("abierta");

    await e.servidor.tic();
    expect(s.estado().fotograma).toEqual({ ancho: 800, alto: 500, src: `data:image/png;base64,${IMAGEN}` });
    expect(e.mallas.mayorMensaje()).toBeLessThan(65_536);

    crearCliente({ sesionId: s.id, enviar: s.enviar }).entrar({ tipo: "raton", accion: "pulsar", x: 200, y: 125, boton: 0 }, { left: 0, top: 0, width: 400, height: 250 }, s.estado().fotograma!);
    await vaciar();
    expect(e.ordenes.at(-1)).toMatchObject({ comando: "entrada_ventana", entrada: { x: 400, y: 250 } });

    s.cortar();
    await vaciar();
    expect(s.estado()).toMatchObject({ fase: "terminada", fotograma: null });
    expect(e.servidor.estado().activo).toBe(false);
    expect(e.mallas.oyentesDe("tableta")).toBe(0);
  });

  it("una app sin marcar termina diciendo por qué", async () => {
    const s = escenario().pedir("Banco");
    await vaciar();
    expect(s.estado()).toMatchObject({ fase: "terminada", motivo: expect.stringContaining("no está marcada") });
  });

  it("si nadie acepta, se deja de esperar y el otro aparato ya no transmite aunque acepten tarde", async () => {
    let prestar: (c: ConfigAnfitrion) => void = () => {};
    const e = escenario(() => new Promise((r) => { prestar = r; }));
    const s = e.pedir();
    await vi.advanceTimersByTimeAsync(ESPERA_PRESTAR_MS);
    expect(s.estado()).toMatchObject({ fase: "terminada", motivo: expect.stringContaining("Nadie aceptó") });
    prestar({ capturar: () => ({ ancho: 1, alto: 1, datos: "A" }), crearPista: () => ({ stop() {} }) });
    await vaciar();
    expect(e.servidor.estado().activo).toBe(false);
  });

  it("al perder el enlace terminan los dos lados", async () => {
    const e = escenario();
    const s = e.pedir();
    await vaciar();
    e.mallas.cortarEnlace();
    expect(s.estado()).toMatchObject({ fase: "terminada", motivo: expect.stringContaining("conexión") });
    expect(e.servidor.estado().activo).toBe(false);
  });
});

describe("fuenteDeFotograma", () => {
  it("solo deja pasar imágenes en base64", () => {
    expect(fuenteDeFotograma("QUJD")).toBe("data:image/png;base64,QUJD");
    expect(fuenteDeFotograma("data:image/jpeg;base64,QUJD")).toBe("data:image/jpeg;base64,QUJD");
    for (const malo of ["https://x.y/a.png", "data:text/html;base64,QUJD", "data:image/svg+xml;base64,QUJD", "", null, 3]) expect(fuenteDeFotograma(malo)).toBeNull();
  });
});
