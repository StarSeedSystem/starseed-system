import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import type { Prueba } from "@/lib/pruebas/tabla-pruebas-servidor";
import { AppearanceProvider } from "@/context/appearance-context";
import { aCsv, filtrarPruebas, ordenarPruebas, TablaPruebas as Tabla } from "../tabla-pruebas";

const TablaPruebas = (p: React.ComponentProps<typeof Tabla>) => <AppearanceProvider><Tabla {...p} /></AppearanceProvider>;

const base: Prueba = {
    id: "p0", titulo: "base", tipo: "unitaria", area: "mando", plataforma: "macos", version: "0.5.1-prueba.1",
    estado: "pendiente", resultado: "pendiente", aprobacion: null, notas: [], observacionesFuturas: [],
    evidencia: [], registradaPor: "director", fecha: "2026-12-18T10:00:00Z",
};
const mk = (o: Partial<Prueba>): Prueba => ({ ...base, ...o });
const datos: Prueba[] = [
    mk({ id: "a", titulo: "Alfa", estado: "superada", resultado: "bien", aprobacion: { t: "2026-12-19T00:00:00Z", por: "alex" } }),
    mk({ id: "b", titulo: "Beta", estado: "fallida", resultado: "falla", notas: ["se cae"], plataforma: "linux" }),
    mk({ id: "c", titulo: "Gama", estado: "en-curso", fecha: "2026-12-17T10:00:00Z" }),
    mk({ id: "d", titulo: "=Delta", tipo: "visual" }),
];
const ids = (l: Prueba[]) => l.map((p) => p.id);

afterEach(() => cleanup());

describe("filtrarPruebas", () => {
    it("filtros rápidos por estado, aprobación y notas", () => {
        expect(ids(filtrarPruebas(datos, { rapido: "completadas" }))).toEqual(["a", "b"]);
        expect(ids(filtrarPruebas(datos, { rapido: "pendientes" }))).toEqual(["c", "d"]);
        expect(ids(filtrarPruebas(datos, { rapido: "fallidas" }))).toEqual(["b"]);
        expect(ids(filtrarPruebas(datos, { rapido: "aprobadas" }))).toEqual(["a"]);
        expect(ids(filtrarPruebas(datos, { rapido: "con-notas" }))).toEqual(["b"]);
    });
    it("búsqueda y filtros avanzados se combinan", () => {
        expect(ids(filtrarPruebas(datos, { texto: "se cae" }))).toEqual(["b"]);
        expect(ids(filtrarPruebas(datos, { avanzado: { plataforma: "linux" } }))).toEqual(["b"]);
        expect(ids(filtrarPruebas(datos, { avanzado: { tipo: "visual" }, texto: "delta" }))).toEqual(["d"]);
        expect(filtrarPruebas(datos, { rapido: "fallidas", texto: "alfa" })).toEqual([]);
    });
});

describe("ordenarPruebas y aCsv", () => {
    it("ordena por columna sin mutar la lista", () => {
        const copia = [...datos];
        expect(ids(ordenarPruebas(datos, "titulo", "desc"))).toEqual(["c", "b", "a", "d"]);
        expect(ids(ordenarPruebas(datos, "fecha", "asc"))[0]).toBe("c");
        expect(datos).toEqual(copia);
    });
    it("CSV escapa comillas y neutraliza fórmulas", () => {
        const csv = aCsv([mk({ titulo: 'dice "hola", ok' }), mk({ id: "z", titulo: "=SUMA(1)" })]);
        expect(csv.split("\n")[0]).toContain("prueba");
        expect(csv).toContain('"dice ""hola"", ok"');
        expect(csv).toContain("'=SUMA(1)");
    });
});

describe("TablaPruebas · aprobar", () => {
    it("sin sesión de dueño no hay botón «Aprobar funcionamiento»", () => {
        render(<TablaPruebas puedeAprobar={false} inicial={datos} />);
        expect(screen.getByText("Alfa")).toBeInTheDocument();
        expect(screen.queryByText(/Aprobar funcionamiento/)).toBeNull();
    });
    it("con sesión de dueño el cajón de una prueba sin aprobar lo ofrece", () => {
        render(<TablaPruebas puedeAprobar inicial={datos} abierta="c" />);
        expect(screen.getByRole("button", { name: /Aprobar funcionamiento/ })).toBeInTheDocument();
    });
});
