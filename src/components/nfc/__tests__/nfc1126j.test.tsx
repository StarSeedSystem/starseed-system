// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { AppearanceProvider } from "@/context/appearance-context";
import { PreferenciasAparatos } from "../preferencias-aparatos";
import { aparatoPorDefecto, type AparatoBluetooth } from "@/lib/nfc/aparatos-personales";

const bluetooth: AparatoBluetooth = {
  tipo: "ep",
  direccion: "11:22:33:44:55:66",
  claseDispositivo: 0x001804,
  tieneConfirmacion: true,
  tieneRandomizador: true,
};

const audifonos = () => aparatoPorDefecto(bluetooth, "audifonos");
const wearable = () => aparatoPorDefecto({ ...bluetooth, direccion: "AA:BB:CC:DD:EE:FF" }, "wearable");

const montar = (ui: React.ReactElement) => render(<AppearanceProvider>{ui}</AppearanceProvider>);

describe("NFC1126J · componente de preferencias de aparatos", () => {
  it("muestra cada aparato con su tipo, visibilidad y conexión", () => {
    montar(<PreferenciasAparatos aparatos={[audifonos(), wearable()]} />);
    expect(screen.getByTestId("preferencias-aparatos")).toBeInTheDocument();
    expect(screen.getByLabelText("Conexión de Audífonos")).toHaveValue("preguntar");
    expect(screen.getByLabelText("Visibilidad de Audífonos")).toHaveValue("personal");
    expect(screen.getByLabelText("Tipo de Wearable")).toHaveValue("wearable");
  });

  it("avisa del cambio de conexión", () => {
    const onCambiar = vi.fn();
    montar(<PreferenciasAparatos aparatos={[audifonos()]} onCambiar={onCambiar} />);
    fireEvent.change(screen.getByLabelText("Conexión de Audífonos"), { target: { value: "conectar_solo" } });
    expect(onCambiar).toHaveBeenCalledTimes(1);
    expect(onCambiar.mock.calls[0][0].conexion).toBe("conectar_solo");
  });

  it("unos audífonos no se pueden poner públicos: el saneado lo impide", () => {
    const onCambiar = vi.fn();
    montar(<PreferenciasAparatos aparatos={[audifonos()]} onCambiar={onCambiar} />);
    fireEvent.change(screen.getByLabelText("Visibilidad de Audífonos"), { target: { value: "publico" } });
    expect(onCambiar.mock.calls[0][0].visibilidad).toBe("personal");
  });

  it("el volumen se ajusta y se muestra en porcentaje", () => {
    const onCambiar = vi.fn();
    montar(<PreferenciasAparatos aparatos={[audifonos()]} onCambiar={onCambiar} />);
    fireEvent.change(screen.getByLabelText("Volumen de Audífonos"), { target: { value: "0.8" } });
    expect(onCambiar.mock.calls[0][0].volumen).toBe(0.8);
  });

  it("un wearable concede capacidades una a una", () => {
    const onCambiar = vi.fn();
    montar(<PreferenciasAparatos aparatos={[wearable()]} onCambiar={onCambiar} />);
    fireEvent.click(screen.getByLabelText(/Permitir Pulso de Wearable/));
    expect(onCambiar.mock.calls[0][0].permisos.pulso).toBe(true);
  });

  it("quitar avisa con el id del aparato", () => {
    const onQuitar = vi.fn();
    const p = audifonos();
    montar(<PreferenciasAparatos aparatos={[p]} onQuitar={onQuitar} />);
    fireEvent.click(screen.getByRole("button", { name: "Quitar Audífonos" }));
    expect(onQuitar).toHaveBeenCalledWith(p.id);
  });

  it("añade el aparato detectado por la etiqueta NFC", () => {
    const onAnadir = vi.fn();
    montar(<PreferenciasAparatos aparatos={[]} detectado={bluetooth} onAnadir={onAnadir} />);
    fireEvent.click(screen.getByRole("button", { name: "Añadir Audífonos" }));
    expect(onAnadir).toHaveBeenCalledTimes(1);
    expect(onAnadir.mock.calls[0][0].id).toBe("bluetooth:11:22:33:44:55:66");
  });
});
