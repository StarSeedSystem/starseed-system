import { describe, expect, it } from "vitest";

import { capaDeRuta, capasDeArchivos, CAPAS_GRAVEDAD, esArchivoDePrueba, MEDIO_DE_CAPA } from "../capas-lote";
import { CAPAS_ORDEN } from "../manifiesto";

describe("capasDeArchivos", () => {
    it("native/** es la capa nativa: hay que reinstalar y lo aprueba el dueño", () => {
        const l = capasDeArchivos(["native/src-tauri/x.rs"]);
        expect(l.capas).toEqual(["nativa"]);
        expect(l.principal).toBe("nativa");
        expect(l.reinstalar).toBe(true);
        expect(l.directo).toBe(false);
        expect(l.medios).toEqual([MEDIO_DE_CAPA.nativa]);
    });

    it("el flujo native-build es nativa y los demás flujos son servicios", () => {
        expect(capaDeRuta(".github/workflows/native-build.yml")).toBe("nativa");
        expect(capaDeRuta(".github/workflows/ci.yml")).toBe("servicios");
    });

    it("src/** es interfaz y no hace reinstalar", () => {
        const l = capasDeArchivos(["src/app/x.tsx"]);
        expect(l.capas).toEqual(["interfaz"]);
        expect(l.reinstalar).toBe(false);
        expect(l.directo).toBe(true);
    });

    it("public/sw-*.js es sw, el resto de public es interfaz", () => {
        expect(capaDeRuta("public/sw-v8.js")).toBe("sw");
        expect(capaDeRuta("src/lib/pwa/registro.ts")).toBe("sw");
        expect(capaDeRuta("public/logo.svg")).toBe("interfaz");
        expect(capaDeRuta("package.json")).toBe("interfaz");
        expect(capaDeRuta("next.config.mjs")).toBe("interfaz");
        expect(capaDeRuta("tailwind.config.ts")).toBe("interfaz");
    });

    it("scripts/puente/** es servicios", () => {
        const l = capasDeArchivos(["scripts/puente/y.py"]);
        expect(l.capas).toEqual(["servicios"]);
        expect(l.medios[0]).toMatch(/servicios de MetaGenesis/);
    });

    it("un lote solo de pruebas es datos y no cuenta como servicios", () => {
        const l = capasDeArchivos(["scripts/puente/test_y.py"]);
        expect(l.capas).toEqual(["datos"]);
        expect(l.porCapa.datos).toEqual(["scripts/puente/test_y.py"]);
        expect(esArchivoDePrueba("src/x/__tests__/a.ts")).toBe(true);
        expect(esArchivoDePrueba("src/x/a.test.tsx")).toBe(true);
        expect(capasDeArchivos(["src/lib/__tests__/a.test.ts"]).capas).toEqual(["datos"]);
    });

    it("config/capas-astraura.json es modelos", () => {
        const l = capasDeArchivos(["config/capas-astraura.json"]);
        expect(l.capas).toEqual(["modelos"]);
        expect(l.medios).toEqual([MEDIO_DE_CAPA.modelos]);
    });

    it("architecture/**, docs, markdown y lo desconocido es datos", () => {
        expect(capasDeArchivos(["architecture/z.md"]).capas).toEqual(["datos"]);
        expect(capaDeRuta("starseed_memory_root/mando/a.json")).toBe("datos");
        expect(capaDeRuta("config/lanzamientos.json")).toBe("datos");
        expect(capaDeRuta("algo/raro.xyz")).toBe("datos");
    });

    it("una mezcla se ordena por gravedad, junta medios sin repetir y las pruebas siguen a su capa", () => {
        const l = capasDeArchivos([
            "architecture/z.md",
            "scripts/puente/y.py",
            "scripts/puente/test_y.py",
            "public/sw-v8.js",
            "src/app/x.tsx",
            "native/src-tauri/x.rs",
        ]);
        expect(l.capas).toEqual(["nativa", "interfaz", "sw", "servicios", "datos"]);
        expect(l.principal).toBe("nativa");
        expect(l.porCapa.servicios).toEqual(["scripts/puente/y.py", "scripts/puente/test_y.py"]);
        expect(l.reinstalar).toBe(true);
        expect(new Set(l.medios).size).toBe(l.medios.length);
        // interfaz y sw llegan los dos «por la web (Vercel)»: ambos medios distintos pero ninguno repetido.
        expect(l.medios).toContain(MEDIO_DE_CAPA.interfaz);
    });

    it("rutas con ./ o barras de Windows se normalizan; vacío o basura no lanza", () => {
        expect(capasDeArchivos(["./src\\app\\x.tsx"]).capas).toEqual(["interfaz"]);
        expect(capasDeArchivos([]).capas).toEqual(["datos"]);
        expect(capasDeArchivos(null).principal).toBe("datos");
        expect(capasDeArchivos(["", "  "]).capas).toEqual(["datos"]);
    });

    it("cubre exactamente las mismas capas que el manifiesto", () => {
        expect([...CAPAS_GRAVEDAD].sort()).toEqual([...CAPAS_ORDEN].sort());
    });
});
