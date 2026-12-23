import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { nombresLibres } from "../radar-aparatos";
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { estimarPosicion } from "@/lib/malla/senales/posiciones-radar";
import { medidasDeGrupo } from "@/lib/malla/senales/agrupar-aparatos";
import type { GrupoAparato } from "@/lib/network/agrupar-por-aparato";
import { CATALOGO_ESTILOS } from "@/lib/widgets/estilos/catalogo";
import { PIELES_RADAR } from "@/lib/widgets/estilos/modelo";
import { EstiloWidgetContexto } from "../../contexto-estilo";

const antena = (id: string, etiqueta: string, distanciaM: number | null) => ({
  senal: { id, antenna: "ble", quality: 0.7, metrics: [], placement: { mode: "sector", distanceM: null } }, medio: "ble", etiqueta, calidad: 0.7, distanciaM, posicion: "rf", oidaPorOtra: false,
});
const grupo = (id: string, nombre: string, extra: Partial<GrupoAparato> = {}): GrupoAparato => ({
  id: `grupo:${id}`, clave: id, claves: [id], esYo: false, sinIdentificar: false, hermano: false, nombre, aparato: "Android", cuenta: "propia", perfil: null,
  representante: null, posicionDe: null, antenas: [antena(`${id}-a`, "Bluetooth LE", null), antena(`${id}-b`, "Wi-Fi / LAN (IP)", null)] as never,
  mejorCalidad: 0.7, estado: "activa", ultimaVez: null, familias: [], simulado: false, ...extra,
});
const grupos = [grupo("yo", "Portátil", { esYo: true }), grupo("t", "Teléfono de sala"), grupo("b", "Tableta", { cuenta: "otra", estado: "desconectada" })];

vi.mock("../use-aparatos-radar", () => ({
  useAparatosRadar: () => ({
    grupos, ocultos: 0, verViejos: false, setVerViejos: () => undefined, contexto: {}, nombreYo: "Portátil",
    posicionDe: new Map(grupos.filter((g) => !g.esYo).map((g) => [g.id, estimarPosicion(medidasDeGrupo(g, {}), { gps: null })])),
    bluetooth: { buscando: false, detalle: "", alternar: () => undefined },
  }),
}));

import { repartoRadar, useRadarOculto, ZonaRadar } from "../zona-radar";

afterEach(() => { cleanup(); localStorage.clear(); });

function Banco({ ancho = 640, alto = 320, ajustes, onAjustes, piel }: { ancho?: number; alto?: number; ajustes?: Record<string, unknown>; onAjustes?: (p: Record<string, unknown>) => void; piel?: string }) {
  const [oculto, poner] = useRadarOculto(ajustes, onAjustes);
  return (
    <EstiloWidgetContexto.Provider value={{ tipo: "MESH_RADAR", estilo: CATALOGO_ESTILOS[0], ajustes: piel ? { disenoInterior: piel } : null, acento: null, acento2: null }}>
      <ZonaRadar tipo="MESH_RADAR" ancho={ancho} alto={alto} acento="#22d3ee" oculto={oculto} onOculto={poner} />
    </EstiloWidgetContexto.Provider>
  );
}

describe("radar de los widgets", () => {
  it("reparte según el hueco", () => {
    expect(repartoRadar(640, 320, false, true)).toBe("lado");
    expect(repartoRadar(260, 460, false, true)).toBe("columna");
    expect(repartoRadar(200, 200, false, true)).toBe("radar");
    expect(repartoRadar(640, 320, false, false)).toBe("radar");
    expect(repartoRadar(200, 200, true, false)).toBe("lista");
  });

  it("ocultar el radar deja la lista, se guarda en el widget y se puede volver", () => {
    const guardar = vi.fn();
    render(<Banco onAjustes={guardar} />);
    expect(screen.getByTestId("radar-widget")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ocultar el radar y dejar solo la lista" }));
    expect(screen.queryByTestId("radar-widget")).toBeNull();
    expect(screen.getByRole("list", { name: "Aparatos detectados" })).toBeInTheDocument();
    expect(guardar).toHaveBeenLastCalledWith({ radarOculto: true });
    fireEvent.click(screen.getByRole("button", { name: "Mostrar el radar" }));
    expect(screen.getByTestId("radar-widget")).toBeInTheDocument();
    expect(guardar).toHaveBeenLastCalledWith({ radarOculto: false });
  });

  it("respeta lo guardado en el widget", () => {
    render(<Banco ajustes={{ radarOculto: true }} />);
    expect(screen.queryByTestId("radar-widget")).toBeNull();
  });

  it("una entrada por aparato; al elegirlo en el radar se despliegan sus antenas", () => {
    render(<Banco />);
    const lista = screen.getByRole("list", { name: "Aparatos detectados" });
    expect(within(lista).getAllByRole("button")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: /^Teléfono de sala: posición por/ }));
    const antenas = screen.getByRole("list", { name: "Antenas de Teléfono de sala" });
    expect(within(antenas).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByRole("list", { name: "Antenas de Tableta" })).toBeNull();
  });

  it("la leyenda filtra por fuente de la posición", () => {
    render(<Banco />);
    fireEvent.click(screen.getByRole("button", { name: /sin medir: 2/ }));
    expect(screen.queryByRole("button", { name: /^Tableta: posición/ })).toBeNull();
  });

  it.each(PIELES_RADAR)("la piel «%s» cambia el dibujo pero no el sitio ni el número de aparatos", (piel) => {
    const { container } = render(<Banco piel={piel} />);
    expect(screen.getByTestId("radar-widget")).toHaveAttribute("data-piel", piel);
    expect(container.querySelectorAll("[data-aparato]")).toHaveLength(2);
    expect(container.innerHTML).not.toMatch(/NaN/);
  });
});

describe("nombres sobre el radar", () => {
  it("si dos nombres se tapan, se queda uno; el que cae en el centro no sale", () => {
    const en = (id: string, x: number, y: number) => ({ id, x, y, radioMarca: 4, caja: { x: x + 6, y: y - 6, ancho: 40, alto: 12 } });
    const libres = nombresLibres([en("a", 20, 20), en("b", 40, 24), en("c", 70, 100), en("d", 20, 160)] as never, { x: 100, y: 100 }, 14);
    expect(libres.has("d")).toBe(true);
    expect(libres.has("a") && libres.has("b")).toBe(false);
    expect(libres.has("c")).toBe(false);
  });
});
