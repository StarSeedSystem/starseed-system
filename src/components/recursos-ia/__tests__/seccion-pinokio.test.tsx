// @vitest-environment jsdom
/** Pinokio en «Recursos de IA» (REP-pinokiocomputer-pinokio): elección del aparato, enlace y textos. */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { elegirNeurona, encajeEn, enlacePinokio, PROYECTOS_PINOKIO } from "@/lib/recursos-ia/gestor-pinokio";
import type { InventarioRecursos, MedioAlmacen, NeuronaRecursos, Procesador } from "@/lib/recursos-ia/tipos";
import { SeccionPinokio } from "../seccion-pinokio";

const abrirVentanaControl = vi.hoisted(() => vi.fn());
vi.mock("@/components/control-remoto/anfitrion-control", () => ({ abrirVentanaControl }));

const de = (id: string) => PROYECTOS_PINOKIO.find((p) => p.id === id)!;
const neurona = (id: string, so: string, o: { esta?: boolean; online?: boolean; ram?: number; cpu?: Partial<Procesador>; gpu?: Partial<Procesador>; discos?: Partial<MedioAlmacen>[] } = {}): NeuronaRecursos => {
    const base = { neuronaId: id, so, aceleradores: [], runtimes: [], via: "local" as const, disponible: true, fuente: "detectado" as const };
    return {
        id, nombre: id, online: o.online ?? true, esEsta: o.esta ?? false, vias: ["local"],
        procesadores: [
            { ...base, id: `${id}:cpu`, tipo: "cpu", nombre: "CPU", ramGb: o.ram ?? 32, ...o.cpu },
            ...(o.gpu ? [{ ...base, id: `${id}:gpu`, tipo: "gpu" as const, nombre: "GPU", ...o.gpu }] : []),
        ],
        almacenes: (o.discos ?? [{ libreGb: 200 }]).map((d, i) => ({
            id: `${id}:${i}`, tipo: "neurona-local", etiqueta: `Disco ${i}`, neuronaId: id, via: "local", persistente: true, privado: true, disponible: true, fuente: "detectado", ...d,
        })),
    };
};
const inv = (...neuronas: NeuronaRecursos[]): InventarioRecursos => ({ generado: "", estaNeuronaId: "", neuronas, almacenesSueltos: [], procesadoresSueltos: [], avisos: [] });
const NVIDIA = (vramGb?: number): Partial<Procesador> => ({ aceleradores: ["cuda"], vramGb });

describe("elección del aparato", () => {
    it("prefiere este aparato si cabe y otro propio si no", () => {
        const mac = neurona("mac", "macOS 26.3", { esta: true, gpu: { aceleradores: ["metal"] } });
        const pc = neurona("pc", "Linux (Ubuntu 24.04)", { gpu: NVIDIA(16) });
        expect(elegirNeurona(de("kokoro"), inv(pc, mac)).elegida?.neurona.id).toBe("mac");
        expect(elegirNeurona(de("trellis"), inv(mac, pc)).elegida).toMatchObject({ estado: "cabe", neurona: { id: "pc" } });
    });

    it("lo seguro en otro aparato gana a lo dudoso en este", () => {
        const aqui = neurona("aqui", "Windows", { esta: true, discos: [] });
        expect(elegirNeurona(de("kokoro"), inv(aqui, neurona("pc", "Linux"))).elegida?.neurona.id).toBe("pc");
        expect(elegirNeurona(de("kokoro"), inv(aqui)).elegida?.estado).toBe("duda");
    });

    it("rechaza móviles, apagadas, sin permiso, sin NVIDIA, con poca memoria o sin sitio, y dice por qué", () => {
        const motivo = (id: string, n: NeuronaRecursos) => { const e = encajeEn(de(id), n); expect(e.estado).toBe("no"); return e.motivos[0]; };
        for (const so of ["Android", "iOS", "desconocido"]) expect(motivo("kokoro", neurona("m", so))).toMatch(/Mac, Windows y Linux/);
        expect(motivo("kokoro", neurona("a", "Linux", { online: false }))).toMatch(/apagada/);
        expect(motivo("kokoro", neurona("a", "Linux", { cpu: { disponible: false } }))).toMatch(/no comparte/);
        expect(motivo("trellis", neurona("a", "Linux"))).toMatch(/NVIDIA/);
        expect(motivo("trellis", neurona("a", "Linux", { gpu: NVIDIA(8) }))).toMatch(/8 GB.*16 GB/);
        expect(motivo("kokoro", neurona("a", "Linux", { ram: 4 }))).toMatch(/4 GB de RAM/);
        expect(motivo("kokoro", neurona("a", "Linux", { discos: [{ libreGb: 9 }] }))).toMatch(/10 GB libres/);
        expect(motivo("comfyui", neurona("a", "macOS 14", { cpu: { arquitectura: "x86_64" } }))).toMatch(/procesador Apple/);
    });

    it("lo que el navegador o Windows no dejan ver es duda, no un no", () => {
        expect(encajeEn(de("framepack"), neurona("w", "win32")).motivos[0]).toMatch(/NVIDIA con 6 GB/);
        expect(encajeEn(de("framepack"), neurona("w", "Windows", { ram: 8, gpu: NVIDIA(8), cpu: { fuente: "estimado" } }))).toMatchObject({ estado: "duda", motivos: [expect.stringMatching(/16 GB de RAM/)] });
    });

    it("un procesador o una tarjeta que solo estima el navegador no descartan el aparato", () => {
        const estimado = { fuente: "estimado" as const };
        // Firefox dice «Intel» en todos los Mac, también en los M1.
        const firefox = neurona("m", "macOS", { cpu: { ...estimado, arquitectura: "x86_64" } });
        expect(encajeEn(de("comfyui"), firefox)).toMatchObject({ estado: "duda", motivos: [expect.stringMatching(/procesador Apple/)] });
        expect(encajeEn(de("comfyui"), neurona("m", "macOS", { cpu: estimado, gpu: { ...estimado, nombre: "Apple M1, or similar" } })).estado).toBe("cabe");
        // Un portátil con dos tarjetas solo enseña al navegador la integrada.
        for (const so of ["Windows", "Linux"]) {
            const portatil = neurona("p", so, { cpu: estimado, gpu: { ...estimado, nombre: "Intel UHD" } });
            expect(encajeEn(de("framepack"), portatil)).toMatchObject({ estado: "duda", motivos: [expect.stringMatching(/NVIDIA/)] });
        }
    });

    it("entre aparatos dudosos elige el que tiene menos por comprobar", () => {
        const portatil = neurona("portatil", "Windows", { esta: true, discos: [] });
        const pc = neurona("pc", "Windows", { gpu: NVIDIA(12), discos: [] });
        expect(elegirNeurona(de("framepack"), inv(portatil, pc)).elegida?.neurona.id).toBe("pc");
    });

    it("usa el disco externo solo si el interno no tiene sitio", () => {
        const discos = (libreGb: number) => [{ tipo: "disco-externo" as const, libreGb: 400, etiqueta: "SSD" }, { libreGb, etiqueta: "Interno" }];
        expect(encajeEn(de("comfyui"), neurona("m", "macOS", { discos: discos(100) })).disco?.etiqueta).toBe("Interno");
        expect(encajeEn(de("comfyui"), neurona("m", "macOS", { discos: discos(9) })).disco?.etiqueta).toBe("SSD");
    });

    it("el enlace solo abre guiones de editores verificados", () => {
        expect(enlacePinokio(de("comfyui"))).toBe("pinokio://download?uri=https%3A%2F%2Fgithub.com%2Fpinokiofactory%2Fcomfy");
        expect(PROYECTOS_PINOKIO.every((p) => enlacePinokio(p))).toBe(true);
        for (const guion of ["https://github.com/otro/comfy", "https://github.com/pinokiofactory/../otro/x", "javascript:alert(1)"]) expect(enlacePinokio({ guion })).toBeNull();
    });
});

describe("SeccionPinokio", () => {
    afterEach(cleanup);

    it("no ofrece el enlace hasta pulsar, y entonces dice cuánto ocupa", () => {
        render(<SeccionPinokio inv={inv(neurona("pc", "Linux", { esta: true, gpu: NVIDIA(24) }))} />);
        const t = within(screen.getByTestId("pinokio-framepack"));
        expect(t.queryByRole("link", { name: /Abrir en Pinokio/ })).toBeNull();
        fireEvent.click(t.getByRole("button", { name: /Instalar FramePack/ }));
        expect(t.getByText(/más de 30 GB/)).toBeTruthy();
        expect(t.getByRole("link", { name: /Abrir en Pinokio/ }).getAttribute("href")).toMatch(/^pinokio:\/\/download/);
    });

    it("desde un móvil abre el control del aparato que sí puede; sin ninguno, lo explica", async () => {
        const movil = neurona("movil", "Android", { esta: true });
        const { rerender } = render(<SeccionPinokio inv={inv(movil, neurona("pc", "Linux"))} />);
        const t = () => within(screen.getByTestId("pinokio-kokoro"));
        fireEvent.click(t().getByRole("button", { name: /Instalar Kokoro/ }));
        fireEvent.click(t().getByRole("button", { name: /Controlar «pc»/ }));
        await vi.waitFor(() => expect(abrirVentanaControl).toHaveBeenCalledWith("pc", "pc"));
        expect(t().getByRole("button", { name: /Copiar enlace/ })).toBeTruthy();
        expect(t().queryByRole("link", { name: /Abrir en Pinokio/ })).toBeNull();
        rerender(<SeccionPinokio inv={inv(movil)} />);
        expect(t().getByText(/Ninguno de tus aparatos/)).toBeTruthy();
        expect(t().queryByRole("button")).toBeNull();
    });
});
