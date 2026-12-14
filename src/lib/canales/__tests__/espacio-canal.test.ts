import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
    CANALES_ESPACIO,
    RAICES_POR_CANAL,
    analizarRuta,
    mediosDe,
    nombreProhibido,
    rutaPermitida,
    seAbreComoTexto,
    tipoDeArchivo,
} from "../espacio-canal";

describe("rutaPermitida", () => {
    it("deja pasar rutas dentro de una raíz del canal", () => {
        expect(rutaPermitida("principal", "memory")).toBe(true);
        expect(rutaPermitida("principal", "memory/state.md")).toBe(true);
        expect(rutaPermitida("general", "scripts/puente/parte_avance.py")).toBe(true);
        expect(rutaPermitida("audiovisual", "memory/diseno/reglas.md")).toBe(true);
        expect(rutaPermitida("audiovisual", "produccion-starseed/caso-1/ficha.md")).toBe(true);
        expect(rutaPermitida("contactos", "src/app/(app)/contactos/page.tsx")).toBe(true);
    });

    it("niega las trampas de rutas", () => {
        for (const mala of [
            "../etc/passwd", "memory/../.env.local", "memory/../../x", "/etc/passwd", "\\windows\\x", "C:/x",
            "memory/%2e%2e/secreto", "%2e%2e/%2e%2e/etc", "memory/%252e%252e/x", "memory/..%2fx", "~/x", "memory\0.md",
            "https://x.com/memory", "", "memory/%zz",
        ]) {
            expect(rutaPermitida("principal", mala), mala).toBe(false);
        }
    });

    it("niega secretos y carpetas internas, también con mayúsculas", () => {
        for (const mala of [
            "memory/.env", "memory/.env.local", "memory/.ENV.LOCAL", "memory/.git/config", "memory/.GIT/config",
            "memory/node_modules/x", "memory/clave.pem", "memory/CLAVE.PEM", "memory/id.key", "memory/mis_credentials.json",
            "memory/backup_codes.txt", "memory/claves/x.md", "memory/.ssh/id_rsa", "memory/id_rsa",
        ]) {
            expect(rutaPermitida("principal", mala), mala).toBe(false);
        }
        expect(nombreProhibido("Credenciales.txt")).toBe(false);
        expect(nombreProhibido("tokens-credential.json")).toBe(true);
    });

    it("niega la raíz de otro canal y las mayúsculas en la raíz", () => {
        expect(rutaPermitida("principal", "scripts/puente/x.py")).toBe(false);
        expect(rutaPermitida("audiovisual", "memory/state.md")).toBe(false);
        expect(rutaPermitida("contactos", "memory/diseno")).toBe(false);
        expect(rutaPermitida("principal", "MEMORY/state.md")).toBe(false);
        expect(rutaPermitida("principal", "memoryx/state.md")).toBe(false);
        expect(rutaPermitida("otro", "memory")).toBe(false);
    });

    it("respeta los prefijos de las raíces parciales", () => {
        expect(rutaPermitida("contactos", "scripts/puente/alcance_lista.py")).toBe(true);
        expect(rutaPermitida("contactos", "scripts/puente/parte_avance.py")).toBe(false);
        expect(rutaPermitida("contactos", "scripts/puente")).toBe(true);
        expect(rutaPermitida("contactos", "architecture/canal-contactos-difusion-1206.md")).toBe(true);
        expect(rutaPermitida("contactos", "architecture/canal-diseno-1130.md")).toBe(false);
    });

    it("elige la raíz más específica y da la ruta relativa", () => {
        const a = analizarRuta("audiovisual", "architecture/diseno-referencias/x.md");
        expect(a.ok && a.raiz.id).toBe("referencias");
        expect(a.ok && a.relativa).toBe("x.md");
        const b = analizarRuta("principal", "memory//diseno/./reglas.md");
        expect(b.ok && b.ruta).toBe("memory/diseno/reglas.md");
    });
});

describe("tipoDeArchivo", () => {
    it("clasifica por extensión", () => {
        expect(tipoDeArchivo("notas.md")).toBe("texto");
        expect(tipoDeArchivo("datos.CSV")).toBe("texto");
        expect(tipoDeArchivo("a/b/parte.py")).toBe("codigo");
        expect(tipoDeArchivo("panel.tsx")).toBe("codigo");
        expect(tipoDeArchivo("x.json")).toBe("codigo");
        expect(tipoDeArchivo("logo.PNG")).toBe("imagen");
        expect(tipoDeArchivo("logo.svg")).toBe("imagen");
        expect(tipoDeArchivo("escena.mp4")).toBe("video");
        expect(tipoDeArchivo("voz.wav")).toBe("audio");
        expect(tipoDeArchivo("modelo.glb")).toBe("3d");
        expect(tipoDeArchivo("escena.blend")).toBe("3d");
        expect(tipoDeArchivo("raro.xyz")).toBe("otro");
        expect(tipoDeArchivo("sinextension")).toBe("otro");
    });
    it("solo texto y código se abren como texto", () => {
        expect(seAbreComoTexto("texto")).toBe(true);
        expect(seAbreComoTexto("codigo")).toBe(true);
        expect(seAbreComoTexto("imagen")).toBe(false);
        expect(seAbreComoTexto("3d")).toBe(false);
    });
});

describe("mediosDe", () => {
    const raizRepo = RAICES_POR_CANAL.principal[0];
    const raizCapa = RAICES_POR_CANAL.audiovisual[0];

    it("lo versionado está en la Mac y en GitHub, y nada más", () => {
        const m = mediosDe(raizRepo, "memory/state.md", false);
        expect(m.map((x) => x.id)).toEqual(["mac", "github"]);
        expect(m[1].enlace).toBe("https://github.com/StarSeedSystem/starseed-system/blob/main/memory/state.md");
        expect(mediosDe(raizRepo)[1].enlace).toBe("https://github.com/StarSeedSystem/starseed-system/tree/main/memory");
    });
    it("codifica los segmentos del enlace de GitHub", () => {
        const r = RAICES_POR_CANAL.contactos.find((x) => x.id === "libreta")!;
        expect(mediosDe(r)[1].enlace).toContain("src/app/(app)/contactos");
        expect(mediosDe(r, "src/app/(app)/mi carpeta/a b.md", false)[1].enlace).toContain("mi%20carpeta/a%20b.md");
    });
    it("la capa de producción está en la Biblioteca, la Maggabox y Drive", () => {
        const m = mediosDe(raizCapa, "produccion-starseed/caso 1", true);
        expect(m.map((x) => x.id)).toEqual(["biblioteca", "maggabox", "drive"]);
        expect(m[0].enlace).toBe("/library?area=biblioteca&capa=produccion-starseed&ruta=caso%201");
        expect(mediosDe(raizCapa)[0].enlace).toBe("/library?area=biblioteca&capa=produccion-starseed");
    });
});

describe("RAICES_POR_CANAL", () => {
    const repo = process.cwd();

    it("cada canal tiene al menos una raíz y los ids no se repiten", () => {
        for (const canal of CANALES_ESPACIO) {
            const raices = RAICES_POR_CANAL[canal];
            expect(raices.length).toBeGreaterThan(0);
            expect(new Set(raices.map((r) => r.id)).size).toBe(raices.length);
        }
    });

    it("todas las rutas versionadas existen en el repo (y las parciales tienen algo que ver)", () => {
        for (const canal of CANALES_ESPACIO) {
            for (const raiz of RAICES_POR_CANAL[canal]) {
                if (raiz.fuente === "capa") continue;
                const abs = path.join(repo, raiz.ruta);
                expect(existsSync(abs), `${canal}/${raiz.id}: ${raiz.ruta}`).toBe(true);
                expect(statSync(abs).isDirectory(), raiz.ruta).toBe(true);
                if (raiz.prefijos) {
                    const visibles = readdirSync(abs).filter((n) => raiz.prefijos!.some((p) => n.startsWith(p)));
                    expect(visibles.length, `${canal}/${raiz.id} sin elementos con sus prefijos`).toBeGreaterThan(0);
                }
                expect(rutaPermitida(canal, raiz.ruta)).toBe(true);
            }
        }
    });
});
