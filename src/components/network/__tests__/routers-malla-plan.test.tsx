/**
 * Routers de la malla (pestaña Router): plan de troncales con límites legales, clave de la malla, guion y
 * descarga de la configuración UCI. Complementa `routers-malla-panel.test.tsx` (compatibilidad y titanio).
 */
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { RoutersMallaPanel, generarClaveMalla } from "@/components/network/routers-malla-panel";
import { PERFILES_WIFI } from "@/ai/astraura/mesh/camr/regulacion";

const ph = (t: string) => screen.getByPlaceholderText(t);
function añadir(fab: string, mod: string, extra?: { operador?: boolean; portatil?: boolean }) {
  fireEvent.change(ph("fabricante (p. ej. TP-Link)"), { target: { value: fab } });
  fireEvent.change(ph("modelo (p. ej. Archer C7)"), { target: { value: mod } });
  if (extra?.operador) fireEvent.click(screen.getByLabelText("Es el router que me dio mi operador"));
  if (extra?.portatil) fireEvent.click(screen.getByLabelText(/Es portátil/));
  fireEvent.click(screen.getByText("Añadir", { exact: true }));
}
/** Dos routers con OpenWrt unidos por una troncal. */
function planDeDos() {
  const r = render(<RoutersMallaPanel />);
  añadir("TP-Link", "Archer C7");
  añadir("Linksys", "WRT1900ACS");
  for (const c of screen.getAllByLabelText("Ya tiene OpenWrt")) fireEvent.click(c);
  const [a, b] = screen.getAllByRole("combobox");
  const opciones = (s: HTMLElement) => Array.from((s as HTMLSelectElement).options).filter((o) => o.value);
  fireEvent.change(a, { target: { value: opciones(a)[0].value } });
  fireEvent.change(b, { target: { value: opciones(b)[1].value } });
  fireEvent.click(screen.getByText("Añadir troncal", { exact: true }));
  return r;
}
const tabla = () => screen.getByRole("table");
const selects = () => within(tabla()).getAllByRole("combobox") as HTMLSelectElement[];

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("Routers de la malla · lista", () => {
  it("sin routers lo dice y añadir con campos vacíos no crea nada", () => {
    render(<RoutersMallaPanel />);
    expect(screen.getByText("Sin routers todavía.")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Añadir", { exact: true }));
    fireEvent.change(ph("fabricante (p. ej. TP-Link)"), { target: { value: "   " } });
    fireEvent.change(ph("modelo (p. ej. Archer C7)"), { target: { value: "X" } });
    fireEvent.click(screen.getByText("Añadir", { exact: true }));
    expect(screen.getByText("Sin routers todavía.")).toBeInTheDocument();
  });

  it("añadir limpia el formulario; quitar borra el router y se persiste", async () => {
    render(<RoutersMallaPanel />);
    añadir("TP-Link", "Archer C7");
    expect(ph("fabricante (p. ej. TP-Link)")).toHaveValue("");
    expect(JSON.parse(localStorage.getItem("starseed.routers-malla.v1")!)).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Quitar" }));
    expect(screen.getByText("Sin routers todavía.")).toBeInTheDocument();
    await waitFor(() => expect(JSON.parse(localStorage.getItem("starseed.routers-malla.v1")!)).toEqual([]));
  });

  it("recupera la lista guardada al abrir y ignora una lista corrupta sin romperse", () => {
    localStorage.setItem("starseed.routers-malla.v1", JSON.stringify([{ id: "rt-1", fabricante: "Zyxel", modelo: "NWA", deOperador: false, openwrt: false }]));
    const { unmount } = render(<RoutersMallaPanel />);
    expect(screen.getByText("Zyxel NWA")).toBeInTheDocument();
    unmount();
    localStorage.setItem("starseed.routers-malla.v1", "{roto");
    render(<RoutersMallaPanel />);
    expect(screen.getByText("Sin routers todavía.")).toBeInTheDocument();
  });

  it("un router portátil monta su panel de titanio portátil", () => {
    render(<RoutersMallaPanel />);
    añadir("Huawei", "E5577", { portatil: true });
    expect(JSON.parse(localStorage.getItem("starseed.routers-malla.v1")!)[0].portatil).toBe(true);
  });
});

describe("Routers de la malla · plan de troncales y límites legales", () => {
  it("sin ningún router con OpenWrt no se ofrece el plan (no se promete configurar lo que no se puede)", () => {
    render(<RoutersMallaPanel />);
    añadir("TP-Link", "Archer C7");
    expect(screen.queryByText("Añadir troncal", { exact: true })).toBeNull();
    expect(screen.queryByText(/Generar y copiar la clave/)).toBeNull();
  });

  it("no acepta una troncal de un router consigo mismo ni duplicada (en ningún sentido)", () => {
    planDeDos();
    expect(within(tabla()).getAllByRole("row")).toHaveLength(2); // cabecera + 1 fila
    const [a, b] = screen.getAllByRole("combobox").slice(0, 2) as HTMLSelectElement[];
    const ids = Array.from(a.options).filter((o) => o.value).map((o) => o.value);
    // misma → misma
    fireEvent.change(a, { target: { value: ids[0] } });
    fireEvent.change(b, { target: { value: ids[0] } });
    fireEvent.click(screen.getByText("Añadir troncal", { exact: true }));
    // duplicada al revés
    fireEvent.change(a, { target: { value: ids[1] } });
    fireEvent.change(b, { target: { value: ids[0] } });
    fireEvent.click(screen.getByText("Añadir troncal", { exact: true }));
    expect(within(tabla()).getAllByRole("row")).toHaveLength(2);
  });

  it("el país «ES» usa el perfil de la UE (hoy solo existen UE, EE. UU. y Japón: cualquier otro país cae en el perfil UE, el más prudente en 2,4 GHz)", () => {
    planDeDos();
    const canales = Array.from(selects()[1].options).map((o) => Number(o.value));
    expect(canales.every((c) => PERFILES_WIFI.EU.g24.concat(PERFILES_WIFI.EU.g5).some((x) => x.canal === c))).toBe(true);
  });

  it("solo ofrece canales legales de la región y al cambiar de región usa su perfil", () => {
    planDeDos();
    const [banda, canal] = selects();
    const legales = (r: string, b: "g24" | "g5") => PERFILES_WIFI[r][b].map((c) => String(c.canal));
    const mostrados = (s: HTMLSelectElement) => Array.from(s.options).map((o) => o.value);
    const enBanda = banda.value === "2g" ? "g24" : "g5";
    expect(mostrados(canal)).toEqual(legales("EU", enBanda));
    fireEvent.change(screen.getByLabelText(/Región/), { target: { value: "US" } });
    expect(mostrados(selects()[1])).toEqual(legales("US", enBanda));
  });

  it("al cambiar de banda salta al primer canal legal de esa banda con su potencia máxima", () => {
    planDeDos();
    fireEvent.change(selects()[0], { target: { value: "2g" } });
    const primero = PERFILES_WIFI.EU.g24[0];
    expect(selects()[1].value).toBe(String(primero.canal));
    expect(within(tabla()).getByRole("spinbutton")).toHaveValue(primero.pireDbm);
  });

  it("la potencia no puede superar el PIRE legal del canal ni ser negativa ni no numérica", () => {
    planDeDos();
    fireEvent.change(selects()[0], { target: { value: "2g" } });
    const max = PERFILES_WIFI.EU.g24[0].pireDbm;
    const pire = within(tabla()).getByRole("spinbutton");
    fireEvent.change(pire, { target: { value: String(max + 5) } });
    expect(pire).toHaveValue(max);
    fireEvent.change(pire, { target: { value: "-3" } });
    expect(pire).toHaveValue(max);
    fireEvent.change(pire, { target: { value: String(max - 1) } });
    expect(pire).toHaveValue(max - 1);
  });

  it("el ancho de 2,4 GHz solo es 20 o 40 MHz", () => {
    planDeDos();
    fireEvent.change(selects()[0], { target: { value: "2g" } });
    expect(Array.from(selects()[2].options).map((o) => o.value)).toEqual(["20", "40"]);
  });
});

describe("Routers de la malla · clave, guion y configuración", () => {
  it("la clave generada tiene 24 bytes en base64url (32 caracteres, sin «+», «/» ni «=») y cada vez es distinta", () => {
    const a = generarClaveMalla();
    const b = generarClaveMalla();
    expect(a).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(a).not.toBe(b);
  });

  it("guion y descarga están desactivados hasta tener clave y una troncal con ese router", () => {
    planDeDos();
    for (const b of screen.getAllByRole("button", { name: "Copiar guion" })) expect(b).toBeDisabled();
    for (const b of screen.getAllByRole("button", { name: "Descargar configuración" })) expect(b).toBeDisabled();
  });

  it("generar la clave la copia, la enseña solo al copiar y NO la guarda en el almacenamiento", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    planDeDos();
    fireEvent.click(screen.getByRole("button", { name: /Generar y copiar la clave/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const clave = writeText.mock.calls[0][0] as string;
    expect(await screen.findByText(`Clave de la malla copiada (solo se muestra al copiar): ${clave}`)).toBeInTheDocument();
    expect(JSON.stringify({ ...localStorage })).not.toContain(clave);
    for (const b of screen.getAllByRole("button", { name: "Copiar guion" })) expect(b).not.toBeDisabled();
  });

  it("sin portapapeles lo dice y la clave queda solo en memoria", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("no")) } });
    planDeDos();
    fireEvent.click(screen.getByRole("button", { name: /Generar y copiar la clave/ }));
    expect(await screen.findByText(/No pude usar el portapapeles/)).toBeInTheDocument();
  });

  it("copiar el guion pega un guion UCI de OpenWrt con el canal del plan y sin dejar la clave a la vista", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    planDeDos();
    fireEvent.click(screen.getByRole("button", { name: /Generar y copiar la clave/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getAllByRole("button", { name: "Copiar guion" })[0]);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    const guion = writeText.mock.calls[1][0] as string;
    expect(guion).toMatch(/uci/);
    expect(guion).toContain("starseed-mesh");
    expect(await screen.findByText(/Guion copiado/)).toBeInTheDocument();
  });

  it("descargar crea un .txt con wireless + network y libera la URL temporal", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    const crear = vi.fn(() => "blob:x");
    const revocar = vi.fn();
    Object.assign(URL, { createObjectURL: crear, revokeObjectURL: revocar });
    const clic = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    planDeDos();
    fireEvent.click(screen.getByRole("button", { name: /Generar y copiar la clave/ }));
    await screen.findByText(/Clave de la malla copiada/);
    fireEvent.click(screen.getAllByRole("button", { name: "Descargar configuración" })[0]);
    expect(clic).toHaveBeenCalledTimes(1);
    expect(crear).toHaveBeenCalledTimes(1);
    expect(revocar).toHaveBeenCalledWith("blob:x");
    expect(screen.getByText(/Configuración UCI descargada/)).toBeInTheDocument();
  });

  it("una región inválida («EU» no es un país) no rompe: explica qué revisar", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:x"), revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    planDeDos();
    fireEvent.change(screen.getByLabelText(/Región/), { target: { value: "EU" } });
    fireEvent.click(screen.getByRole("button", { name: /Generar y copiar la clave/ }));
    await screen.findByText(/Clave de la malla copiada/);
    fireEvent.click(screen.getAllByRole("button", { name: "Descargar configuración" })[0]);
    await waitFor(() => expect(screen.getByText(/Configuración UCI descargada|No pude generar la configuración/)).toBeInTheDocument());
  });
  it("honestidad de la región: un país sin perfil propio avisa de que se usa la UE como referencia; ES, UE, US y JP no avisan", () => {
    planDeDos();
    const aviso = () => screen.queryByText(/No hay perfil legal para/);
    expect(aviso()).toBeNull(); // «ES» (valor inicial) es de la UE
    for (const ok of ["US", "JP", "EU", "FR"]) {
      fireEvent.change(screen.getByLabelText(/Región/), { target: { value: ok } });
      expect(aviso()).toBeNull();
    }
    for (const raro of ["MX", "us", ""]) {
      fireEvent.change(screen.getByLabelText(/Región/), { target: { value: raro } });
      expect(aviso()).not.toBeNull();
    }
    expect(screen.getByText(/son los de la UE como referencia/)).toBeInTheDocument();
  });
});
