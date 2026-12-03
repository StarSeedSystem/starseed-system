import { describe, expect, it } from "vitest";
import type { DestinoPortal, PortalMundo, ZonaMundo } from "../mundo-tipos";
import {
    HISTERESIS_M, SIN_EFECTOS, cambiosDeZona, colorDeDestino, dentroDePortal, dentroDeZona,
    destinoDePortal, efectosActivos, portalesCruzados,
} from "../zonas";

const zona = (id: string, extra: Partial<ZonaMundo> = {}): ZonaMundo => ({
    id, nombre: extra.nombre ?? id, forma: extra.forma ?? "caja",
    pos: extra.pos ?? [0, 0, 0], tam: extra.tam ?? [2, 2, 2], efecto: extra.efecto ?? "nada",
});
const portal = (destino: DestinoPortal, extra: Partial<PortalMundo> = {}): PortalMundo => ({
    id: "p1", nombre: "Portal", pos: [0, 0, 0], rot: [0, 0, 0], radio: 1, destino, ...extra,
});
const ahora = (...ids: string[]) => new Set(ids);

describe("dentroDeZona", () => {
    it("esfera: dentro hasta el radio y fuera un poco más allá", () => {
        const z = zona("e", { forma: "esfera", tam: [2, 2, 2] });
        expect(dentroDeZona(z, [0, 0, 0.99])).toBe(true);
        expect(dentroDeZona(z, [0, 1.01, 0])).toBe(false);
    });
    it("caja alineada: cada eje cuenta y el margen amplía el borde", () => {
        const z = zona("c", { tam: [2, 1, 2] });
        expect(dentroDeZona(z, [0.9, 0.4, 0.9])).toBe(true);
        expect(dentroDeZona(z, [0.9, 0.6, 0.9])).toBe(false);
        expect(dentroDeZona(z, [0.9, 0.53, 0.9], HISTERESIS_M)).toBe(true);
    });
    it("la esfera usa su mayor lado como diámetro y respeta el borde", () => {
        const esfera = zona("esfera", { forma: "esfera", pos: [0, 1, 0], tam: [2, 2, 2] });
        expect(dentroDeZona(esfera, [0, 1, 0])).toBe(true);
        expect(dentroDeZona(esfera, [1, 1, 0])).toBe(true);
        expect(dentroDeZona(esfera, [1.01, 1, 0])).toBe(false);
        expect(dentroDeZona(esfera, [0, 2.01, 0])).toBe(false);
    });
    it("la caja alineada usa tam como tamaño completo", () => {
        const caja = zona("caja", { pos: [0, 1, 0], tam: [2, 2, 2] });
        expect(dentroDeZona(caja, [0, 1, 0])).toBe(true);
        expect(dentroDeZona(caja, [1, 2, 1])).toBe(true);
        expect(dentroDeZona(caja, [1.01, 1, 0])).toBe(false);
        expect(dentroDeZona(caja, [0, 2.01, 0])).toBe(false);
    });
});

describe("cambiosDeZona", () => {
    it("entra al pisar una zona nueva", () => {
        const r = cambiosDeZona([zona("a")], ahora(), [0, 0, 0]);
        expect(r.entra).toEqual(["a"]);
        expect(r.sale).toEqual([]);
        expect(r.ahora.has("a")).toBe(true);
    });
    it("sale al alejarse más de la histéresis", () => {
        const z = zona("a", { tam: [2, 2, 2] });
        expect(cambiosDeZona([z], ahora("a"), [0, 0, 1.03]).sale).toEqual([]);
        expect(cambiosDeZona([z], ahora("a"), [0, 0, 1.06]).sale).toEqual(["a"]);
    });
    it("no parpadea en el borde: dentro con 5 cm de margen", () => {
        const z = zona("a", { tam: [2, 2, 2] });
        const r = cambiosDeZona([z], ahora("a"), [0, 0, 1.04]);
        expect(r.entra).toEqual([]);
        expect(r.sale).toEqual([]);
        expect(r.ahora.has("a")).toBe(true);
    });
    it("la histéresis no adelanta la entrada desde fuera", () => {
        const z = zona("a", { tam: [2, 2, 2] });
        const cerca: [number, number, number] = [1 + HISTERESIS_M / 2, 0, 0];
        expect(cambiosDeZona([z], ahora(), cerca).ahora.has("a")).toBe(false);
        expect(cambiosDeZona([z], ahora(), cerca).entra).toEqual([]);
        expect(cambiosDeZona([z], ahora("a"), cerca).ahora.has("a")).toBe(true);
    });
    it("una zona borrada del mundo también se abandona", () => {
        expect(cambiosDeZona([], ahora("vieja", "otra"), [0, 0, 0]).sale).toEqual(["vieja", "otra"]);
    });
    it("entra al cruzar y sale al alejarse", () => {
        const caja = zona("caja", { pos: [0, 1, 0], tam: [2, 2, 2] });
        const entra = cambiosDeZona([caja], ahora(), [0, 1, 0]);
        expect(entra.entra).toEqual(["caja"]);
        expect(entra.sale).toEqual([]);
        const sale = cambiosDeZona([caja], entra.ahora, [5, 1, 0]);
        expect(sale.entra).toEqual([]);
        expect(sale.sale).toEqual(["caja"]);
        expect(sale.ahora.size).toBe(0);
    });
    it("la histéresis de 5 cm evita el parpadeo en el borde", () => {
        const caja = zona("caja", { pos: [0, 1, 0], tam: [2, 2, 2] });
        const fueraCerca: [number, number, number] = [1 + HISTERESIS_M / 2, 1, 0];
        expect(cambiosDeZona([caja], ahora(), fueraCerca).ahora.has("caja")).toBe(false);
        expect(cambiosDeZona([caja], ahora("caja"), fueraCerca).ahora.has("caja")).toBe(true);
        const fueraLejos: [number, number, number] = [1 + HISTERESIS_M * 2, 1, 0];
        expect(cambiosDeZona([caja], ahora("caja"), fueraLejos).sale).toEqual(["caja"]);
    });
    it("seguir dentro no repite el aviso de entrada", () => {
        const caja = zona("caja", { pos: [0, 1, 0], tam: [2, 2, 2] });
        const r = cambiosDeZona([caja], ahora("caja"), [0, 1, 0]);
        expect(r.entra).toEqual([]);
        expect(r.sale).toEqual([]);
    });
    it("varias zonas a la vez y una que ya no existe", () => {
        const caja = zona("caja", { pos: [0, 1, 0], tam: [2, 2, 2] });
        const otra = zona("otra", { pos: [0, 1, -1] });
        const r = cambiosDeZona([caja, otra], ahora("caja", "fantasma"), [0, 1, -0.9]);
        expect(r.entra).toEqual(["otra"]);
        expect(r.sale).toEqual(["fantasma"]);
    });
});

describe("efectosActivos", () => {
    it("punto-reunión se anuncia pero no cambia ningún efecto", () => {
        const z = zona("reunion", { efecto: "punto-reunion" });
        const r = cambiosDeZona([z], ahora(), [0, 0, 0]);
        expect(r.entra).toEqual(["reunion"]);
        expect(efectosActivos([z], r.ahora)).toEqual(SIN_EFECTOS);
    });
    it("varios efectos a la vez y sólo de las zonas activas", () => {
        const zs = [
            zona("s", { efecto: "silencio" }), zona("ap", { efecto: "audio-privado" }),
            zona("g0", { efecto: "gravedad-cero" }), zona("seg", { efecto: "zona-segura" }),
            zona("esc", { efecto: "escenario" }), zona("fuera", { efecto: "silencio" }),
        ];
        const e = efectosActivos(zs, ahora("s", "ap", "g0", "seg", "esc"));
        expect(e).toEqual({ silencio: true, audioPrivado: "ap", gravedadCero: true, zonaSegura: true, escenario: "esc" });
    });
    it("sin zonas activas todo está apagado", () => {
        const caja = zona("caja", { pos: [0, 1, 0], tam: [2, 2, 2] });
        expect(efectosActivos([caja], ahora())).toEqual({ silencio: false, audioPrivado: null, gravedadCero: false, zonaSegura: false, escenario: null });
    });
    it("varios efectos a la vez se suman", () => {
        const zonas = [
            zona("s", { efecto: "silencio" }), zona("a", { efecto: "audio-privado" }),
            zona("g", { efecto: "gravedad-cero" }), zona("z", { efecto: "zona-segura" }),
            zona("e", { efecto: "escenario" }),
        ];
        expect(efectosActivos(zonas, ahora("s", "a", "g", "z", "e"))).toEqual({ silencio: true, audioPrivado: "a", gravedadCero: true, zonaSegura: true, escenario: "e" });
    });
    it("punto-reunion no cambia nada pero se anuncia", () => {
        const reunion = zona("reunion", { nombre: "Fuente", efecto: "punto-reunion" });
        expect(efectosActivos([reunion], ahora("reunion"))).toEqual(efectosActivos([], ahora()));
    });
});

describe("destinoDePortal", () => {
    it("portal a un spawn del propio mundo", () => {
        expect(destinoDePortal(portal({ tipo: "punto", spawn: "spawn-2" }))).toEqual({ tipo: "punto", spawn: "spawn-2" });
    });
    it("portal a una sala usa su ruta real", () => {
        expect(destinoDePortal(portal({ tipo: "sala", id: "sala azul" }))).toEqual({ tipo: "ruta", ruta: "/sala-xr/sala%20azul", privado: true });
    });
    it("portal a un mundo usa rutaSalaXr", () => {
        expect(destinoDePortal(portal({ tipo: "mundo", id: "m1" }))).toEqual({ tipo: "ruta", ruta: "/sala-xr/m1", privado: true });
    });
    it("estación y servidor llevan a sus rutas existentes", () => {
        expect(destinoDePortal(portal({ tipo: "estacion", id: "cumbre" }))).toMatchObject({ tipo: "ruta", ruta: "/estaciones/cumbre" });
        expect(destinoDePortal(portal({ tipo: "servidor", id: "s1" }))).toMatchObject({ tipo: "ruta", ruta: "/servidores" });
    });
    it("un destino público se marca privado:false", () => {
        const r = destinoDePortal(portal({ tipo: "sala", id: "plaza" }), [{ tipo: "sala", id: "plaza", publico: true }]);
        expect(r).toEqual({ tipo: "ruta", ruta: "/sala-xr/plaza", privado: false });
    });
    it("un destino privado se marca privado:true", () => {
        const r = destinoDePortal(portal({ tipo: "sala", id: "privada" }), [{ tipo: "sala", id: "privada", publico: false }]);
        expect(r).toEqual({ tipo: "ruta", ruta: "/sala-xr/privada", privado: true });
    });
    it("un destino que ya no está en el catálogo no se inventa", () => {
        const r = destinoDePortal(portal({ tipo: "mundo", id: "borrado" }), [{ tipo: "sala", id: "otra" }]);
        expect(r.tipo).toBe("no-disponible");
        if (r.tipo === "no-disponible") expect(r.motivo).toContain("borrado");
    });
    it("portal sin id, sin spawn o con tipo desconocido no está disponible", () => {
        expect(destinoDePortal(portal({ tipo: "sala", id: "" })).tipo).toBe("no-disponible");
        expect(destinoDePortal(portal({ tipo: "punto", spawn: "" })).tipo).toBe("no-disponible");
        const roto = { tipo: "agujero-de-gusano", id: "x" } as unknown as DestinoPortal;
        expect(destinoDePortal(portal(roto)).tipo).toBe("no-disponible");
    });
    it("un punto de reunión devuelve su spawn", () => {
        expect(destinoDePortal(portal({ tipo: "punto", spawn: "entrada" }))).toEqual({ tipo: "punto", spawn: "entrada" });
    });
    it("mundo y sala abren la sala XR real", () => {
        expect(destinoDePortal(portal({ tipo: "mundo", id: "mundo-1" }))).toEqual({ tipo: "ruta", ruta: "/sala-xr/mundo-1", privado: true });
        expect(destinoDePortal(portal({ tipo: "sala", id: "sala 1" }))).toEqual({ tipo: "ruta", ruta: "/sala-xr/sala%201", privado: true });
    });
    it("estación y servidor usan sus páginas existentes", () => {
        expect(destinoDePortal(portal({ tipo: "estacion", id: "cumbre" }))).toEqual({ tipo: "ruta", ruta: "/estaciones/cumbre", privado: true });
        expect(destinoDePortal(portal({ tipo: "servidor", id: "cualquiera" }))).toEqual({ tipo: "ruta", ruta: "/servidores", privado: true });
    });
});

describe("portales", () => {
    it("el anillo se cruza al entrar y no se repite mientras se está dentro", () => {
        const p = portal({ tipo: "mundo", id: "m1" }, { radio: 0.5 });
        expect(dentroDePortal(p, [0.4, 0, 0])).toBe(true);
        expect(dentroDePortal(p, [0.6, 0, 0])).toBe(false);
        expect(portalesCruzados([p], ahora(), [0.4, 0, 0]).entran.map((x) => x.id)).toEqual(["p1"]);
        expect(portalesCruzados([p], ahora("p1"), [0.4, 0, 0]).entran).toEqual([]);
    });
    it("cada destino tiene el color de su nodo, sin colores a mano", () => {
        expect(colorDeDestino({ tipo: "mundo", id: "m" })).toBe("#007FFF");
        expect(colorDeDestino({ tipo: "estacion", id: "e" })).toBe("#39FF14");
        expect(colorDeDestino({ tipo: "servidor", id: "s" })).toBe("#FFBF00");
        expect(colorDeDestino({ tipo: "sala", id: "r" })).toBe("#DC143C");
    });
});
