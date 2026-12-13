import { describe, expect, it } from "vitest";
import {
    canalValido, listarMemoriasCanal, nivelDeRuta, nombreProhibidoCanal, ordenDeNivel, rutaMemoriaValida,
    type EntradaArbol,
} from "../memorias-canal";

describe("niveles por carpeta", () => {
    it("alma › ego › memoria › tareas › registros", () => {
        expect(nivelDeRuta("starseed_memory_root/soul/principios.md")).toBe("alma");
        expect(nivelDeRuta("starseed_memory_root/ego/relevo.md")).toBe("ego");
        expect(nivelDeRuta("starseed_memory_root/memory/state.md")).toBe("memoria");
        expect(nivelDeRuta("starseed_memory_root/tasks/tasks.md")).toBe("tareas");
        expect(nivelDeRuta("starseed_memory_root/logs/logs.md")).toBe("registros");
        expect(nivelDeRuta("starseed_memory_root/mando/director/chat.jsonl")).toBe("registros");
        expect(ordenDeNivel("alma")).toBeLessThan(ordenDeNivel("ego"));
    });
});

describe("rutas y nombres prohibidos", () => {
    it("rechaza .., absolutas, fuera del árbol y secretos", () => {
        expect(rutaMemoriaValida("starseed_memory_root/soul/../ego/x.md")).toBe(false);
        expect(rutaMemoriaValida("/etc/passwd")).toBe(false);
        expect(rutaMemoriaValida("src/lib/mando/memorias.ts")).toBe(false);
        expect(rutaMemoriaValida("starseed_memory_root/soul/.env.local")).toBe(false);
        expect(rutaMemoriaValida("starseed_memory_root/soul/id_rsa")).toBe(false);
        expect(rutaMemoriaValida("starseed_memory_root/soul/%2e%2e%2fego/x.md")).toBe(false);
    });
    it("nombreProhibidoCanal caza claves y carpetas sensibles", () => {
        expect(nombreProhibidoCanal("token.json")).toBe(true);
        expect(nombreProhibidoCanal("keys")).toBe(true);
    });
});

describe("listado por canal con árbol inyectado", () => {
    const arbol: EntradaArbol[] = [
        { ruta: "starseed_memory_root/logs/logs.md", titulo: "Registros", modificado: "2026-12-01T00:00:00.000Z", tamano: 10 },
        { ruta: "starseed_memory_root/soul/principios.md", titulo: "Principios", modificado: "2026-12-10T00:00:00.000Z", tamano: 20 },
        { ruta: "starseed_memory_root/skills/x.md", titulo: "Fuera", tamano: 1 },
        { ruta: "starseed_memory_root/memory/diseno.md", titulo: "Diseño audiovisual", modificado: "2026-12-09T00:00:00.000Z", tamano: 30, canal: "audiovisual" },
        { ruta: "starseed_memory_root/memory/alcance.md", titulo: "Alcance", tamano: 5, canal: "contactos" },
        { ruta: "starseed_memory_root/memory/puente.md", titulo: "Puente", tamano: 7, canal: "general" },
    ];
    it("ordena por nivel dentro de cada canal y respeta el total", () => {
        const r = listarMemoriasCanal(arbol);
        expect(r.total).toBe(5);
        expect(r.canales.find((c) => c.canal === "principal")?.memorias.map((m) => m.nivel)).toEqual(["alma", "registros"]);
        expect(r.canales.find((c) => c.canal === "audiovisual")?.nombre).toBe("Audiovisual y diseño");
    });
    it("filtra por canal y valida alias con acentos", () => {
        expect(canalValido("Audiovisual y diseño")).toBe("audiovisual");
        const r = listarMemoriasCanal(arbol, "contactos");
        expect(r.canales).toHaveLength(1);
        expect(r.canales[0].memorias[0].titulo).toBe("Alcance");
        expect(listarMemoriasCanal(arbol, "otro")).toEqual({ canales: [], total: 0 });
    });
    it("no duplica rutas y usa el nombre si falta título", () => {
        const r = listarMemoriasCanal([...arbol, arbol[1]]);
        expect(r.total).toBe(5);
        const sinTitulo = listarMemoriasCanal([{ ruta: "starseed_memory_root/ego/foco.md", tamano: 1 }]);
        expect(sinTitulo.canales[0].memorias[0].titulo).toBe("foco.md");
    });
});
