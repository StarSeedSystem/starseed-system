// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/ui/confirm-dialog";
import { olvidarCuenta } from "@/lib/servidores-starseed/cuenta";
import { leerLugares, ponerLugar } from "@/lib/servidores-starseed/lugares";
import { CasosServidores } from "../casos-servidores";
import { LugarEnServidor } from "../lugar-en-servidor";
import SincroniaServidores from "../sincronia-servidores";

const { rpc, alojar, dejar, recuperar, app, pasada } = vi.hoisted(() => ({ rpc: vi.fn(), alojar: vi.fn(), dejar: vi.fn(), recuperar: vi.fn(), pasada: vi.fn(), app: { nativa: false, version: null as string | null } }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ rpc, auth: { getSession: async () => ({ data: { session: { access_token: "s" } } }), onAuthStateChange: () => ({}) } }) }));
vi.mock("@/lib/servidores-starseed/alojar", () => ({ alojar, dejar, sobrantes: async () => [], recuperarVersion: recuperar, leerVersion: async () => "lo de antes", versionesAnteriores: async () => [{ ruta: "v1", memoriaId: "a", nombre: "a.md", guardada: 1 }], sincronizar: vi.fn(), sincronizarLoQueToque: pasada }));
vi.mock("@/lib/nativa/puente", () => ({ esAppNativa: () => app.nativa }));
vi.mock("@/lib/nativa/info-neurona", () => ({ leerVersionNativa: async () => ({ version: app.version }) }));
vi.mock("@/lib/neurons/neurons", () => ({ thisDeviceId: () => "n1" }));
vi.mock("@/lib/brains/brains", () => ({ getBrain: async (id: string) => ({ id }) }));
vi.mock("@/context/appearance-context", () => ({ useAppearance: () => ({ config: { themeStore: { activeMode: "primary" } } }) }));

const TARIFA = { almacenGbMes: 1.6, discoGbMes: 15, vcpuHora: 1.35, ramGbHora: 0.68, salidaGb: 0.27, iaMilTokens: 0.2, vpnGb: 2 };
const NODO = { id: "a1", nombre: "StarSeed A1", pais: "MX", region: "Querétaro", url: "https://nodo.prueba", prueba: true, capacidad: {}, visto: null, topeDia: 500 };
const SUJETO = { tipo: "cerebro", id: "c1", nombre: "Recetas" } as const;
const pintar = (x = SUJETO as Parameters<typeof LugarEnServidor>[0]["sujeto"]) => render(<ConfirmProvider><LugarEnServidor sujeto={x} /></ConfirmProvider>);

beforeEach(() => {
  localStorage.clear(); Object.assign(app, { nativa: false, version: null });
  alojar.mockReset().mockResolvedValue("Al día."); dejar.mockReset().mockResolvedValue(undefined); pasada.mockReset().mockResolvedValue(undefined);
  rpc.mockReset().mockImplementation(async (f: string) => ({ data: f === "semillas_mi_cartera" ? { prueba: true, encendidas: false, saldo: 10, tarifa: TARIFA } : [NODO] }));
});
afterEach(() => { cleanup(); act(() => olvidarCuenta()); });

describe("dónde vive un cerebro", () => {
  it("enseña el coste y avisa de lo que no va cifrado antes de usar el servidor", async () => {
    pintar();
    const vivo = await screen.findByRole("radio", { name: /Vivo en el servidor/ });
    await waitFor(() => expect(vivo).toBeEnabled());
    fireEvent.click(vivo);
    fireEvent.click(screen.getByRole("button", { name: "Guardar el cambio" }));
    const d = await screen.findByRole("alertdialog");
    expect(d).toHaveTextContent("1.6 Semillas al mes");
    expect(d).toHaveTextContent("podría leer lo que no esté cifrado");
    expect(d).toHaveTextContent("no se cobra dinero");
    expect(alojar).not.toHaveBeenCalled();
    fireEvent.click(within(d).getByRole("button", { name: "Usar el servidor" }));
    await waitFor(() => expect(alojar).toHaveBeenCalledWith(expect.objectContaining({ id: "a1" }), SUJETO, "principal"));
  });

  it("al dejarlo conserva la copia salvo que se marque y se confirme", async () => {
    ponerLugar("cerebro:c1", { nodoId: "a1", papel: "respaldo" });
    pintar();
    const no = await screen.findByRole("radio", { name: /Solo en tu cuenta/ });
    await waitFor(() => expect(no).toBeEnabled());
    fireEvent.click(no);
    fireEvent.click(screen.getByRole("button", { name: "Guardar el cambio" }));
    await waitFor(() => expect(dejar).toHaveBeenCalledWith(expect.objectContaining({ id: "a1" }), SUJETO, false));
  });

  it("deja ver y recuperar una versión anterior, con confirmación", async () => {
    ponerLugar("cerebro:c1", { nodoId: "a1", papel: "respaldo" });
    recuperar.mockReset().mockResolvedValue(undefined);
    pintar();
    fireEvent.click(await screen.findByRole("button", { name: "Versiones anteriores" }));
    fireEvent.click(await screen.findByRole("button", { name: /^Ver a\.md/ }));
    expect(await screen.findByText("lo de antes")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Recuperar a\.md/ }));
    const d = await screen.findByRole("alertdialog");
    expect(recuperar).not.toHaveBeenCalled();
    fireEvent.click(within(d).getByRole("button", { name: "Recuperar" }));
    expect(await screen.findByText("«a.md» recuperada.")).toBeInTheDocument();
    expect(recuperar).toHaveBeenCalledWith(expect.objectContaining({ id: "a1" }), { id: "c1" }, expect.objectContaining({ ruta: "v1" }));
  });

  it("en una versión oficial de la app dice «Próximamente», no se puede elegir y no pregunta a la base", async () => {
    Object.assign(app, { nativa: true, version: "0.6.1" });
    pintar();
    expect(await screen.findAllByText("Próximamente")).toHaveLength(2);
    for (const r of screen.getAllByRole("radio")) expect(r).toBeDisabled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("en una versión de prueba está completo", async () => {
    Object.assign(app, { nativa: true, version: "0.6.1-prueba.92" });
    pintar();
    await waitFor(() => expect(screen.getAllByRole("radio")[1]).toBeEnabled());
  });
});

describe("casos", () => {
  it("cambia las capas de un caso, las recuerda y puede volver a lo sugerido", async () => {
    window.history.replaceState(null, "", "/servidores-starseed?pestana=casos&caso=video");
    render(<CasosServidores />);
    expect(await screen.findByRole("region", { name: "Vídeo, 3D y modelos grandes" })).toHaveTextContent("Gratis");
    fireEvent.click(screen.getByRole("checkbox", { name: /GPU por horas/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /^Almacén/ }));
    expect(screen.getByRole("status")).toHaveTextContent("Gratis");
    expect(JSON.parse(localStorage.getItem("starseed.servidores.casos.v1")!)).toEqual({ video: {} });
    fireEvent.click(screen.getByRole("button", { name: "Volver a lo sugerido" }));
    expect(screen.getByRole("checkbox", { name: /GPU por horas/ })).toBeChecked();
  });

  it("dentro de la guía no pregunta a la base", () => {
    render(<CasosServidores compacto />);
    expect(rpc).not.toHaveBeenCalled();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

it("la sincronía de fondo no hace nada sin nada alojado", async () => {
  vi.useFakeTimers();
  try {
    render(<SincroniaServidores />);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(pasada).not.toHaveBeenCalled();
    act(() => ponerLugar("cerebro:c1", { nodoId: "a1", papel: "principal" }));
    await vi.advanceTimersByTimeAsync(6_000);
    expect(pasada).toHaveBeenCalledTimes(1);
    expect(leerLugares()["cerebro:c1"].papel).toBe("principal");
  } finally { vi.useRealTimers(); }
});
