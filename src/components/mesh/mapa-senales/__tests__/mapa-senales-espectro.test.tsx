/**
 * El botón «Espectro» de la pestaña Mapa: abre y cierra la vista del espectro dentro del mismo
 * contenedor, con el conteo honesto de señales, los medios sin fuente (con su motivo), el filtro,
 * la elección de una señal con su ficha y la salida al mapa al elegir Mapa 3D / Plano. El resto
 * del mapa (lienzo 3D y datos en vivo) se sustituye por dobles: aquí solo se prueba esta vista.
 */
import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { SenalEspectro, SinFuente } from "@/lib/senales/espectro/tipos";

const h = vi.hoisted(() => ({
  red: { senales: [] as unknown[], estado: "ok", motivo: undefined as string | undefined, otrasCuentasPublicando: 0 },
  bt: [] as unknown[] | { medio: string; motivo: string },
}));

// Cada `dynamic(() => import(...).then(m => m.X))` se resuelve de verdad, pero sin Suspense.
vi.mock("next/dynamic", () => ({
  default: (cargar: () => Promise<React.ComponentType<Record<string, unknown>>>) =>
    function Dinamico(props: Record<string, unknown>) {
      const [C, setC] = React.useState<React.ComponentType<Record<string, unknown>> | null>(null);
      React.useEffect(() => {
        let vivo = true;
        void cargar().then((c) => { if (vivo) setC(() => c); });
        return () => { vivo = false; };
      }, []);
      return C ? <C {...props} /> : null;
    },
}));
vi.mock("@/context/appearance-context", () => ({ useAppearance: () => ({ config: { themeStore: { activeMode: "secondary" } } }) }));
vi.mock("framer-motion", () => ({ useReducedMotion: () => false }));
vi.mock("@/lib/senales/webgl", () => ({ webglDisponible: () => false, olvidarWebgl: () => undefined }));
vi.mock("../use-mapa-vivo", () => ({
  useMapaVivo: () => ({ red: h.red, senalesEspectroBluetooth: h.bt }),
}));
vi.mock("../contenido-mapa", () => ({
  ContenidoMapa: ({ vista }: { vista: string }) => <div data-testid="contenido-mapa" data-vista={vista} />,
}));

import { MapaSenales } from "../mapa-senales";

function sen(id: string, o: Partial<SenalEspectro> = {}): SenalEspectro {
  return {
    id, medio: "wifi", banda: "Wi-Fi 2,4 GHz", frecuenciaKhz: 2_412_000, anchoKhz: 20_000, fuerzaDbm: -60, calidad: 0.7,
    origen: "medida", capa: "propia", fuente: "escaneo del sistema", medidoEn: null, zona: null, compatibles: [], ...o,
  };
}

beforeEach(() => {
  window.localStorage.clear();
  h.red = { senales: [], estado: "ok", motivo: undefined, otrasCuentasPublicando: 0 };
  h.bt = [];
});
afterEach(() => cleanup());

const boton = () => screen.getByRole("button", { name: /Espectro/ });

describe("Mapa › vista «Espectro»", () => {
  it("empieza en el mapa, abre el espectro con su cuenta y vuelve al mapa al pulsar otra vez", async () => {
    h.red.senales = [sen("a"), sen("b", { medio: "lora", banda: "LoRa 868", frecuenciaKhz: 868_000 })];
    h.red.otrasCuentasPublicando = 4;
    render(<MapaSenales />);
    await screen.findByTestId("contenido-mapa");
    expect(boton()).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByTestId("pestana-espectro")).toBeNull();

    fireEvent.click(boton());
    const pest = await screen.findByTestId("pestana-espectro");
    expect(boton()).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByTestId("contenido-mapa")).toBeNull();
    expect(within(pest).getByText("2")).toBeInTheDocument(); // señales
    expect(within(pest).getByText("4")).toBeInTheDocument(); // publicadas por otros dueños
    expect(within(pest).getByText("0")).toBeInTheDocument(); // medios sin fuente
    expect(await screen.findByRole("button", { name: /wifi · Wi-Fi 2,4 GHz/ })).toBeInTheDocument();

    fireEvent.click(boton());
    await screen.findByTestId("contenido-mapa");
    expect(screen.queryByTestId("pestana-espectro")).toBeNull();
  });

  it("sin ninguna señal enseña ceros y no inventa barras", async () => {
    render(<MapaSenales />);
    await screen.findByTestId("contenido-mapa");
    fireEvent.click(boton());
    const pest = await screen.findByTestId("pestana-espectro");
    // Solo la fila de cuentas del espectro: el panel de filtros (carga perezosa) pinta sus propios «0».
    const fila = within(pest).getByText("señales ·").parentElement as HTMLElement;
    expect(within(fila).getAllByText("0")).toHaveLength(3);
    await waitFor(() => expect(screen.queryAllByRole("button", { name: /wifi ·/ })).toHaveLength(0));
  });

  it("un medio que no puede leerse (Bluetooth) se cuenta como «sin fuente» y se dice con su motivo", async () => {
    h.bt = { medio: "bluetooth", motivo: "este navegador no deja escanear Bluetooth" } satisfies SinFuente;
    render(<MapaSenales />);
    await screen.findByTestId("contenido-mapa");
    fireEvent.click(boton());
    const pest = await screen.findByTestId("pestana-espectro");
    expect(within(pest).getByText("1")).toBeInTheDocument();
    expect(await screen.findByText(/no deja escanear Bluetooth/)).toBeInTheDocument();
  });

  it("elegir una barra abre la ficha de esa señal con lo que se sabe y «sin dato» para lo demás", async () => {
    h.red.senales = [sen("a", { fuerzaDbm: null, calidad: null })];
    render(<MapaSenales />);
    await screen.findByTestId("contenido-mapa");
    fireEvent.click(boton());
    const barra = await screen.findByRole("button", { name: /wifi · Wi-Fi 2,4 GHz/ });
    fireEvent.keyDown(barra, { key: "Enter" });
    await waitFor(() => expect(screen.getAllByText(/sin dato/i).length).toBeGreaterThan(0));
    expect(screen.queryByText(/NaN|undefined/)).toBeNull();
  });

  it("el panel de filtros está presente y cuenta las señales visibles", async () => {
    h.red.senales = [sen("a"), sen("b")];
    render(<MapaSenales />);
    await screen.findByTestId("contenido-mapa");
    fireEvent.click(boton());
    const panel = await screen.findByTestId("panel-filtros-senales");
    expect(panel).toHaveTextContent("2");
  });

  it("pulsar Mapa 3D o Plano estando en el espectro vuelve al mapa", async () => {
    render(<MapaSenales />);
    await screen.findByTestId("contenido-mapa");
    fireEvent.click(boton());
    await screen.findByTestId("pestana-espectro");
    fireEvent.click(within(screen.getByRole("group", { name: "Tipo de vista" })).getByRole("button", { name: /Plano/ }));
    await screen.findByTestId("contenido-mapa");
    expect(screen.getByTestId("contenido-mapa")).toHaveAttribute("data-vista", "plano");
    expect(boton()).toHaveAttribute("aria-pressed", "false");
  });

  it("en superficies ligeras (soloPlano) no hay selector de vista pero el espectro sigue disponible", async () => {
    render(<MapaSenales soloPlano />);
    await screen.findByTestId("contenido-mapa");
    expect(screen.queryByRole("group", { name: "Tipo de vista" })).toBeNull();
    fireEvent.click(boton());
    await screen.findByTestId("pestana-espectro");
  });

  it("datos raros en el espectro (frecuencia y fuerza NaN/infinitas) no rompen la vista", async () => {
    h.red.senales = [
      sen("x", { frecuenciaKhz: NaN, anchoKhz: Infinity, fuerzaDbm: -Infinity, calidad: NaN }),
      sen("y", { frecuenciaKhz: -5, anchoKhz: -1, fuerzaDbm: 400 }),
      sen("z", { frecuenciaKhz: 1e15 }),
    ];
    render(<MapaSenales />);
    await screen.findByTestId("contenido-mapa");
    fireEvent.click(boton());
    await screen.findByTestId("pestana-espectro");
    await screen.findAllByRole("button", { name: /wifi/ });
    expect(screen.queryByText(/NaN|Infinity/)).toBeNull();
  });
});
