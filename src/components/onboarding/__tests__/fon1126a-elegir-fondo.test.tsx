import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import {
  TARJETAS_ANADIR_FONDO, elegirFondoUnico, incorporarFondo, modoVistaPrevia, opcionElegida, opcionesFondoCompletas,
} from "@/lib/onboarding/fondo-inicial";
import ElegirFondoInicial, { CATALOGO_FONDOS, FONDOS_OFICIALES, type OpcionFondoInicial } from "@/components/onboarding/elegir-fondo-inicial";

const a = { id: "actual", nombre: "Fondo actual" };
const b = { id: "aurora", nombre: "Aurora" };
const c = { id: "cristal", nombre: "Cristal" };

const renderElegirFondo = (props = {}) => {
  return render(
    <ElegirFondoInicial
      fondoActual={{ id: "actual", nombre: "Fondo actual" }}
      onGuardar={async () => {}}
      onAplazar={async () => {}}
      onAnadir={async () => null}
      onPersonalizar={async (o) => o}
      {...props}
    />
  );
};

describe("«Elige tu fondo» · lógica", () => {
  afterEach(() => {
    cleanup();
  });

  it("elige uno solo: el nuevo sustituye al anterior", () => {
    expect(elegirFondoUnico("aurora", "cristal")).toBe("cristal");
    expect(elegirFondoUnico(null, "actual")).toBe("actual");
  });

  it("junta todo el catálogo sin repetir ids", () => {
    const todo = opcionesFondoCompletas([a], [b, c], [{ id: "aurora", nombre: "Otra" }, { id: "mio", nombre: "Mío" }]);
    expect(todo.map((o) => o.id)).toEqual(["actual", "aurora", "cristal", "mio"]);
    expect(todo[1].nombre).toBe("Aurora");
  });

  it("la vista previa del elegido cae en la primera si el id no existe", () => {
    expect(opcionElegida([a, b], "aurora")).toBe(b);
    expect(opcionElegida([a, b], "borrado")).toBe(a);
    expect(opcionElegida([], "x")).toBeNull();
  });

  it("añadir mete al catálogo y personalizar reemplaza por id", () => {
    const con = incorporarFondo([a, b], c);
    expect(con.map((o) => o.id)).toEqual(["actual", "aurora", "cristal"]);
    const editado = incorporarFondo(con, { id: "aurora", nombre: "Aurora (mía)" });
    expect(editado).toHaveLength(3);
    expect(editado[1].nombre).toBe("Aurora (mía)");
  });

  it("siempre hay dos tarjetas de añadir: Librería y mis archivos", () => {
    expect(TARJETAS_ANADIR_FONDO.map((t) => t.origen)).toEqual(["libreria", "archivos"]);
    expect(TARJETAS_ANADIR_FONDO[0].titulo).toBe("Añadir desde la Librería");
    expect(TARJETAS_ANADIR_FONDO[1].titulo).toBe("Desde mis archivos");
  });

  it("la miniatura respeta WebGPU, movimiento reducido y rendimiento", () => {
    const base = { webgpu: true, movimientoReducido: false, rendimientoBajo: false, activa: false };
    expect(modoVistaPrevia({ ...base, webgpu: false, activa: true })).toBe("imagen");
    expect(modoVistaPrevia({ ...base, movimientoReducido: true, activa: true })).toBe("quieta");
    expect(modoVistaPrevia({ ...base, rendimientoBajo: true, activa: true })).toBe("quieta");
    expect(modoVistaPrevia(base)).toBe("quieta");
    expect(modoVistaPrevia({ ...base, activa: true })).toBe("animada");
  });

  it("el elegido se ve grande arriba: vista previa grande del fondo seleccionado", () => {
    renderElegirFondo({ onAplazar: async () => {} });
    const vistaGrande = screen.getByRole("img", { name: /Vista previa grande de/i });
    expect(vistaGrande).toBeDefined();
    expect(document.querySelector("[data-vista-grande='']")).toBeDefined();
  });

  it("botón Personalizar en opciones con set (no 'actual')", () => {
    renderElegirFondo({ onPersonalizar: async (o: OpcionFondoInicial) => o });
    const botonesPersonalizar = screen.getAllByRole("button", { name: /Personalizar/i });
    expect(botonesPersonalizar.length).toBe(FONDOS_OFICIALES.length + CATALOGO_FONDOS.length);
  });

  it("tarjetas de añadir al final: Librería y mis archivos", () => {
    const { container } = renderElegirFondo();
    expect(container.querySelector('[aria-label="Añadir desde la Librería"]')).toBeDefined();
    expect(container.querySelector('[aria-label="Desde mis archivos"]')).toBeDefined();
  });

  it("se puede elegir un solo fondo: selección exclusiva (radio-like)", () => {
    renderElegirFondo({ onPersonalizar: async (o: OpcionFondoInicial) => o });
    const botonActual = screen.getByRole("button", { name: "Fondo actual, elegido" });
    expect(botonActual.getAttribute("aria-pressed")).toBe("true");

    const botonAurora = screen.getByRole("button", { name: "Elegir Aurora" });
    expect(botonAurora.getAttribute("aria-pressed")).toBe("false");
  });
});