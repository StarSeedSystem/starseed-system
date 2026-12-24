// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/ui/confirm-dialog";
import { archivoDe, pedirDondeEjecutar } from "@/lib/servidores-starseed/abrir";
import { olvidarCuenta } from "@/lib/servidores-starseed/cuenta";
import { NO_DISPONIBLE } from "@/lib/servidores-starseed/interruptores";
import { costeHora, nombreSeguro } from "@/lib/servidores-starseed/nodo";
import { PanelServidoresStarseed } from "../panel-servidores-starseed";
import { VentanaDondeEjecutar } from "../ventana-donde-ejecutar";

const { rpc, sesion } = vi.hoisted(() => ({ rpc: vi.fn(), sesion: { valor: { access_token: "sesion" } as object | null } }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ rpc, auth: { getSession: async () => ({ data: { session: sesion.valor } }), onAuthStateChange: () => ({}) } }) }));
vi.mock("@/context/appearance-context", () => ({ useAppearance: () => ({ config: { themeStore: { activeMode: "primary" } } }) }));

const TARIFA = { almacenGbMes: 0.9, discoGbMes: 12, vcpuHora: 1.5, ramGbHora: 1, salidaGb: 2, iaMilTokens: 0.5, vpnGb: 2 };
const cartera = (x: object = {}) => ({
  encendidas: false, prueba: true, saldo: 10_000, plan: "galaxia", precioSemilla: 0.01, tarifa: TARIFA, cafe: { tope: 500, usado: 0 }, gastoHoy: 3, gastoMes: { ia: 1.5 },
  planes: [{ id: "brote", nombre: "Brote", semillasMes: 100, usd: 1 }, { id: "galaxia", nombre: "Galaxia", semillasMes: 10_000, usd: 90 }],
  lotes: [{ id: "l1", origen: "plan", restante: 10_000, caduca: "2027-02-01T00:00:00Z" }], topes: [{ ambito: "ia", periodo: "dia", tope: 20 }],
  compras: [{ concepto: "Plan Galaxia", semillas: 10_000, usd: 90, simulada: true, creada: "2026-12-24T00:00:00Z" }], gastos: [], ...x,
});
const nodo = (x: object = {}) => ({ id: "a1", nombre: "StarSeed A1", pais: "MX", region: "Querétaro", url: "https://nodo.prueba", prueba: true, capacidad: {}, visto: null, topeDia: 500, ...x });
const recurso = (x: object = {}) => ({ id: "a".repeat(24), tipo: "neurona", nombre: "Taller", config: { vcpu: 0.5, ramMb: 512, discoMb: 1024, apagarMin: 60 }, estado: "encendido", motivo: null, creado: 0, gastado: 1, porHora: 1.27, porHoraParado: 0.016, web: null, pase: null, ...x });

let recursos: object[] = [];
let respuestas: Record<string, (init: RequestInit) => unknown> = {};
const pedidos: { que: string; init: RequestInit }[] = [];
const enBase = (c: object | null, n: object[]) => rpc.mockImplementation(async (f: string) =>
  f === "semillas_mi_cartera" ? { data: c } : f === "starseed_mis_nodos" ? { data: n } : f === "semillas_mis_granos" ? { data: { disponible: true, simulado: true, granos: [] } } : { data: null });
const llamadas = (f: string) => rpc.mock.calls.filter((c) => c[0] === f);
const abrir = (pestana = "") => { window.history.replaceState(null, "", `/servidores-starseed${pestana && `?pestana=${pestana}`}`); return render(<ConfirmProvider><PanelServidoresStarseed /></ConfirmProvider>); };

beforeEach(() => {
  recursos = []; respuestas = {}; pedidos.length = 0;
  sesion.valor = { access_token: "sesion" };
  enBase(cartera(), [nodo()]);
  vi.stubGlobal("fetch", vi.fn(async (u: string, init: RequestInit = {}) => {
    const que = `${init.method ?? "GET"} ${u.replace("https://nodo.prueba", "")}`;
    pedidos.push({ que, init });
    if (respuestas[que]) return Response.json(respuestas[que](init));
    if (que === "GET /v1/nodo") return Response.json({ id: "a1", nombre: "StarSeed A1", oferta: { vcpu: 1, ramMb: 1536, discoMb: 5120 }, libre: { vcpu: 1, ramMb: 1536, discoMb: 5120 }, tarifa: TARIFA, ia: ["starseed/ligero"] });
    if (que === "GET /v1/mio") return Response.json({ recursos, usadoBytes: 0, eventos: [] });
    return Response.json({ error: "no existe" }, { status: 404 });
  }));
});
afterEach(() => { cleanup(); act(() => olvidarCuenta()); rpc.mockReset(); });

describe("cuenta de prueba", () => {
  it("quien no es de prueba sigue viendo «todavía no disponible» y nadie llama al nodo", async () => {
    enBase(cartera({ prueba: false }), []);
    abrir();
    await waitFor(() => expect(llamadas("semillas_mi_cartera")).toHaveLength(1));
    expect(screen.getByText(NO_DISPONIBLE)).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Mi servidor" })).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("enseña el nodo y crea y enciende una neurona virtual con la sesión de la persona", async () => {
    const r = recurso({ estado: "parado" });
    respuestas["POST /v1/recursos"] = (i) => { recursos = [recurso()]; return { ...r, id: JSON.parse(String(i.body)).id }; };
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Crear" }));
    await waitFor(() => expect(screen.getByLabelText("Memoria")).toHaveAttribute("max", "1536"));
    fireEvent.submit(screen.getByLabelText("Memoria").closest("form")!);
    expect(await screen.findByText("Taller")).toBeInTheDocument();
    const crear = pedidos.find((p) => p.que === "POST /v1/recursos")!;
    expect(new Headers(crear.init.headers).get("authorization")).toBe("Bearer sesion");
    expect(JSON.parse(String(crear.init.body))).toMatchObject({ tipo: "neurona", config: { vcpu: 0.5, ramMb: 512 } });
    expect(JSON.parse(String(crear.init.body)).id).toMatch(/^[a-f0-9]{24}$/);
    expect(pedidos.some((p) => /\/encender$/.test(p.que))).toBe(true);
  });

  it("sin permiso no se pregunta nada al nodo; autorizarlo guarda el tope", async () => {
    enBase(cartera(), [nodo({ topeDia: null })]);
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Autorizar este nodo" }));
    await waitFor(() => expect(llamadas("starseed_autorizar_nodo")[0][1]).toEqual({ p_nodo: "a1", p_tope_dia: 100 }));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("la compra libre se confirma, avisa de que es simulada y al reintentar usa la misma clave", async () => {
    abrir("cartera");
    fireEvent.change(await screen.findByLabelText("Semillas"), { target: { value: "250" } });
    let falla = true;
    const base = rpc.getMockImplementation()!;
    rpc.mockImplementation(async (f: string) => (f === "semillas_comprar" && falla ? { data: null, error: { message: "Failed to fetch" } } : base(f)));
    const comprar = async () => {
      fireEvent.click(screen.getByRole("button", { name: "Comprar Semillas" }));
      const d = await screen.findByRole("alertdialog");
      expect(d).toHaveTextContent("no se cobra nada");
      fireEvent.click(within(d).getByRole("button", { name: "Comprar" }));
    };
    await comprar();
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo hablar con tu cartera");
    falla = false;
    await comprar();
    expect(await screen.findByText("Se añadieron 250 Semillas.")).toBeInTheDocument();
    const [a, b] = llamadas("semillas_comprar").map((c) => c[1]);
    expect(a).toEqual(b);
    expect(a.p_clave).toMatch(/^[A-Za-z0-9-]{8,64}$/);
  });

  it("los planes salen de la base y se puede quitar un límite", async () => {
    abrir("limites");
    fireEvent.click(await screen.findByRole("button", { name: "Quitar el límite de IA al día" }));
    await waitFor(() => expect(llamadas("semillas_poner_tope")[0][1]).toEqual({ p_ambito: "ia", p_periodo: "dia", p_tope: null }));
  });
});

describe("«Dónde ejecutar…» con un nodo", () => {
  const ventana = async (nombre: string) => {
    render(<VentanaDondeEjecutar />);
    act(() => pedirDondeEjecutar({ nombre, abrirAqui: vi.fn(), archivo: archivoDe(nombre, undefined, "print(1)") }));
    return within(await screen.findByRole("dialog"));
  };

  it("ejecuta un .py en la neurona virtual y enseña su salida", async () => {
    recursos = [recurso()];
    const id = "a".repeat(24), ordenes: { orden: string }[] = [];
    respuestas[`POST /v1/recursos/${id}/orden`] = (i) => { ordenes.push(JSON.parse(String(i.body))); return { texto: "1\n", codigo: 0, carpeta: "/datos" }; };
    respuestas[`PUT /v1/recursos/${id}/archivo?ruta=${encodeURIComponent("/datos/programas/hola.py")}`] = () => ({});
    const v = await ventana("hola.py");
    await waitFor(() => expect(v.getByRole("button", { name: /En servidores StarSeed/ })).toBeEnabled());
    fireEvent.click(v.getByRole("button", { name: /En servidores StarSeed/ }));
    await waitFor(() => expect(v.getByRole("button", { name: "Ejecutar" })).toBeEnabled());
    fireEvent.click(v.getByRole("button", { name: "Ejecutar" }));
    expect(await v.findByText("Terminó bien")).toBeInTheDocument();
    expect(v.getByLabelText("Resultado")).toHaveTextContent("1");
    expect(ordenes.at(-1)!.orden).toBe("python3 'hola.py'");
  });

  it("lo que no sabe ejecutar lo dice y no se puede pulsar", async () => {
    const v = await ventana("Plano.blend");
    expect(await v.findByText(/ejecuta programas \.py/)).toBeInTheDocument();
    expect(v.getByRole("button", { name: /En servidores StarSeed/ })).toBeDisabled();
  });
});

describe("piezas puras", () => {
  it("el nombre de un archivo nunca cuela otra orden ni sale de la carpeta", () => {
    expect(nombreSeguro("a'; rm -rf / #.py")).toBe("a__ rm -rf _ _.py");
    expect(nombreSeguro("../../canción.sh")).toBe("_.._cancion.sh");
    expect(nombreSeguro("x".repeat(300) + ".py")).toHaveLength(90);
  });
  it("cuesta lo mismo que en el nodo", () => {
    const c = { vcpu: 1, ramMb: 1024, discoMb: 1024 };
    expect(costeHora("neurona", c, true, TARIFA)).toBeCloseTo(2.5 + 12 / 730);
    expect(costeHora("neurona", c, false, TARIFA)).toBeCloseTo(12 / 730);
    expect(costeHora("almacen", c, true, TARIFA)).toBeCloseTo(0.9 / 730);
  });
});
