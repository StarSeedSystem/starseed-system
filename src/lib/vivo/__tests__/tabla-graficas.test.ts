import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { datosParaGraficas } from "@/lib/vivo/tabla/graficas";
import { tablaVacia, type Ctx, type Tabla } from "@/lib/vivo/tabla/modelo";
import { anadirColumna, anadirFilasAlFinal, establecerCelda } from "@/lib/vivo/tabla/operaciones";

const c: Ctx = { t: 1, a: "x" };
const UID = "11111111-1111-4111-8111-111111111111";

function montar() {
    let t: Tabla = tablaVacia();
    const col = (nombre: string, tipo: "texto" | "numero" | "fecha" | "casilla" | "persona") => {
        const r = anadirColumna(t, c, { nombre, tipo });
        t = r.tabla;
        return r.colId!;
    };
    const ids = { zona: col("Zona", "texto"), total: col("Total", "numero"), dia: col("Día", "fecha"), hecho: col("Hecho", "casilla"), quien: col("Quién", "persona") };
    const f = anadirFilasAlFinal(t, 2, c);
    t = f.tabla;
    const [a, b] = f.filaIds;
    for (const [k, v] of [[ids.zona, "Norte"], [ids.total, 12.5], [ids.dia, "2027-01-02"], [ids.hecho, true], [ids.quien, UID]] as const) t = establecerCelda(t, a, k, v, c);
    return { t, a, b };
}

describe("datosParaGraficas", () => {
    test("clasifica cada columna y conserva los nombres", () => {
        const { t, a } = montar();
        expect(datosParaGraficas(t, [a]).campos.map((x) => [x.name, x.semanticType, x.analyticType])).toEqual([
            ["Zona", "nominal", "dimension"],
            ["Total", "quantitative", "measure"],
            ["Día", "temporal", "dimension"],
            ["Hecho", "nominal", "dimension"],
            ["Quién", "nominal", "dimension"],
        ]);
    });
    test("usa solo las filas que se ven y deja vacío lo vacío, sin convertirlo en cero", () => {
        const { t, a, b } = montar();
        expect(datosParaGraficas(t, [b]).filas).toEqual([{ col1: null, col2: null, col3: null, col4: "No", col5: null }]);
        expect(datosParaGraficas(t, [b, a]).filas).toHaveLength(2);
    });
    test("una persona sale con su nombre y nunca con su identificador", () => {
        const { t, a } = montar();
        expect(datosParaGraficas(t, [a], () => "Ana").filas[0].col5).toBe("Ana");
        expect(JSON.stringify(datosParaGraficas(t, [a]))).not.toContain(UID);
    });
});

test("el panel de gráficas solo se carga al abrirlo", () => {
    const fuente = readFileSync(path.join(process.cwd(), "src/components/vivo/tabla/tabla-viva.tsx"), "utf8");
    expect(fuente).toContain('dynamic(() => import("./panel-graficas"), { ssr: false })');
    expect(fuente).not.toMatch(/from "\.\/panel-graficas"/);
});
