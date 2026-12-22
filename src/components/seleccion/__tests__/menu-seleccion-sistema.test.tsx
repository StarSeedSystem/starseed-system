import { act, cleanup, createEvent, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";

const push = vi.fn();
const speak = vi.fn();
const ruta = vi.hoisted(() => ({ actual: "/" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => ruta.actual }));
vi.mock("@/components/aurora/aurora-provider", () => ({
  useAurora: () => ({ speak, activePersonality: undefined }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));

import { MenuSeleccionSistema } from "../menu-seleccion-sistema";
import { MenuTexto } from "@/components/traduccion/menu-texto";
import { getSaved } from "@/lib/library-store";
import { tomarTextoPendiente } from "@/lib/seleccion/puente-astraura";
import { agregarResaltado, leerResaltados } from "@/lib/seleccion/resaltados";
import { toast } from "sonner";

const RECT = { top: 120, bottom: 140, left: 40, right: 240, width: 200, height: 20, x: 40, y: 120, toJSON: () => ({}) };

beforeEach(() => {
  push.mockReset();
  speak.mockReset();
  vi.mocked(toast.success).mockClear();
  vi.mocked(toast.error).mockClear();
  vi.mocked(toast.message).mockClear();
  ruta.actual = "/";
  window.history.replaceState(null, "", "/");
  localStorage.clear();
  tomarTextoPendiente();
  // jsdom no calcula cajas: se fija una para que el menú sepa dónde ponerse.
  (Range.prototype as unknown as { getBoundingClientRect: () => typeof RECT }).getBoundingClientRect = () => RECT;
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined), readText: vi.fn().mockResolvedValue("PEGADO") },
  });
  Object.defineProperty(navigator, "share", { configurable: true, value: vi.fn().mockResolvedValue(undefined) });
});

afterEach(() => {
  cleanup();
  document.body.textContent = "";
  document.getSelection()?.removeAllRanges();
});

function seleccionarParrafo(texto = "La malla cristalina une las neuronas") {
  const p = document.createElement("p");
  p.textContent = texto;
  document.body.append(p);
  const rango = document.createRange();
  rango.selectNodeContents(p);
  const sel = document.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(rango);
  act(() => {
    document.dispatchEvent(new Event("selectionchange"));
  });
  return p;
}

async function menuAbierto() {
  return screen.findByRole("menu", { name: "Acciones del texto seleccionado" }, { timeout: 1500 });
}

describe("MenuSeleccionSistema", () => {
  it("no pinta nada sin selección", () => {
    render(<MenuSeleccionSistema />);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("al seleccionar texto de lectura pinta el menú con sus acciones y sin Cortar/Pegar", async () => {
    render(<MenuSeleccionSistema />);
    seleccionarParrafo();
    const menu = await menuAbierto();
    for (const nombre of ["Copiar", "Guardar en Biblioteca", "Compartir", "Conversar con Astraura", "Investigar en el navegador"]) {
      expect(menu.querySelector(`[aria-label="${nombre}"]`)).not.toBeNull();
    }
    expect(menu.querySelector('[aria-label="Cortar"]')).toBeNull();
    expect(menu.querySelector('[aria-label="Pegar"]')).toBeNull();
    expect(menu.querySelectorAll('button[role="menuitem"]').length).toBeGreaterThanOrEqual(6);
  });

  it("sus botones no roban el foco: el mousedown se cancela", async () => {
    render(<MenuSeleccionSistema />);
    seleccionarParrafo();
    const menu = await menuAbierto();
    const boton = menu.querySelector('[aria-label="Copiar"]') as HTMLElement;
    const evento = createEvent.mouseDown(boton);
    fireEvent(boton, evento);
    expect(evento.defaultPrevented).toBe(true);
    expect(document.getSelection()?.toString()).toContain("malla cristalina");
  });

  it("Copiar escribe en el portapapeles y cierra", async () => {
    render(<MenuSeleccionSistema />);
    seleccionarParrafo();
    const menu = await menuAbierto();
    fireEvent.click(menu.querySelector('[aria-label="Copiar"]') as HTMLElement);
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith("La malla cristalina une las neuronas"));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("Guardar en Biblioteca guarda el fragmento completo", async () => {
    render(<MenuSeleccionSistema />);
    seleccionarParrafo();
    const menu = await menuAbierto();
    fireEvent.click(menu.querySelector('[aria-label="Guardar en Biblioteca"]') as HTMLElement);
    const guardados = getSaved();
    expect(guardados).toHaveLength(1);
    expect(guardados[0]).toMatchObject({ kind: "texto", content: "La malla cristalina une las neuronas" });
  });

  it("Conversar con Astraura deja el texto citado para el chat", async () => {
    render(<MenuSeleccionSistema />);
    seleccionarParrafo("Una duda");
    const menu = await menuAbierto();
    fireEvent.click(menu.querySelector('[aria-label="Conversar con Astraura"]') as HTMLElement);
    expect(tomarTextoPendiente()).toBe("> Una duda\n\n");
  });

  it("Investigar abre el navegador de StarSeed con la búsqueda", async () => {
    render(<MenuSeleccionSistema />);
    seleccionarParrafo("cuarzo piezoeléctrico");
    const menu = await menuAbierto();
    fireEvent.click(menu.querySelector('[aria-label="Investigar en el navegador"]') as HTMLElement);
    expect(push).toHaveBeenCalledWith("/navegador?q=cuarzo%20piezoel%C3%A9ctrico");
  });

  it("Compartir usa navigator.share", async () => {
    render(<MenuSeleccionSistema />);
    seleccionarParrafo("Para compartir");
    const menu = await menuAbierto();
    fireEvent.click(menu.querySelector('[aria-label="Compartir"]') as HTMLElement);
    await waitFor(() => expect(navigator.share).toHaveBeenCalled());
  });

  it("«Más» ofrece Leer en voz alta y Seleccionar todo, y leer llama a la voz", async () => {
    render(<MenuSeleccionSistema />);
    seleccionarParrafo("Leer esto");
    const menu = await menuAbierto();
    fireEvent.click(menu.querySelector('[aria-label="Más acciones"]') as HTMLElement);
    const leer = await screen.findByRole("menuitem", { name: "Leer en voz alta" });
    expect(screen.getByRole("menuitem", { name: "Seleccionar todo" })).toBeInTheDocument();
    fireEvent.click(leer);
    expect(speak).toHaveBeenCalledWith("Leer esto", undefined);
  });

  it("Escape lo cierra sin deshacer la selección", async () => {
    render(<MenuSeleccionSistema />);
    seleccionarParrafo();
    await menuAbierto();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.getSelection()?.toString()).toContain("malla");
  });

  it("un clic fuera lo cierra", async () => {
    render(<MenuSeleccionSistema />);
    seleccionarParrafo();
    await menuAbierto();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("el scroll lo cierra", async () => {
    render(<MenuSeleccionSistema />);
    seleccionarParrafo();
    await menuAbierto();
    fireEvent.scroll(document);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("en un campo editable salen Cortar y Pegar, y Pegar inserta el portapapeles", async () => {
    render(<MenuSeleccionSistema />);
    const campo = document.createElement("textarea");
    campo.value = "texto del campo";
    document.body.append(campo);
    campo.focus();
    campo.setSelectionRange(0, 5);
    act(() => {
      document.dispatchEvent(new Event("selectionchange"));
    });
    const menu = await menuAbierto();
    expect(menu.querySelector('[aria-label="Cortar"]')).not.toBeNull();
    const pegar = menu.querySelector('[aria-label="Pegar"]') as HTMLElement;
    expect(pegar).not.toBeNull();
    fireEvent.click(pegar);
    await waitFor(() => expect(campo.value).toBe("PEGADO del campo"));
  });

  it("un campo de contraseña no abre menú", async () => {
    render(<MenuSeleccionSistema />);
    const clave = document.createElement("input");
    clave.type = "password";
    clave.value = "secreto123";
    document.body.append(clave);
    clave.focus();
    clave.setSelectionRange(0, 6);
    act(() => {
      document.dispatchEvent(new Event("selectionchange"));
    });
    await new Promise((r) => setTimeout(r, 300));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("las mismas acciones aparecen en el menú del clic derecho", async () => {
    render(
      <>
        <MenuSeleccionSistema />
        <MenuTexto />
      </>,
    );
    const p = seleccionarParrafo("Texto con clic derecho");
    fireEvent.contextMenu(p);
    const menu = await screen.findByRole("menu", { name: "Menú del texto" });
    expect(menu).toHaveTextContent("Copiar");
    expect(menu).toHaveTextContent("Guardar en Biblioteca");
    expect(menu).toHaveTextContent("Conversar con Astraura");
    expect(menu).toHaveTextContent("Investigar en el navegador");
    // el menú flotante cede el sitio: no hay dos a la vez
    expect(screen.queryByRole("menu", { name: "Acciones del texto seleccionado" })).toBeNull();
  });

  /** Selecciona el tramo [inicio, fin) de un párrafo nuevo y pulsa «Más» › «Resaltar». */
  async function resaltarTramo(texto: string, inicio: number, fin: number) {
    const p = document.createElement("p");
    p.textContent = texto;
    document.body.append(p);
    const rango = document.createRange();
    rango.setStart(p.firstChild!, inicio);
    rango.setEnd(p.firstChild!, fin);
    const sel = document.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(rango);
    act(() => {
      document.dispatchEvent(new Event("selectionchange"));
    });
    const menu = await menuAbierto();
    fireEvent.click(menu.querySelector('[aria-label="Más acciones"]') as HTMLElement);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Resaltar" }));
  }

  it("Resaltar guarda el texto y su contexto en la ruta actual, y avisa", async () => {
    window.history.replaceState(null, "", "/biblioteca");
    render(<MenuSeleccionSistema />);
    // «malla » con el espacio final: se guarda recortado y el espacio pasa al contexto.
    await resaltarTramo("La malla cristalina", 3, 9);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Resaltado guardado"));
    expect(leerResaltados(localStorage, "/biblioteca")).toEqual([
      expect.objectContaining({ texto: "malla", antes: "La ", despues: " cristalina", color: "amarillo" }),
    ]);
    expect(leerResaltados(localStorage, "/")).toEqual([]);
  });

  it("el segundo resaltado de la ruta usa otro color y repetir uno no lo duplica", async () => {
    render(<MenuSeleccionSistema />);
    await resaltarTramo("Primera idea", 0, 7);
    await resaltarTramo("Segunda idea", 0, 7);
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(2));
    await resaltarTramo("Segunda idea", 0, 7);
    await waitFor(() => expect(toast.message).toHaveBeenCalledWith("Ese texto ya estaba resaltado"));
    expect(leerResaltados(localStorage, "/").map((r) => r.color)).toEqual(["amarillo", "verde"]);
  });

  it("si el almacén está lleno no dice que guardó", async () => {
    render(<MenuSeleccionSistema />);
    const espia = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("lleno", "QuotaExceededError");
    });
    try {
      await resaltarTramo("Sin sitio", 0, 3);
      await waitFor(() => expect(toast.error).toHaveBeenCalled());
      expect(toast.success).not.toHaveBeenCalled();
    } finally {
      espia.mockRestore();
    }
  });

  it.each([false, true])("dentro de un textarea (solo lectura: %s) no sale Resaltar", async (soloLectura) => {
    render(<MenuSeleccionSistema />);
    const campo = document.createElement("textarea");
    campo.value = "texto del campo";
    campo.readOnly = soloLectura;
    document.body.append(campo);
    campo.focus();
    campo.setSelectionRange(0, 5);
    act(() => {
      document.dispatchEvent(new Event("selectionchange"));
    });
    const menu = await menuAbierto();
    fireEvent.click(menu.querySelector('[aria-label="Más acciones"]') as HTMLElement);
    expect(await screen.findByRole("menuitem", { name: "Seleccionar todo" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Resaltar" })).toBeNull();
  });

  it("pinta los resaltados al montar y, al cambiar de ruta, solo los de la nueva", () => {
    class ResaltadoFalso extends Set<Range> {}
    const highlights = new Map<string, ResaltadoFalso>();
    vi.stubGlobal("CSS", { highlights, Highlight: ResaltadoFalso });
    try {
      const p = document.createElement("p");
      p.textContent = "uno dos";
      document.body.append(p);
      const datos = { antes: "", despues: "", color: "amarillo" } as const;
      agregarResaltado(localStorage, "/", { ...datos, texto: "uno" }, 1);
      agregarResaltado(localStorage, "/otra", { ...datos, texto: "dos" }, 2);
      const pintados = () => [...(highlights.get("starseed-resaltado-amarillo") ?? [])].map((r) => r.toString());

      const { rerender } = render(<MenuSeleccionSistema />);
      expect(pintados()).toEqual(["uno"]);

      window.history.replaceState(null, "", "/otra");
      ruta.actual = "/otra";
      rerender(<MenuSeleccionSistema />);
      expect(pintados()).toEqual(["dos"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
