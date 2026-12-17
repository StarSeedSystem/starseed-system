/**
 * Controles de la barra del mapa: tipo de vista, filtro por familia de antena (con su recuento real),
 * filtro «de quién» (todas / mi cuenta / otras / sin cuenta) con «ocultar desconectados», eje de altura,
 * cámara, etiquetas y giro. Son botones con estado: cada uno dice si está activo con aria-pressed y
 * solo llama a su callback; nada toca los datos.
 */
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { FAMILIAS, MODOS_ALTURA, type ResumenMapa } from "@/lib/senales/mapa-3d";
import { ETIQUETA_CUENTA, FILTROS_CUENTA, type FiltroCuenta } from "@/lib/senales/tipos-vivo";
import { ControlesVista3D, FiltrosCuenta, FiltrosFamilia, SelectorVista } from "../barra-mapa";

afterEach(() => cleanup());

const resumen = (o: Partial<ResumenMapa["porFamilia"]> = {}, total = 9): Pick<ResumenMapa, "total" | "porFamilia"> & ResumenMapa =>
  ({ total, porFamilia: { lora: 3, relay: 1, account: 2, ip: 1, ble: 2, serial: 0, ...o }, porCuenta: { todas: total, propia: 2, otra: 1, ninguna: 6 } } as ResumenMapa);

describe("SelectorVista", () => {
  it("marca la vista activa y avisa de la elegida (Mapa 3D / Plano)", () => {
    const onVista = vi.fn();
    const { rerender } = render(<SelectorVista vista="3d" onVista={onVista} />);
    expect(screen.getByRole("button", { name: /Mapa 3D/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Plano/ })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: /Plano/ }));
    expect(onVista).toHaveBeenCalledWith("plano");
    rerender(<SelectorVista vista="plano" onVista={onVista} />);
    expect(screen.getByRole("button", { name: /Plano/ })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: /Mapa 3D/ }));
    expect(onVista).toHaveBeenLastCalledWith("3d");
  });
});

describe("FiltrosFamilia (Todas · LoRa · Relé · Cuenta · Wi-Fi/IP · Bluetooth · USB)", () => {
  it("hay un botón por familia con su recuento real, y «Todas» con el total", () => {
    render(<FiltrosFamilia resumen={resumen()} ocultas={[]} onFamilia={vi.fn()} onTodas={vi.fn()} />);
    const grupo = screen.getByRole("group", { name: "Filtrar por familia de antena" });
    expect(within(grupo).getByRole("button", { name: /Todas \(9\)/ })).toHaveAttribute("aria-pressed", "true");
    // una por familia conocida (más «Todas»)
    expect(within(grupo).getAllByRole("button")).toHaveLength(FAMILIAS.length + 1);
    expect(within(grupo).getByTitle(/Ocultar: .*LoRa/i)).toHaveTextContent("3");
  });

  it("clic en una familia la alterna; clic en «Todas» las vuelve a mostrar", () => {
    const onFamilia = vi.fn();
    const onTodas = vi.fn();
    render(<FiltrosFamilia resumen={resumen()} ocultas={["ble", "serial"]} onFamilia={onFamilia} onTodas={onTodas} />);
    const grupo = screen.getByRole("group", { name: "Filtrar por familia de antena" });
    expect(within(grupo).getByRole("button", { name: /Todas/ })).toHaveAttribute("aria-pressed", "false");
    // las ocultas ofrecen «Mostrar», las visibles «Ocultar»
    const ble = within(grupo).getByTitle(/Mostrar: .*Bluetooth/i);
    expect(ble).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(ble);
    expect(onFamilia).toHaveBeenCalledWith("ble");
    fireEvent.click(within(grupo).getByTitle(/Ocultar: .*LoRa/i));
    expect(onFamilia).toHaveBeenLastCalledWith("lora");
    fireEvent.click(within(grupo).getByRole("button", { name: /Todas/ }));
    expect(onTodas).toHaveBeenCalledTimes(1);
  });

  it("una familia sin señales sigue disponible y enseña 0 (no se esconde ni se inventa)", () => {
    render(<FiltrosFamilia resumen={resumen({ serial: 0 })} ocultas={[]} onFamilia={vi.fn()} onTodas={vi.fn()} />);
    const serie = screen.getByTitle(/Ocultar: .*(USB|serie)/i);
    expect(serie).toHaveTextContent("0");
  });

  it("con todo oculto y recuentos a cero no revienta", () => {
    render(<FiltrosFamilia resumen={resumen({ lora: 0, relay: 0, account: 0, ip: 0, ble: 0, serial: 0 }, 0)} ocultas={[...FAMILIAS]} onFamilia={vi.fn()} onTodas={vi.fn()} />);
    expect(screen.getByRole("button", { name: /Todas \(0\)/ })).toHaveAttribute("aria-pressed", "false");
  });
});

describe("FiltrosCuenta (de quién: todos · mi cuenta · otras · sin cuenta)", () => {
  const porCuenta: Record<FiltroCuenta, number> = { todas: 9, propia: 2, otra: 1, ninguna: 6 };

  it("un botón por clase de cuenta con su recuento; el activo va marcado", () => {
    render(<FiltrosCuenta porCuenta={porCuenta} cuenta="propia" onCuenta={vi.fn()} ocultarDesconectados={false} desconectados={0} onDesconectados={vi.fn()} />);
    const grupo = screen.getByRole("group", { name: "Filtrar por cuenta" });
    for (const c of FILTROS_CUENTA) {
      const b = within(grupo).getByRole("button", { name: new RegExp(`^${ETIQUETA_CUENTA[c]}\\s*${porCuenta[c]}$`) });
      expect(b).toHaveAttribute("aria-pressed", String(c === "propia"));
    }
  });

  it.each<FiltroCuenta>(["todas", "propia", "otra", "ninguna"])("elegir «%s» avisa con ese valor", (c) => {
    const onCuenta = vi.fn();
    render(<FiltrosCuenta porCuenta={porCuenta} cuenta="todas" onCuenta={onCuenta} ocultarDesconectados={false} desconectados={0} onDesconectados={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${ETIQUETA_CUENTA[c]}\\s*${porCuenta[c]}$`) }));
    expect(onCuenta).toHaveBeenCalledWith(c);
  });

  it("«Ocultar desconectados» solo aparece si hay desconectados, enseña cuántos y alterna", () => {
    const onDesconectados = vi.fn();
    const { rerender } = render(<FiltrosCuenta porCuenta={porCuenta} cuenta="todas" onCuenta={vi.fn()} ocultarDesconectados={false} desconectados={0} onDesconectados={onDesconectados} />);
    expect(screen.queryByRole("button", { name: /Ocultar desconectados/ })).toBeNull();
    rerender(<FiltrosCuenta porCuenta={porCuenta} cuenta="todas" onCuenta={vi.fn()} ocultarDesconectados={false} desconectados={3} onDesconectados={onDesconectados} />);
    const b = screen.getByRole("button", { name: /Ocultar desconectados\s*3/ });
    expect(b).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(b);
    expect(onDesconectados).toHaveBeenCalledTimes(1);
    rerender(<FiltrosCuenta porCuenta={porCuenta} cuenta="todas" onCuenta={vi.fn()} ocultarDesconectados desconectados={3} onDesconectados={onDesconectados} />);
    expect(screen.getByRole("button", { name: /Ocultar desconectados/ })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("ControlesVista3D (altura, cámara, etiquetas, giro)", () => {
  function pintar(o: Partial<React.ComponentProps<typeof ControlesVista3D>> = {}) {
    const p = { altura: "calidad" as const, onAltura: vi.fn(), etiquetas: "seleccion" as const, onEtiquetas: vi.fn(), girar: false, onGirar: vi.fn(), reducido: false, onCamara: vi.fn(), ...o };
    render(<ControlesVista3D {...p} />);
    return p;
  }

  it("un botón por eje de altura, el activo marcado, y cada clic avisa de su modo", () => {
    const p = pintar({ altura: "frescura" });
    const grupo = screen.getByRole("group", { name: "Qué significa la altura" });
    expect(within(grupo).getAllByRole("button")).toHaveLength(MODOS_ALTURA.length);
    for (const m of MODOS_ALTURA) {
      const b = within(grupo).getByRole("button", { name: m.etiqueta });
      expect(b).toHaveAttribute("aria-pressed", String(m.id === "frescura"));
      fireEvent.click(b);
      expect(p.onAltura).toHaveBeenLastCalledWith(m.id);
    }
  });

  it("Recentrar y Desde arriba piden la cámara inclinada y la cenital", () => {
    const p = pintar();
    fireEvent.click(screen.getByRole("button", { name: /Recentrar/ }));
    expect(p.onCamara).toHaveBeenLastCalledWith("inclinada");
    fireEvent.click(screen.getByRole("button", { name: /Desde arriba/ }));
    expect(p.onCamara).toHaveBeenLastCalledWith("cenital");
  });

  it("Etiquetas alterna entre «seleccion» y «todas»", () => {
    const p = pintar({ etiquetas: "seleccion" });
    const b = screen.getByRole("button", { name: /Etiquetas/ });
    expect(b).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(b);
    expect(p.onEtiquetas).toHaveBeenLastCalledWith("todas");
    cleanup();
    const q = pintar({ etiquetas: "todas" });
    expect(screen.getByRole("button", { name: /Etiquetas/ })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: /Etiquetas/ }));
    expect(q.onEtiquetas).toHaveBeenLastCalledWith("seleccion");
  });

  it("Girar alterna; con «reducir movimiento» el botón no existe (no se ofrece algo que se ignora)", () => {
    const p = pintar({ girar: true });
    const b = screen.getByRole("button", { name: /Girar/ });
    expect(b).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(b);
    expect(p.onGirar).toHaveBeenCalledTimes(1);
    cleanup();
    pintar({ reducido: true });
    expect(screen.queryByRole("button", { name: /Girar/ })).toBeNull();
  });
});
