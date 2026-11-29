/**
 * RAD1129 — la lista del radar POR APARATO con la escena real de la captura: una fila por aparato (nunca
 * N filas iguales), con neurona, sistema, cuenta, perfil activo, estado y mejor calidad; «Antenas (n)»
 * despliega cada medio con su calidad, distancia y posición.
 */
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { AHORA } from "@/lib/senales/__fixtures__/vivo";
import { agruparPorAparato } from "@/lib/network/agrupar-por-aparato";
import { escenaRad1129 } from "@/lib/network/__tests__/fixtures-rad1129";
import { ListaSenales } from "../lista-senales";

afterEach(() => cleanup());

function pintar(seleccionId: string | null = null) {
  const e = escenaRad1129();
  const grupos = agruparPorAparato(e.senales, { ...e.contexto, ahora: AHORA });
  const onSeleccionar = vi.fn();
  render(
    <ListaSenales grupos={grupos} vivo={e.vivo} etiquetaYo="Chrome 156 · localhost:9002" ahora={AHORA}
      seleccionId={seleccionId} apuntadaId={null} onSeleccionar={onSeleccionar} onApuntar={() => undefined} />,
  );
  const lista = screen.getByRole("list", { name: "Aparatos detectados" });
  const filas = within(lista).getAllByRole("button", { expanded: false }).concat(within(lista).queryAllByRole("button", { expanded: true }));
  return { grupos, onSeleccionar, lista, filas };
}

describe("ListaSenales · por aparato", () => {
  test("8 filas (Tú + 6 aparatos + 1 sin identificar) para 15 señales; ninguna repetida", () => {
    const { filas } = pintar();
    expect(filas).toHaveLength(8);
    expect(screen.queryByText("Neurona de tu cuenta en esta red")).not.toBeInTheDocument();
    expect(screen.getAllByText("Aparato sin identificar")).toHaveLength(1);
    expect(screen.getAllByText("Maggabox")).toHaveLength(1);
  });

  test("«Tú» arriba con su perfil activo (nombre y @usuario) y sus medios", () => {
    const { lista } = pintar();
    const yo = within(lista).getAllByRole("button")[0];
    expect(yo).toHaveTextContent("MaggaBook");
    expect(yo).toHaveTextContent("tú");
    expect(yo).toHaveTextContent("Maggasukha Kumbhamakara Vistāradvādaśa");
    expect(yo).toHaveTextContent("@maggasukha");
    expect(yo).toHaveTextContent("Medios (2)");
  });

  test("cada fila dice sistema, cuenta, estado y cuántas antenas tiene", () => {
    pintar();
    const phone = screen.getByRole("button", { name: /Maggaphone/ });
    expect(phone).toHaveTextContent("Android · móvil");
    expect(phone).toHaveTextContent("Tu cuenta");
    expect(phone).toHaveTextContent("en línea");
    expect(phone).toHaveTextContent("Antenas (3)");
    expect(screen.getByRole("button", { name: /Red externa/ })).toHaveTextContent("Sin cuenta StarSeed");
    expect(screen.getByRole("button", { name: /MaggaBook · macOS/ })).not.toHaveTextContent("@aparato-");
  });

  test("«Antenas (n)» despliega cada medio con calidad, distancia y posición; una antena abre su ficha", () => {
    const { onSeleccionar, grupos } = pintar();
    fireEvent.click(screen.getByRole("button", { name: /Maggaphone/ }));
    const phone = grupos.find((g) => g.nombre === "Maggaphone")!;
    expect(onSeleccionar).toHaveBeenCalledWith(phone.id);
    const panel = screen.getByRole("list", { name: "Antenas de Maggaphone" });
    const antenas = within(panel).getAllByRole("button");
    expect(antenas).toHaveLength(3);
    expect(panel).toHaveTextContent("Bluetooth LE");
    expect(panel).toHaveTextContent("≈1 m");
    expect(panel).toHaveTextContent("estimada por RF");
    expect(panel).toHaveTextContent("Wi-Fi / LAN (IP)");
    expect(panel).toHaveTextContent("sin posición");
    fireEvent.click(within(panel).getByRole("button", { name: /^Bluetooth LE/ }));
    expect(onSeleccionar).toHaveBeenLastCalledWith("ble-directo:p1");
  });

  test("elegido desde el mapa, su fila llega abierta", () => {
    const e = escenaRad1129();
    const id = agruparPorAparato(e.senales, e.contexto).find((g) => g.nombre === "Maggabox")!.id;
    pintar(id);
    expect(screen.getByRole("button", { name: /Maggabox/, expanded: true })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Antenas de Maggabox" })).toBeInTheDocument();
  });

  test("objetivos táctiles de al menos 44 px y foco visible en filas y antenas", () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: /Maggabox/ }));
    for (const b of screen.getAllByRole("button")) {
      expect(b.className).toMatch(/min-h-\[44px\]/);
      expect(b.className).toMatch(/focus-visible:ring-2/);
    }
  });
});
