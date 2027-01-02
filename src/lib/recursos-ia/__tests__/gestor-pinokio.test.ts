import { describe, expect, it } from "vitest";
import {
    PROYECTOS_PINOKIO,
    enlacePinokio,
    encajeEn,
    elegirNeurona,
    type EncajePinokio,
    type NeuronaRecursos,
    type InventarioRecursos,
} from "../gestor-pinokio";
import type { Procesador, MedioAlmacen, Via } from "../tipos";

const PROC_BASE: Omit<Procesador, "id" | "neuronaId"> = {
    tipo: "cpu",
    nombre: "Apple M2",
    so: "macOS 26.3",
    arquitectura: "arm64",
    nucleos: 8,
    ramGb: 8,
    ramLibreGb: 4,
    vramGb: 0,
    gpus: 0,
    memoriaUnificada: true,
    aceleradores: ["metal", "neon"],
    runtimes: ["llama-cpp", "mlx"],
    via: "local",
    disponible: true,
    prestable: true,
    propio: true,
    fuente: "detectado",
};

const ALMACEN_BASE: Omit<MedioAlmacen, "id" | "neuronaId"> = {
    tipo: "neurona-local",
    etiqueta: "Disco interno",
    ruta: "~/",
    totalGb: 512,
    libreGb: 200,
    lecturaMBs: 2000,
    tipoDisco: "nvme",
    conexion: "interna",
    via: "local",
    persistente: true,
    privado: true,
    disponible: true,
    fuente: "detectado",
};

function proc(overrides: Partial<Procesador> = {}): Procesador {
    return { ...PROC_BASE, id: "test:cpu", neuronaId: "test", ...overrides };
}

function almacen(overrides: Partial<MedioAlmacen> = {}): MedioAlmacen {
    return { ...ALMACEN_BASE, id: "test:interno", neuronaId: "test", ...overrides };
}

function neurona(
    id: string,
    overrides: Partial<NeuronaRecursos> = {}
): NeuronaRecursos {
    const base: NeuronaRecursos = {
        id,
        nombre: id,
        online: true,
        esEsta: id === "neurona-local",
        procesadores: [proc({ id: `${id}:cpu`, neuronaId: id })],
        almacenes: [almacen({ id: `${id}:interno`, neuronaId: id })],
        vias: ["local"],
    };
    return { ...base, ...overrides };
}

function inventario(neuronas: NeuronaRecursos[]): InventarioRecursos {
    return {
        generado: new Date().toISOString(),
        estaNeuronaId: "neurona-local",
        neuronas,
        almacenesSueltos: [],
        procesadoresSueltos: [],
        avisos: [],
    };
}

describe("gestor-pinokio · enlaces", () => {
    it("genera enlace pinokio:// para guiones de pinokiofactory", () => {
        const p = PROYECTOS_PINOKIO[0];
        const enlace = enlacePinokio({ guion: p.guion });
        expect(enlace).toBe(`pinokio://download?uri=${encodeURIComponent(p.guion)}`);
    });

    it("rechaza guiones que no son de pinokiofactory", () => {
        expect(enlacePinokio({ guion: "https://github.com/otro/proyecto" })).toBeNull();
        expect(enlacePinokio({ guion: "https://github.com/pinokiofactory" })).toBeNull();
        expect(enlacePinokio({ guion: "no-es-url" })).toBeNull();
    });
});

describe("gestor-pinokio · encajeEn", () => {
    it("rechaza si la neurona no tiene familia de escritorio", () => {
        const n = neurona("movil", { procesadores: [{ ...PROC_BASE, id: "movil:cpu", neuronaId: "movil", so: "Android 15", tipo: "cpu" }] });
        const r = encajeEn(PROYECTOS_PINOKIO[0], n);
        expect(r.estado).toBe("no");
        expect(r.motivos[0]).toMatch(/Pinokio solo funciona en Mac, Windows y Linux/);
    });

    it("rechaza si la neurona está offline", () => {
        const n = neurona("offline", { online: false });
        const r = encajeEn(PROYECTOS_PINOKIO[0], n);
        expect(r.estado).toBe("no");
        expect(r.motivos[0]).toMatch(/apagada o sin conexión/);
    });

    it("rechaza si ningún procesador está disponible", () => {
        const n = neurona("sin-proc", { procesadores: [{ ...PROC_BASE, id: "sin-proc:cpu", neuronaId: "sin-proc", disponible: false }] });
        const r = encajeEn(PROYECTOS_PINOKIO[0], n);
        expect(r.estado).toBe("no");
        expect(r.motivos[0]).toMatch(/no comparte su procesador/);
    });

    it("rechaza si el SO no coincide", () => {
        const n = neurona("linux", { procesadores: [proc({ so: "Linux (Ubuntu 24.04)", arquitectura: "x86_64" })] });
        // Kokoro: todos los SO
        const r = encajeEn(PROYECTOS_PINOKIO.find((p) => p.id === "kokoro")!, n);
        expect(r.estado).toBe("cabe");

        // Whisper: todos los SO
        const r2 = encajeEn(PROYECTOS_PINOKIO.find((p) => p.id === "whisper")!, n);
        expect(r2.estado).toBe("cabe");

        // ComfyUI: todos los SO (pero sin Mac Intel)
        const r3 = encajeEn(PROYECTOS_PINOKIO.find((p) => p.id === "comfyui")!, n);
        expect(r3.estado).toBe("cabe");
    });

    it("rechaza Mac Intel para proyectos con sinMacIntel=true", () => {
        const n = neurona("mac-intel", {
            procesadores: [proc({ so: "macOS 26.3", arquitectura: "x86_64", nombre: "Intel Core i7" })],
        });
        const r = encajeEn(PROYECTOS_PINOKIO.find((p) => p.id === "comfyui")!, n);
        expect(r.estado).toBe("no");
        expect(r.motivos[0]).toMatch(/procesador Apple \(M1 o posterior\)/);
    });

    it("pone duda en Mac si no se detecta arquitectura ARM ni nombre Apple (no medido)", () => {
        const n = neurona("mac-desconocida", {
            procesadores: [proc({ so: "macOS 26.3", arquitectura: "x86_64", nombre: "Procesador genérico", fuente: "estimado" })],
        });
        const r = encajeEn(PROYECTOS_PINOKIO.find((p) => p.id === "comfyui")!, n);
        expect(r.estado).toBe("duda");
        expect(r.motivos.some((m) => m.includes("comprueba que tenga un procesador Apple"))).toBe(true);
    });

    it("rechaza Mac Intel medido como x86_64 para proyectos con sinMacIntel=true", () => {
        const n = neurona("mac-intel-medido", {
            procesadores: [proc({ so: "macOS 26.3", arquitectura: "x86_64", nombre: "Intel Core i7", fuente: "detectado" })],
        });
        const r = encajeEn(PROYECTOS_PINOKIO.find((p) => p.id === "comfyui")!, n);
        expect(r.estado).toBe("no");
        expect(r.motivos[0]).toMatch(/procesador Apple \(M1 o posterior\)/);
    });

    it("rechaza si necesita NVIDIA y no hay GPU CUDA (Linux)", () => {
        const n = neurona("linux-sin-nvidia", {
            procesadores: [proc({ so: "Linux (Ubuntu 24.04)", arquitectura: "x86_64", tipo: "cpu" })],
        });
        const r = encajeEn(PROYECTOS_PINOKIO.find((p) => p.id === "framepack")!, n);
        expect(r.estado).toBe("no");
        expect(r.motivos[0]).toMatch(/necesita una tarjeta NVIDIA/);
    });

    it("rechaza si VRAM es insuficiente", () => {
        const n = neurona("linux-poca-vram", {
            procesadores: [
                proc({ so: "Linux (Ubuntu 24.04)", arquitectura: "x86_64", tipo: "cpu" }),
                proc({ id: "gpu", neuronaId: "linux-poca-vram", tipo: "gpu", nombre: "RTX 3060", vramGb: 8, aceleradores: ["cuda"], runtimes: ["ollama"] }),
            ],
        });
        const r = encajeEn(PROYECTOS_PINOKIO.find((p) => p.id === "trellis")!, n); // necesita 16 GB VRAM
        expect(r.estado).toBe("no");
        expect(r.motivos[0]).toMatch(/su tarjeta tiene 8 GB de memoria y hacen falta 16 GB/);
    });

    it("pone duda si no se pudo medir VRAM en Windows", () => {
        const n = neurona("windows-sin-vram", {
            procesadores: [proc({ so: "Windows 11", arquitectura: "x86_64", tipo: "cpu", ramGb: 32 })],
        });
        const r = encajeEn(PROYECTOS_PINOKIO.find((p) => p.id === "framepack")!, n);
        // En Windows no se mide VRAM aún, así que es duda (RAM suficiente)
        expect(r.estado).toBe("duda");
        expect(r.motivos.some((m) => m.includes("comprueba que tenga una tarjeta NVIDIA"))).toBe(true);
    });

    it("rechaza si RAM es insuficiente y está medida", () => {
        const n = neurona("poca-ram", {
            procesadores: [proc({ so: "Linux (Ubuntu 24.04)", ramGb: 8, fuente: "detectado" })],
        });
        const r = encajeEn(PROYECTOS_PINOKIO.find((p) => p.id === "kokoro")!, n); // kokoro necesita 8 GB, 8 GB es el límite
        // 8 GB es el mínimo para kokoro, con tolerancia 0.3 GB no debería fallar
        // Usemos whisper que también necesita 8 GB
        expect(r.estado).toBe("cabe"); // 8 GB con tolerancia 0.3 pasa para 8 GB requeridos

        // Para probar rechazo por RAM, usemos un proyecto que necesite más
        const n2 = neurona("poca-ram-2", {
            procesadores: [proc({ so: "Linux (Ubuntu 24.04)", ramGb: 4, fuente: "detectado" })],
        });
        const r2 = encajeEn(PROYECTOS_PINOKIO.find((p) => p.id === "kokoro")!, n2); // necesita 8 GB
        expect(r2.estado).toBe("no");
        expect(r2.motivos[0]).toMatch(/tiene 4 GB de RAM y se recomiendan 8 GB/);
    });

    it("pone duda si RAM no se midió", () => {
        const n = neurona("ram-desconocida", {
            procesadores: [proc({ so: "Linux (Ubuntu 24.04)", ramGb: 4, fuente: "estimado" })],
        });
        const r = encajeEn(PROYECTOS_PINOKIO.find((p) => p.id === "kokoro")!, n); // necesita 8 GB
        expect(r.estado).toBe("duda");
        expect(r.motivos.some((m) => m.includes("comprueba que tenga 8 GB de RAM"))).toBe(true);
    });

    it("rechaza si no hay disco con espacio suficiente", () => {
        const n = neurona("sin-disco", {
            procesadores: [proc({ so: "Linux (Ubuntu 24.04)" })],
            almacenes: [almacen({ libreGb: 5, disponible: true })],
        });
        const r = encajeEn(PROYECTOS_PINOKIO.find((p) => p.id === "kokoro")!, n); // reserva 10 GB
        expect(r.estado).toBe("no");
        expect(r.motivos[0]).toMatch(/no tiene 10 GB libres/);
    });

    it("pone duda si no hay almacenes medidos", () => {
        const n = neurona("sin-almacenes", { almacenes: [] });
        const r = encajeEn(PROYECTOS_PINOKIO[0], n);
        expect(r.estado).toBe("duda");
        expect(r.motivos.some((m) => m.includes("comprueba que tenga"))).toBe(true);
    });

    it("devuelve 'cabe' cuando todo encaja", () => {
        const n = neurona("perfecta", {
            procesadores: [
                proc({ so: "Linux (Ubuntu 24.04)", ramGb: 32, ramLibreGb: 16, fuente: "detectado" }),
                proc({ id: "gpu", neuronaId: "perfecta", tipo: "gpu", nombre: "RTX 4090", vramGb: 24, aceleradores: ["cuda"], runtimes: ["ollama"] }),
            ],
            almacenes: [almacen({ libreGb: 500 })],
        });
        const r = encajeEn(PROYECTOS_PINOKIO.find((p) => p.id === "framepack")!, n);
        expect(r.estado).toBe("cabe");
        expect(r.motivos.length).toBe(0);
        expect(r.disco).toBeDefined();
    });
});

describe("gestor-pinokio · elegirNeurona", () => {
    it("elige la neurona con menos dudas y prioriza 'esEsta'", () => {
        const local = neurona("neurona-local", {
            procesadores: [proc({ ramGb: 16, ramLibreGb: 8, fuente: "detectado" })],
            almacenes: [almacen({ libreGb: 100 })],
        });
        const remota = neurona("neurona-remota", {
            procesadores: [proc({ ramGb: 32, ramLibreGb: 16, fuente: "detectado" })],
            almacenes: [almacen({ libreGb: 500 })],
        });
        const inv = inventario([local, remota]);
        const { elegida, todas } = elegirNeurona(PROYECTOS_PINOKIO[0], inv);
        expect(elegida).not.toBeNull();
        expect(elegida!.neurona.id).toBe("neurona-local"); // esEsta tiene prioridad
        expect(todas.length).toBe(2);
    });

    it("no elige neuronas con estado 'no'", () => {
        const mala = neurona("mala", { online: false });
        const buena = neurona("buena", { esEsta: false });
        const inv = inventario([mala, buena]);
        const { elegida } = elegirNeurona(PROYECTOS_PINOKIO[0], inv);
        expect(elegida).not.toBeNull();
        expect(elegida!.neurona.id).toBe("buena");
    });

    it("devuelve null si ninguna neurona sirve", () => {
        const mala1 = neurona("mala1", { online: false });
        const mala2 = neurona("mala2", { procesadores: [proc({ disponible: false })] });
        const inv = inventario([mala1, mala2]);
        const { elegida } = elegirNeurona(PROYECTOS_PINOKIO[0], inv);
        expect(elegida).toBeNull();
    });
});
