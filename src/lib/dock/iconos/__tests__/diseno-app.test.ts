import { describe, expect, it } from "vitest";
import { Camera, MessagesSquare, Orbit } from "lucide-react";
import { disenoDeApp } from "../diseno-app";
import { FORMAS_ICONO, normalizarPerfil } from "../modelo";
import { plantillaDeSerie } from "../plantillas-serie";
import { rutaForma } from "../render-svg";

const perfil = normalizarPerfil({ plantilla: plantillaDeSerie("serie-arcade"), actualizado: 1 });
const arcade = plantillaDeSerie("serie-arcade")!;

describe("diseño de las apps con la plantilla del dock", () => {
    it("sin plantilla, o si la persona la quiere solo en el dock, la app queda como siempre", () => {
        const app = { id: "x", category: "media", icon: Camera };
        expect(disenoDeApp(app, null)).toBeNull();
        expect(disenoDeApp(app, normalizarPerfil(null))).toBeNull();
        expect(disenoDeApp(app, normalizarPerfil({ ...perfil, soloDock: true }))).toBeNull();
    });
    it("usa el diseño del mismo glifo y, si no lo hay, el de la familia de su categoría", () => {
        expect(disenoDeApp({ id: "m", category: "sistema", icon: MessagesSquare }, perfil)).toEqual(arcade.disenos.MessagesSquare);
        expect(disenoDeApp({ id: "o", category: "sistema", icon: Orbit }, perfil)).toEqual(arcade.disenos.Settings);
    });
    it("la app con imagen propia la conserva; una dirección de fuera nunca se usa", () => {
        const con = disenoDeApp({ id: "n", category: "starseed", icon: Orbit, iconUrl: "/app-icons/nexus.png" }, perfil)!;
        expect(con.glifo).toEqual({ tipo: "imagen", src: "/app-icons/nexus.png" });
        for (const iconUrl of ["https://fuera.example/x.png", "//fuera.example/x.png", "/\\fuera.example/x.png"]) {
            expect(disenoDeApp({ id: "n", category: "starseed", icon: Orbit, iconUrl }, perfil)!.glifo.tipo).toBe("lucide");
        }
    });
    it("cada forma tiene su propio trazado cerrado", () => {
        const rutas = FORMAS_ICONO.map((f) => rutaForma(f));
        expect(new Set(rutas).size).toBe(FORMAS_ICONO.length);
        for (const r of rutas) { expect(r).toMatch(/^M.*Z$/i); expect(r).not.toContain("NaN"); }
    });
});
