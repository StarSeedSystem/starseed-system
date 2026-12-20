/**
 * MGX1220A · La navegación de MetaGenesis por temas (petición de Maggasukha, 17-12: «está muy
 * confuso con tantas ventanas y pestañas en primer plano»).
 *
 * Garantías:
 *   1. Las 32 pestañas que existían antes del rediseño siguen existiendo, cada una en UN tema,
 *      y su `value` se resuelve a sí mismo (nunca se renombra un `value`).
 *   2. Cada sección tiene su `<TabsContent value="…">` en la consola: es alcanzable.
 *   3. Los parámetros viejos de URL (`?pestana=…`) y los «ir a» de los medidores abren lo mismo
 *      o su sucesor por alias; un `value` desconocido ya no cae en silencio sin que se sepa.
 *   4. Pocos temas en primer plano y pocas secciones por tema.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
    ALIAS_PESTANAS,
    SECCIONES_METAGENESIS,
    TEMAS_METAGENESIS,
    pestanasPorTema,
    resolverPestana,
    seccionesDeTema,
    temaDeSeccion,
} from "../metagenesis-temas";

const SRC = path.join(__dirname, "..", "..", "..");

/** Las pestañas tal como estaban en main eb15c835 (centro-mando.tsx, `PESTANAS`). */
const PESTANAS_ANTIGUAS = [
    "procesos", "director", "olas",
    "commits", "publicar", "actualizaciones",
    "flota", "novedades-modelos", "higgsfield", "neurona", "servidor", "produccion-audiovisual", "voces", "aprendizaje",
    "astra", "taller", "areas", "contextos", "memorias", "entornos", "reportes", "chat",
    "canales", "metageminis", "oficina",
    "espacios", "capas-red", "recursos-red",
    "ajustes_director", "ajustes", "accesos", "tunel-metagenesis",
] as const;

function recorrer(dir: string, salida: string[] = []): string[] {
    for (const nombre of readdirSync(dir)) {
        const ruta = path.join(dir, nombre);
        if (statSync(ruta).isDirectory()) {
            if (nombre !== "__tests__" && nombre !== "node_modules") recorrer(ruta, salida);
        } else if (/\.(tsx?)$/.test(nombre)) salida.push(ruta);
    }
    return salida;
}

describe("MetaGenesis por temas (MGX1220A)", () => {
    it("ninguna pestaña antigua se pierde: cada una vive en exactamente un tema y se resuelve a sí misma", () => {
        const ids = SECCIONES_METAGENESIS.map((s) => s.id as string);
        expect(new Set(ids).size).toBe(ids.length);
        for (const vieja of PESTANAS_ANTIGUAS) {
            expect(ids, `falta la pestaña «${vieja}»`).toContain(vieja);
            expect(resolverPestana(vieja)).toBe(vieja);
            const temas = TEMAS_METAGENESIS.filter((t) => seccionesDeTema(t.id).some((s) => s.id === vieja));
            expect(temas, `«${vieja}» debe estar en un solo tema`).toHaveLength(1);
            expect(temaDeSeccion(vieja)?.id).toBe(temas[0].id);
        }
    });

    it("cada sección tiene su panel en la consola (TabsContent con el mismo value)", () => {
        const consola = readFileSync(path.join(SRC, "components/mando/centro-mando.tsx"), "utf8");
        for (const s of SECCIONES_METAGENESIS) {
            expect(consola, `sin <TabsContent value="${s.id}">`).toContain(`<TabsContent value="${s.id}">`);
        }
        // La consola usa el catálogo de temas, no una lista propia que pueda divergir.
        expect(consola).toContain("pestanasPorTema");
        expect(consola).toContain("resolverPestana");
    });

    it("primer plano equilibrado: como mucho 8 temas y entre 2 y 5 secciones en cada uno", () => {
        expect(TEMAS_METAGENESIS.length).toBeLessThanOrEqual(8);
        for (const t of TEMAS_METAGENESIS) {
            const n = seccionesDeTema(t.id).length;
            expect(n, `tema ${t.id}`).toBeGreaterThanOrEqual(2);
            expect(n, `tema ${t.id}`).toBeLessThanOrEqual(5);
            expect(t.descripcion.length).toBeGreaterThan(10);
            // Ningún id de tema pisa un value de pestaña.
            expect(PESTANAS_ANTIGUAS as readonly string[]).not.toContain(t.id);
        }
    });

    it("pestanasPorTema da la lista plana que pinta la navegación, en el orden de los temas", () => {
        const plana = pestanasPorTema();
        expect(plana).toHaveLength(SECCIONES_METAGENESIS.length);
        const nombres = TEMAS_METAGENESIS.map((t) => t.nombre as string);
        expect([...new Set(plana.map((p) => p.grupo))]).toEqual(nombres);
        expect(plana[0].id).toBe("procesos");
    });

    it("los parámetros viejos de URL siguen abriendo lo mismo", () => {
        expect(resolverPestana("director")).toBe("director");
        expect(resolverPestana("voces")).toBe("voces");
        expect(resolverPestana("oficina")).toBe("oficina");
        // Destinos de los medidores que nunca fueron pestañas y caían en silencio en «procesos».
        expect(resolverPestana("lanzamientos")).toBe("actualizaciones");
        expect(resolverPestana("mapa-medios")).toBe("espacios");
        // Un tema abre su primera sección.
        expect(resolverPestana("red")).toBe(seccionesDeTema("red")[0].id);
        expect(resolverPestana("configuracion")).toBe("ajustes");
        // Lo desconocido devuelve null (quien llama decide el destino por defecto).
        expect(resolverPestana("no-existe")).toBeNull();
        expect(resolverPestana(null)).toBeNull();
        expect(resolverPestana("")).toBeNull();
        // Mayúsculas y espacios de una URL escrita a mano.
        expect(resolverPestana(" Director ")).toBe("director");
    });

    it("todo alias apunta a una sección que existe", () => {
        const ids = new Set(SECCIONES_METAGENESIS.map((s) => s.id as string));
        for (const [alias, destino] of Object.entries(ALIAS_PESTANAS)) {
            expect(ids.has(destino), `alias ${alias} → ${destino}`).toBe(true);
            expect(ids.has(alias), `el alias ${alias} no puede pisar un value real`).toBe(false);
        }
    });

    it("cada `?pestana=` de src/ y cada «ir a» de un medidor se resuelve", () => {
        const pendientes: string[] = [];
        for (const archivo of recorrer(SRC)) {
            const texto = readFileSync(archivo, "utf8");
            for (const m of texto.matchAll(/genesis\?pestana=([a-z_0-9-]+)/g)) {
                if (!resolverPestana(m[1])) pendientes.push(`${path.relative(SRC, archivo)}: ?pestana=${m[1]}`);
            }
        }
        const medidores = readFileSync(path.join(SRC, "lib/mando/medidores.ts"), "utf8");
        for (const m of medidores.matchAll(/IR_A\([^)]*?,\s*"([a-z_#-]+)"\)/g)) {
            const id = m[1].split("#")[0];
            if (!resolverPestana(id)) pendientes.push(`medidores.ts IR_A → ${m[1]}`);
        }
        expect(pendientes).toEqual([]);
    });
});
