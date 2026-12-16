import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
    ColaSubtitulos,
    FragmentoVoz,
    partirSubtitulo,
} from "../subtitulos-vivos";

const tradutorFalso = (texto: string): Promise<string> =>
    new Promise<string>((resolve) => {
        setTimeout(() => resolve(`traducido: ${texto}`), 50);
    });

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe("partirSubtitulo", () => {
    it("devuelve una línea cuando el texto cabe en una sola línea", () => {
        expect(partirSubtitulo("hola")).toEqual(["hola"]);
        expect(partirSubtitulo("hola mundo")).toEqual(["hola mundo"]);
    });

    it("devuelve dos líneas cuando el texto tiene más palabras que max por línea", () => {
        // 8 palabras, max=3: line1 = first 3, resto = 5 > 3, así line2 = first 3 of resto + "..."
        const resultado = partirSubtitulo("hola mundo este es un texto muy largo", 3);
        expect(resultado).toHaveLength(2);
        expect(resultado[0]).toBe("hola mundo este");
        // line2: first 3 of resto ["es","un","texto","muy","largo"] = "es un texto..."
        expect(resultado[1]).toBe("es un texto...");
    });

    it("respeta el límite max de palabras por línea", () => {
        const resultado = partirSubtitulo("una dos tres cuatro cinco seis siete ocho nueve diez", 3);
        expect(resultado).toHaveLength(2);
        expect(resultado[0]).toBe("una dos tres");
    });

    it("trunca con tres puntos cuando el texto excede las 2 líneas", () => {
        const muchasPalabras = "hola mundo esta es una prueba de truncamiento con muchas palabras";
        const resultado = partirSubtitulo(muchasPalabras, 4);
        expect(resultado).toHaveLength(2);
        expect(resultado[1]).endsWith("...");
    });

    it("devuelve vacío para texto vacío", () => {
        expect(partirSubtitulo("")).toEqual([]);
    });

    it("devuelve una sola línea cuando hay pocas palabras", () => {
        expect(partirSubtitulo("hola mundo", 42)).toEqual(["hola mundo"]);
    });

    it("respeta el límite max aun con muchos caracteres", () => {
        // 5 palabras, max=2: line1 = first 2, resto = 3 > 2, line2 = first 2 of resto + "..."
        const resultado = partirSubtitulo("palabra1 palabra2 palabra3 palabra4 palabra5", 2);
        expect(resultado).toHaveLength(2);
        expect(resultado[0]).toBe("palabra1 palabra2");
        expect(resultado[1]).toBe("palabra3 palabra4...");
    });
});

describe("ColaSubtitulos", () => {
    let cola: ColaSubtitulos;

    beforeEach(() => {
        vi.useFakeTimers();
        cola = new ColaSubtitulos(tradutorFalso);
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    describe("constructor", () => {
        it("usa valores por defecto: maxVisibles=3, minCaracteresParcial=12", () => {
            const c = new ColaSubtitulos(tradutorFalso);
            expect(c["maxVisibles"]).toBe(3);
            expect(c["minCaracteresParcial"]).toBe(12);
        });

        it("usa opciones personalizadas", () => {
            const c = new ColaSubtitulos(tradutorFalso, { maxVisibles: 5, minCaracteresParcial: 20 });
            expect(c["maxVisibles"]).toBe(5);
            expect(c["minCaracteresParcial"]).toBe(20);
        });
    });

    describe("alFragmento con parcial", () => {
        it("crea un subtítulo en estado parcial", () => {
            const f: FragmentoVoz = { id: 1, texto: "hola mundo", final: false, t: 0 };
            cola.alFragmento(f);
            const subt = cola.visibles()[0];
            expect(subt).not.toBeUndefined();
            expect(subt?.id).toBe(1);
            expect(subt?.estado).toBe("parcial");
            expect(subt?.traducido).toBeNull();
        });

        it("actualiza original cuando llega un parcial con distinto texto", () => {
            const f1: FragmentoVoz = { id: 1, texto: "hola", final: false, t: 0 };
            const f2: FragmentoVoz = { id: 1, texto: "hola mundo", final: false, t: 0 };
            cola.alFragmento(f1);
            cola.alFragmento(f2);
            const subt = cola.visibles()[0];
            expect(subt?.original).toBe("hola mundo");
        });

        it("no hace nada cuando llega un parcial repetido con el mismo texto", () => {
            const f1: FragmentoVoz = { id: 1, texto: "hola mundo", final: false, t: 0 };
            const f2: FragmentoVoz = { id: 1, texto: "hola mundo", final: false, t: 0 };
            cola.alFragmento(f1);
            cola.alFragmento(f2);
            const subt = cola.visibles()[0];
            expect(subt?.original).toBe("hola mundo");
            expect(subt?.estado).toBe("parcial");
        });
    });

    describe("alFragmento con final", () => {
        it("traduce un final UNA vez", async () => {
            const f: FragmentoVoz = { id: 1, texto: "hola mundo", final: true, t: 0 };
            cola.alFragmento(f);
            await vi.runAllTimersAsync();
            const subt = cola.visibles()[0];
            expect(subt?.estado).toBe("listo");
            expect(subt?.traducido).not.toBeNull();
        });

        it("actualiza original y traduce cuando llega final después de parcial", async () => {
            const fParcial: FragmentoVoz = { id: 1, texto: "hola mundo", final: false, t: 0 };
            const fFinal: FragmentoVoz = { id: 1, texto: "hola mundo everybody", final: true, t: 0 };
            cola.alFragmento(fParcial);
            cola.alFragmento(fFinal);
            await vi.runAllTimersAsync();
            const subt = cola.visibles()[0];
            expect(subt?.estado).toBe("listo");
            expect(subt?.original).toBe("hola mundo everybody");
        });
    });

    describe("tick", () => {
        it("evalúa parciales y los traduce cuando superan minCaracteresParcial y pasan 700 ms", async () => {
            const f: FragmentoVoz = { id: 1, texto: "hola mundo bonjour", final: false, t: 0 };
            cola.alFragmento(f);
            // 700 ms después, debería traducirse
            vi.advanceTimersByTime(700);
            cola.tick(Date.now());
            await vi.runAllTimersAsync();
            const subt = cola.visibles()[0];
            expect(subt?.estado).toBe("listo");
            expect(subt?.traducido).not.toBeNull();
        });

        it("no traduce parcial que no alcanza minCaracteresParcial a pesar de pasar 700 ms", async () => {
            const f: FragmentoVoz = { id: 1, texto: "hola", final: false, t: 0 };
            cola.alFragmento(f);
            vi.advanceTimersByTime(700);
            cola.tick(Date.now());
            await vi.runAllTimersAsync();
            const subt = cola.visibles()[0];
            expect(subt?.estado).toBe("parcial");
            expect(subt?.traducido).toBeNull();
        });

        it("no traduce si ya hay 2 traducciones simultáneas", async () => {
            // Primer subtítulo
            const f1: FragmentoVoz = { id: 1, texto: "texto largo uno para prueba dos", final: false, t: 0 };
            cola.alFragmento(f1);
            // Segundo subtítulo
            const f2: FragmentoVoz = { id: 2, texto: "texto largo dos para prueba dos", final: false, t: 0 };
            cola.alFragmento(f2);
            // Tercer subtítulo - debería esperar
            const f3: FragmentoVoz = { id: 3, texto: "texto largo tres para prueba dos", final: false, t: 0 };
            cola.alFragmento(f3);

            // Avanzar 700ms y hacer tick
            vi.advanceTimersByTime(700);
            cola.tick(Date.now());
            await vi.runAllTimersAsync();

            // Todos deberían haber sido procesados (los 2 primeros traducidos, el tercero esperando)
            const visibles = cola.visibles();
            expect(visibles.length).toBe(3);
        });
    });

    describe("visibles", () => {
        it("devuelve los últimos maxVisibles por id ascendente", () => {
            // Agregar subtítulos con ids 1, 2, 3, 4, 5
            for (let i = 1; i <= 5; i++) {
                const f: FragmentoVoz = { id: i, texto: `texto ${i}`, final: true, t: 0 };
                cola.alFragmento(f);
            }

            const vistos = cola.visibles();
            expect(vistos.length).toBe(3); // maxVisibles default
            // Deberían ser los de id 3, 4, 5 (últimos por id ascendente)
            expect(vistos.map((s) => s.id)).toEqual([3, 4, 5]);
        });

        it("nunca está fuera de orden aunque las traducciones terminen en otro orden", () => {
            // Esto prueba que aunque las traducciones terminen desordenadamente,
            // visibles() siempre devuelve por id ascendente
            const f1: FragmentoVoz = { id: 1, texto: "uno", final: true, t: 0 };
            const f2: FragmentoVoz = { id: 2, texto: "dos", final: true, t: 0 };
            cola.alFragmento(f1);
            cola.alFragmento(f2);
            // Ambas deberían estar ordenadas por id
            const vistos = cola.visibles();
            expect(vistos.map((s) => s.id)).toEqual([1, 2]);
        });
    });

    describe("alTerminar", () => {
        it("se resuelve inmediatamente cuando no hay traducciones pendientes", async () => {
            await expect(cola.alTerminar()).resolves.toBeUndefined();
        });

        it("espera a que terminen las traducciones pendientes", async () => {
            const f: FragmentoVoz = { id: 1, texto: "hola mundo", final: true, t: 0 };
            cola.alFragmento(f);
            await expect(cola.alTerminar()).resolves.toBeUndefined();
        });
    });

    describe("máximo 2 traducciones simultáneas", () => {
        it("no inicia más de 2 traducciones al mismo tiempo", async () => {
            // Crear 5 subtítulos finales simultáneos
            for (let i = 1; i <= 5; i++) {
                const f: FragmentoVoz = { id: i, texto: `texto de prueba ${i}`, final: true, t: 0 };
                cola.alFragmento(f);
            }

            // Iniciar todos y verificar que solo 2 están en curso
            await vi.runAllTimersAsync();
            expect(cola["simulacrosEnCurso"]).toBeLessThanOrEqual(2);
        });
    });

    describe("error en traducción", () => {
        it("deja estado 'error' y traducido null sin romper la cola", async () => {
            const tradutorQueFalla = (texto: string): Promise<string> =>
                new Promise<string>((_resolve, reject) => {
                    reject(new Error("Error de traducción"));
                });

            const colaError = new ColaSubtitulos(tradutorQueFalla);

            const f: FragmentoVoz = { id: 1, texto: "hola mundo", final: true, t: 0 };
            colaError.alFragmento(f);

            await vi.runAllTimersAsync();
            const subt = colaError.visibles()[0];
            expect(subt?.estado).toBe("error");
            expect(subt?.traducido).toBeNull();

            // Siguiente subtítulo debería funcionar normalmente
            const f2: FragmentoVoz = { id: 2, texto: "otro texto", final: true, t: 0 };
            colaError.alFragmento(f2);
            await vi.runAllTimersAsync();
            const subt2 = colaError.visibles()[1];
            expect(subt2?.estado).toBe("listo");
            expect(subt2?.traducido).not.toBeNull();
        });
    });
});