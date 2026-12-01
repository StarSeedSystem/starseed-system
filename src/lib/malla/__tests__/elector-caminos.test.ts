import { describe, it, expect } from "vitest";
import {
	elegirCaminosSesion,
	reevaluarCaminos,
	lineaRegistroEleccion,
	aPlanMultitrayecto,
	crearNeuronaTest,
	type EleccionSesion,
	type FuncionSesion,
	type CarrilMedido,
	type OpcionesEleccionSesion,
	type NeuronaLanas,
} from "../elector-caminos";
import { type EnlaceDisponible, type DestinoTransporte } from "../eleccion-enlace";
import { type LanasAnunciadas } from "../matriz-enlaces";

function crearEnlace(id: string, tipo: EnlaceDisponible["tipo"], etiqueta: string, opts: {
	rttMs?: number;
	capacidadKbps?: number;
	ruta?: string;
	neuronDeviceId?: string;
} = {}): EnlaceDisponible {
	return {
		id,
		tipo,
		etiqueta,
		abierto: true,
		sinInternet: tipo === "ble" || tipo === "nativo" || tipo === "local",
		ruta: opts.ruta ?? null,
		rttMs: opts.rttMs ?? null,
		capacidadKbps: opts.capacidadKbps ?? null,
		alcanza: { neuronDeviceId: opts.neuronDeviceId ?? "neurona-b" },
		admite: { mensaje: true, archivo: true, flujo: true },
	};
}

type AlcanceEnlace = EnlaceDisponible["alcanza"];

function neuronaMac(id: string, overrides: Partial<LanasAnunciadas> = {}): NeuronaLanas {
	return crearNeuronaTest(id, "macos", {
		awdl: true,
		"ble-l2cap": true,
		"ble-gatt": { central: true, periferico: true },
		"wifi-direct": { go: false, cliente: false, concurrente: false },
		...overrides,
	});
}

function neuronaAndroid(id: string, overrides: Partial<LanasAnunciadas> = {}): NeuronaLanas {
	return crearNeuronaTest(id, "android", {
		"wifi-aware": true,
		"wifi-direct": { go: true, cliente: true, concurrente: true },
		"ble-l2cap": true,
		"ble-gatt": { central: true, periferico: true },
		...overrides,
	});
}

function neuronaLinux(id: string, overrides: Partial<LanasAnunciadas> = {}): NeuronaLanas {
	return crearNeuronaTest(id, "linux", {
		"wifi-direct": { go: true, cliente: true, concurrente: false },
		"ble-l2cap": true,
		"ble-gatt": { central: true, periferico: true },
		...overrides,
	});
}

function opcionesBase(neuronaA: NeuronaLanas, neuronaB: NeuronaLanas, enlaces: EnlaceDisponible[], funciones: FuncionSesion[] = ["ordenes", "entrada", "video", "telemetria"]): OpcionesEleccionSesion {
	return {
		neuronaA,
		neuronaB,
		enlaces,
		destino: { neuronDeviceId: neuronaB.id },
		funciones,
		mismaRed: true,
	};
}

describe("elector-caminos — elector único de caminos", () => {
	describe("elegirCaminosSesion", () => {
		it("Mac↔Mac con AWDL más rápido: órdenes/entrada por AWDL, vídeo por AWDL", () => {
			const a = neuronaMac("mac-a");
			const b = neuronaMac("mac-b");
const enlaces = [
			crearEnlace("nativo:awdl:mac-a-mac-b", "nativo", "AWDL Mac↔Mac", { rttMs: 12, capacidadKbps: 25000, neuronDeviceId: "mac-b" }),
			crearEnlace("cuenta:lan-tcp", "cuenta", "Red local (router)", { rttMs: 40, capacidadKbps: 20000, ruta: "misma-red-local", neuronDeviceId: "mac-b" }),
		];
			const r = elegirCaminosSesion(opcionesBase(a, b, enlaces));
			expect(r.asignaciones.find((x) => x.funcion === "ordenes")?.carril?.lana).toBe("awdl");
			expect(r.asignaciones.find((x) => x.funcion === "entrada")?.carril?.lana).toBe("awdl");
			expect(r.asignaciones.find((x) => x.funcion === "video")?.carril?.lana).toBe("awdl");
			expect(r.resumen).toContain("awdl");
		});

		it("Android↔Android con Wi‑Fi Aware más rápido: gana wifi-aware", () => {
			const a = neuronaAndroid("and-a");
			const b = neuronaAndroid("and-b");
			const enlaces = [
				crearEnlace("nativo:fe80:and-a-and-b", "nativo", "Wi‑Fi Aware", { rttMs: 8, capacidadKbps: 30000, neuronDeviceId: "and-b" }),
				crearEnlace("cuenta:lan-tcp", "cuenta", "Red local (router)", { rttMs: 35, capacidadKbps: 20000, ruta: "misma-red-local", neuronDeviceId: "and-b" }),
			];
			const r = elegirCaminosSesion(opcionesBase(a, b, enlaces));
			expect(r.asignaciones.find((x) => x.funcion === "ordenes")?.carril?.lana).toBe("wifi-aware");
			expect(r.asignaciones.find((x) => x.funcion === "video")?.carril?.lana).toBe("wifi-aware");
		});

		it("Router mucho mejor gana el router y lo dice en el motivo", () => {
			const a = neuronaLinux("linux-a");
			const b = neuronaLinux("linux-b");
			// Sin Wi‑Fi Direct funcional, solo LAN TCP (router) con buena latencia
			const enlaces = [
				crearEnlace("cuenta:lan-tcp", "cuenta", "Red local (router)", { rttMs: 8, capacidadKbps: 20000, ruta: "misma-red-local", neuronDeviceId: "linux-b" }),
				crearEnlace("par:p2p-internet", "par", "P2P Internet", { rttMs: 80, capacidadKbps: 4000, ruta: "internet-directo", neuronDeviceId: "linux-b" }),
			];
			const r = elegirCaminosSesion(opcionesBase(a, b, enlaces));
			const ordenes = r.asignaciones.find((x) => x.funcion === "ordenes");
			expect(ordenes?.carril?.lana).toBe("lan-tcp");
			expect(ordenes?.motivo).toContain("gana claramente");
		});

		it("Vídeo fragmentado por dos carriles cuando uno no basta", () => {
			const a = neuronaMac("mac-a");
			const b = neuronaMac("mac-b");
			const enlaces = [
				crearEnlace("nativo:awdl:mac-a-mac-b", "nativo", "AWDL", { rttMs: 12, capacidadKbps: 1500, neuronDeviceId: "mac-b" }), // bajo caudal
				crearEnlace("cuenta:lan-tcp", "cuenta", "Red local", { rttMs: 40, capacidadKbps: 20000, ruta: "misma-red-local", neuronDeviceId: "mac-b" }),
			];
			const r = elegirCaminosSesion(opcionesBase(a, b, enlaces, ["video"]));
			const video = r.asignaciones.find((x) => x.funcion === "video");
			expect(video?.fragmentada).toBe(true);
			expect(video?.carrilesFragmento.length).toBeGreaterThanOrEqual(2);
			const lanas = video?.carrilesFragmento.map((c) => c.lana).sort();
			expect(lanas).toContain("awdl");
			expect(lanas).toContain("lan-tcp");
		});

		it("Bluetooth solo para telemetría si no hay otro directo", () => {
			const a = neuronaMac("mac-a", { awdl: false });
			const b = neuronaMac("mac-b", { awdl: false });
			const enlaces = [
				crearEnlace("ble:mac-a-mac-b", "ble", "Bluetooth directo", { rttMs: 50, capacidadKbps: 120, neuronDeviceId: "mac-b" }),
				crearEnlace("cuenta:lan-tcp", "cuenta", "Red local", { rttMs: 40, capacidadKbps: 20000, ruta: "misma-red-local", neuronDeviceId: "mac-b" }),
			];
			const r = elegirCaminosSesion(opcionesBase(a, b, enlaces, ["telemetria"]));
			const tel = r.asignaciones.find((x) => x.funcion === "telemetria");
			// telemetria es flexible: prefiere directo (ble) sobre router
			expect(tel?.carril?.lana).toBe("ble-gatt");
		});

		it("Carril caído se descarta y pasa al siguiente", () => {
			const a = neuronaMac("mac-a");
			const b = neuronaMac("mac-b");
			const enlaces = [
				crearEnlace("nativo:awdl:mac-a-mac-b", "nativo", "AWDL", { rttMs: 12, capacidadKbps: 25000, neuronDeviceId: "mac-b" }),
				crearEnlace("cuenta:lan-tcp", "cuenta", "Red local", { rttMs: 40, capacidadKbps: 20000, ruta: "misma-red-local", neuronDeviceId: "mac-b" }),
			];
			const caidas = new Set<"awdl">();
			caidas.add("awdl");
			const r = elegirCaminosSesion({ ...opcionesBase(a, b, enlaces), caidas });
			expect(r.asignaciones.find((x) => x.funcion === "ordenes")?.carril?.lana).toBe("lan-tcp");
			expect(r.pareja.descartadas.some((d) => d.lana === "awdl" && d.caida)).toBe(true);
		});

		it("Sin carriles directos: órdenes=null, motivo honesto", () => {
			const a = neuronaMac("mac-a", { awdl: false, "ble-l2cap": false, "ble-gatt": { central: false, periferico: false } });
			const b = neuronaMac("mac-b", { awdl: false, "ble-l2cap": false, "ble-gatt": { central: false, periferico: false } });
			const enlaces = [
				crearEnlace("relevo:servidor", "rele", "Relé servidor", { rttMs: 100, capacidadKbps: 300, neuronDeviceId: "mac-b" }),
			];
			const r = elegirCaminosSesion(opcionesBase(a, b, enlaces));
			expect(r.asignaciones.find((x) => x.funcion === "ordenes")?.carril).toBeNull();
			expect(r.asignaciones.find((x) => x.funcion === "ordenes")?.motivo).toContain("Sin carriles");
		});
	});

	describe("reevaluarCaminos — histéresis", () => {
		it("No cambia antes de PERMANENCIA_MS salvo fallo", () => {
			const a = neuronaMac("mac-a");
			const b = neuronaMac("mac-b");
			const enlaces = [
				crearEnlace("nativo:awdl:mac-a-mac-b", "nativo", "AWDL", { rttMs: 12, capacidadKbps: 25000, neuronDeviceId: "mac-b" }),
				crearEnlace("cuenta:lan-tcp", "cuenta", "Red local", { rttMs: 40, capacidadKbps: 20000, ruta: "misma-red-local", neuronDeviceId: "mac-b" }),
			];
			const anterior = elegirCaminosSesion(opcionesBase(a, b, enlaces));
			// Simula que pasa poco tiempo y no hay fallo
			const opts = opcionesBase(a, b, enlaces);
			const reevaluada = reevaluarCaminos({ ...anterior, ts: Date.now() - 1000 }, opts);
			expect(reevaluada).toBeNull();
		});

		it("Cambia si el nuevo carril gana claramente en latencia", () => {
			const a = neuronaMac("mac-a");
			const b = neuronaMac("mac-b");
			const enlacesAntes = [
				crearEnlace("cuenta:lan-tcp", "cuenta", "Red local", { rttMs: 40, capacidadKbps: 20000, ruta: "misma-red-local", neuronDeviceId: "mac-b" }),
			];
			const anterior = elegirCaminosSesion(opcionesBase(a, b, enlacesAntes));
			// Ahora aparece AWDL mucho mejor
			const enlacesDespues = [
				crearEnlace("nativo:awdl:mac-a-mac-b", "nativo", "AWDL", { rttMs: 10, capacidadKbps: 25000, neuronDeviceId: "mac-b" }),
				crearEnlace("cuenta:lan-tcp", "cuenta", "Red local", { rttMs: 40, capacidadKbps: 20000, ruta: "misma-red-local", neuronDeviceId: "mac-b" }),
			];
			const opts = { ...opcionesBase(a, b, enlacesDespues), permanenciaMs: 0 };
			const reevaluada = reevaluarCaminos({ ...anterior, ts: Date.now() - 10000 }, opts);
			expect(reevaluada).not.toBeNull();
			expect(reevaluada?.asignaciones.find((x) => x.funcion === "ordenes")?.carril?.lana).toBe("awdl");
			expect(reevaluada?.asignaciones.find((x) => x.funcion === "ordenes")?.causa).toBe("mejor-latencia");
		});

		it("No cambia por mejora marginal (< 30% y < 15ms)", () => {
			const a = neuronaMac("mac-a");
			const b = neuronaMac("mac-b");
			const enlacesAntes = [
				crearEnlace("cuenta:lan-tcp", "cuenta", "Red local", { rttMs: 30, capacidadKbps: 20000, ruta: "misma-red-local", neuronDeviceId: "mac-b" }),
			];
			const anterior = elegirCaminosSesion(opcionesBase(a, b, enlacesAntes));
			// Mejora marginal: 30ms → 25ms (16% y 5ms)
			const enlacesDespues = [
				crearEnlace("nativo:awdl:mac-a-mac-b", "nativo", "AWDL", { rttMs: 25, capacidadKbps: 25000, neuronDeviceId: "mac-b" }),
				crearEnlace("cuenta:lan-tcp", "cuenta", "Red local", { rttMs: 30, capacidadKbps: 20000, ruta: "misma-red-local", neuronDeviceId: "mac-b" }),
			];
			const opts = { ...opcionesBase(a, b, enlacesDespues), permanenciaMs: 0 };
			const reevaluada = reevaluarCaminos({ ...anterior, ts: Date.now() - 10000 }, opts);
			expect(reevaluada).toBeNull();
		});
	});

	describe("lineaRegistroEleccion — log honesto", () => {
		it("Formato correcto con todas las funciones", () => {
			const a = neuronaMac("mac-a");
			const b = neuronaMac("mac-b");
			const enlaces = [
				crearEnlace("nativo:awdl:mac-a-mac-b", "nativo", "AWDL", { rttMs: 12, capacidadKbps: 25000, neuronDeviceId: "mac-b" }),
				crearEnlace("cuenta:lan-tcp", "cuenta", "Red local", { rttMs: 40, capacidadKbps: 20000, ruta: "misma-red-local", neuronDeviceId: "mac-b" }),
			];
			const r = elegirCaminosSesion(opcionesBase(a, b, enlaces));
			const linea = lineaRegistroEleccion(r, "mac-a", "mac-b");
			expect(linea).toMatch(/^control-caminos mac-a→mac-b /);
			expect(linea).toContain("ordenes=awdl:");
			expect(linea).toContain("entrada=awdl:");
			expect(linea).toContain("video=awdl:");
			expect(linea).toContain("carriles=awdl,lan-tcp");
		});

		it("Muestra fragmentación en el log", () => {
			const a = neuronaMac("mac-a");
			const b = neuronaMac("mac-b");
			const enlaces = [
				crearEnlace("nativo:awdl:mac-a-mac-b", "nativo", "AWDL", { rttMs: 12, capacidadKbps: 1500, neuronDeviceId: "mac-b" }),
				crearEnlace("cuenta:lan-tcp", "cuenta", "Red local", { rttMs: 40, capacidadKbps: 20000, ruta: "misma-red-local", neuronDeviceId: "mac-b" }),
			];
			const r = elegirCaminosSesion(opcionesBase(a, b, enlaces, ["video"]));
			const linea = lineaRegistroEleccion(r, "mac-a", "mac-b");
			expect(linea).toContain("video=fragmentado:");
		});
	});

	describe("aPlanMultitrayecto — para canal-multitrayecto", () => {
		it("Devuelve enlaces por función, fragmentados si procede", () => {
			const a = neuronaMac("mac-a");
			const b = neuronaMac("mac-b");
			const enlaces = [
				crearEnlace("nativo:awdl:mac-a-mac-b", "nativo", "AWDL", { rttMs: 12, capacidadKbps: 1500, neuronDeviceId: "mac-b" }),
				crearEnlace("cuenta:lan-tcp", "cuenta", "Red local", { rttMs: 40, capacidadKbps: 20000, ruta: "misma-red-local", neuronDeviceId: "mac-b" }),
			];
			const r = elegirCaminosSesion(opcionesBase(a, b, enlaces, ["video", "ordenes"]));
			const plan = aPlanMultitrayecto(r);
			const videoPlan = plan.find((p) => p.funcion === "video");
			const ordenesPlan = plan.find((p) => p.funcion === "ordenes");
			expect(videoPlan?.enlaces.length).toBeGreaterThanOrEqual(2);
			expect(ordenesPlan?.enlaces.length).toBe(1);
			expect(ordenesPlan?.enlaces[0]).toBe("nativo:awdl:mac-a-mac-b");
		});
	});

	describe("Integración con matriz-enlaces (parejas reales)", () => {
		it("Mac↔iOS: solo AWDL y Bluetooth (sin Wi‑Fi Direct)", () => {
			const a = neuronaMac("mac-a");
			const b = crearNeuronaTest("ios-b", "ios", { awdl: true, "ble-l2cap": true, "ble-gatt": { central: true, periferico: true } });
			const enlaces = [
				crearEnlace("nativo:awdl:mac-a-ios-b", "nativo", "AWDL", { rttMs: 15, capacidadKbps: 20000, neuronDeviceId: "ios-b" }),
				crearEnlace("ble:mac-a-ios-b", "ble", "Bluetooth", { rttMs: 60, capacidadKbps: 120, neuronDeviceId: "ios-b" }),
			];
			const r = elegirCaminosSesion(opcionesBase(a, b, enlaces));
			expect(r.pareja.lanas.map((d) => d.lana)).toEqual(["awdl", "ble-l2cap", "ble-gatt", "lan-tcp"]);
			expect(r.pareja.limite).toContain("AWDL y Bluetooth");
		});

		it("Android↔Windows: Wi‑Fi Direct + Bluetooth + LAN", () => {
			const a = neuronaAndroid("and-a");
			const b = neuronaLinux("win-b");
			const enlaces = [
				crearEnlace("nativo:wifi-direct:and-a-win-b", "nativo", "Wi‑Fi Direct", { rttMs: 20, capacidadKbps: 25000, ruta: "wifi-directo", neuronDeviceId: "win-b" }),
				crearEnlace("ble:and-a-win-b", "ble", "Bluetooth L2CAP", { rttMs: 40, capacidadKbps: 2000, neuronDeviceId: "win-b" }),
				crearEnlace("cuenta:lan-tcp", "cuenta", "Red local", { rttMs: 10, capacidadKbps: 20000, ruta: "misma-red-local", neuronDeviceId: "win-b" }),
			];
			const r = elegirCaminosSesion(opcionesBase(a, b, enlaces));
			expect(r.pareja.lanas.map((d) => d.lana)).toContain("wifi-direct");
			expect(r.pareja.lanas.map((d) => d.lana)).toContain("ble-l2cap");
			expect(r.pareja.limite).toContain("Wi‑Fi Direct");
		});

		it("Web/PWA: sin antenas directas, usa malla/servidor", () => {
			const a = neuronaMac("mac-a");
			const b = crearNeuronaTest("web-b", "web", {
				"lan-tcp": false,
				"ble-gatt": { central: false, periferico: false },
				"ble-l2cap": false,
				"wifi-direct": { go: false, cliente: false, concurrente: false },
				"wifi-aware": false,
				awdl: false,
				"punto-acceso-optin": false,
			});
			const enlaces = [
				crearEnlace("cuenta:p2p-internet", "cuenta", "P2P Internet", { rttMs: 80, capacidadKbps: 4000, ruta: "internet-directo", neuronDeviceId: "web-b" }),
				crearEnlace("relevo:servidor", "rele", "Relé servidor", { rttMs: 100, capacidadKbps: 300, neuronDeviceId: "web-b" }),
			];
			const r = elegirCaminosSesion(opcionesBase(a, b, enlaces));
			expect(r.pareja.limite).toContain("Web/PWA");
			expect(r.pareja.lanas.length).toBe(0); // sin lanas directas
		});
	});
});