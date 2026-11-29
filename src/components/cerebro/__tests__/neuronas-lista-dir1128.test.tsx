import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import * as matchers from "@testing-library/jest-dom/matchers";
import NeuronasLista from "@/components/cerebro/neuronas-lista";
import { AppearanceProvider } from "@/context/appearance-context";
import type { Neuron } from "@/lib/neurons/neurons";
import type { MapaAparatos } from "@/lib/neurons/aparatos-de-neurona";

expect.extend(matchers);

const AHORA = Date.parse("2026-11-29T12:00:00Z");
const PERMISOS = { compute: true, storage: true, sync: true, agent: true, senses: true, wake: true };

const DOS_APARATOS: MapaAparatos = {
  "ap-uno": {
    n: "Maggapixel",
    idUnico: "maggapixel-01",
    color: "#38bdf8",
    equipo: "Pixel 9 Pro",
    so: "Android",
    medio: "app nativa",
    syncEstado: "activa",
    ts: AHORA - 60_000,
  },
  "ap-dos": {
    n: "Maggabook",
    idUnico: "maggabook-02",
    color: "#a855f7",
    equipo: "MacBook Air",
    so: "macOS",
    medio: "navegador",
    syncEstado: "pendiente",
    syncPendientes: 3,
    ts: AHORA - 120_000,
  },
};

function neurona(id: string, name: string, extra: Partial<Neuron> = {}): Neuron {
  return {
    id,
    name,
    kind: "laptop",
    capabilities: { platform: "macOS" },
    permissions: PERMISOS,
    last_seen_at: new Date(AHORA).toISOString(),
    created_at: new Date(AHORA - 90 * 86_400_000).toISOString(),
    online: true,
    ...extra,
  };
}

function montar(neuronas: Neuron[], acciones: Partial<Parameters<typeof NeuronasLista>[0]> = {}) {
  const props = {
    onAbrirFicha: vi.fn(),
    onApagarPermisos: vi.fn(),
    onArchivar: vi.fn(),
    onFusionar: vi.fn(),
    onAjustes: vi.fn(),
    onRenombrar: vi.fn(),
    onDesvincularAparato: vi.fn(),
    ...acciones,
  };
  render(
    <AppearanceProvider>
      <NeuronasLista neuronas={neuronas} ahora={AHORA} {...props} />
    </AppearanceProvider>,
  );
  return props;
}

afterEach(cleanup);

describe("DIR1128A · tarjetas de neurona legibles", () => {
  it("muestra el nombre completo en dos líneas y nunca lo corta con truncate", () => {
    const largo = "Maggaboard Studio de Maggasukha y su hija";
    montar([neurona("a", largo)]);
    const nombre = screen.getByTestId("neurona-nombre");
    expect(nombre).toHaveTextContent(largo);
    expect(nombre.className).not.toContain("truncate");
    expect(nombre.className).toContain("break-words");
  });

  it("cada aparato enseña su estado de sincronización con texto", () => {
    montar([neurona("a", "Maggaboard", { capabilities: { platform: "macOS", aparatos: DOS_APARATOS } })]);
    const filas = screen.getAllByTestId("aparato-fila");
    expect(filas).toHaveLength(2);
    expect(within(filas[0]).getByText("Sincronización activa")).toBeInTheDocument();
    expect(within(filas[1]).getByText("Sincronización pendiente (3)")).toBeInTheDocument();
  });

  it("enseña el ID único y el modelo/sistema de cada aparato", () => {
    montar([neurona("a", "Maggaboard", { capabilities: { platform: "macOS", aparatos: DOS_APARATOS } })]);
    expect(screen.getByText("@maggapixel-01")).toBeInTheDocument();
    expect(screen.getByText("@maggabook-02")).toBeInTheDocument();
    expect(screen.getByText(/Pixel 9 Pro · Android/)).toBeInTheDocument();
    expect(screen.getByText(/MacBook Air · macOS/)).toBeInTheDocument();
  });

  it("solo ofrece «Desvincular» cuando la neurona tiene más de un aparato", () => {
    const unico: MapaAparatos = { "ap-uno": DOS_APARATOS["ap-uno"] };
    const { unmount } = render(
      <AppearanceProvider>
        <NeuronasLista
          neuronas={[neurona("a", "Maggaboard", { capabilities: { platform: "macOS", aparatos: unico } })]}
          ahora={AHORA}
          onAbrirFicha={vi.fn()}
          onApagarPermisos={vi.fn()}
          onArchivar={vi.fn()}
          onFusionar={vi.fn()}
        />
      </AppearanceProvider>,
    );
    expect(screen.queryByRole("button", { name: /Desvincular/ })).toBeNull();
    unmount();
    montar([neurona("a", "Maggaboard", { capabilities: { platform: "macOS", aparatos: DOS_APARATOS } })]);
    expect(screen.getAllByRole("button", { name: /Desvincular/ })).toHaveLength(2);
  });

  it("la tarjeta de este aparato lo dice y conserva su estado de conexión", () => {
    montar([neurona("a", "Maggaboard", { isThisDevice: true, online: true })]);
    expect(screen.getByTestId("neurona-es-este-aparato")).toHaveTextContent("Este aparato");
    expect(screen.getByTestId("neurona-estado")).toHaveTextContent("En línea");
  });

  it("una neurona desconectada lo dice con texto, no solo con color", () => {
    montar([neurona("a", "Maggaboard", { online: false })]);
    expect(screen.getByTestId("neurona-estado")).toHaveTextContent("Desconectada");
  });

  it("las acciones «Ajustes» y «Renombrar» están a la vista y llaman a sus manejadores", () => {
    const props = montar([neurona("a", "Maggaboard")]);
    fireEvent.click(screen.getByRole("button", { name: "Ajustes" }));
    expect(props.onAjustes).toHaveBeenCalledWith("a");
    fireEvent.click(screen.getByRole("button", { name: "Renombrar" }));
    expect(screen.getByLabelText("Nuevo nombre para Maggaboard")).toBeInTheDocument();
  });

  it("renombrar guarda el nombre limpio con el manejador existente", () => {
    const props = montar([neurona("a", "Maggaboard")]);
    fireEvent.click(screen.getByRole("button", { name: "Renombrar" }));
    fireEvent.change(screen.getByLabelText("Nuevo nombre para Maggaboard"), { target: { value: "  Magga Studio  " } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar nombre" }));
    expect(props.onRenombrar).toHaveBeenCalledWith("a", "Magga Studio");
  });

  it("la rejilla pasa de 1 a 2 y a 3 columnas sin desbordar", () => {
    montar([neurona("a", "Maggaboard")]);
    const lista = screen.getByTestId("neuronas-rejilla");
    expect(lista.className).toContain("grid-cols-1");
    expect(lista.className).toContain("sm:grid-cols-2");
    expect(lista.className).toContain("min-[1100px]:grid-cols-3");
  });
});
