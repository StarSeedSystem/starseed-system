/**
 * Prepara una tabla viva para el panel de gráficas (graphic-walker): una lista de campos y filas
 * planas. Es puro: no toca la tabla ni sabe nada de React. Las gráficas trabajan sobre esta copia.
 */
import { crearCalculadora, type Calculadora } from "./formulas";
import { columnasVisibles, estaVacio, nombreDeOpcion, valorCelda, type Columna, type Tabla } from "./modelo";

export interface CampoGrafica {
    fid: string;
    name: string;
    semanticType: "quantitative" | "nominal" | "temporal";
    analyticType: "measure" | "dimension";
}
export type FilaGrafica = Record<string, string | number | null>;
export interface DatosGrafica {
    campos: CampoGrafica[];
    filas: FilaGrafica[];
}

const esNumerica = (c: Columna) => c.tipo.v === "numero" || c.tipo.v === "calculado";

/** `filaIds` son las filas que la persona ve (con su orden y sus filtros). */
export function datosParaGraficas(
    t: Tabla,
    filaIds: readonly string[],
    nombrePersona: (uid: string) => string | undefined = () => undefined,
    calc: Calculadora = crearCalculadora(t),
): DatosGrafica {
    const columnas = columnasVisibles(t);
    // El identificador lleva solo letras y números: graphic-walker lo usa como ruta de campo.
    const fid = new Map(columnas.map((c, i) => [c.id, `col${i + 1}`]));
    const campos = columnas.map(
        (c): CampoGrafica => ({
            fid: fid.get(c.id)!,
            name: c.nombre.v || "Sin nombre",
            semanticType: esNumerica(c) ? "quantitative" : c.tipo.v === "fecha" ? "temporal" : "nominal",
            analyticType: esNumerica(c) ? "measure" : "dimension",
        }),
    );
    const valor = (filaId: string, c: Columna): string | number | null => {
        if (esNumerica(c)) {
            const n = calc.numero(filaId, c.id);
            return n.k === "n" && Number.isFinite(n.n) ? n.n : null;
        }
        const v = valorCelda(t, filaId, c.id);
        if (c.tipo.v === "casilla") return v === true ? "Sí" : "No";
        if (estaVacio(v)) return null;
        if (c.tipo.v === "seleccion") return nombreDeOpcion(c, v);
        // Nunca se enseña el identificador interno de una cuenta.
        if (c.tipo.v === "persona") return nombrePersona(String(v)) ?? "Otra persona";
        return String(v);
    };
    const filas = filaIds.map((id) => Object.fromEntries(columnas.map((c) => [fid.get(c.id)!, valor(id, c)])));
    return { campos, filas };
}
