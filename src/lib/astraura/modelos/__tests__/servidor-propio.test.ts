import { describe, it, expect } from "vitest";
import { modelosDeServidorPropio, elegirModeloPropio } from "../servidor-propio";
import { DestinoIA } from "../../recursos-ia/enrutado";

const destinoLocal: DestinoIA = {
    via: "local",
    neuronaId: "a1",
    baseUrl: "http://127.0.0.1:4480/v1",
    motivo: "Servidor propio en esta neurona",
};

const destinoMalla: DestinoIA = {
    via: "malla-local",
    neuronaId: "a1",
    baseUrl: "http://127.0.0.1:4480/v1",
    motivo: "Servidor propio en malla",
};

const destinoRemoto: DestinoIA = {
    via: "red-starseed",
    neuronaId: null,
    baseUrl: "https://api.ejemplo.com/v1",
    motivo: "Servidor remoto",
};

const destinoFtp: DestinoIA = {
    via: "internet",
    neuronaId: null,
    baseUrl: "ftp://ejemplo.com/modelos",
    motivo: "Servidor FTP",
};

const destinoNull: DestinoIA = {
    via: "local",
    neuronaId: null,
    baseUrl: null,
    motivo: "Sin dirección",
};

describe("modelosDeServidorPropio", () => {
    it("devuelve [] cuando baseUrl es null", () => {
        expect(modelosDeServidorPropio(destinoNull, ["id1"])).toEqual([]);
    });

    it("devuelve [] cuando baseUrl está vacío", () => {
        const destinoVacio = { ...destinoNull, baseUrl: "" };
        expect(modelosDeServidorPropio(destinoVacio, ["id1"])).toEqual([]);
    });

    it("devuelve [] cuando baseUrl es ftp", () => {
        expect(modelosDeServidorPropio(destinoFtp, ["id1"])).toEqual([]);
    });

    it("devuelve descriptores con local=true y prefijo servidor-propio/ cuando via es local", () => {
        const resultado = modelosDeServidorPropio(destinoLocal, ["id1", "id2"]);
        expect(resultado).toHaveLength(2);
        expect(resultado[0].id).toBe("servidor-propio/id1");
        expect(resultado[0].nombre).toBe("id1");
        expect(resultado[0].local).toBe(true);
    });

    it("devuelve descriptores con local=true cuando via es malla-local", () => {
        const resultado = modelosDeServidorPropio(destinoMalla, ["id1"]);
        expect(resultado).toHaveLength(1);
        expect(resultado[0].local).toBe(true);
    });

    it("descarta ids vacíos", () => {
        const resultado = modelosDeServidorPropio(destinoLocal, ["", "id1"]);
        expect(resultado).toHaveLength(1);
        expect(resultado[0].id).toBe("servidor-propio/id1");
    });

    it("descarta ids mayores a 120 caracteres", () => {
        const largo = "a".repeat(121);
        const resultado = modelosDeServidorPropio(destinoLocal, [largo, "id1"]);
        expect(resultado).toHaveLength(1);
        expect(resultado[0].id).toBe("servidor-propio/id1");
    });

    it("elimina ids repetidos", () => {
        const resultado = modelosDeServidorPropio(destinoLocal, ["id1", "id1", "id2"]);
        expect(resultado).toHaveLength(2);
    });

    it("máximo 50 resultados", () => {
        const ids = Array.from({ length: 60 }, (_, i) => `id${i}`);
        const resultado = modelosDeServidorPropio(destinoLocal, ids);
        expect(resultado).toHaveLength(50);
    });

    it("devuelve [] cuando no hay ids válidos", () => {
        const resultado = modelosDeServidorPropio(destinoLocal, ["", "   ", "a".repeat(121)]);
        expect(resultado).toEqual([]);
    });
});

describe("elegirModeloPropio", () => {
    it("devuelve null cuando la lista está vacía", () => {
        expect(elegirModeloPropio([])).toBeNull();
    });

    it("devuelve el modelo preferido si existe", () => {
        const modelos = [
            { id: "a", nombre: "A", baseUrl: "http://a.com", neuronaId: null, via: "local", motivo: "x", local: true },
            { id: "b", nombre: "B", baseUrl: "http://b.com", neuronaId: null, via: "local", motivo: "x", local: true },
        ] as const;
        expect(elegirModeloPropio(modelos, "b")).toEqual(modelos[1]);
    });

    it("devuelve el primero si no hay preferido", () => {
        const modelos = [
            { id: "a", nombre: "A", baseUrl: "http://a.com", neuronaId: null, via: "local", motivo: "x", local: true },
        ] as const;
        expect(elegirModeloPropio(modelos)).toEqual(modelos[0]);
    });

    it("devuelve el primero cuando el preferido no está en la lista", () => {
        const modelos = [
            { id: "a", nombre: "A", baseUrl: "http://a.com", neuronaId: null, via: "local", motivo: "x", local: true },
        ] as const;
        expect(elegirModeloPropio(modelos, "c")).toEqual(modelos[0]);
    });

    it("devuelve null si la lista está vacía", () => {
        expect(elegirModeloPropio([])).toBeNull();
    });
});