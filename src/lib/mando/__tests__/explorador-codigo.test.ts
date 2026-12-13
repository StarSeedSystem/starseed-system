import { describe, it, expect } from "vitest";
import { CARPETAS_PERMITIDAS, TOPE_RESULTADOS_BUSQUEDA, TOPE_TAMANO_LEER, buscarTexto, esArchivoTexto, esRutaPermitida, extensionDe, listarCarpeta, leerArchivo, normalizarRuta, type SistemaArchivosInyectado } from "../explorador-codigo";

const ARCHIVOS: Record<string, string> = { "src/lib/a.ts": "export const hola = 1;\n// Genesis\n", "src/lib/b.md": "# Título\nHola de nuevo\n", "src/extra/z.ts": "nada aquí\n", "src/.env": "CLAVE=no-debe-salir\n", "src/node_modules/pkg/index.js": "hola en dependencia\n", "src/img/logo.png": "hola binario" };
const RUTA_NO_PERMITIDA = "Ruta no permitida: usa solo las carpetas del programa.";
const NO_ES_TEXTO = "Este archivo no es de texto y no se puede abrir aquí.";
function sistemaFalso(extras?: Partial<SistemaArchivosInyectado>, archivos: Record<string, string> = ARCHIVOS): SistemaArchivosInyectado {
    return {
        async listar(ruta) {
            const prefijo = ruta ? `${ruta}/` : "";
            const vistos = new Map<string, { esCarpeta: boolean; tamano?: number }>();
            for (const [rutaArchivo, texto] of Object.entries(archivos)) {
                if (!rutaArchivo.startsWith(prefijo)) continue;
                const partes = rutaArchivo.slice(prefijo.length).split("/");
                const nombre = partes[0] ?? "";
                const esCarpeta = partes.length > 1;
                vistos.set(nombre, { esCarpeta, tamano: esCarpeta ? undefined : texto.length });
            }
            return [...vistos.entries()].map(([nombre, v]) => ({ nombre, esCarpeta: v.esCarpeta, tamano: v.tamano }));
        },
        async leerTexto(ruta) { const texto = archivos[ruta]; if (texto === undefined) throw new Error("no existe"); return texto; },
        ...extras,
    };
}
describe("explorador de código · rutas permitidas", () => {
    it("solo permite las carpetas del programa y normaliza la ruta", () => {
        expect(CARPETAS_PERMITIDAS).toEqual(["src", "scripts", "architecture", "memory", "docs", "deploy", "supabase"]);
        expect(normalizarRuta("src/lib/a.ts")).toBe("src/lib/a.ts");
        expect(normalizarRuta("./src/lib/a.ts")).toBe("src/lib/a.ts");
        expect(normalizarRuta("src\\lib\\a.ts")).toBe("src/lib/a.ts");
        expect(normalizarRuta("")).toBe("");
        expect(esRutaPermitida("memoria/../src/a.ts")).toBe(false);
    });
    it("rechaza salidas, rutas absolutas y nombres prohibidos", () => {
        for (const mala of ["../fuera.ts", "/absoluto.ts", "src/../secreto.ts", "fuera/a.ts", ".env", "src/.env.local", "src/.git/config", "node_modules/pkg/index.js", "src/credenciales.json"]) {
            expect(normalizarRuta(mala), mala).toBeNull();
            expect(esRutaPermitida(mala), mala).toBe(false);
        }
    });
    it("reconoce extensiones de texto", () => {
        expect(extensionDe("src/lib/A.TS")).toBe("ts");
        expect(extensionDe("src/LICENSE")).toBeNull();
        expect(esArchivoTexto("src/a.tsx")).toBe(true);
        expect(esArchivoTexto("docs/nota.md")).toBe(true);
        expect(esArchivoTexto("src/logo.png")).toBe(false);
        expect(esArchivoTexto("src/programa.exe")).toBe(false);
    });
});
describe("explorador de código · listar", () => {
    it("ordena carpetas antes que archivos y archivos por nombre", async () => {
        await expect(listarCarpeta("src", sistemaFalso())).resolves.toEqual({
            ok: true, ruta: "src",
            entradas: [{ nombre: "extra", ruta: "src/extra", esCarpeta: true }, { nombre: "img", ruta: "src/img", esCarpeta: true }, { nombre: "lib", ruta: "src/lib", esCarpeta: true }],
        });
        const raiz = await listarCarpeta("", sistemaFalso());
        expect(raiz.ok && raiz.entradas.map((e) => e.nombre)).toEqual(["src"]);
    });
    it("oculta .env, .git y node_modules y avisa si la ruta no está permitida", async () => {
        const lista = await listarCarpeta("src", sistemaFalso());
        expect(!lista.ok || lista.entradas.some((e) => e.nombre === ".env")).toBe(false);
        await expect(listarCarpeta(".env", sistemaFalso())).resolves.toEqual({ ok: false, error: RUTA_NO_PERMITIDA });
        const sinDisco = sistemaFalso({ listar: async () => { throw new Error("no existe"); } });
        await expect(listarCarpeta("src/lib/no-existe", sinDisco)).resolves.toEqual({ ok: false, error: "No se pudo listar la carpeta." });
    });
});
describe("explorador de código · leer y buscar", () => {
    it("lee texto con tope y decide si está truncado", async () => {
        await expect(leerArchivo("src/lib/a.ts", sistemaFalso())).resolves.toEqual({ ok: true, ruta: "src/lib/a.ts", contenido: ARCHIVOS["src/lib/a.ts"], truncado: false });
        const largo = "x".repeat(TOPE_TAMANO_LEER + 7);
        const r = await leerArchivo("src/lib/a.ts", sistemaFalso({}, { "src/lib/a.ts": largo }));
        expect(r.ok && r.contenido.length).toBe(TOPE_TAMANO_LEER);
        expect(r.ok && r.truncado).toBe(true);
    });
    it("rechaza binarios, carpetas y rutas no permitidas al leer", async () => {
        await expect(leerArchivo("src/img/logo.png", sistemaFalso())).resolves.toEqual({ ok: false, error: NO_ES_TEXTO });
        await expect(leerArchivo("src/lib", sistemaFalso())).resolves.toEqual({ ok: false, error: NO_ES_TEXTO });
        await expect(leerArchivo(".env", sistemaFalso())).resolves.toEqual({ ok: false, error: RUTA_NO_PERMITIDA });
        await expect(leerArchivo("src/lib/no-existe.ts", sistemaFalso())).resolves.toEqual({ ok: false, error: "No se pudo leer el archivo." });
    });
    it("busca texto, ignora .env y node_modules, y respeta el tope", async () => {
        await expect(buscarTexto("hola", "src", sistemaFalso())).resolves.toEqual({
            ok: true, texto: "hola", ruta: "src",
            resultados: [{ ruta: "src/lib/a.ts", linea: 1, texto: "export const hola = 1;" }, { ruta: "src/lib/b.md", linea: 2, texto: "Hola de nuevo" }],
            completo: true,
        });
        const muchos = Object.fromEntries(Array.from({ length: TOPE_RESULTADOS_BUSQUEDA + 3 }, (_, i) => [`src/f${i}.ts`, "hola\n"]));
        await expect(buscarTexto("hola", "src", sistemaFalso({}, muchos))).resolves.toMatchObject({ completo: false });
        expect((await buscarTexto("   ", "src", sistemaFalso())).ok).toBe(false);
    });
    it("adjunta el estado de git solo si el lector lo inyecta", async () => {
        const conGit = sistemaFalso({ estadoGit: async (ruta) => (ruta === "src/lib/a.ts" ? "cambiado" : "limpio") });
        const r = await leerArchivo("src/lib/a.ts", conGit);
        expect(r.ok && r.estadoGit).toBe("cambiado");
        const sinGit = await leerArchivo("src/lib/a.ts", sistemaFalso());
        expect(sinGit.ok && sinGit.estadoGit).toBeUndefined();
    });
});
