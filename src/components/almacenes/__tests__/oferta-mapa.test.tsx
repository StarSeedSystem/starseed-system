import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { ModalidadAlmacen, TipoAlmacen, crearAlmacen, type Almacen } from "@/lib/almacenes";
import { crearOfertaAlmacen } from "@/lib/almacenes/oferta";
import { AppearanceProvider } from "@/context/appearance-context";
import { MapaCopias, filasMapaCopias, ubicarCarpeta } from "../mapa-copias";
import { OfertaCapas, bytesDesdeGb, gbDesdeBytes } from "../oferta-capas";

const GB = 1_073_741_824;

function medio(id: string, tipo: Almacen["tipo"], modalidad: Almacen["modalidad"], extra: Partial<Almacen> = {}): Almacen {
  return {
    ...crearAlmacen({
      idVolumen: id,
      numeroSerie: `SN-${id}`,
      tipo,
      nombre: `Medio ${id}`,
      modalidad,
      medidas: {
        totalBytes: BigInt(100 * GB),
        libreBytes: BigInt(40 * GB),
        velocidadLecturaMbps: 100,
        velocidadEscrituraMbps: 80,
        salud: "buena",
        sistemaArchivos: "exfat",
        enLinea: true,
        neuronaId: "n1",
      },
    }),
    ...extra,
  };
}

const USB = medio("usb", TipoAlmacen.EXTRAIBLE, ModalidadAlmacen.PARTE);
const NAS = medio("nas", TipoAlmacen.RED, ModalidadAlmacen.RESPALDO_VIVO);

afterEach(() => cleanup());

describe("mapa de copias", () => {
  it("una carpeta fundamental solo en un USB sale con aviso de copia única", () => {
    const filas = filasMapaCopias(ubicarCarpeta({}, "c1", "fotos", USB));
    expect(filas).toHaveLength(1);
    expect(filas[0].estado).toBe("en_linea");
    expect(filas[0].aviso).toContain("Medio usb");
  });

  it("con una segunda copia en otro medio el aviso desaparece", () => {
    const mapa = ubicarCarpeta(ubicarCarpeta({}, "c1", "fotos", USB), "c1", "fotos", NAS);
    expect(filasMapaCopias(mapa)[0].aviso).toBeUndefined();
    expect(filasMapaCopias(mapa)[0].copias).toHaveLength(2);
  });

  it("el disco del sistema nunca recibe carpetas", () => {
    const sistema = medio("sis", TipoAlmacen.DISCO_INTERNO, ModalidadAlmacen.SECUNDARIO, { rutaMontaje: "/" });
    expect(ubicarCarpeta({}, "c1", "fotos", sistema)).toEqual({});
  });

  it("pinta el aviso y el recuento; vacío da una guía", () => {
    render(<AppearanceProvider><MapaCopias mapa={ubicarCarpeta({}, "c1", "fotos", USB)} /></AppearanceProvider>);
    expect(screen.getByRole("alert")).toHaveTextContent("Medio usb");
    expect(screen.getByText(/1 carpeta · 1 aviso de copia única/)).toBeInTheDocument();
    cleanup();
    render(<AppearanceProvider><MapaCopias mapa={{}} /></AppearanceProvider>);
    expect(screen.getByText(/Arrastra una carpeta/)).toBeInTheDocument();
  });
});

describe("oferta de capas", () => {
  it("convierte GB a bytes sin pasar del libre ni aceptar basura", () => {
    expect(bytesDesdeGb("10", 40 * GB)).toBe(10 * GB);
    expect(bytesDesdeGb("1,5", 40 * GB)).toBe(1.5 * GB);
    expect(bytesDesdeGb("99", 40 * GB)).toBe(40 * GB);
    expect(bytesDesdeGb("-3", 40 * GB)).toBe(0);
    expect(bytesDesdeGb("abc", 40 * GB)).toBe(0);
    expect(gbDesdeBytes(10 * GB)).toBe("10");
    expect(gbDesdeBytes(0)).toBe("");
  });

  it("apagada por defecto y al activar avisa con una oferta activa", () => {
    const oferta = crearOfertaAlmacen({ cuentaId: "yo", bytesOfrecidos: 5 * GB });
    const onOferta = vi.fn();
    render(<OfertaCapas oferta={oferta} onOferta={onOferta} libreBytes={40 * GB} />);
    const interruptor = screen.getByRole("switch", { name: "Activar oferta de capacidad" });
    expect(interruptor).toHaveAttribute("aria-checked", "false");
    fireEvent.click(interruptor);
    expect(onOferta).toHaveBeenCalledTimes(1);
    expect(onOferta.mock.calls[0][0].activa).toBe(true);
  });

  it("al escribir otra capacidad guarda bytes y tope, acotados al libre", () => {
    const oferta = crearOfertaAlmacen({ cuentaId: "yo", bytesOfrecidos: 5 * GB });
    const onOferta = vi.fn();
    render(<OfertaCapas oferta={oferta} onOferta={onOferta} libreBytes={40 * GB} />);
    const campo = screen.getByLabelText("Capacidad ofrecida (GB)");
    fireEvent.change(campo, { target: { value: "500" } });
    fireEvent.blur(campo);
    const guardada = onOferta.mock.calls[0][0];
    expect(guardada.bytesOfrecidos).toBe(40 * GB);
    expect(guardada.topeBytes).toBe(40 * GB);
  });
});
