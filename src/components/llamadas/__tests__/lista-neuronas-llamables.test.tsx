// @vitest-environment jsdom
/**
 * ListaNeuronasLlamables — pruebas de la tarjeta “Mis neuronas” de la página /llamadas.
 * La presencia y acciones van mockeadas: aquí se prueba la interfaz, no la red.
 */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ListaNeuronasLlamables } from "@/components/llamadas/lista-neuronas-llamables";

const filas: import("@/lib/llamadas/neuronas-llamables").FilaLlamable[] = [
  {
    id: "n1",
    nombre: "Ana",
    puedeLlamar: true,
    motivo: "",
    mejorMedio: "bluetooth",
    tipos: ["audio", "video"],
  },
  {
    id: "n2",
    nombre: "Luis",
    puedeLlamar: true,
    motivo: "",
    mejorMedio: "enlace-local",
    tipos: ["audio", "video", "pantalla"],
  },
  {
    id: "n3",
    nombre: "Mara",
    puedeLlamar: false,
    motivo: "Desconectada",
    mejorMedio: null,
    tipos: [],
  },
];

function renderComponent(cargando?: boolean, customOnLlamar?: (...args: any[]) => void) {
  return render(
    <ListaNeuronasLlamables
      filas={filas}
      onLlamar={customOnLlamar || ((...args: any[]) => {})}
      cargando={cargando}
    />,
  );
}

describe("ListaNeuronasLlamables", () => {
  it("muestra estado de cargando", () => {
    renderComponent(true);
    expect(screen.getByText("Buscando tus neuronas…")).toBeInTheDocument();
  });

  it("muestra mensaje cuando no hay filas", () => {
    const { unmount } = renderComponent();
    unmount();
    renderComponent(false);
    const { rerender } = render(
      <ListaNeuronasLlamables filas={[]} onLlamar={() => {}} cargando={false} />,
    );
    expect(screen.getByText("Aún no hay otras neuronas vinculadas.")).toBeInTheDocument();
    rerender();
  });

  it("renderiza 3 filas con sus botones correspondientes", () => {
    const { unmount } = renderComponent();
    expect(screen.getByText("Ana")).toBeInTheDocument();
    expect(screen.getByText("Luis")).toBeInTheDocument();
    expect(screen.getByText("Mara")).toBeInTheDocument();

    const botonesAna = screen.getAllByRole("button", {
      name: /Llamar por voz a Ana/,
    });
    const botonesVideAna = screen.getAllByRole("button", {
      name: /Llamar por vídeo a Ana/,
    });
    const botonesLuis = screen.getAllByRole("button", {
      name: /Llamar por voz a Luis/,
    });
    const botonesVideLuis = screen.getAllByRole("button", {
      name: /Llamar por vídeo a Luis/,
    });
    const botonesPantLuis = screen.getAllByRole("button", {
      name: /Llamar por pantalla a Luis/,
    });

    // Ana tiene 2 botones (voz + vídeo)
    expect(botonesAna.length).toBe(1);
    expect(botonesVideAna.length).toBe(1);
    // Luis tiene 3 botones (voz + vídeo + pantalla)
    expect(botonesLuis.length).toBe(1);
    expect(botonesVideLuis.length).toBe(1);
    expect(botonesPantLuis.length).toBe(1);
    unmount();
  });

  it("el botón Voz de Ana dispara onLlamar con (id, \"audio\")", () => {
    const onLlamar = vi.fn();
    renderComponent(false, onLlamar);
    const botonVoz = screen.getByRole("button", {
      name: /Llamar por voz a Ana/,
    });
    fireEvent.click(botonVoz);
    expect(onLlamar).toHaveBeenCalledWith("n1", "audio");
  });

  it("Mara (sin medio) no tiene botones", () => {
    const { unmount } = renderComponent();
    const botonesMara = screen.queryAllByRole("button", {
      name: /Llamar por voz a Mara/,
    });
    expect(botonesMara.length).toBe(0);
    unmount();
  });
});