import * as React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Sun } from "lucide-react";
import { CabeceraMarco, ESPACIADO_MARCO } from "@/components/widgets-libres/marco-unificado";
import { DisenoAvisos } from "@/components/widgets-estilos/disenos/avisos";
import { EstiloWidgetContexto } from "@/components/widgets-estilos/contexto-estilo";
import { COMPOSICIONES } from "@/lib/widgets/estilos/catalogo";
import type { NotificationRow } from "@/lib/widget-data/os-live";

afterEach(cleanup);

const pintar = (disenoInterior: string, base: "micro" | "s" | "m" | "l", al = vi.fn()) => ({
  al,
  ...render(
    <EstiloWidgetContexto.Provider value={{ tipo: "MESSAGES", estilo: null, ajustes: { disenoInterior }, acento: null, acento2: null }}>
      <CabeceraMarco titulo="Mensajes" subtitulo="Tus charlas" icono={Sun} vivo acento="#22d3ee" base={base} espaciado={ESPACIADO_MARCO[base]} acciones={<button onClick={al}>Nuevo</button>} />
    </EstiloWidgetContexto.Provider>,
  ),
});

describe("composiciones de la cabecera", () => {
  it.each(COMPOSICIONES.map((c) => c.id))("«%s» conserva título, «en vivo» y acciones en todos los tamaños", (id) => {
    for (const base of ["s", "m", "l"] as const) {
      const { al, container } = pintar(id, base);
      expect(container.querySelector(`[data-composicion="${id}"]`)).toBeTruthy();
      expect(screen.getByRole("heading", { name: /mensajes/i })).toBeTruthy();
      expect(screen.getByRole("img", { name: "En vivo" })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Nuevo" }));
      expect(al).toHaveBeenCalledTimes(1);
      cleanup();
    }
  });

  it("en micro, y con «el de siempre», queda la cabecera de siempre", () => {
    expect(pintar("lomo", "micro").container.querySelector("[data-composicion]")).toBeNull();
    cleanup();
    expect(pintar("siempre", "m").container.querySelector("[data-composicion]")).toBeNull();
  });
});

describe("avisos de uno en uno", () => {
  const aviso = (id: string, title: string) => ({ id, title, body: null, kind: "mention", link: null, seen: false, user_id: "u", created_at: null }) as NotificationRow;

  it("deja pasar al siguiente y marca como leída la que se ve", () => {
    const leer = vi.fn();
    render(<DisenoAvisos diseno="una" avisos={[aviso("a", "Primera"), aviso("b", "Segunda")]} cuando={() => "ahora"} cabecera={null} pie={null} gota={() => null} ancho={300} alto={220} onLeer={leer} />);
    expect(screen.getByText("Primera")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /siguiente/i }));
    expect(screen.getByText("Segunda")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /leída/i }));
    expect(leer).toHaveBeenCalledWith("b");
  });
});
