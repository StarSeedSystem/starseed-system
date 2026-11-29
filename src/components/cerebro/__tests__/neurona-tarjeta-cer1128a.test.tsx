import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import * as matchers from "@testing-library/jest-dom/matchers";
import NeuronaTarjeta from "@/components/cerebro/neurona-tarjeta";
import NeuronasLista from "@/components/cerebro/neuronas-lista";
import { haceDesde, textoSync } from "@/components/cerebro/aparato-fila";
import { AppearanceProvider } from "@/context/appearance-context";
import type { Neuron } from "@/lib/neurons/neurons";
expect.extend(matchers);

const AHORA = Date.parse("2026-11-28T12:00:00Z");
const PERMISOS = { compute: true, storage: true, sync: true, agent: true, senses: true, wake: true };
const NOMBRE_LARGO = "Audiomorphic Estudio de Maggasukha en la terraza del segundo piso";

function neurona(id: string, name: string, aparatos: Record<string, unknown>, extra: Partial<Neuron> = {}): Neuron {
  return { id, name, kind: "laptop", capabilities: { platform: "macOS", aparatos } as never, permissions: PERMISOS, last_seen_at: new Date(AHORA).toISOString(), online: true, ...extra };
}
const DOS = {
  "sync-mac-0001": { n: "MacBook de Maggasukha", idUnico: "maggamac", color: "#22d3ee", syncEstado: "activa", so: "macOS", equipo: "MacBook Pro", ts: AHORA - 60_000, desde: Date.parse("2026-10-01T00:00:00Z") },
  "sync-tab-0002": { n: "Tableta", idUnico: "maggatab", color: "#f472b6", syncEstado: "pendiente", syncPendientes: 3, so: "Android", equipo: "Galaxy Tab", ts: AHORA - 3 * 3_600_000 },
  "sync-old-0003": { n: "Móvil viejo", idUnico: "viejo-movil", color: "#a3e635", so: "Android", ts: AHORA - 5 * 86_400_000 },
};
const UNO = { "sync-mac-0001": DOS["sync-mac-0001"] };

afterEach(cleanup);
const envolver = (ui: React.ReactElement) => render(<AppearanceProvider>{ui}</AppearanceProvider>);
const base = { ahora: AHORA, onAbrirFicha: vi.fn() };
const lista = (n: Neuron) => within(screen.getByRole("list", { name: new RegExp(`Aparatos de`) }));

describe("tarjeta de neurona (CER1128A)", () => {
  it("pinta nombre completo sin truncate, ID único, color y estado con texto de cada aparato", () => {
    envolver(<NeuronaTarjeta {...base} neurona={neurona("n1", NOMBRE_LARGO, DOS)} esteAparatoId="sync-mac-0001" />);
    const h = screen.getByTestId("neurona-nombre");
    expect(h).toHaveTextContent(NOMBRE_LARGO);
    expect(h.className).not.toMatch(/truncate|line-clamp/);
    const filas = screen.getAllByTestId("aparato-fila");
    expect(filas).toHaveLength(3);
    expect(screen.getByText("@maggamac")).toBeInTheDocument();
    expect(screen.getByText("@maggatab")).toBeInTheDocument();
    expect(filas[0].style.borderLeft).toContain("3px solid");
    expect(within(filas[0]).getByText("Sincronización activa")).toBeInTheDocument();
    expect(screen.getByText("Pendiente (3)")).toBeInTheDocument();
    expect(screen.getByText("Sin enlace")).toBeInTheDocument();
    void lista;
  });

  it("dice qué aparato es «Este aparato» y cuándo se vio", () => {
    envolver(<NeuronaTarjeta {...base} neurona={neurona("n1", "Maggaboard", UNO, { isThisDevice: true })} esteAparatoId="sync-mac-0001" />);
    expect(screen.getAllByText("Este aparato").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/visto hace 1 min/)).toBeInTheDocument();
    expect(screen.getByText(/Vinculado desde/)).toBeInTheDocument();
  });

  it("«Desvincular aparato» solo aparece con 2 o más aparatos y en la neurona de este aparato", () => {
    const acc = { onDesvincularEste: vi.fn(), onMoverEste: vi.fn() };
    const { unmount } = envolver(<NeuronaTarjeta {...base} {...acc} neurona={neurona("n1", "Una", UNO)} esteAparatoId="sync-mac-0001" />);
    expect(screen.queryByRole("button", { name: /Desvincular aparato/ })).toBeNull();
    unmount();
    const o = envolver(<NeuronaTarjeta {...base} {...acc} neurona={neurona("n1", "Varias", DOS)} esteAparatoId="sync-mac-0001" />);
    expect(screen.getByRole("button", { name: /Desvincular aparato/ })).toBeInTheDocument();
    o.unmount();
    envolver(<NeuronaTarjeta {...base} {...acc} neurona={neurona("n1", "Ajena", DOS)} esteAparatoId="otro-aparato-9" />);
    expect(screen.queryByRole("button", { name: /Desvincular aparato/ })).toBeNull();
  });

  it("desvincular pide confirmación y solo entonces llama a la función real", () => {
    const onDesvincularEste = vi.fn();
    envolver(<NeuronaTarjeta {...base} onDesvincularEste={onDesvincularEste} neurona={neurona("n1", "Varias", DOS)} esteAparatoId="sync-mac-0001" />);
    fireEvent.click(screen.getByRole("button", { name: /Desvincular aparato/ }));
    expect(onDesvincularEste).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByTestId("confirmar-desvincular")).getByRole("button", { name: "Sí, desvincular" }));
    expect(onDesvincularEste).toHaveBeenCalledWith("n1");
  });

  it("renombrar llama a onRenombrar con el nombre nuevo", () => {
    const onRenombrar = vi.fn();
    envolver(<NeuronaTarjeta {...base} onRenombrar={onRenombrar} neurona={neurona("n1", "Vieja", UNO)} />);
    fireEvent.click(screen.getByRole("button", { name: "Renombrar" }));
    fireEvent.change(screen.getByLabelText("Nuevo nombre de Vieja"), { target: { value: "  Nueva  " } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onRenombrar).toHaveBeenCalledWith("n1", "Nueva");
  });

  it("mover a otra neurona exige elegir destino y llama a onMoverEste", () => {
    const onMoverEste = vi.fn();
    envolver(<NeuronaTarjeta {...base} onMoverEste={onMoverEste} destinos={[{ id: "n2", nombre: "Otra" }]} neurona={neurona("n1", "Una", UNO)} esteAparatoId="sync-mac-0001" />);
    fireEvent.click(screen.getByRole("button", { name: /Mover a otra neurona/ }));
    expect(screen.getByRole("button", { name: "Mover aquí" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Neurona de destino"), { target: { value: "n2" } });
    fireEvent.click(screen.getByRole("button", { name: "Mover aquí" }));
    expect(onMoverEste).toHaveBeenCalledWith("n2");
  });

  it("«Ajustes» abre la ficha y una neurona sin aparatos lo explica sin inventar", () => {
    const onAbrirFicha = vi.fn();
    envolver(<NeuronaTarjeta {...base} onAbrirFicha={onAbrirFicha} neurona={neurona("n9", "Vacía", {})} />);
    expect(screen.getByTestId("sin-aparatos")).toBeInTheDocument();
    expect(screen.queryAllByTestId("aparato-fila")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Ajustes" }));
    expect(onAbrirFicha).toHaveBeenCalledWith("n9");
  });

  it("la lista monta las tarjetas con las acciones reales", () => {
    const onRenombrar = vi.fn();
    envolver(<NeuronasLista neuronas={[neurona("n1", "Una", DOS, { isThisDevice: true }), neurona("n2", "Dos", UNO)]} ahora={AHORA} onAbrirFicha={vi.fn()} onApagarPermisos={vi.fn()} onArchivar={vi.fn()} onFusionar={vi.fn()} esteAparatoId="sync-mac-0001" onRenombrar={onRenombrar} />);
    expect(screen.getAllByTestId("neurona-item")).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("button", { name: "Renombrar" })[0]);
    fireEvent.change(screen.getByLabelText(/Nuevo nombre de/), { target: { value: "Cambiada" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onRenombrar).toHaveBeenCalledWith(expect.any(String), "Cambiada");
  });
});

describe("piezas puras de la fila", () => {
  it("haceDesde y textoSync", () => {
    expect(haceDesde(undefined, AHORA)).toBe("");
    expect(haceDesde(AHORA - 2 * 86_400_000, AHORA)).toBe("hace 2 días");
    expect(textoSync("pendiente", 0)).toBe("Pendiente");
    expect(textoSync("sin-enlace", 0)).toBe("Sin enlace");
  });
});
