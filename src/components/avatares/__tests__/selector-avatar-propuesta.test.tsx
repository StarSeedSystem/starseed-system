// @vitest-environment jsdom
/**
 * Pruebas del selector de avatar con propuesta (AV1214A / BKL1214).
 * Comprueba que sin permiso directo pero con derecho a proponer (entidades con gobierno democrático),
 * aparece PropuestaAvatar y muestra el texto nuevo "Puedes proponer el cambio".
 */
import * as React from "react";
import { act, fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import SelectorAvatar3d from "../selector-avatar-3d";
import { saveAdnToLibrary } from "@/lib/avatares/adaptadores/almacen-adn";
import { adnDePlantilla } from "@/lib/avatares/plantillas";
import { AppearanceProvider } from "@/context/appearance-context";

vi.mock("../avatar-vivo", () => ({
  AvatarVivo: (p: { adn?: { nombre: string } }) => <div data-testid="avatar-vivo">{p.adn?.nombre || "Avatar"}</div>,
}));

const montar = (ui: React.ReactElement) => render(<AppearanceProvider>{ui}</AppearanceProvider>);

describe("SelectorAvatar3d · Propuesta de avatar", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("en una página democrática sin permiso directo muestra PropuestaAvatar", async () => {
    const dueno = { tipo: "pagina" as const, id: "pagina-democratica" };
    await saveAdnToLibrary(adnDePlantilla("arla", dueno, "adn-1")!, "publico");

    const onProponer = vi.fn();
    montar(
      <SelectorAvatar3d
        entityId="pagina-democratica"
        entityKind="pagina"
        rol="colaborador"
        gobierno="democratico"
        onChange={onProponer}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Ver opciones" }));

    await waitFor(() => {
      expect(screen.getByText("Propuesta de avatar")).toBeTruthy();
    });
  });

  it("muestra el texto nuevo cuando se puede proponer en democracia", async () => {
    const dueno = { tipo: "pagina" as const, id: "mi-pagina" };
    await saveAdnToLibrary(adnDePlantilla("arla", dueno, "adn-4")!, "publico");

    const onProponer = vi.fn();
    montar(
      <SelectorAvatar3d
        entityId="mi-pagina"
        entityKind="pagina"
        rol="colaborador"
        gobierno="democratico"
        onChange={onProponer}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Ver opciones" }));

    await waitFor(() => {
      expect(screen.getByText("Puedes proponer el cambio; se aplica al aprobarse.")).toBeTruthy();
    });
  });

  it("la cadena antigua «todavía no está disponible» ya no aparece en el flujo de propuesta democrática", async () => {
    const dueno = { tipo: "pagina" as const, id: "mi-pagina-2" };
    await saveAdnToLibrary(adnDePlantilla("arla", dueno, "adn-5")!, "publico");

    montar(
      <SelectorAvatar3d
        entityId="mi-pagina-2"
        entityKind="pagina"
        rol="colaborador"
        gobierno="democratico"
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Ver opciones" }));

    expect(screen.queryByText(/todavía no está disponible/)).toBeNull();
  });
});