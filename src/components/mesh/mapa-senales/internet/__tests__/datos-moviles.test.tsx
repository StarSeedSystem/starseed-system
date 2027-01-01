import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DatosMoviles } from "../datos-moviles";
import { GRATUITO_APAGADO, leerGratuito, VERSION_TERMINOS, type AjustesGratuito } from "@/lib/malla/internet-gratuito/ajustes";
import { contarCompartido, registroVacio, type LecturaMoviles } from "@/lib/malla/internet-gratuito/datos-moviles";
import { cambiarGratuito, estadoPuerta, type EstadoServicioPuerta } from "@/lib/malla/puerta/servicio";

const llamar = vi.hoisted(() => vi.fn());
vi.mock("@/lib/nativa/puente", () => ({ puenteNativo: () => ({ disponible: true, llamar }) }));

const MB = 1024 ** 2;
const enUso: LecturaMoviles = { movil: true, encendidos: true, en: 1, arranque: 1, aparato: 0, tramos: null };
const encendido: AjustesGratuito = { ...GRATUITO_APAGADO, terminos: { version: VERSION_TERMINOS, en: 1 } };
const ver = (o: Partial<EstadoServicioPuerta>) => render(<DatosMoviles estado={{ ...estadoPuerta(), nativo: true, gratuito: encendido, moviles: enUso, ...o }} />);

beforeEach(() => {
  window.localStorage.clear();
  cambiarGratuito(() => encendido);
  llamar.mockReset();
});
afterEach(cleanup);

describe("Datos móviles", () => {
  it("dice que se están usando y que no se comparten, y abre el interruptor de Android", async () => {
    llamar.mockResolvedValue({ ok: true });
    ver({});
    expect(screen.getByRole("status")).toHaveTextContent("Los estás usando ahora. El internet gratuito no los comparte.");
    fireEvent.click(screen.getByRole("button", { name: "Apagar datos móviles" }));
    await waitFor(() => expect(llamar).toHaveBeenCalledWith("permisos_sistema_abrir", { id: "datos-moviles" }));
    llamar.mockResolvedValue({ ok: false });
    fireEvent.click(screen.getByRole("button", { name: "Apagar datos móviles" }));
    expect(await screen.findByText(/Baja la barra de avisos/)).toBeInTheDocument();
  });

  it("encendidos sin usarse sugiere apagarlos; apagados, no hay nada que pulsar", () => {
    ver({ moviles: { ...enUso, movil: false } });
    expect(screen.getByRole("status")).toHaveTextContent("Están encendidos");
    expect(screen.getByRole("button", { name: "Apagar datos móviles" })).toBeInTheDocument();
    cleanup();
    ver({ moviles: { ...enUso, movil: false, encendidos: false } });
    expect(screen.getByRole("status")).toHaveTextContent("Están apagados.");
    expect(screen.queryByRole("button", { name: "Apagar datos móviles" })).toBeNull();
  });

  it("la línea del tiempo enseña los megas de hoy, de la semana y del mes", () => {
    ver({});
    expect(screen.getByText("Nada gastado hoy.")).toBeInTheDocument();
    cleanup();
    const registro = registroVacio();
    contarCompartido(registro, 30 * MB, Date.now());
    ver({ datosLimitados: registro });
    expect(screen.getAllByRole("button", { name: /^De \d+:00 a \d+:00/ })).toHaveLength(12);
    const barra = screen.getByRole("button", { name: /^De .*: 30 MB$/ });
    fireEvent.focus(barra);
    expect(screen.getByText(/^Compartido 30 MB$/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "30 días" }));
    expect(screen.getByRole("button", { name: "30 días" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByRole("button", { name: / MB$/ })).toHaveLength(30);
  });

  it("el límite se escribe a mano, se guarda entero y se puede retirar", () => {
    ver({});
    fireEvent.click(screen.getByRole("button", { name: "Compartir hasta un límite" }));
    fireEvent.change(screen.getByLabelText(/Megas/), { target: { value: "500" } });
    fireEvent.change(screen.getByLabelText(/Cada cuánto/), { target: { value: "mes" } });
    fireEvent.change(screen.getByLabelText("Contando"), { target: { value: "aparato" } });
    fireEvent.change(screen.getByLabelText("Al llegar"), { target: { value: "apagar" } });
    fireEvent.change(screen.getByLabelText(/Velocidad/), { target: { value: "800" } });
    expect(leerGratuito().limitada).toBeNull();
    fireEvent.submit(screen.getByRole("form", { name: "Límite de datos" }));
    const limitada = { mb: 500, kbps: 800, cada: "mes", cuenta: "aparato", alLlegar: "apagar" };
    expect(leerGratuito().limitada).toEqual(limitada);
    cleanup();
    ver({ gratuito: leerGratuito() });
    expect(screen.getByText(/Llevas 0 MB de 500 MB este mes, contando todo el teléfono/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "No compartirlos" }));
    expect(leerGratuito().limitada).toBeNull();
  });

  it("sin la medida de Android solo cuenta lo que se comparte; en el navegador no aparece", () => {
    ver({ moviles: null });
    expect(screen.getByRole("heading", { name: "Datos con límite" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Compartir hasta un límite" }));
    expect(screen.getByLabelText("Contando").children).toHaveLength(1);
    cleanup();
    ver({ moviles: null, nativo: false });
    expect(screen.queryByRole("heading")).toBeNull();
  });
});
