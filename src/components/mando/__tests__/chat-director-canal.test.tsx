import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ChatDirector, canalDeLaUrl } from "../chat-director";

const nativoFetch = globalThis.fetch;

function json(cuerpo: unknown): Response {
  return { ok: true, status: 200, json: async () => cuerpo } as Response;
}

beforeEach(() => {
  globalThis.fetch = async (input: RequestInfo | URL) => {
    const url = new URL(String(input), "http://localhost");
    if (url.pathname === "/api/mando/canales/archivos") {
      const ver = url.searchParams.get("ver");
      const ruta = url.searchParams.get("ruta") ?? "";
      if (ver === "lista") return json({ ok: true, ver, ruta, truncado: false, medios: [], entradas: [{ nombre: "state.md", ruta: "memory/state.md", tipo: "archivo", clase: "texto", tamano: 5 }] });
      if (ver === "archivo") return json({ ok: true, ver, ruta, nombre: "state.md", clase: "texto", binario: false, texto: "hola", medios: [] });
      return json({ ok: true, ver, ruta, versiones: [] });
    }
    if (url.pathname.includes("/api/mando/modelos")) return json({ modelos: [] });
    if (url.pathname.includes("/api/mando/canales-direccion")) {
      return json({
        generadoEn: "2026-12-12T12:00:00Z", canal: url.searchParams.get("canal"),
        perfil: { id: "contactos", nombre: "Contactos y difusión", tono: "amber", descripcion: "", herramientas: [], reglasClave: [], accionesRapidas: [] },
        vinculo: { sincronizado: true, telegramBot: "@bot", hermesSesion: null, hermesTitulo: "", astrauraPuente: "", gatewayEstado: "", telegramGateway: "" },
        mensajes: [],
      });
    }
    return json({ mensajes: [], entregas: {}, ultimoModelo: "" });
  };
});

afterEach(() => {
  cleanup();
  globalThis.fetch = nativoFetch;
  window.localStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("ChatDirector · carpetas y archivos del canal principal", () => {
  it("«Pedir un cambio a un agente» rellena el cuadro del canal principal sin enviar", async () => {
    render(<ChatDirector />);
    fireEvent.click(await screen.findByRole("button", { name: /Carpetas y archivos del canal/ }));
    fireEvent.click(await screen.findByRole("button", { name: /state\.md/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Pedir un cambio a un agente" }));
    const cuadro = (await screen.findByLabelText("Mensaje a la dirección")) as HTMLTextAreaElement;
    await waitFor(() => expect(cuadro.value).toBe("Cambia `memory/state.md`: "));
  });
});

describe("ChatDirector · canal de la URL", () => {
  const pulsado = (nombre: RegExp) => screen.getByRole("button", { name: nombre }).getAttribute("aria-pressed");

  it("canalDeLaUrl solo acepta canales reales", () => {
    expect(canalDeLaUrl("?pestana=director&canal=contactos")).toBe("contactos");
    expect(canalDeLaUrl("?canal=general")).toBe("general");
    expect(canalDeLaUrl("?canal=inventado")).toBeNull();
    expect(canalDeLaUrl("")).toBeNull();
  });

  it("con ?canal=contactos queda ese canal", async () => {
    window.history.replaceState(null, "", "/genesis?pestana=director&canal=contactos");
    render(<ChatDirector />);
    await waitFor(() => expect(pulsado(/Contactos/)).toBe("true"));
    expect(pulsado(/Principal/)).toBe("false");
  });

  it("con un canal inventado o sin parámetro, el de siempre", async () => {
    window.history.replaceState(null, "", "/genesis?pestana=director&canal=inventado");
    render(<ChatDirector />);
    await screen.findByRole("button", { name: /Principal/ });
    expect(pulsado(/Principal/)).toBe("true");
    cleanup();
    window.history.replaceState(null, "", "/genesis?pestana=director");
    render(<ChatDirector />);
    await screen.findByRole("button", { name: /Principal/ });
    expect(pulsado(/Principal/)).toBe("true");
  });
});
