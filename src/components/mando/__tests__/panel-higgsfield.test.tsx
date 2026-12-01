/**
 * HGF1129J · panel de Higgsfield.
 * Pruebas de las funciones PURAS de `acciones-alex.ts` y del render con datos falsos.
 * Sin red, sin disco y sin procesos: el panel recibe `acciones` y `datos` ya cargados.
 */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import {
    construirResumenHiggsfield,
    fotogramaDeComando,
    promptDeComando,
    propuestasHiggsfieldDeAcciones,
    type AccionAlex,
} from "@/lib/mando/acciones-alex";
import { PanelHiggsfield } from "@/components/mando/panel-higgsfield";

const AHORA = new Date("2026-12-15T12:00:00Z");

const DATOS = {
    cuenta: { creditos_mes: 1000, creditos: 920 },
    gastos: [
        { proyecto: "paz", creditos: 120, cuando: "2026-12-02T10:00:00Z" },
        { proyecto: "redes", creditos: 60, cuando: "2026-12-03T10:00:00Z" },
        { proyecto: "paz", creditos: 999, cuando: "2026-11-30T10:00:00Z" },
    ],
    presupuestos: { proyectos: { paz: { creditos: 200 }, redes: 100 } },
    propuestas: [
        {
            id: "HGF1",
            proyecto: "paz",
            pieza: "plano final",
            modelo: "magi_2",
            tomas: 1,
            creditos_estimados: 12.5,
            estado: "pendiente",
            comando: [
                "higgsfield",
                "generate",
                "create",
                "magi_2",
                "--prompt",
                "Vesica piscis",
                "--duration",
                "5",
                "--image",
                "03 Bocetos Blender/fotograma-inicio.png",
            ],
        },
        {
            id: "HGF2",
            proyecto: "redes",
            pieza: "short vertical",
            modelo: "magi_2",
            tomas: 1,
            creditos_estimados: 12.5,
            estado: "pendiente",
        },
        {
            id: "HGF3",
            proyecto: "redes",
            pieza: "short vertical",
            modelo: "magi_2",
            tomas: 1,
            creditos_estimados: 12.5,
            estado: "sustituida",
        },
    ],
    aprobaciones: { HGF2: { estado: "aprobada", por: "Maggasukha", cuando: "2026-12-03" } },
    paquetes: {
        paz: {
            proyecto: "paz",
            etapas: {
                "0": { nombre: "Idea", estado: "aprobado", aprobador: "Maggasukha", fecha: "2026-12-01" },
                "1": { nombre: "Guion profesional", estado: "aprobado", aprobador: "Maggasukha", fecha: "2026-12-01" },
                "2": { nombre: "Storyboard", estado: "en revisión" },
                "3": { nombre: "Plan de escenas", estado: "borrador" },
            },
        },
    },
    sugerencias: [
        {
            proyecto: "paz",
            escena: "vesica",
            modelo_actual: "cinema_studio_4_0",
            modelo_sugerido: "magi_2",
            razon: "calidad 9 · 2,5 créditos/s",
            ahorro_creditos: 67.5,
        },
    ],
};

const ACCION_HIGGSFIELD: AccionAlex = {
    id: "higgsfield-HGF9",
    titulo: "Higgsfield · paz: plano (magi_2)",
    por_que: "Plano final",
    urgencia: "media",
    por_que_no_lo_hago_yo: "solo Maggasukha aprueba gastos",
    categoria: "higgsfield",
    propuesta_id: "HGF9",
    proyecto: "paz",
    pieza: "plano final",
    modelo: "magi_2",
    tomas: 2,
    creditos_estimados: 25,
    comando_higgsfield:
        "higgsfield generate create magi_2 --prompt Vesica --duration 5 --image 03 Bocetos Blender/fotograma-fin.png",
    motivo: "Plano desde el fotograma de Blender",
};

describe("fotogramaDeComando y promptDeComando", () => {
    it("saca la imagen y el prompt de la orden real", () => {
        const comando = [
            "higgsfield", "generate", "create", "magi_2",
            "--prompt", "Vesica piscis", "--duration", "5",
            "--image", "03 Bocetos Blender/fotograma-inicio.png",
        ];
        expect(fotogramaDeComando(comando)).toBe("03 Bocetos Blender/fotograma-inicio.png");
        expect(promptDeComando(comando)).toBe("Vesica piscis");
    });

    it("sin --image ni --prompt no inventa nada", () => {
        expect(fotogramaDeComando("higgsfield generate create magi_2")).toBeUndefined();
        expect(promptDeComando(undefined)).toBeUndefined();
    });
});

describe("propuestasHiggsfieldDeAcciones", () => {
    it("pasa las acciones del puente al modelo del panel, con su fotograma", () => {
        const [p] = propuestasHiggsfieldDeAcciones([ACCION_HIGGSFIELD]);
        expect(p.idAccion).toBe("higgsfield-HGF9");
        expect(p.propuestaId).toBe("HGF9");
        expect(p.proyecto).toBe("paz");
        expect(p.modelo).toBe("magi_2");
        expect(p.tomas).toBe(2);
        expect(p.creditos).toBe(25);
        expect(p.fotograma).toBe("03 Bocetos Blender/fotograma-fin.png");
        expect(p.prompt).toBe("Vesica");
        expect(p.gasta).toBe(true);
    });

    it("una propuesta que no gasta lo dice", () => {
        const [p] = propuestasHiggsfieldDeAcciones([
            { ...ACCION_HIGGSFIELD, modelo: "sin gasto", gasta: false },
        ]);
        expect(p.gasta).toBe(false);
    });

    it("ignora lo que no es de Higgsfield", () => {
        const otras: AccionAlex[] = [
            { id: "pasarela-x", titulo: "x", por_que: "x", urgencia: "alta", por_que_no_lo_hago_yo: "x" },
        ];
        expect(propuestasHiggsfieldDeAcciones(otras)).toEqual([]);
    });
});

describe("construirResumenHiggsfield", () => {
    it("suma solo el gasto del mes y respeta el saldo de la cuenta", () => {
        const r = construirResumenHiggsfield(DATOS, AHORA);
        expect(r.creditosMes.limite).toBe(1000);
        expect(r.creditosMes.usado).toBe(180);
        expect(r.creditosMes.saldo).toBe(920);
        expect(r.creditosMes.porcentaje).toBe(18);
        expect(r.creditosMes.aviso).toBe(false);
        expect(r.creditosMes.agotado).toBe(false);
    });

    it("agrupa el gasto por proyecto con su presupuesto", () => {
        const r = construirResumenHiggsfield(DATOS, AHORA);
        expect(r.gastoPorProyecto.map((g) => g.proyecto)).toEqual(["paz", "redes"]);
        const paz = r.gastoPorProyecto.find((g) => g.proyecto === "paz");
        expect(paz).toMatchObject({ usado: 120, limite: 200, porcentaje: 60, aviso: false });
    });

    it("solo deja pendientes (ni aprobadas ni sustituidas) y extrae fotograma y prompt", () => {
        const r = construirResumenHiggsfield(DATOS, AHORA);
        expect(r.propuestas).toHaveLength(1);
        const [p] = r.propuestas;
        expect(p.propuestaId).toBe("HGF1");
        expect(p.idAccion).toBe("higgsfield-HGF1");
        expect(p.fotograma).toBe("03 Bocetos Blender/fotograma-inicio.png");
        expect(p.prompt).toBe("Vesica piscis");
        expect(p.creditos).toBe(12.5);
    });

    it("resume la etapa actual del paquete por proyecto", () => {
        const r = construirResumenHiggsfield(DATOS, AHORA);
        expect(r.etapas).toHaveLength(1);
        expect(r.etapas[0]).toMatchObject({
            clave: "paz",
            proyecto: "paz",
            etapaActual: 2,
            nombre: "Storyboard",
            estado: "en revisión",
            aprobadas: 2,
            total: 4,
        });
    });

    it("normaliza las sugerencias de modelo por proyecto", () => {
        const r = construirResumenHiggsfield(DATOS, AHORA);
        expect(r.modelosSugeridos).toEqual([
            {
                proyecto: "paz",
                escena: "vesica",
                modelo: "magi_2",
                modeloActual: "cinema_studio_4_0",
                razon: "calidad 9 · 2,5 créditos/s",
                ahorro: 67.5,
            },
        ]);
    });

    it("avisa al 80 % y marca el mes agotado al 100 %", () => {
        const alOchenta = construirResumenHiggsfield(
            { cuenta: { creditos_mes: 1000 }, gastos: [{ proyecto: "paz", creditos: 850, cuando: "2026-12-02" }] },
            AHORA,
        );
        expect(alOchenta.creditosMes.aviso).toBe(true);
        expect(alOchenta.creditosMes.agotado).toBe(false);

        const agotado = construirResumenHiggsfield(
            { cuenta: { creditos_mes: 1000 }, gastos: [{ proyecto: "paz", creditos: 1000, cuando: "2026-12-02" }] },
            AHORA,
        );
        expect(agotado.creditosMes.aviso).toBe(true);
        expect(agotado.creditosMes.agotado).toBe(true);
    });

    it("sin datos devuelve ceros coherentes y listas vacías", () => {
        const r = construirResumenHiggsfield(null, AHORA);
        expect(r.creditosMes).toMatchObject({ limite: 1000, usado: 0, saldo: 1000, porcentaje: 0 });
        expect(r.gastoPorProyecto).toEqual([]);
        expect(r.propuestas).toEqual([]);
        expect(r.etapas).toEqual([]);
        expect(r.modelosSugeridos).toEqual([]);
    });
});

describe("PanelHiggsfield", () => {
    it("pinta créditos, gasto por proyecto, propuestas, etapas y modelos sugeridos", () => {
        render(<PanelHiggsfield datos={DATOS} acciones={[]} />);
        expect(screen.getByTestId("panel-higgsfield")).toBeInTheDocument();
        expect(screen.getByText(/Créditos del mes/)).toBeInTheDocument();
        expect(screen.getByTestId("higgsfield-creditos").textContent).toContain("180");
        expect(screen.queryByTestId("higgsfield-aviso-80")).toBeNull();
        expect(screen.getByTestId("higgsfield-gasto-paz")).toBeInTheDocument();
        expect(screen.getByTestId("higgsfield-propuesta-HGF1")).toBeInTheDocument();
        expect(screen.getByTestId("aprobar-higgsfield-HGF1")).toBeInTheDocument();
        expect(screen.getByTestId("rechazar-higgsfield-HGF1")).toBeInTheDocument();
        expect(screen.getByText(/fotograma-inicio\.png/)).toBeInTheDocument();
        expect(screen.getByTestId("higgsfield-etapa-paz")).toBeInTheDocument();
        expect(screen.getByTestId("higgsfield-sugerencia-0")).toBeInTheDocument();
    });

    it("enseña el aviso al 80 % y no ofrece aprobar un paso que no gasta", () => {
        const mes = new Date().toISOString().slice(0, 7);
        const datos = {
            cuenta: { creditos_mes: 1000 },
            gastos: [{ proyecto: "paz", creditos: 850, cuando: `${mes}-02T10:00:00Z` }],
            propuestas: [
                {
                    id: "HGFX",
                    proyecto: "paz",
                    pieza: "idea",
                    modelo: "sin gasto",
                    gasta: false,
                    creditos_estimados: 0,
                    estado: "pendiente",
                },
            ],
        };
        render(<PanelHiggsfield datos={datos} acciones={[]} />);
        expect(screen.getByTestId("higgsfield-aviso-80")).toBeInTheDocument();
        expect(screen.queryByTestId("aprobar-higgsfield-HGFX")).toBeNull();
        expect(screen.getByText("no gasta")).toBeInTheDocument();
    });

    it("usa las propuestas del puente cuando llegan como acciones", () => {
        render(<PanelHiggsfield datos={{}} acciones={[ACCION_HIGGSFIELD]} />);
        expect(screen.getByTestId("higgsfield-propuesta-HGF9")).toBeInTheDocument();
        expect(screen.getByTestId("aprobar-higgsfield-HGF9")).toBeInTheDocument();
    });

    it("con el puente vacío no rompe: lo dice y no inventa propuestas", () => {
        render(<PanelHiggsfield datos={{}} acciones={[]} />);
        expect(screen.getByText(/Sin gasto registrado este mes/)).toBeInTheDocument();
        expect(screen.getByText(/Nada pendiente de aprobar/)).toBeInTheDocument();
        expect(screen.getByText(/Sin paquetes de producción/)).toBeInTheDocument();
    });
});
