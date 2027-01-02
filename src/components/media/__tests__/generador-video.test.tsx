/** @vitest-environment jsdom */
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { WAN22_5B } from "@/lib/imagenes/modelos-video";

vi.mock("@/lib/brains/servers", () => ({
  listServers: async () => [{ id: "1", name: "PC del estudio", kind: "service", endpoint: "http://pc:8188", config: { connector: "comfyui" }, shared: false }],
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, onClick, disabled }: ComponentProps<"button">) => <button type="button" onClick={onClick} disabled={disabled}>{children}</button>,
}));
import MediaGenPanel from "../media-gen-panel";

const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200 });
beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Generar un vídeo", () => {
  it("no toca la red hasta pulsar; luego busca en tus servidores y dice qué falta y cuánto ocupa", async () => {
    const f = vi.fn(async (u: RequestInfo | URL) => {
      const url = String(u);
      if (!url.startsWith("http://pc:8188")) throw new TypeError("sin conexión");
      return url.endsWith("/system_stats") ? json({ devices: [{ name: "RTX", type: "cuda", vram_total: 12 * 1024 ** 3 }] }) : json({});
    });
    vi.stubGlobal("fetch", f);
    render(<MediaGenPanel />);
    fireEvent.change(screen.getByLabelText("Descripción del vídeo"), { target: { value: "olas al amanecer" } });
    expect(f).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Generar vídeo" }));
    await waitFor(() => expect(screen.getByText(/PC del estudio puede generar vídeo.*16,9 GB/)).toBeTruthy());
    for (const a of WAN22_5B.archivos) expect(screen.getByText(a.nombre).getAttribute("href")).toBe(a.url);
  });
});
