import { describe, it, expect } from "vitest";
import {
    registrarModelo,
    obtenerCompatibles,
    validarHash,
    catalogoVacio,
    type ModeloInfo,
    type CatalogoModelos,
} from "@/lib/model-registry";

function modeloBase(): ModeloInfo {
    return {
        id: "test-modelo",
        version: "1.0.0",
        ramRequiredGB: 4,
        filePath: "/ruta/modelo.gguf",
        tamanoGB: 2,
        hash: "abc123",
        compatibleCon: ["modelo-b", "modelo-c"],
    };
}

describe("model-registry · registrarModelo", () => {
	it("agrega un modelo válido al catálogo", () => {
		const cat: CatalogoModelos = {};
		const m = modeloBase();
		const resultado = registrarModelo(cat, m);
		expect(Object.keys(resultado)).toHaveLength(1);
		expect(resultado["test-modelo"]).toEqual(m);
	});

	it("rechaza modelo sin id", () => {
		const cat: CatalogoModelos = {};
		const m = { ...modeloBase(), id: "" } as ModeloInfo;
		const resultado = registrarModelo(cat, m);
		expect(Object.keys(resultado)).toHaveLength(0);
	});

	it("rechaza modelo sin version", () => {
		const cat: CatalogoModelos = {};
		const m = { ...modeloBase(), version: "" } as ModeloInfo;
		const resultado = registrarModelo(cat, m);
		expect(Object.keys(resultado)).toHaveLength(0);
	});

	it("recharga modelo con ramRequiredGB negativo", () => {
		const cat: CatalogoModelos = {};
		const m = { ...modeloBase(), ramRequiredGB: -1 } as ModeloInfo;
		const resultado = registrarModelo(cat, m);
		expect(Object.keys(resultado)).toHaveLength(0);
	});

	it("rechaza modelo sin filePath", () => {
		const cat: CatalogoModelos = {};
		const m = { ...modeloBase(), filePath: "" } as ModeloInfo;
		const resultado = registrarModelo(cat, m);
		expect(Object.keys(resultado)).toHaveLength(0);
	});

	it("rechaza modelo con tamanoGB negativo", () => {
		const cat: CatalogoModelos = {};
		const m = { ...modeloBase(), tamanoGB: -1 } as ModeloInfo;
		const resultado = registrarModelo(cat, m);
		expect(Object.keys(resultado)).toHaveLength(0);
	});

	it("rechaza modelo sin hash", () => {
		const cat: CatalogoModelos = {};
		const m = { ...modeloBase(), hash: "" } as ModeloInfo;
		const resultado = registrarModelo(cat, m);
		expect(Object.keys(resultado)).toHaveLength(0);
	});

	it("rechaza modelo con compatibleCon undefined", () => {
		const cat: CatalogoModelos = {};
		const m = { ...modeloBase(), compatibleCon: undefined as unknown as string[] } as ModeloInfo;
		const resultado = registrarModelo(cat, m);
		expect(Object.keys(resultado)).toHaveLength(0);
	});

	it("ignora id duplicado", () => {
		const cat: CatalogoModelos = {};
		const m1 = modeloBase();
		registrarModelo(cat, m1);
		const m2 = { ...m1, id: "test-modelo" };
		const resultado = registrarModelo(cat, m2);
		expect(Object.keys(resultado)).toHaveLength(1);
	});

	it("acepta modelo con compatibleCon vacío", () => {
		const cat: CatalogoModelos = {};
		const m = { ...modeloBase(), compatibleCon: [] } as ModeloInfo;
		const resultado = registrarModelo(cat, m);
		expect(Object.keys(resultado)).toHaveLength(1);
	});
});

describe("model-registry · obtenerCompatibles", () => {
	it("devuelve modelos compatibles con la RAM disponible", () => {
		const cat: CatalogoModelos = {
			"modelo-pequeño": {
				id: "modelo-pequeño",
				version: "1.0.0",
				ramRequiredGB: 2,
				filePath: "/m1.gguf",
				tamanoGB: 1,
				hash: "h1",
				compatibleCon: [],
			},
			"modelo-grande": {
				id: "modelo-grande",
				version: "1.0.0",
				ramRequiredGB: 8,
				filePath: "/m2.gguf",
				tamanoGB: 5,
				hash: "h2",
				compatibleCon: [],
			},
		};
		const compatibles = obtenerCompatibles(cat, 8);
		expect(compatibles).toHaveLength(2);

		const compatibles2 = obtenerCompatibles(cat, 4);
		expect(compatibles2).toHaveLength(1);
		expect(compatibles2[0].id).toBe("modelo-pequeño");
	});

	it("devuelve array vacío para RAM insuficiente", () => {
		const cat: CatalogoModelos = {
			"modelo-grande": {
				id: "modelo-grande",
				version: "1.0.0",
				ramRequiredGB: 16,
				filePath: "/m.gguf",
				tamanoGB: 5,
				hash: "h",
				compatibleCon: [],
			},
		};
		const resultado = obtenerCompatibles(cat, 4);
		expect(resultado).toEqual([]);
	});

	it("devuelve vacío para catalogo vacío", () => {
		const resultado = obtenerCompatibles({}, 8);
		expect(resultado).toEqual([]);
	});

	it("devuelve vacío para catalogo nulo", () => {
		const resultado = obtenerCompatibles(null as any, 8);
		expect(resultado).toEqual([]);
	});

	it("devuelve vacío para ramDisponible cero", () => {
		const cat: CatalogoModelos = {
			"modelo-pequeño": {
				id: "modelo-pequeño",
				version: "1.0.0",
				ramRequiredGB: 2,
				filePath: "/m1.gguf",
				tamanoGB: 1,
				hash: "h1",
				compatibleCon: [],
			},
		};
		const resultado = obtenerCompatibles(cat, 0);
		expect(resultado).toEqual([]);
	});
});

describe("model-registry · validarHash", () => {
	it("devuelve true cuando los hashes coinciden", () => {
		const modelo: ModeloInfo = {
			id: "m",
			version: "1",
			ramRequiredGB: 4,
			filePath: "/f",
			tamanoGB: 2,
			hash: "same-hash",
			compatibleCon: [],
		};
		expect(validarHash(modelo, "same-hash")).toBe(true);
	});

	it("devuelve false cuando los hashes no coinciden", () => {
		const modelo: ModeloInfo = {
			id: "m",
			version: "1",
			ramRequiredGB: 4,
			filePath: "/f",
			tamanoGB: 2,
			hash: "different-hash",
			compatibleCon: [],
		};
		expect(validarHash(modelo, "otro-hash")).toBe(false);
	});

	it("devuelve false para modelo nulo", () => {
		expect(validarHash(null as any, "hash")).toBe(false);
	});

	it("devuelve false para hash nulo", () => {
		const modelo: ModeloInfo = {
			id: "m",
			version: "1",
			ramRequiredGB: 4,
			filePath: "/f",
			tamanoGB: 2,
			hash: "abc",
			compatibleCon: [],
		};
		expect(validarHash(modelo, null as any)).toBe(false);
	});

	it("devuelve false para modelo y hash undefined", () => {
		expect(validarHash(undefined, undefined)).toBe(false);
	});
});

describe("model-registry · catalogoVacio", () => {
	it("devuelve true para catalogo vacío", () => {
		expect(catalogoVacio({})).toBe(true);
	});

	it("devuelve true para catalogo nulo", () => {
		expect(catalogoVacio(null as any)).toBe(true);
	});

	it("devuelve false para catalogo con modelos", () => {
		const cat: CatalogoModelos = {
			"m": {
				id: "m",
				version: "1",
				ramRequiredGB: 4,
				filePath: "/f",
				tamanoGB: 2,
				hash: "abc",
				compatibleCon: [],
			},
		};
		expect(catalogoVacio(cat)).toBe(false);
	});
});