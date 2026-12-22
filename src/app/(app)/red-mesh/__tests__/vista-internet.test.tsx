import { readFileSync } from "node:fs";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const busqueda = vi.hoisted(() => ({ valor: "" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(busqueda.valor) }));
vi.mock("@/components/mesh/red-mesh-center", () => ({ RedMeshCenter: () => <div data-testid="malla" /> }));
vi.mock("@/components/mesh/mapa-senales/internet/sugerencias-antenas", () => ({ SugerenciasAntenas: () => null }));
vi.mock("@/components/mesh/mapa-senales/internet/tarjeta-internet-gratuito", () => ({
  TarjetaInternetGratuito: () => <section aria-label="Internet gratuito" />,
}));

import { paginaConectado } from "../../../../../deploy/internet-gratuito/pagina.mjs";
import RedMeshPage from "../page";

afterEach(cleanup);
const mallaDetras = () => screen.getByTestId("malla").parentElement!.className.includes("order-2");

describe("/red-mesh", () => {
  it("lleva «Internet gratuito» y solo lo pone lo primero si se llega por el enlace de la app", () => {
    render(<RedMeshPage />);
    expect(screen.getByRole("region", { name: "Internet gratuito" })).toBeTruthy();
    expect(mallaDetras()).toBe(false);
    cleanup();
    busqueda.valor = "vista=internet";
    render(<RedMeshPage />);
    expect(mallaDetras()).toBe(true);
  });

  it("la ventana, el nodo y la app usan el mismo enlace y la misma pantalla", () => {
    const rust = readFileSync("native/src-tauri/src/enlaces_app.rs", "utf8");
    const enlace = /ENLACE_INTERNET: &str = "([^"]+)"/.exec(rust)![1];
    const ruta = /RUTA_INTERNET: &str = "([^"]+)"/.exec(rust)![1];
    expect(ruta).toBe("/red-mesh?vista=internet");
    const ventana = readFileSync("src/app/internet/ventana-internet.tsx", "utf8");
    expect(ventana).toContain(`"${enlace}"`);
    expect(ventana).toContain(`"${ruta}"`);
    expect(readFileSync("deploy/internet-gratuito/portal.mjs", "utf8")).toContain(`abrirApp: "${enlace}"`);
  });

  it("en la ventanita del Wi-Fi de Android, el nodo quita el botón que ahí no abriría nada", () => {
    const html: string = paginaConectado({ web: "https://web.prueba", abrirApp: "starseed://malla/internet-gratuito", guia: null, ir: "abrir", nonce: "n" });
    const guion = html.indexOf("<script");
    // El navegador ejecuta el guion al encontrarlo: solo existe lo que va antes.
    document.body.innerHTML = html.slice(html.indexOf("<body"), guion);
    expect(document.getElementById("abrir")).not.toBeNull();
    const codigo = html.slice(html.indexOf(">", guion) + 1, html.indexOf("</script>"));
    new Function("navigator", "setTimeout", codigo)({ userAgent: "Android 14; Pixel 7 Build/UQ1A; wv) AppleWebKit" }, () => 0);
    expect(document.getElementById("abrir")).toBeNull();
    document.body.innerHTML = "";
  });

  it("el esquema está declarado en Android y escritorio, y Nexus y Café no se lo quedan", () => {
    const conf = (n: string) => JSON.parse(readFileSync(`native/src-tauri/${n}`, "utf8")).plugins["deep-link"];
    const os = conf("tauri.conf.json");
    expect(os.desktop.schemes).toEqual(["starseed"]);
    expect(os.mobile).toEqual([{ scheme: ["starseed"], host: "malla", appLink: false }]);
    for (const n of ["tauri.nexus.conf.json", "tauri.cafe.conf.json"]) {
      expect(conf(n).desktop.schemes).not.toContain("starseed");
      expect(conf(n).mobile).toEqual([]);
    }
    const lib = readFileSync("native/src-tauri/src/lib.rs", "utf8");
    expect(lib).toMatch(/es_starseed_os\(app\.handle\(\)\) \{\s*enlaces_app::iniciar\(app\.handle\(\)\);/);
  });
});
