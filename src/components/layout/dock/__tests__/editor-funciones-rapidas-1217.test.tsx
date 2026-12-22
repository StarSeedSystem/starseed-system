/**
 * DCK1217Dc · Editor de funciones rápidas: activar, mover de zona, reordenar, cambiar icono y restaurar.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { EditorFuncionesRapidas } from "../editor-funciones-rapidas";
import {
  CONFIG_DEFAULTS,
  getFuncionesZona,
  type ConfigFuncionBasica,
  type ZonaDock,
} from "@/lib/dock/funciones-basicas";

afterEach(cleanup);

/** Monta el editor con estado real y devuelve cómo leer la última configuración. */
function montar(inicial: ConfigFuncionBasica[] = CONFIG_DEFAULTS) {
  let actual = inicial;
  function Banco() {
    const [funciones, setFunciones] = useState(inicial);
    return <EditorFuncionesRapidas funciones={funciones} onCambiar={(n) => { actual = n; setFunciones(n); }} />;
  }
  render(<Banco />);
  return {
    zona: (z: ZonaDock) => getFuncionesZona(actual, z).map((f) => f.id),
    de: (id: string) => actual.find((f) => f.id === id)!,
  };
}

const fila = (id: string) => document.querySelector(`[data-fila-funcion="${id}"]`)!;
const pulsar = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const elegir = (name: string, value: string) =>
  fireEvent.change(screen.getByRole("combobox", { name }), { target: { value } });

describe("EditorFuncionesRapidas (DCK1217Dc)", () => {
  it("activa y desactiva una función", () => {
    const e = montar();
    pulsar("Ocultar Atrás");
    expect(e.de("atras").visible).toBe(false);
    pulsar("Mostrar Atrás");
    expect(e.de("atras").visible).toBe(true);
  });

  it("mueve una función de zona (izquierda, centro, derecha)", () => {
    const e = montar();
    elegir("Zona del dock para Atrás", "centro");
    expect(e.de("atras").zona).toBe("centro");
    elegir("Zona del dock para Atrás", "derecha");
    expect(e.zona("derecha")).toContain("atras");
  });

  it("reordena arrastrando una fila sobre otra, también entre zonas", () => {
    const e = montar();
    fireEvent.dragStart(fila("rehacer"));
    fireEvent.drop(fila("editor"));
    expect(e.zona("izquierda")[0]).toBe("rehacer");
    fireEvent.dragStart(fila("editor"));
    fireEvent.drop(fila("control-directo"));
    expect(e.de("editor").zona).toBe("centro");
  });

  it("reordena con los botones, sin arrastrar (teclado y táctil)", () => {
    const e = montar();
    pulsar("Mover Portapapeles antes");
    expect(e.zona("izquierda").slice(0, 2)).toEqual(["portapapeles", "editor"]);
  });

  it("cambia el icono y vuelve al de fábrica", () => {
    const e = montar();
    elegir("Icono de Atrás", "Compass");
    expect(e.de("atras").iconoPersonalizado).toBe("Compass");
    elegir("Icono de Atrás", "");
    expect(e.de("atras").iconoPersonalizado).toBeUndefined();
  });

  it("restaura los valores por defecto solo tras confirmar", () => {
    const e = montar();
    elegir("Icono de Atrás", "Compass");
    elegir("Zona del dock para Atrás", "derecha");
    pulsar("Restaurar funciones por defecto");
    expect(e.de("atras").zona).toBe("derecha");
    pulsar("Confirmar restauración");
    expect(e.de("atras")).toEqual(CONFIG_DEFAULTS.find((f) => f.id === "atras"));
  });
});
