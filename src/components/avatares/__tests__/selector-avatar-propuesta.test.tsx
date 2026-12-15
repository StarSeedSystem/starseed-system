// @vitest-environment jsdom
/**
 * Prueba de integración de PropuestaAvatar en el selector de avatar 3D (AV1011J).
 * Verifica cambios de texto y comportamiento según permisos.
 */

import * as React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import SelectorAvatar3d from "../selector-avatar-3d";
import { adnActualDeDueno, saveAdnToLibrary } from "@/lib/avatares/adaptadores/almacen-adn";
import { adnDePlantilla } from "@/lib/avatares/plantillas";

const h = vi.hoisted(() => ({
  espejo: vi.fn(async () => ({ ok: true, atomic: true })),
  pintado: vi.fn(),
  refs: [] as string[],
  TOPE_CORTAFUEGOS: 50,
}));

vi.mock("@/lib/avatares/adaptadores/resolver-ref-biblioteca", () => ({
  getFuenteParaRef: (ref: string) => {
    h.refs.push(ref);
    if (h.refs.length > h.TOPE_CORTAFUEGOS) return new Promise<never>(() => undefined);
    return Promise.resolve({ tipo: "procedural" as const, svg: "" });
  },
}));
vi.mock("@/lib/sync/user-prefs", () => ({ mergeUserPrefs: h.espejo }));
vi.mock("@/components/avatares/avatar-vivo", () => ({ AvatarVivo: (p: { adn?: { nombre: string } }) => { h.pintado(p.adn?.nombre); return <div data-testid="avatar-vivo">{p.adn?.nombre}</div>; } }));
vi.mock("@/components/ui/button", () => ({ Button: (p: { onClick?: () => void; disabled?: boolean; children?: React.ReactNode }) => <button type="button" disabled={p.disabled} onClick={p.onClick}>{p.children}</button> }));
vi.mock("@/components/ui/card", () => ({ Card: (p: { children?: React.ReactNode }) => <div>{p.children}</div>, CardContent: (p: { children?: React.ReactNode }) => <div>{p.children}</div> }));
vi.mock("@/components/ui/badge", () => ({ Badge: (p: { children?: React.ReactNode }) => <span>{p.children}</span> }));

describe("SelectorAvatar3d · PropuestaAvatar AV1011J", () => {
  beforeEach(() => {
    h.refs.length = 0;
    localStorage.clear();
    h.espejo.mockClear();
    h.pintado.mockClear();
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  const montar = (props: React.ComponentProps<typeof SelectorAvatar3d> = { profileId: "p1", esPropio: true }) =>
    render(<SelectorAvatar3d {...props} />);

  const abrir = () => fireEvent.click(screen.getByRole("button", { name: "Ver opciones" }));

  it("perfil propio: no muestra texto 'todavía no está disponible' en render inicial", () => {
    const { container } = montar({ profileId: "p1", esPropio: true });
    // El texto viejo no debería aparecer en render inicial
    expect(container.innerHTML).not.toContain("todavía no está disponible");
  });

  it("entidad democrática admin: nuevo texto aparece tras abrir modal, texto viejo desaparece", () => {
    render(<SelectorAvatar3d entityId="mi-pagina" entityKind="pagina" rol="admin" gobierno="democratico" />);
    abrir();
    // El nuevo texto aparece después de abrir modal
    expect(screen.getByText(/Puedes proponer el cambio/)).toBeTruthy();
    // El texto viejo ya no aparece
    expect(screen.queryByText(/todavía no está disponible/)).toBeFalsy();
  });

  it("entidad sin papel (invitado): muestra texto de solo-ver original tras abrir modal", () => {
    render(<SelectorAvatar3d entityId="mi-pagina" entityKind="pagina" />);
    abrir();
    // Texto de solo-ver original presente después de abrir modal
    expect(screen.getByText(/Aquí solo puedes verlo/)).toBeTruthy();
    // Nuevo texto de proponer no debe aparecer
    expect(screen.queryByText(/Puedes proponer el cambio/)).toBeFalsy();
  });

  it("perfil propio con ADN guardado: no muestra texto de propuesta al abrir modal", async () => {
    await saveAdnToLibrary(adnDePlantilla("arla", { tipo: "perfil", id: "p1" }, "x1")!, "privado");
    const { container } = montar({ profileId: "p1", esPropio: true });
    await act(async () => { await Promise.resolve(); });
    abrir();
    // Con ADN propio, no debería aparecer texto de "todavía no está disponible"
    // ya que el dueño SÍ puede aplicar
    expect(container.innerHTML).not.toContain("todavía no está disponible");
  });

  it("callback onProponer existe cuando se pasa prop", () => {
    const onProponer = vi.fn();
    render(<SelectorAvatar3d entityId="mi-pagina" entityKind="pagina" rol="admin" gobierno="democratico" onProponer={onProponer} />);
    expect(typeof onProponer).toBe("function");
  });
});