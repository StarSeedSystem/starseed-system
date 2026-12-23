import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { AppearanceProvider, useAppearance } from "@/context/appearance-context";
import { leerMenusPropios } from "@/lib/estilos/menus/propios";
import { useEstiloMenu } from "../capa-menu";
import { ContenidoEstilos } from "../galeria-estilos";

function Testigo() {
  const { config } = useAppearance();
  const anchor = useEstiloMenu("anchor"), zenith = useEstiloMenu("zenith");
  return <output data-testid="t">{JSON.stringify({ e: config.estilos ?? null, anchor: anchor?.estilo.id ?? null, zenith: zenith?.estilo.id ?? null })}</output>;
}
const leer = () => JSON.parse(screen.getByTestId("t").textContent!);
const abrir = (p: "menus" | "transparencia" | "tonos") => render(<AppearanceProvider><Testigo /><ContenidoEstilos inicial={p} /></AppearanceProvider>);

describe("ventana Estilos", () => {
  beforeEach(() => window.localStorage.clear());

  it("viste los cuatro menús, luego solo uno, y vuelve al de siempre", async () => {
    abrir("menus");
    expect(leer()).toMatchObject({ anchor: null, zenith: null });
    fireEvent.click(await screen.findByRole("button", { name: /^Neón/ }));
    await waitFor(() => expect(leer()).toMatchObject({ anchor: "menu-neon", zenith: "menu-neon" }));
    fireEvent.click(screen.getByRole("radio", { name: /Abajo/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Papel/ }));
    await waitFor(() => expect(leer()).toMatchObject({ anchor: "menu-papel", zenith: "menu-neon" }));
    fireEvent.click(screen.getByRole("button", { name: /^StarSeed/ }));
    await waitFor(() => expect(leer()).toMatchObject({ anchor: null, zenith: "menu-neon" }));
  });

  it("personalizar guarda un estilo propio y lo pone", async () => {
    abrir("menus");
    fireEvent.click((await screen.findAllByRole("button", { name: /Personalizar/ }))[0]);
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Mi niebla" } });
    fireEvent.click(screen.getByRole("button", { name: /Guardar y usar/ }));
    await waitFor(() => expect(leerMenusPropios()[0]?.nombre).toBe("Mi niebla"));
    expect(leer().zenith).toBe(leerMenusPropios()[0].id);
  });

  it("la transparencia y el tono se guardan juntos en el material", async () => {
    const v = abrir("transparencia");
    fireEvent.click(await screen.findByRole("button", { name: /^Agua/ }));
    await waitFor(() => expect(leer().e.material).toBe("agua:serie:serie"));
    fireEvent.click(within(v.container).getByRole("button", { name: /^StarSeed/ }));
    await waitFor(() => expect(leer().e?.material).toBeUndefined());
  });

  it("fuera del proveedor de apariencia un menú no lleva estilo", () => {
    function Suelto() { return <i data-testid="s">{String(useEstiloMenu("logic"))}</i>; }
    render(<Suelto />);
    expect(screen.getByTestId("s").textContent).toBe("null");
  });
});
