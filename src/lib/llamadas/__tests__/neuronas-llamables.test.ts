import { describe, it, expect } from "vitest";
import { filasLlamables, type NeuronaLlamable, type FilaLlamable } from "@/lib/llamadas/neuronas-llamables";

const neurona = (overrides: Partial<NeuronaLlamable>): NeuronaLlamable => ({
	id: "n1",
	nombre: "Ana",
	enLinea: true,
	esEsteAparato: false,
	medios: { enlaceLocal: false, bluetooth: false, internet: false },
	...overrides,
});

const bluetooth = (overrides: Partial<NeuronaLlamable> = {}): NeuronaLlamable =>
	neurona({ ...overrides, medios: { enlaceLocal: false, bluetooth: true, internet: false } });

const enlaceLocal = (overrides: Partial<NeuronaLlamable> = {}): NeuronaLlamable =>
	neurona({ ...overrides, medios: { enlaceLocal: true, bluetooth: false, internet: false } });

const internet = (overrides: Partial<NeuronaLlamable> = {}): NeuronaLlamable =>
	neurona({ ...overrides, medios: { enlaceLocal: false, bluetooth: false, internet: true } });

const desconectada = (overrides: Partial<NeuronaLlamable> = {}): NeuronaLlamable =>
	neurona({ ...overrides, enLinea: false });

const conEsteAparato = (overrides: Partial<NeuronaLlamable> = {}): NeuronaLlamable =>
	neurona({ ...overrides, esEsteAparato: true });

describe("filasLlamables", () => {
	it("excluye la neurona que es este aparato", () => {
		const resultado = filasLlamables([conEsteAparato()]);
		expect(resultado).toHaveLength(0);
	});

	it("motivo Desconectada sin ultimaVez", () => {
		const resultado = filasLlamables([desconectada()]);
		expect(resultado[0].motivo).toBe("Desconectada");
		expect(resultado[0].puedeLlamar).toBe(false);
	});

	it("motivo Desconectada con ultimaVez", () => {
		const resultado = filasLlamables([desconectada({ ultimaVez: "2024-01-15T10:30:00Z" })]);
		expect(resultado[0].motivo).toBe("Desconectada· visto 2024-01-15T10:30:00Z");
		expect(resultado[0].puedeLlamar).toBe(false);
	});

	it("sin medios → motivo Sin enlace con esa neurona, podeLlamar false", () => {
		const resultado = filasLlamables([neurona({ enLinea: true, medios: { enlaceLocal: false, bluetooth: false, internet: false } })]);
		expect(resultado[0].motivo).toBe("Sin enlace con esa neurona");
		expect(resultado[0].puedeLlamar).toBe(false);
	});

	it("bluetooth-only → mejorMedio bluetooth y tipos [audio, video]", () => {
		const resultado = filasLlamables([bluetooth()]);
		expect(resultado[0].mejorMedio).toBe("bluetooth");
		expect(resultado[0].tipos).toEqual(["audio", "video"]);
	});

	it("enlace-local → mejorMedio enlace-local y tipos [audio, video, pantalla]", () => {
		const resultado = filasLlamables([enlaceLocal()]);
		expect(resultado[0].mejorMedio).toBe("enlace-local");
		expect(resultado[0].tipos).toEqual(["audio", "video", "pantalla"]);
	});

	it("internet → mejorMedio internet y tipos [audio, video, pantalla]", () => {
		const resultado = filasLlamables([internet()]);
		expect(resultado[0].mejorMedio).toBe("internet");
		expect(resultado[0].tipos).toEqual(["audio", "video", "pantalla"]);
	});

	it("orden: podeLlamar primero, luego por nombre con Intl.Collator('es')", () => {
	const n1 = neurona({ nombre: "Zara", enLinea: true, medios: { enlaceLocal: true, bluetooth: false, internet: false } });
	const n2 = neurona({ nombre: "Ana", enLinea: true, medios: { enlaceLocal: true, bluetooth: false, internet: false } });
	const n3 = neurona({ nombre: "Beta", enLinea: false, medios: { enlaceLocal: true, bluetooth: false, internet: false } });

		const resultado = filasLlamables([n3, n1, n2]);
		expect(resultado[0].nombre).toBe("Ana");
		expect(resultado[1].nombre).toBe("Zara");
		expect(resultado[2].nombre).toBe("Beta");
	});
});