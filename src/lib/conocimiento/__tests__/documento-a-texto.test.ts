// @vitest-environment node
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/mando/guardian", () => ({ guardianMando: async () => null }));
vi.mock("@/lib/conversion/filee-servidor", async (original) => ({
    ...(await original<object>()),
    convertirConFilee: async () => ({ ok: false, status: 503, motivo: "Filee no está instalado en esta neurona." }),
}));

import { POST } from "@/app/api/conversion/route";
import {
    convertirDocumentoAMarkdown,
    MAX_BYTES_DOCUMENTO,
    TIEMPO_DOCUMENTO_MS,
    type SistemaDocumento,
} from "../documento-a-texto";

const ENTRADA = { ruta: "/datos/informe.pdf", carpeta: "/datos" };

/** Sistema simulado: ni disco ni procesos. */
function sistema(cambios: Partial<SistemaDocumento> = {}) {
    const llamadas: { programa: string; args: string[]; timeout: number }[] = [];
    const base: SistemaDocumento = {
        resolver: async (ruta) => ruta,
        medir: async () => ({ esArchivo: true, bytes: 1000 }),
        ejecutar: async (programa, args, opciones) => {
            llamadas.push({ programa, args, timeout: opciones.timeout });
            return "# Título\n";
        },
    };
    return { s: { ...base, ...cambios }, llamadas };
}

const fallar = (datos: object) => async (): Promise<string> => {
    throw Object.assign(new Error("fallo en /ruta/secreta"), datos);
};

describe("convertirDocumentoAMarkdown", () => {
    it("devuelve el Markdown y llama a markitdown con la ruta como único argumento", async () => {
        const { s, llamadas } = sistema();
        expect(await convertirDocumentoAMarkdown(ENTRADA, s)).toEqual({ ok: true, markdown: "# Título\n" });
        expect(llamadas).toEqual([{ programa: "markitdown", args: ["/datos/informe.pdf"], timeout: TIEMPO_DOCUMENTO_MS }]);
    });

    it.each([
        ["relativa", "informe.pdf"],
        ["de otro tipo", "/datos/foto.png"],
        ["fuera de la carpeta", "/otra/informe.pdf"],
        ["que sale con ..", "/datos/../etc/informe.pdf"],
    ])("rechaza una ruta %s sin ejecutar nada", async (_caso, ruta) => {
        const { s, llamadas } = sistema({ resolver: async (r) => r.replace("/datos/..", "") });
        const r = await convertirDocumentoAMarkdown({ ...ENTRADA, ruta }, s);
        expect(r).toMatchObject({ ok: false, codigo: "entrada" });
        expect(llamadas).toEqual([]);
    });

    it("rechaza más de 50 MB sin ejecutar nada", async () => {
        const { s, llamadas } = sistema({ medir: async () => ({ esArchivo: true, bytes: MAX_BYTES_DOCUMENTO + 1 }) });
        expect(await convertirDocumentoAMarkdown(ENTRADA, s)).toMatchObject({ ok: false, codigo: "tamano" });
        expect(llamadas).toEqual([]);
    });

    it("explica cómo instalar y cuánto ocupa si no está el programa", async () => {
        const { s } = sistema({ ejecutar: fallar({ code: "ENOENT" }) });
        const r = await convertirDocumentoAMarkdown(ENTRADA, s);
        expect(r).toMatchObject({ ok: false, codigo: "sin-programa" });
        if (!r.ok) expect(r.motivo).toMatch(/300 MB[\s\S]*pipx install[\s\S]*otro aparato/);
    });

    it.each([
        ["tiempo", { killed: true }, /60 s/],
        ["fallo", { code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER", killed: true }, /demasiado texto/],
        ["sin-programa", { stderr: "MissingDependencyException" }, /le falta/],
        ["fallo", { code: 1, stderr: "Traceback /ruta/secreta" }, /no pudo/],
    ])("motivo claro (%s) y sin rutas del disco", async (codigo, datos, texto) => {
        const r = await convertirDocumentoAMarkdown(ENTRADA, sistema({ ejecutar: fallar(datos) }).s);
        expect(r).toMatchObject({ ok: false, codigo });
        if (!r.ok) {
            expect(r.motivo).toMatch(texto);
            expect(r.motivo).not.toContain("secreta");
        }
    });

    it("avisa si el documento no tiene texto (un escaneo)", async () => {
        const { s } = sistema({ ejecutar: async () => "  \n" });
        expect(await convertirDocumentoAMarkdown(ENTRADA, s)).toMatchObject({ ok: false, codigo: "fallo" });
    });
});

describe("POST /api/conversion a Markdown", () => {
    afterEach(() => vi.unstubAllEnvs());
    const pedir = () => {
        const fd = new FormData();
        fd.set("archivo", new Blob(["x"]), "informe.docx");
        fd.set("a", "md");
        return POST(new Request("http://localhost/api/conversion", { method: "POST", body: fd }));
    };

    it("usa markitdown para un documento", async () => {
        const dir = await fs.mkdtemp(path.join(os.tmpdir(), "prueba-markitdown-"));
        const falso = path.join(dir, "markitdown");
        await fs.writeFile(falso, "#!/bin/sh\necho '# Desde markitdown'\n", { mode: 0o755 });
        vi.stubEnv("MARKITDOWN_BIN", falso);
        const r = await pedir();
        expect(r.headers.get("X-Conversion-Motor")).toBe("markitdown");
        expect(r.headers.get("X-Conversion-Nombre")).toBe("informe.md");
        expect(await r.text()).toBe("# Desde markitdown\n");
        await fs.rm(dir, { recursive: true, force: true });
    });

    it("sin markitdown ni Filee, explica qué instalar", async () => {
        vi.stubEnv("MARKITDOWN_BIN", "/no/existe/markitdown");
        const r = await pedir();
        expect(r.status).toBe(503);
        expect((await r.json()).motivo).toMatch(/pipx install/);
    });
});
