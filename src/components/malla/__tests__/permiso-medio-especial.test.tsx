/** DSM1222I · Permiso de radioafición y satélite: explica antes, vale para un solo envío y no guarda nada. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { fichaDeTipo } from "@/lib/malla/conectores/fichas";
import { planificarVias, type DatoVia } from "@/lib/malla/conectores/planificador-vias";
import type { NormaMedio, PrivacidadDato, ViaViva } from "@/lib/malla/conectores/tipos";
import type { EnlaceDisponible } from "@/lib/malla/eleccion-enlace";
import { PermisoMedioEspecial, type SolicitudMedioEspecial } from "../permiso-medio-especial";

const dato = (privacidad: PrivacidadDato = "publico"): DatoVia =>
  ({ tipo: "mensaje", bytes: 50, urgencia: "normal", privacidad, destino: { uid: "B" } });
const solicitud = (p: Partial<SolicitudMedioEspecial> = {}): SolicitudMedioEspecial =>
  ({ id: "m1", norma: "radioaficion", dato: dato(), ...p });
const abrir = (s: SolicitudMedioEspecial | null) => {
  const alDecidir = vi.fn<(id: string, normas: NormaMedio[]) => void>();
  return { alDecidir, ...render(<PermisoMedioEspecial solicitud={s} alDecidir={alDecidir} />) };
};
const permitir = () => screen.getByRole("button", { name: /permitir este envío/i });
const pasosPorOndaCorta = (normasAutorizadas?: NormaMedio[]) => {
  const enlace: EnlaceDisponible = {
    id: "hf:1", tipo: "nativo", etiqueta: "hf", alcanza: { uid: "B" }, abierto: true, sinInternet: true,
    admite: { mensaje: true, archivo: true, flujo: false },
  };
  const via: ViaViva = { conectorId: "hf", enlace, ficha: fichaDeTipo("hf", enlace) };
  return planificarVias(dato(), [via], { bateria: null, coste: "libre", ajustes: { normasAutorizadas } }).pasos.length;
};

describe("PermisoMedioEspecial", () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it("sin solicitud no enseña nada", () => {
    abrir(null);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("onda corta: avisa de que sale en claro y de la licencia", () => {
    abrir(solicitud());
    expect(screen.getByRole("alertdialog").textContent).toMatch(/sale en claro para cualquiera y necesitas licencia/i);
  });

  it("satélite: avisa de que el mensaje se paga", () => {
    abrir(solicitud({ norma: "satelite", dato: dato("privado") }));
    expect(screen.getByRole("alertdialog").textContent).toMatch(/este mensaje se paga/i);
    expect(screen.getByRole("alertdialog").textContent).not.toMatch(/licencia/i);
  });

  it("permitir devuelve la norma de ESE dato y el planificador la acepta solo con ella", () => {
    const { alDecidir } = abrir(solicitud());
    fireEvent.click(permitir());
    expect(alDecidir.mock.calls).toEqual([["m1", ["radioaficion"]]]);
    expect(pasosPorOndaCorta(alDecidir.mock.calls[0][1])).toBe(1);
    expect(pasosPorOndaCorta()).toBe(0);
  });

  it("satélite: el permiso no abre la radioafición", () => {
    const { alDecidir } = abrir(solicitud({ norma: "satelite" }));
    fireEvent.click(permitir());
    expect(alDecidir.mock.calls).toEqual([["m1", ["satelite"]]]);
  });

  it("cancelar o Escape no autorizan nada", () => {
    const a = abrir(solicitud());
    fireEvent.click(screen.getByRole("button", { name: "No usar este medio" }));
    expect(a.alDecidir.mock.calls).toEqual([["m1", []]]);
    cleanup();
    const b = abrir(solicitud());
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
    expect(b.alDecidir.mock.calls).toEqual([["m1", []]]);
  });

  it("un doble toque decide una sola vez, aunque quien lo usa tarde en cerrar", () => {
    const { alDecidir } = abrir(solicitud({ norma: "satelite" }));
    fireEvent.click(permitir());
    fireEvent.click(permitir());
    expect(alDecidir).toHaveBeenCalledTimes(1);
  });

  it("onda corta con un dato privado o un enlace cifrado: explica por qué no y no deja permitir", () => {
    for (const s of [solicitud({ dato: dato("privado") }), solicitud({ cifradoEnlace: "cifrado" })]) {
      abrir(s);
      expect(screen.getByRole("alertdialog").textContent).toMatch(/cifra/);
      expect(screen.queryByRole("button", { name: /permitir/i })).toBeNull();
      cleanup();
    }
  });

  it("no guarda nada, no ofrece recordar y vuelve a preguntar en el envío siguiente", () => {
    const guardar = vi.spyOn(Storage.prototype, "setItem");
    const { alDecidir, rerender } = abrir(solicitud());
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByRole("alertdialog").textContent).not.toMatch(/recordar|siempre/i);
    fireEvent.click(permitir());
    rerender(<PermisoMedioEspecial solicitud={null} alDecidir={alDecidir} />);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    rerender(<PermisoMedioEspecial solicitud={solicitud({ id: "m2" })} alDecidir={alDecidir} />);
    expect(alDecidir).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "No usar este medio" }));
    expect(alDecidir.mock.calls[1]).toEqual(["m2", []]);
    expect(guardar).not.toHaveBeenCalled();
  });
});
