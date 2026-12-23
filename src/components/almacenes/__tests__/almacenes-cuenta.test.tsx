/** Memorias externas de la cuenta (USV1223A): qué se enseña y qué se guarda. Sin red. */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Brain } from "@/lib/brains/brains";
import { CADUCA_MS, almacenDeCerebro, cerebroParaMedio, conexionDe, hace, mediosSinCerebro } from "@/lib/almacenes/almacenes-cuenta";
import type { Almacen as AlmacenNativo } from "@/lib/nativa/tipos";

const guardar = vi.fn();
const listar = vi.fn();
const leer = vi.fn();
vi.mock("@/lib/brains/brains", () => ({ listarCerebros: () => listar(), getBrain: (id: string) => leer(id), saveBrain: (b: unknown) => guardar(b) }));

vi.mock("@/context/appearance-context", () => ({ useAppearance: () => ({ config: { themeStore: { activeMode: "ninguno" }, styling: {}, liquidGlass: {} } }) }));

import { AlmacenesCuenta } from "../almacenes-cuenta";

const AHORA = 1_800_000_000_000;
function cerebro(almacen: Record<string, unknown> | undefined, extra: Record<string, unknown> = {}): Brain {
  return {
    id: "c1", name: "USB StarSeed Viva", scope: "account", scope_ref: null, description: "", servers: [],
    includes: { vaults: [], backends: [], personalities: [], runtimes: [], tokens: [], memories: [], connections: [], bindScope: false, permissions: [] },
    config: { ...(almacen ? { almacen } : {}), ...extra },
  };
}
const FICHA = {
  idVolumen: "ECAD-1", neurona: "Mac de Maggasukha", enLinea: true, actualizadoMs: AHORA, ultimaConexionMs: AHORA, totalBytes: 1000, libreBytes: 400,
  carpetas: [
    { ruta: "1-StarSeed-OS", que: "Código", tambienEn: ["GitHub"], estado: "al-dia", ultimaCopiaMs: AHORA - 300_000 },
    { ruta: "8-Archivo", que: "Archivo", tambienEn: [], estado: "raro", ultimaCopiaMs: null },
  ],
};
const MEDIO: AlmacenNativo = {
  etiqueta: "Fotos", uuid: "ecad-1", serie: "", sistema_archivos: "exfat", extraible: true, total_bytes: 10, libre_bytes: 5,
  punto_montaje: "/Volumes/Fotos", es_disco_sistema: false, tipo: "extraible", plataforma: "macos", motivo: null,
} as AlmacenNativo;

describe("almacenes de la cuenta · datos", () => {
  it("un cerebro sin medio externo no es un almacén", () => {
    expect(almacenDeCerebro(cerebro(undefined))).toBeNull();
  });
  it("un estado desconocido se enseña como pendiente, nunca como copiado", () => {
    expect(almacenDeCerebro(cerebro(FICHA))?.carpetas[1].estado).toBe("pendiente");
  });
  it("sin noticias de la neurona no dice «conectada», salvo que este aparato la vea", () => {
    const a = almacenDeCerebro(cerebro(FICHA))!;
    expect(conexionDe(a, AHORA + 1000)).toBe("conectada");
    expect(conexionDe(a, AHORA + CADUCA_MS + 1)).toBe("sin-noticias");
    expect(conexionDe(a, AHORA + CADUCA_MS + 1, new Set(["ECAD-1"]))).toBe("conectada");
    expect(conexionDe({ ...a, enLinea: false }, AHORA)).toBe("desconectada");
  });
  it("un medio ya vinculado no se ofrece otra vez; uno nuevo sí", () => {
    const a = almacenDeCerebro(cerebro(FICHA))!;
    expect(mediosSinCerebro([MEDIO], [a])).toHaveLength(0);
    expect(mediosSinCerebro([{ ...MEDIO, uuid: "otro" }], [a])).toHaveLength(1);
    const nuevo = almacenDeCerebro({ id: "n", ...(cerebroParaMedio(MEDIO, "x", AHORA) as Pick<Brain, "name" | "config">) });
    expect(nuevo).toMatchObject({ nombre: "Fotos", idVolumen: "ecad-1", automatico: false });
  });
  it("dice el tiempo en palabras", () => {
    expect([hace(null, AHORA), hace(AHORA - 300_000, AHORA), hace(AHORA - 3 * 86_400_000, AHORA)]).toEqual(["nunca", "hace 5 min", "hace 3 días"]);
  });
});

describe("almacenes de la cuenta · pantalla", () => {
  beforeEach(() => {
    guardar.mockReset().mockResolvedValue({});
    leer.mockReset().mockResolvedValue(cerebro(FICHA, { otra: 1 }));
    listar.mockReset().mockResolvedValue({ ok: true, brains: [cerebro(FICHA), { ...cerebro(undefined), id: "c0" }] });
  });
  afterEach(cleanup);

  it("enseña la memoria con sus carpetas y dónde más están", async () => {
    render(<AlmacenesCuenta />);
    expect(await screen.findByText("1-StarSeed-OS")).toBeTruthy();
    expect(screen.getByText("También en: GitHub")).toBeTruthy();
    expect(screen.getAllByTestId("almacen-cuenta")).toHaveLength(1);
  });
  it("pausar guarda la elección sin perder el resto de la configuración", async () => {
    render(<AlmacenesCuenta />);
    fireEvent.click(await screen.findByRole("button", { name: /Pausar copias/ }));
    await waitFor(() => expect(guardar).toHaveBeenCalled());
    expect(guardar.mock.calls[0][0].config).toMatchObject({ otra: 1, almacen: FICHA, almacenPreferencias: { pausado: true } });
  });
  it("si la cuenta no se puede leer lo dice, y no afirma que no haya memorias", async () => {
    listar.mockResolvedValue({ ok: false, brains: [] });
    render(<AlmacenesCuenta />);
    expect(await screen.findByText(/No se pudieron leer/)).toBeTruthy();
    expect(screen.queryByText(/Todavía no hay memorias/)).toBeNull();
  });
});
