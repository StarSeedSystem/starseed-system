// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { AppearanceProvider } from "@/context/appearance-context";
import { PreferenciasAparatos } from "../preferencias-aparatos";
import { preferenciasAparatoPorDefecto } from "@/lib/nfc/aparatos-personales";

const noop = () => undefined;

const montar = (ui: React.ReactElement) => render(<AppearanceProvider>{ui}</AppearanceProvider>);

describe("NFC1126J · preferencias-aparatos componente", () => {
  it("renderiza correctamente con nombre y tipo de aparato", () => {
    const prefs = preferenciasAparatoPorDefecto("auriculares");
    montar(<PreferenciasAparatos aparatoId="00:1A:2B:3C:4D:5E" nombreAparato="Mis Audífonos" tipoInicial="auriculares" inicial={prefs} />);
    expect(screen.getByText("Mis Audífonos")).toBeInTheDocument();
    expect(screen.getByText("Modo de conexión")).toBeInTheDocument();
    expect(screen.getByText("Perfil de audio por defecto")).toBeInTheDocument();
    expect(screen.getByText("Privacidad del aparato")).toBeInTheDocument();
  });

  it("muestra los tres modos de conexión", () => {
    const prefs = preferenciasAparatoPorDefecto("auriculares");
    montar(<PreferenciasAparatos aparatoId="00:1A:2B:3C:4D:5E" nombreAparato="Audífonos" tipoInicial="auriculares" inicial={prefs} />);
    expect(screen.getByRole("button", { name: /Conectar solo/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Preguntar/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Perfil$/i })).toBeInTheDocument();
  });

  it("muestra los tres estados de privacidad", () => {
    const prefs = preferenciasAparatoPorDefecto("bocina");
    montar(<PreferenciasAparatos aparatoId="AA:BB:CC:DD:EE:FF" nombreAparato="Altavoz" tipoInicial="bocina" inicial={prefs} />);
    expect(screen.getByRole("button", { name: "personal" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "compartido" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^publico$/i })).toBeInTheDocument();
  });

  it("permite guardar preferencias cuando se proporciona callback", () => {
    const prefs = preferenciasAparatoPorDefecto("auriculares");
    const onGuardar = vi.fn();
    montar(<PreferenciasAparatos aparatoId="00:1A:2B:3C:4D:5E" nombreAparato="Audífonos" tipoInicial="auriculares" inicial={prefs} onGuardar={onGuardar} />);
    expect(screen.getByRole("button", { name: /Guardar preferencias/i })).toBeInTheDocument();
  });
});
