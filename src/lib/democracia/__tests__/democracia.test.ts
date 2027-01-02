import { describe, expect, it } from "vitest";
import { colaEnDirecto, creditos, faltaEnVoto, huellaDe, nivelesPara, nuevoComprobante, ordenDeMiVoto, recuentoCoincide, resultado, tiempoRestante, type OpcionVotacion, type Votacion } from "../votaciones";
import { ics, type Asamblea } from "../asambleas";
import { sugerencias, type Recurso } from "../recursos";

const op = (id: string, suma: number | null, extra: Partial<OpcionVotacion> = {}): OpcionVotacion => ({ id, texto: id, detalle: null, enlace: null, imagen: null, cupo: null, estado: "activa", mia: false, orden: 0, suma, votos: suma, ...extra });
const vot = (v: Partial<Votacion>): Votacion => ({
    id: "v", autor: "a", titulo: "t", detalle: null, tipo: "unica", tema: "general", nivel: "rapida", ambito: "group", ambito_ref: "g", quien: "miembros", publica: false, secreta: false, resultados: "siempre",
    max_votos: 1, sugerencias: false, quorum: 0, umbral: 50, cierra: null, estado: "cerrada", creada: "", abierta: false, opciones: [], participantes: 0, censo: null, mi_voto: null, ya_vote: false,
    puedo_votar: true, puedo_gestionar: false, con_cuenta: true, resultados_visibles: true, ...v,
});
const sino = (f: number, c: number, a: number, extra: Partial<Votacion> = {}) => vot({ tipo: "si_no", participantes: f + c + a, opciones: [op("A favor", f, { orden: 0 }), op("En contra", c, { orden: 1 }), op("Abstención", a, { orden: 2 })], ...extra });

describe("resultado", () => {
    it("con el recuento oculto no enseña ceros", () => expect(resultado(vot({ resultados_visibles: false }))).toBeNull());
    it("la abstención cuenta para el quórum, no para la mayoría", () => {
        expect(resultado(sino(3, 1, 6, { quorum: 10, umbral: 60 }))?.frase).toBe("Aprobada");
        expect(resultado(sino(3, 1, 5, { quorum: 10, umbral: 60 }))?.frase).toContain("Sin quórum");
    });
    it("un empate nunca aprueba, aunque el umbral sea 50", () => expect(resultado(sino(2, 2, 0))).toMatchObject({ gana: null, frase: "Empate: no se aprueba" }));
    it("más síes que noes sin llegar al umbral no aprueba", () => expect(resultado(sino(5, 4, 0, { umbral: 60 }))?.frase).toContain("60 %"));
    it("un empate entre opciones no inventa ganadora", () => expect(resultado(vot({ participantes: 4, opciones: [op("x", 2), op("y", 2)] }))).toMatchObject({ gana: null, frase: "Empate: x y y" }));
    it("una decisión importante exige la mayoría amplia", () => expect(resultado(vot({ nivel: "importante", umbral: 60, participantes: 4, opciones: [op("x", 2), op("y", 1), op("z", 1)] }))?.gana).toBeNull());
    it("la nota es la media entre todas las personas que votaron", () => expect(resultado(vot({ tipo: "puntuacion", participantes: 2, opciones: [op("x", 5, { votos: 1 }), op("y", 8, { votos: 2 })] }))?.gana?.id).toBe("y"));
    it("abierta no proclama ganadora", () => expect(resultado(vot({ estado: "abierta", abierta: true, participantes: 1, opciones: [op("x", 1)] }))).toMatchObject({ gana: null, frase: "Va primera: x" }));
});

describe("voto", () => {
    it("el reparto pide 100 exactos y la intensidad cobra al cuadrado", () => {
        expect(faltaEnVoto(vot({ tipo: "reparto" }), { a: 60, b: 30 })).toContain("10");
        expect(faltaEnVoto(vot({ tipo: "reparto" }), { a: 60, b: 40 })).toBeNull();
        expect(creditos({ a: 8, b: 6 })).toBe(100);
        expect(faltaEnVoto(vot({ tipo: "cuadratica" }), { a: 8, b: 7 })).not.toBeNull();
    });
    it("retirar el voto vale, salvo en una secreta", () => {
        expect(faltaEnVoto(vot({ ya_vote: true }), {})).toBeNull();
        expect(faltaEnVoto(vot({ ya_vote: true, secreta: true }), {})).not.toBeNull();
    });
    it("recupera mi orden desde los puntos", () => expect(ordenDeMiVoto(vot({ mi_voto: { a: 1, b: 3, c: 2 } }))).toEqual(["b", "c", "a"]));
    it("una lista en directo no puede ser secreta", () => expect(nivelesPara("group", "cola")).not.toContain("secreta"));
    it("en la red no hay niveles que pidan censo", () => expect(nivelesPara("global", "unica")).toEqual(["rapida", "abierta", "secreta"]));
});

it("la lista en directo pone antes lo más votado y, a igualdad, lo propuesto antes", () => {
    const c = colaEnDirecto(vot({ tipo: "cola", opciones: [op("a", 1, { orden: 2 }), op("b", 1, { orden: 1 }), op("c", 9, { estado: "hecha" }), op("d", 0, { estado: "sonando" })] }));
    expect(c.espera.map((o) => o.id)).toEqual(["b", "a"]);
    expect(c.sonando?.id).toBe("d");
});

it("el comprobante se encuentra por su huella y el recuento se puede repetir", async () => {
    const c = await nuevoComprobante();
    expect(c.huella).toMatch(/^[0-9a-f]{64}$/);
    expect(await huellaDe(` ${c.codigo.toUpperCase()} `)).toBe(c.huella);
    const v = vot({ secreta: true, participantes: 2, opciones: [op("x", 2), op("y", 0)] });
    expect(recuentoCoincide(v, [{ contenido: { x: 1 } }, { contenido: { x: 1 } }])).toBe(true);
    expect(recuentoCoincide(v, [{ contenido: { x: 1 } }, { contenido: { y: 1 } }])).toBe(false);
});

it("dice el tiempo que queda", () => {
    expect(tiempoRestante(null)).toBeNull();
    expect(tiempoRestante(new Date(90 * 60_000).toISOString(), 0)).toBe("Cierra en 2 h");
    expect(tiempoRestante(new Date(0).toISOString(), 1)).toBe("Cerrada");
});

it("el .ics escapa el texto y parte las líneas largas", () => {
    const a = { id: "1", titulo: "Riego; agua, turnos", motivo: "ñ".repeat(120), orden_dia: ["Uno"], empieza: "2027-02-01T10:00:00Z", termina: null, presencial: true, lugar: "Plaza", video: true, estado: "convocada" } as unknown as Asamblea;
    const t = ics(a, "https://ejemplo.org/asamblea/1", new Date(0));
    expect(t).toContain("SUMMARY:Riego\\; agua\\, turnos");
    expect(t).toContain("DTSTART:20270201T100000Z");
    expect(t).toContain("DTEND:20270201T120000Z");
    for (const l of t.split("\r\n")) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
});

it("las sugerencias de recursos salen de los números y lo urgente va antes", () => {
    const r = (x: Partial<Recurso>): Recurso => ({ id: "r", ambito: "group", ambito_ref: "g", creado_por: "a", nombre: "Palas", clase: "herramienta", detalle: null, unidad: "unidades", total: 5, minimo: 0, lugar: null, aprobar: false, voluntarios: 0, estado: "disponible", creado: "", libre: 5, cuido: true, usos: [], historial: [], notas: [], ...x });
    expect(sugerencias([r({})])).toEqual([]);
    const s = sugerencias([r({ voluntarios: 2 }), r({ id: "b", nombre: "Semillas", total: 1, minimo: 3 })]);
    expect(s.map((x) => x.recursoId)).toEqual(["b", "r"]);
    expect(s[1].texto).toContain("2 personas voluntarias");
});
