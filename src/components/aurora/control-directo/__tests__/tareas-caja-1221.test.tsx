/**
 * FTA1221E · Tareas en la caja del orbe: ver, activar, descartar y terminar (FF-WS-16, FF-WS-34, FF-APP-75..76).
 * Vectores de Freefall: `TaskBookTests.swift` (add, activate, dismiss, finish, history), `CommandBoxTests.swift` (task).
 */

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { __reiniciar } from "@/lib/control-directo/tareas";
import { ALMACEN } from "@/lib/control-directo/notas-app";
import { TareasCaja } from "../tareas-caja";

beforeEach(() => {
  __reiniciar();
  ALMACEN.clear();
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

function renderConTareas() {
  return render(<TareasCaja appNombre="TestApp" />);
}

describe("TareasCaja", () => {
  it("con 1 activa y 2 en cola se ven 3 filas y la activa tiene aria-current", async () => {
    const { agregarTarea } = await import("@/lib/control-directo/tareas");

    // Añadir tareas ANTES de renderizar
    act(() => {
      agregarTarea("Tarea activa");
      agregarTarea("Tarea cola 1");
      agregarTarea("Tarea cola 2");
    });

    renderConTareas();

    await waitFor(() => {
      expect(screen.getByText("Tareas")).toBeTruthy();
    });

    // Verificar 3 filas
    const lista = screen.getByRole("list", { name: "En curso" });
    const itemsCurso = within(lista).getAllByRole("listitem");
    expect(itemsCurso).toHaveLength(1);
    expect(itemsCurso[0].getAttribute("aria-current")).toBe("true");
    expect(itemsCurso[0].textContent).toContain("Tarea activa");

    const listaCola = screen.getByRole("list", { name: "En cola" });
    const itemsCola = within(listaCola).getAllByRole("listitem");
    expect(itemsCola).toHaveLength(2);
    expect(itemsCola[0].textContent).toContain("Tarea cola 1");
    expect(itemsCola[1].textContent).toContain("Tarea cola 2");
  });

  it("pulsar Terminar la pasa a hechas y activa la siguiente", async () => {
    const { agregarTarea } = await import("@/lib/control-directo/tareas");

    act(() => {
      agregarTarea("Primera");
      agregarTarea("Segunda");
      agregarTarea("Tercera");
    });

    renderConTareas();

    await waitFor(() => {
      expect(screen.getByText("Tareas")).toBeTruthy();
    });

    // La activa es "Primera"
    const listaCurso = screen.getByRole("list", { name: "En curso" });
    expect(within(listaCurso).getByText("Primera")).toBeTruthy();

    // Pulsar Terminar en la tarea activa
    const botonTerminar = within(listaCurso).getByRole("button", { name: /Terminar: Primera/ });
    act(() => {
      fireEvent.click(botonTerminar);
    });

    await waitFor(() => {
      // Ahora la activa debe ser "Segunda"
      const nuevaCurso = screen.getByRole("list", { name: "En curso" });
      expect(within(nuevaCurso).getByText("Segunda")).toBeTruthy();
    });

    // Y "Primera" debe estar en Hechas
    const listaHechas = screen.getByRole("list", { name: "Hechas" });
    expect(within(listaHechas).getByText("Primera")).toBeTruthy();

    // La cola debe tener solo "Tercera"
    const listaCola = screen.getByRole("list", { name: "En cola" });
    const itemsCola = within(listaCola).getAllByRole("listitem");
    expect(itemsCola).toHaveLength(1);
    expect(itemsCola[0].textContent).toContain("Tercera");
  });

  it("sin tareas no se pinta la sección", () => {
    renderConTareas();
    expect(screen.queryByText("Tareas")).toBeNull();
    expect(screen.queryByText("En curso")).toBeNull();
    expect(screen.queryByText("En cola")).toBeNull();
    expect(screen.queryByText("Hechas")).toBeNull();
  });

  it("activar una tarea de cola la pone activa y la activa pasa a cola", async () => {
    const { agregarTarea } = await import("@/lib/control-directo/tareas");

    act(() => {
      agregarTarea("Activa inicial");
      agregarTarea("En cola 1");
      agregarTarea("En cola 2");
    });

    renderConTareas();

    await waitFor(() => {
      expect(screen.getByText("Tareas")).toBeTruthy();
    });

    // Activar "En cola 1"
    const listaCola = screen.getByRole("list", { name: "En cola" });
    const botonActivar = within(listaCola).getByRole("button", { name: /Activar: En cola 1/ });
    act(() => {
      fireEvent.click(botonActivar);
    });

    await waitFor(() => {
      const listaCurso = screen.getByRole("list", { name: "En curso" });
      expect(within(listaCurso).getByText("En cola 1")).toBeTruthy();
      expect(within(listaCurso).getByRole("listitem").getAttribute("aria-current")).toBe("true");
    });

    // La anterior activa debe estar ahora en cola
    const nuevaCola = screen.getByRole("list", { name: "En cola" });
    const itemsCola = within(nuevaCola).getAllByRole("listitem");
    const textos = itemsCola.map((i) => i.textContent);
    expect(textos.some((t) => t?.includes("Activa inicial"))).toBe(true);
  });

  it("descartar una tarea de cola la quita", async () => {
    const { agregarTarea } = await import("@/lib/control-directo/tareas");

    act(() => {
      agregarTarea("Activa");
      agregarTarea("Para descartar");
      agregarTarea("Otra en cola");
    });

    renderConTareas();

    await waitFor(() => {
      expect(screen.getByText("Tareas")).toBeTruthy();
    });

    const listaCola = screen.getByRole("list", { name: "En cola" });
    const botonDescartar = within(listaCola).getByRole("button", { name: /Descartar: Para descartar/ });
    act(() => {
      fireEvent.click(botonDescartar);
    });

    await waitFor(() => {
      const nuevaCola = screen.getByRole("list", { name: "En cola" });
      const items = within(nuevaCola).getAllByRole("listitem");
      expect(items).toHaveLength(1);
      expect(items[0].textContent).toContain("Otra en cola");
    });
  });

  it("descartar la activa pide confirmación y pasa la siguiente a activa", async () => {
    const { agregarTarea } = await import("@/lib/control-directo/tareas");

    act(() => {
      agregarTarea("Activa para descartar");
      agregarTarea("Siguiente en cola");
    });

    renderConTareas();

    await waitFor(() => {
      expect(screen.getByText("Tareas")).toBeTruthy();
    });

    const listaCurso = screen.getByRole("list", { name: "En curso" });
    const botonDescartar = within(listaCurso).getByRole("button", { name: /Descartar: Activa para descartar/ });
    act(() => {
      fireEvent.click(botonDescartar);
    });

    // Debe aparecer confirmación
    await waitFor(() => {
      expect(screen.getByText("¿Descartar la tarea activa?")).toBeTruthy();
    });

    // Confirmar
    const botonSi = screen.getByRole("button", { name: /Sí/ });
    act(() => {
      fireEvent.click(botonSi);
    });

    await waitFor(() => {
      const nuevaCurso = screen.getByRole("list", { name: "En curso" });
      expect(within(nuevaCurso).getByText("Siguiente en cola")).toBeTruthy();
    });
  });

  it("muestra notas de la app y permite borrarlas", async () => {
    const { agregarNota } = await import("@/lib/control-directo/notas-app");

    act(() => {
      agregarNota("MiApp", "Nota 1");
      agregarNota("MiApp", "Nota 2");
    });

    // Renderizar con tareas para que se vea la sección
    const { agregarTarea } = await import("@/lib/control-directo/tareas");
    act(() => {
      agregarTarea("Tarea de prueba");
    });

    render(<TareasCaja appNombre="MiApp" />);

    await waitFor(() => {
      expect(screen.getByText("Tareas")).toBeTruthy();
    });

    // Abrir panel de notas
    const botonNotas = screen.getByRole("button", { name: /Notas de esta app/ });
    act(() => {
      fireEvent.click(botonNotas);
    });

    await waitFor(() => {
      expect(screen.getByText("Nota 2")).toBeTruthy(); // más reciente primero
      expect(screen.getByText("Nota 1")).toBeTruthy();
    });

    // Borrar la primera nota (Nota 2)
    const botonBorrar = screen.getByRole("button", { name: /Borrar nota 1/ });
    act(() => {
      fireEvent.click(botonBorrar);
    });

    await waitFor(() => {
      expect(screen.queryByText("Nota 2")).toBeNull();
      expect(screen.getByText("Nota 1")).toBeTruthy();
    });
  });
});