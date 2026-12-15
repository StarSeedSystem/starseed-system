import { describe, expect, it } from "vitest";
import {
    LATIDO_MS,
    CAIDO_MS,
    MAX_CAMBIOS,
    VENTANA_CAMBIOS_MS,
    type EstadoAnfitrion,
    latido,
    anfitrionCaido,
    candidatoRelevo,
    intentarRelevo,
    textoRelevo,
} from "@/lib/vivo/anfitrion";

describe("constantes de anfitrión", () => {
    it("exporta las constantes con los valores correctos", () => {
        expect(LATIDO_MS).toBe(5_000);
        expect(CAIDO_MS).toBe(15_000);
        expect(MAX_CAMBIOS).toBe(3);
        expect(VENTANA_CAMBIOS_MS).toBe(300_000);
    });
});

describe("latido", () => {
    it("actualiza ultimoLatido solo si quien es el anfitrión actual", () => {
        const estado: EstadoAnfitrion = {
            anfitrion: "ana",
            epoca: 1,
            ultimoLatido: 1000,
            cambios: [],
        };
        const resultado = latido(estado, "ana", 6000);
        expect(resultado.ultimoLatido).toBe(6000);
        expect(resultado.anfitrion).toBe("ana");
        expect(resultado.epoca).toBe(1);
    });

    it("no cambia el estado si quien no es el anfitrión", () => {
        const estado: EstadoAnfitrion = {
            anfitrion: "ana",
            epoca: 1,
            ultimoLatido: 1000,
            cambios: [],
        };
        const resultado = latido(estado, "juan", 6000);
        expect(resultado).toBe(estado);
    });
});

describe("anfitrionCaido", () => {
    it("devuelve true si han pasado CAIDO_MS desde el último latido", () => {
        const estado: EstadoAnfitrion = {
            anfitrion: "ana",
            epoca: 1,
            ultimoLatido: 1000,
            cambios: [],
        };
        expect(anfitrionCaido(estado, 16000)).toBe(true);
    });

    it("devuelve false si no han pasado CAIDO_MS desde el último latido", () => {
        const estado: EstadoAnfitrion = {
            anfitrion: "ana",
            epoca: 1,
            ultimoLatido: 1000,
            cambios: [],
        };
        expect(anfitrionCaido(estado, 14000)).toBe(false);
    });

    it("devuelve false exactamente en el límite de CAIDO_MS", () => {
        const estado: EstadoAnfitrion = {
            anfitrion: "ana",
            epoca: 1,
            ultimoLatido: 1000,
            cambios: [],
        };
        expect(anfitrionCaido(estado, 15999)).toBe(false);
    });
});

describe("candidatoRelevo", () => {
    it("devuelve el miembro en línea más antiguo distinto del anfitrión", () => {
        const estado: EstadoAnfitrion = {
            anfitrion: "ana",
            epoca: 1,
            ultimoLatido: 1000,
            cambios: [],
        };
        const miembros = [
            { id: "ana", desde: 100, enLinea: true },
            { id: "juan", desde: 200, enLinea: true },
            { id: "pedro", desde: 150, enLinea: true },
        ];
        expect(candidatoRelevo(miembros, estado)).toBe("pedro");
    });

    it("ignora miembros que no están en línea", () => {
        const estado: EstadoAnfitrion = {
            anfitrion: "ana",
            epoca: 1,
            ultimoLatido: 1000,
            cambios: [],
        };
        const miembros = [
            { id: "ana", desde: 100, enLinea: true },
            { id: "juan", desde: 200, enLinea: false },
            { id: "pedro", desde: 150, enLinea: true },
        ];
        expect(candidatoRelevo(miembros, estado)).toBe("pedro");
    });

    it("devuelve null si no hay candidatos válidos", () => {
        const estado: EstadoAnfitrion = {
            anfitrion: "ana",
            epoca: 1,
            ultimoLatido: 1000,
            cambios: [],
        };
        const miembros = [
            { id: "ana", desde: 100, enLinea: true },
        ];
        expect(candidatoRelevo(miembros, estado)).toBeNull();
    });

    it("desempata por id si tienen el mismo 'desde'", () => {
        const estado: EstadoAnfitrion = {
            anfitrion: "ana",
            epoca: 1,
            ultimoLatido: 1000,
            cambios: [],
        };
        const miembros = [
            { id: "ana", desde: 100, enLinea: true },
            { id: "juan", desde: 200, enLinea: true },
            { id: "pedro", desde: 200, enLinea: true },
        ];
        expect(candidatoRelevo(miembros, estado)).toBe("juan");
    });
});

describe("intentarRelevo", () => {
    const estadoBase: EstadoAnfitrion = {
        anfitrion: "ana",
        epoca: 1,
        ultimoLatido: 1000,
        cambios: [],
    };

    it("rechaza con 'epoca-vieja' si la época esperada no coincide", () => {
        const resultado = intentarRelevo(estadoBase, "juan", 2, 20000);
        expect(resultado).toEqual({ ok: false, motivo: "epoca-vieja" });
    });

    it("rechaza con 'no-caido' si el anfitrión no está caído", () => {
        const resultado = intentarRelevo(estadoBase, "juan", 1, 12000);
        expect(resultado).toEqual({ ok: false, motivo: "no-caido" });
    });

    it("rechaza con 'limite-cambios' si ya hubo MAX_CAMBIOS en la ventana", () => {
        const estadoConCambios: EstadoAnfitrion = {
            ...estadoBase,
            ultimoLatido: 1000,
            cambios: [10000, 20000, 30000],
        };
        const resultado = intentarRelevo(estadoConCambios, "juan", 1, 40000);
        expect(resultado).toEqual({ ok: false, motivo: "limite-cambios" });
    });

    it("acepta el relevo si todo está bien: incrementa época, cambia anfitrión, actualiza latido y registra el cambio", () => {
        const estadoCaido: EstadoAnfitrion = {
            ...estadoBase,
            ultimoLatido: 1000,
            cambios: [],
        };
        const resultado = intentarRelevo(estadoCaido, "juan", 1, 20000);
        expect(resultado.ok).toBe(true);
        if (resultado.ok) {
            expect(resultado.estado.anfitrion).toBe("juan");
            expect(resultado.estado.epoca).toBe(2);
            expect(resultado.estado.ultimoLatido).toBe(20000);
            expect(resultado.estado.cambios).toEqual([20000]);
        }
    });

    it("descarta cambios fuera de la ventana VENTANA_CAMBIOS_MS", () => {
        const estadoConCambiosViejos: EstadoAnfitrion = {
            ...estadoBase,
            ultimoLatido: 1000,
            cambios: [10000, 200000, 300000],
        };
        const resultado = intentarRelevo(estadoConCambiosViejos, "juan", 1, 400000);
        expect(resultado.ok).toBe(true);
        if (resultado.ok) {
            // 400000 - 10000 = 390000 >= 300000 (fuera), 400000 - 200000 = 200000 < 300000 (dentro), 400000 - 300000 = 100000 < 300000 (dentro)
            expect(resultado.estado.cambios).toEqual([200000, 300000, 400000]);
        }
    });

    it("dos candidatos con la misma época: solo el primero gana, el segundo recibe 'epoca-vieja'", () => {
        const estadoCaido: EstadoAnfitrion = {
            ...estadoBase,
            ultimoLatido: 1000,
            cambios: [],
        };
        const primero = intentarRelevo(estadoCaido, "juan", 1, 20000);
        expect(primero.ok).toBe(true);
        if (!primero.ok) return;
        const segundo = intentarRelevo(primero.estado, "pedro", 1, 21000);
        expect(segundo).toEqual({ ok: false, motivo: "epoca-vieja" });
    });
});

describe("textoRelevo", () => {
    it("devuelve el mensaje en español neutro", () => {
        expect(textoRelevo("Juan")).toBe("Juan ahora dirige la sesión.");
    });
});
