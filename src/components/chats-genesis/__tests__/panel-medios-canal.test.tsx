import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { PanelMediosCanal } from "@/components/chats-genesis/panel-medios-canal";

function textoFlexible(texto: string) {
  return (content: string) => content.includes(texto);
}

vi.mock("lucide-react", () => ({
  ChevronDown: ({ className }: { className?: string }) => <svg data-testid="chevron-down" className={className} />,
  Wifi: () => <svg data-testid="wifi" />,
  Bluetooth: () => <svg data-testid="bluetooth" />,
  Server: () => <svg data-testid="server" />,
  Globe: () => <svg data-testid="globe" />,
  RadioTower: () => <svg data-testid="radio-tower" />,
  Cpu: () => <svg data-testid="cpu" />,
  Bot: () => <svg data-testid="bot" />,
  MessageSquare: () => <svg data-testid="message-square" />,
  Zap: () => <svg data-testid="zap" />,
  AlertTriangle: () => <svg data-testid="alert-triangle" />,
  CheckCircle: () => <svg data-testid="check-circle" />,
  XCircle: () => <svg data-testid="x-circle" />,
}));

describe("PanelMediosCanal", () => {
  it("renderiza el panel para el canal principal", () => {
    render(<PanelMediosCanal canalId="principal" />);
    expect(screen.getByText("Medios del canal · Principal")).toBeInTheDocument();
  });

  it("renderiza el panel para el canal general", () => {
    render(<PanelMediosCanal canalId="general" />);
    expect(screen.getByText("Medios del canal · General")).toBeInTheDocument();
  });

  it("renderiza el panel para el canal audiovisual", () => {
    render(<PanelMediosCanal canalId="audiovisual" />);
    expect(screen.getByText("Medios del canal · Audiovisual y diseño")).toBeInTheDocument();
  });

  it("muestra el contador de medios vivos/totales", () => {
    render(<PanelMediosCanal canalId="principal" />);
    // El canal principal tiene 8 medios, 7 vivos (claude_cli_mac está apagado)
    expect(screen.getByText("7/8 vivos")).toBeInTheDocument();
  });

  it("se expande al hacer clic en el botón", () => {
    render(<PanelMediosCanal canalId="principal" />);
    const boton = screen.getByRole("button", { name: /Medios del canal · Principal/i });
    fireEvent.click(boton);
    expect(screen.getByText("@starseed_neurocortex_bot")).toBeInTheDocument();
    expect(screen.getByText("Dirección MetaGenesis")).toBeInTheDocument();
    expect(screen.getByText("Chat Antigravity: antigravity_chat_principal")).toBeInTheDocument();
  });

  it("muestra estado vivo para telegram en principal", () => {
    render(<PanelMediosCanal canalId="principal" />);
    const boton = screen.getByRole("button", { name: /Medios del canal · Principal/i });
    fireEvent.click(boton);
    const telegramCard = screen.getByText("@starseed_neurocortex_bot").closest("article");
    expect(telegramCard).toHaveTextContent("Vivo");
    expect(telegramCard).toHaveTextContent("↓");
    expect(telegramCard).toHaveTextContent("↑");
  });

  it("muestra estado caído para claude_cli_mac en principal", () => {
    render(<PanelMediosCanal canalId="principal" />);
    const boton = screen.getByRole("button", { name: /Medios del canal · Principal/i });
    fireEvent.click(boton);
    const claudeCard = screen.getByText("`claude -p` en la Mac (apagado hasta 05-12)").closest("article");
    expect(claudeCard).toHaveTextContent("Caído");
    expect(claudeCard).toHaveTextContent("Apagado por crédito de Claude");
  });

  it("muestra los nodos que sostienen el canal", () => {
    render(<PanelMediosCanal canalId="principal" />);
    const boton = screen.getByRole("button", { name: /Medios del canal · Principal/i });
    fireEvent.click(boton);
    expect(screen.getByText("Nodos que sostienen este canal")).toBeInTheDocument();
    expect(screen.getByText("Mac M1 (cartero, sincronizador, espejo)")).toBeInTheDocument();
    expect(screen.getByText(textoFlexible("A1 Oracle"))).toBeInTheDocument();
    expect(screen.getByText("Maggabox (nodo Linux P2P, respaldo)")).toBeInTheDocument();
    expect(screen.getByText(textoFlexible("MaggaBook"))).toBeInTheDocument();
    expect(screen.getByText(textoFlexible("Maggaboard"))).toBeInTheDocument();
    expect(screen.getByText(textoFlexible("Maggaphone"))).toBeInTheDocument();
  });

  it("muestra las capas de sincronización con principio directo primero", () => {
    render(<PanelMediosCanal canalId="principal" />);
    const boton = screen.getByRole("button", { name: /Medios del canal · Principal/i });
    fireEvent.click(boton);
    expect(screen.getByText("Capas de sincronización (directo primero)")).toBeInTheDocument();
    // Los nombres de capa se renderizan con capitalize: "Directo p2p", "Router", etc.
    // Usar getAllByText para evitar errores por elementos múltiples
    const capas = screen.getAllByText(textoFlexible("directo p2p"));
    expect(capas.length).toBeGreaterThan(0);
    expect(screen.getAllByText(textoFlexible("router")).length).toBeGreaterThan(0);
    expect(screen.getAllByText(textoFlexible("internet")).length).toBeGreaterThan(0);
    expect(screen.getAllByText(textoFlexible("relevo")).length).toBeGreaterThan(0);
    expect(screen.getAllByText(textoFlexible("wifi_directo")).length).toBeGreaterThan(0);
    expect(screen.getAllByText(textoFlexible("bluetooth")).length).toBeGreaterThan(0);
    expect(screen.getAllByText(textoFlexible("webrtc_malla_neuronas")).length).toBeGreaterThan(0);
    expect(screen.getAllByText(textoFlexible("directo primero")).length).toBeGreaterThan(0);
  });

  it("muestra capacidades de cada medio", () => {
    render(<PanelMediosCanal canalId="principal" />);
    const boton = screen.getByRole("button", { name: /Medios del canal · Principal/i });
    fireEvent.click(boton);
    expect(screen.getByText("polling getUpdates")).toBeInTheDocument();
    expect(screen.getByText("comandos de dirección")).toBeInTheDocument();
    expect(screen.getByText("eco interno filtrado")).toBeInTheDocument();
  });

  it("canal general tiene telegram solo envía (sendMessage)", () => {
    render(<PanelMediosCanal canalId="general" />);
    const boton = screen.getByRole("button", { name: /Medios del canal · General/i });
    fireEvent.click(boton);
    const telegramCard = screen.getByText("@starseed_puente_bot").closest("article");
    expect(telegramCard).toHaveTextContent("Vivo");
    expect(telegramCard).toHaveTextContent("sendMessage only");
  });

  it("canal audiovisual tiene telegram solo envía (A1 Oracle)", () => {
    render(<PanelMediosCanal canalId="audiovisual" />);
    const boton = screen.getByRole("button", { name: /Medios del canal · Audiovisual y diseño/i });
    fireEvent.click(boton);
    const telegramCard = screen.getByText("@StarSeed_Design_bot").closest("article");
    expect(telegramCard).toHaveTextContent("Vivo");
    expect(telegramCard).toHaveTextContent("sendMessage");
    expect(telegramCard).toHaveTextContent("A1 Oracle");
  });

  it("tiene aria-expanded en el botón", () => {
    render(<PanelMediosCanal canalId="principal" />);
    const boton = screen.getByRole("button", { name: /Medios del canal · Principal/i });
    expect(boton).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(boton);
    expect(boton).toHaveAttribute("aria-expanded", "true");
  });

  it("chevron rota cuando está expandido", () => {
    render(<PanelMediosCanal canalId="principal" />);
    const boton = screen.getByRole("button", { name: /Medios del canal · Principal/i });
    const chevron = screen.getByTestId("chevron-down");
    expect(chevron).not.toHaveClass("rotate-180");
    fireEvent.click(boton);
    expect(chevron).toHaveClass("rotate-180");
  });
});