/**
 * El menú de los 4 bordes se llama **Menú StarSeed** (Maggasukha, 17-12).
 * Esta guardia falla si un texto visible de `src/` vuelve a usar el nombre viejo.
 * No mira comentarios ni identificadores. La marca «Trinity Liquid Crystal», los estilos de
 * diseño y la trinidad del razonamiento no son el menú y no casan con el patrón.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const SRC = path.join(__dirname, "..", "..");
/** Catálogos generados: sus claves viejas son textos que la interfaz ya no usa. */
const CATALOGOS = path.join(SRC, "lib", "idiomas", "catalogos");
/** Historial de versiones fechado: no se reescribe. Solo se libra esta frase. */
const HISTORIAL = "Menús Trinity que se arrastran";
const NOMBRE_VIEJO =
    /(?:men[uú]s?|bot[oó]n|dock)\s+(?:de\s+(?:la\s+)?)?(?:trinity|trinidad)|(?:trinity|trinidad)\s+táctil/giu;

/** Borra comentarios y conserva los saltos de línea. `image/*` no abre un comentario. */
function sinComentarios(texto: string): string {
    return texto
        .replace(/(^|[\s{(;,])\/\*[\s\S]*?\*\//g, (bloque) => bloque.replace(/[^\n]/g, " "))
        .replace(/(^|\s)\/\/.*$/gm, "$1");
}

function apariciones(texto: string): { linea: number; nombre: string }[] {
    const visible = sinComentarios(texto).replaceAll(HISTORIAL, "");
    return [...visible.matchAll(NOMBRE_VIEJO)].map((m) => ({
        linea: visible.slice(0, m.index).split("\n").length,
        nombre: m[0],
    }));
}

function recorrer(dir: string, salida: string[] = []): string[] {
    for (const nombre of readdirSync(dir)) {
        const ruta = path.join(dir, nombre);
        if (statSync(ruta).isDirectory()) {
            if (nombre !== "__tests__" && ruta !== CATALOGOS) recorrer(ruta, salida);
        } else if (/\.(tsx?|css|json|md)$/.test(nombre)) salida.push(ruta);
    }
    return salida;
}

describe("el menú se llama Menú StarSeed", () => {
    it("ningún texto visible de src/ usa el nombre viejo del menú", () => {
        const fallos = recorrer(SRC).flatMap((archivo) =>
            apariciones(readFileSync(archivo, "utf8")).map(
                (a) => `src/${path.relative(SRC, archivo)}:${a.linea}: ${a.nombre}`,
            ),
        );
        expect(fallos, `Escribe «Menú StarSeed»:\n${fallos.join("\n")}`).toEqual([]);
    });

    it("caza el texto visible y respeta comentarios, identificadores, marca e historial", () => {
        const viejos = ["menú Trinity", "Menús Trinity", "menú de la Trinidad", "botón Trinity", "Dock Trinity", "Trinity táctil"];
        for (const viejo of viejos) expect(apariciones(`t("${viejo}")`)).toHaveLength(1);
        expect(apariciones('<input accept="image/*" />\n<p>Abre el menú\nTrinity</p> {/* x */}')).toEqual([
            { linea: 2, nombre: "menú\nTrinity" },
        ]);
        expect(apariciones("// menú Trinity\n/** dock Trinity */\n{/* botón Trinity */}")).toEqual([]);
        expect(apariciones('?tab=trinity; "os.trinity.fab"; Trinity Liquid Crystal; Sistema Trinity')).toEqual([]);
        expect(apariciones(`"${HISTORIAL} desde cualquier lado"`)).toEqual([]);
    });
});
