/**
 * elector-caminos — elector único de caminos para control remoto (y reutilizable por archivos, llamadas, internet compartido, apps en nodos).
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Mide a la vez todos los carriles disponibles de la pareja (latencia, caudal, pérdidas) y asigna
 * cada función a su mejor carril — entrada y órdenes al de menor latencia, vídeo al de más caudal,
 * fragmentado por varios carriles a la vez cuando uno no basta —, con preferencia por lo directo
 * cuando los aparatos están cerca y el router solo cuando gana claramente o no hay otro.
 * Reevalúa en marcha y cambia sin cortar la sesión. Cada fragmento va cifrado de extremo a extremo.
 *
 * Contrato: architecture/autoenrutamiento-directo-primero.md
 * Principio de Maggasukha: «la función principal de las capas de conciencia y señales de la malla es
 * el vínculo directo entre los aparatos sin necesidad del router; el router es un nodo más».
 */

import { ORDEN_LANAS, type Lana, type DecisionPareja, type NeuronaLanas, decidirPareja, lanasDeSaludo, type LanasAnunciadas } from "./matriz-enlaces";
import { type EnlaceDisponible, type AlcanceEnlace, type DestinoTransporte, alcanzaDestino } from "./eleccion-enlace";
import { type CandidatoMedio } from "@/lib/mensajeria/medios/tipos";

/** Funciones de una sesión de control (y extensible a archivos, llamadas, etc.). */
export type FuncionSesion = "ordenes" | "entrada" | "video" | "telemetria" | "archivo" | "llamada";

/** Qué necesita cada función. */
export interface RequisitosFuncion {
	ordenes: { prioridad: "latencia"; umbralMs: number };
	entrada: { prioridad: "latencia"; umbralMs: number };
	video: { prioridad: "caudal"; umbralKbps: number };
	telemetria: { prioridad: "flexible" };
	archivo: { prioridad: "caudal"; umbralKbps: number };
	llamada: { prioridad: "latencia"; umbralMs: number };
}

export const REQUISITOS_POR_DEFECTO: RequisitosFuncion = {
	ordenes: { prioridad: "latencia", umbralMs: 50 },
	entrada: { prioridad: "latencia", umbralMs: 30 },
	video: { prioridad: "caudal", umbralKbps: 2000 },
	telemetria: { prioridad: "flexible" },
	archivo: { prioridad: "caudal", umbralKbps: 1000 },
	llamada: { prioridad: "latencia", umbralMs: 40 },
};

/** Un carril medido con sus métricas reales. */
export interface CarrilMedido {
	lana: Lana;
	enlaceId: string;
	etiqueta: string;
	latenciaMs: number | null;
	caudalKbps: number | null;
	perdidasPct: number | null;
	directo: boolean;
	/** De dónde viene la medida: "sonda" | "envio" | "estimado" | "sin-medir". */
	fuente: "sonda" | "envio" | "estimado" | "sin-medir";
}

/** Qué carril ganó para cada función y por qué. */
export interface AsignacionFuncion {
	funcion: FuncionSesion;
	carril: CarrilMedido | null;
	motivo: string;
	/** Si la función se fragmenta por varios carriles. */
	fragmentada: boolean;
	carrilesFragmento: CarrilMedido[];
}

/** Resultado completo de la elección para una sesión. */
export interface EleccionSesion {
	/** Decisión de la pareja (carriles disponibles en orden). */
	pareja: DecisionPareja;
	/** Carriles que se midieron realmente. */
	carrilesMedidos: CarrilMedido[];
	/** Asignación por función. */
	asignaciones: AsignacionFuncion[];
	/** Qué carriles había en el saludo de cada neurona. */
	saludos: { a: LanasAnunciadas; b: LanasAnunciadas };
	/** Timestamp de la decisión. */
	ts: number;
	/** Frase resumida para el registro. */
	resumen: string;
}

/** Opciones para la elección. */
export interface OpcionesEleccionSesion {
	/** Neurona A (controlador). */
	neuronaA: NeuronaLanas;
	/** Neurona B (controlada). */
	neuronaB: NeuronaLanas;
	/** Enlaces reales disponibles del transporte universal hacia B. */
	enlaces: EnlaceDisponible[];
	/** Destino del envío. */
	destino: DestinoTransporte;
	/** Funciones que participan en esta sesión. */
	funciones: FuncionSesion[];
	/** Requisitos por función (opcional, usa defectos). */
	requisitos?: Partial<RequisitosFuncion>;
	/** Carriles que fallaron recientemente (en espera). */
	caidas?: ReadonlySet<Lana>;
	/** ¿Están en la misma red local? (para lan-tcp condicional). */
	mismaRed?: boolean;
	/** Medidas previas de caudal por enlaceId (de envíos de archivos/cuadros). */
	caudalPrevisto?: Map<string, number>;
	/** Medidas previas de latencia por enlaceId. */
	latenciaPrevia?: Map<string, number>;
	/** Medidas previas de pérdidas por enlaceId. */
	perdidasPrevia?: Map<string, number>;
	/** Umbral para considerar que un carril "gana claramente" (fracción). */
	umbralClaro?: number;
	/** Tiempo mínimo de permanencia en un carril antes de cambiar (ms). */
	permanenciaMs?: number;
}

/** Mapea un enlace del transporte a su carril (lana) si es directo. */
function lanaDeEnlaceTransporte(e: EnlaceDisponible): Lana | null {
	if (e.tipo === "ble") return "ble-gatt";
	if (e.tipo === "nativo" || e.tipo === "local") {
		if (/^nativo:awdl:/i.test(e.id)) return "awdl";
		if (/^nativo:fe[89ab][0-9a-f]:/i.test(e.id) || /^nativo:fe80:/i.test(e.id)) return "wifi-aware";
		if (e.ruta === "wifi-directo") return "wifi-direct";
		return "lan-tcp";
	}
	if (e.tipo === "cuenta" || e.tipo === "par") {
		if (e.ruta === "misma-red-local") return "lan-tcp";
		if (e.ruta === "internet-directo") return "wifi-direct"; // P2P internet directo usa wifi-direct como carril
	}
	return null;
}

/** Construye los carriles medidos a partir de los enlaces reales y la decisión de la pareja. */
function construirCarrilesMedidos(
	pareja: DecisionPareja,
	enlaces: EnlaceDisponible[],
	opciones: OpcionesEleccionSesion,
): CarrilMedido[] {
	const carriles: CarrilMedido[] = [];

	for (const decisionLana of pareja.lanas) {
		const lana = decisionLana.lana;
		// Busca el enlace que corresponde a esta lana
		const enlace = enlaces.find((e) => lanaDeEnlaceTransporte(e) === lana && alcanzaDestino(e, opciones.destino));
		if (!enlace) continue;

		const latenciaPrevia = opciones.latenciaPrevia?.get(enlace.id) ?? null;
		const caudalPrevio = opciones.caudalPrevisto?.get(enlace.id) ?? null;
		const perdidasPrevia = opciones.perdidasPrevia?.get(enlace.id) ?? null;

		const latenciaMs = typeof enlace.rttMs === "number" && Number.isFinite(enlace.rttMs) ? enlace.rttMs : latenciaPrevia;
		const caudalKbps = typeof enlace.capacidadKbps === "number" && enlace.capacidadKbps > 0 ? enlace.capacidadKbps : caudalPrevio;
		const perdidasPct = perdidasPrevia;

		let fuente: CarrilMedido["fuente"] = "sin-medir";
		if (typeof enlace.rttMs === "number" && Number.isFinite(enlace.rttMs)) fuente = "sonda";
		else if (latenciaPrevia !== null) fuente = "envio";

		carriles.push({
			lana,
			enlaceId: enlace.id,
			etiqueta: enlace.etiqueta,
			latenciaMs,
			caudalKbps,
			perdidasPct,
			directo: true,
			fuente,
		});
	}

	// Añade el router (lan-tcp) si está en la decisión pero no se mapeó (fallback)
	const lanTcpDecision = pareja.lanas.find((d) => d.lana === "lan-tcp");
	if (lanTcpDecision && !carriles.some((c) => c.lana === "lan-tcp")) {
		const enlaceRouter = enlaces.find((e) => e.tipo === "cuenta" && e.ruta === "misma-red-local" && alcanzaDestino(e, opciones.destino));
		if (enlaceRouter) {
			carriles.push({
				lana: "lan-tcp",
				enlaceId: enlaceRouter.id,
				etiqueta: enlaceRouter.etiqueta,
				latenciaMs: typeof enlaceRouter.rttMs === "number" ? enlaceRouter.rttMs : opciones.latenciaPrevia?.get(enlaceRouter.id) ?? null,
				caudalKbps: typeof enlaceRouter.capacidadKbps === "number" ? enlaceRouter.capacidadKbps : opciones.caudalPrevisto?.get(enlaceRouter.id) ?? null,
				perdidasPct: opciones.perdidasPrevia?.get(enlaceRouter.id) ?? null,
				directo: true,
				fuente: typeof enlaceRouter.rttMs === "number" ? "sonda" : "estimado",
			});
		}
	}

	return carriles;
}

/** Puntúa un carril para una función (menor = mejor). */
function puntuarCarril(carril: CarrilMedido, funcion: FuncionSesion, req: RequisitosFuncion[FuncionSesion]): number {
	const r = req;

	if (r.prioridad === "latencia") {
		const lat = carril.latenciaMs ?? 9999;
		if (lat > r.umbralMs) return lat + 10000; // Penaliza si supera el umbral
		return lat;
	}

	if (r.prioridad === "caudal") {
		const cap = carril.caudalKbps ?? 0;
		const esRouter = carril.lana === "lan-tcp";
		// Para video/archivo: prefiere carriles directos; solo usa router si directos no cubren el umbral ni combinados
		if (cap < r.umbralKbps) {
			// No cumple umbral: directos penalizados menos que router
			return 10000 - cap + (esRouter ? 5000 : 0);
		}
		// Cumple umbral: directos ganan a router
		if (esRouter) return -cap + 5000; // Router penalizado fuertemente
		return -cap; // Directo que cumple: mejor
	}

	// Flexible: prefiere por "directidad" (ble > wifi-direct > wifi-aware > awdl > lan-tcp), luego latencia, luego caudal
	const directidad = (lana: Lana): number => {
		switch (lana) {
			case "ble-l2cap": return 0;
			case "ble-gatt": return 10;
			case "wifi-direct": return 20;
			case "wifi-aware": return 30;
			case "awdl": return 40;
			case "lan-tcp": return 10000; // router = mucho menos directo
		}
	};
	let score = directidad(carril.lana);
	score += carril.latenciaMs ?? 500;
	score -= (carril.caudalKbps ?? 100) / 100; // Caudal pesa menos
	return score;
}

/** Decide si un carril gana "claramente" sobre otro. */
function ganaClaramente(mejor: CarrilMedido, actual: CarrilMedido, funcion: FuncionSesion, req: RequisitosFuncion[FuncionSesion], umbralClaro: number): boolean {
	const scoreMejor = puntuarCarril(mejor, funcion, req);
	const scoreActual = puntuarCarril(actual, funcion, req);
	if (scoreActual === scoreMejor) return false;

	if (req.prioridad === "latencia") {
		const latMejor = mejor.latenciaMs ?? 9999;
		const latActual = actual.latenciaMs ?? 9999;
		const diff = latActual - latMejor;
		return diff >= Math.max(req.umbralMs * umbralClaro, 10);
	}

	if (req.prioridad === "caudal") {
		const capMejor = mejor.caudalKbps ?? 0;
		const capActual = actual.caudalKbps ?? 0;
		if (capActual === 0) return capMejor > 0;
		return (capMejor - capActual) / capActual >= umbralClaro;
	}

	return scoreMejor < scoreActual * (1 - umbralClaro);
}

/** Asigna carriles a funciones, permitiendo fragmentación para video/archivo. */
function asignarCarriles(
	carriles: CarrilMedido[],
	funciones: FuncionSesion[],
	reqs: RequisitosFuncion,
	opciones: OpcionesEleccionSesion,
): AsignacionFuncion[] {
	const umbralClaro = opciones.umbralClaro ?? 0.3;
	const asignaciones: AsignacionFuncion[] = [];
	const carrilesUsados = new Map<string, FuncionSesion[]>();

	// Ordena funciones por prioridad: latencia primero, luego caudal, luego flexible
	const ordenFunciones = [...funciones].sort((a, b) => {
		const ra = reqs[a].prioridad;
		const rb = reqs[b].prioridad;
		if (ra === "latencia" && rb !== "latencia") return -1;
		if (rb === "latencia" && ra !== "latencia") return 1;
		if (ra === "caudal" && rb !== "caudal") return -1;
		if (rb === "caudal" && ra !== "caudal") return 1;
		return 0;
	});

	for (const funcion of ordenFunciones) {
		const req = reqs[funcion];
		const candidatos = carriles.filter((c) => {
			const yaUsado = carrilesUsados.get(c.enlaceId) ?? [];
			if (yaUsado.length === 0) return true;
			if (req.prioridad === "caudal") {
				return true;
			}
			return yaUsado.every((f) => reqs[f].prioridad === req.prioridad);
		});

		if (candidatos.length === 0) {
			asignaciones.push({
				funcion,
				carril: null,
				motivo: "Sin carriles disponibles para esta función",
				fragmentada: false,
				carrilesFragmento: [],
			});
			continue;
		}

		// Para caudal (video/archivo): ordena por directidad primero, luego caudal
		// Así se prefieren carriles directos; router solo si directos no cubren umbral ni combinados
		let mejor: CarrilMedido;
		let fragmentada = false;
		let carrilesFragmento: CarrilMedido[] = [];

		if (req.prioridad === "caudal") {
			// Separa directos y router
			const directos = candidatos.filter((c) => c.lana !== "lan-tcp");
			const routers = candidatos.filter((c) => c.lana === "lan-tcp");

			// Ordena directos por caudal descendente
			directos.sort((a, b) => (b.caudalKbps ?? 0) - (a.caudalKbps ?? 0));
			routers.sort((a, b) => (b.caudalKbps ?? 0) - (a.caudalKbps ?? 0));

			const umbralCaudal = req.umbralKbps;
			let caudalTotal = 0;

			// Primero intenta con directos
			for (const c of directos) {
				const cap = c.caudalKbps ?? 0;
				if (cap > 0) {
					carrilesFragmento.push(c);
					caudalTotal += cap;
					if (caudalTotal >= umbralCaudal) {
						fragmentada = carrilesFragmento.length > 1;
						break;
					}
				}
			}

			// Si directos no cubren, añade routers
			if (caudalTotal < umbralCaudal) {
				for (const c of routers) {
					const cap = c.caudalKbps ?? 0;
					if (cap > 0) {
						carrilesFragmento.push(c);
						caudalTotal += cap;
						fragmentada = true;
						if (caudalTotal >= umbralCaudal) break;
					}
				}
			}

			// Si aun no hay nada (no debería pasar), usa el mejor candidato por puntuación
			if (carrilesFragmento.length === 0) {
				candidatos.sort((a, b) => puntuarCarril(a, funcion, req) - puntuarCarril(b, funcion, req));
				carrilesFragmento = [candidatos[0]];
			}

			mejor = carrilesFragmento[0];
		} else {
			// Latencia y flexible: ordena por puntuación normal
			candidatos.sort((a, b) => puntuarCarril(a, funcion, req) - puntuarCarril(b, funcion, req));
			mejor = candidatos[0];
			carrilesFragmento = [mejor];
		}

		// Marca carriles como usados
		for (const c of carrilesFragmento) {
			const arr = carrilesUsados.get(c.enlaceId) ?? [];
			arr.push(funcion);
			carrilesUsados.set(c.enlaceId, arr);
		}

		const motivo = fragmentada
			? `Fragmentado por ${carrilesFragmento.length} carriles (caudal combinado ${carrilesFragmento.reduce((s, c) => s + (c.caudalKbps ?? 0), 0)} kbps)`
			: `Mejor ${req.prioridad === "latencia" ? "latencia" : req.prioridad === "caudal" ? "caudal" : "directidad"}: ${mejor.latenciaMs !== null ? `${mejor.latenciaMs} ms` : `${mejor.caudalKbps ?? 0} kbps`} (${mejor.lana})`;

		asignaciones.push({
			funcion,
			carril: mejor,
			motivo,
			fragmentada,
			carrilesFragmento,
		});
	}

	return asignaciones;
}

/** Genera el resumen textual para el registro. */
function generarResumen(asignaciones: AsignacionFuncion[], pareja: DecisionPareja): string {
	const partes = asignaciones.map((a) => {
		if (!a.carril) return `${a.funcion}: sin carril`;
		if (a.fragmentada) {
			const lanes = a.carrilesFragmento.map((c) => c.lana).join("+");
			return `${a.funcion}: fragmentado por ${lanes}`;
		}
		return `${a.funcion}: ${a.carril.lana} (${a.carril.latenciaMs !== null ? `${a.carril.latenciaMs}ms` : `${a.carril.caudalKbps ?? 0}kbps`})`;
	});
	const lanasDisponibles = pareja.lanas.map((d) => d.lana).join(", ");
	return `Carriles: ${lanasDisponibles} | ${partes.join("; ")}`;
}

/**
 * elegirCaminosSesion — el elector único: mide todos los carriles a la vez y asigna cada
 * función a su mejor carril, con fragmentación y re-evaluación honesta.
 */
export function elegirCaminosSesion(opciones: OpcionesEleccionSesion): EleccionSesion {
	const { neuronaA, neuronaB, funciones, caidas, mismaRed } = opciones;

	// 1. Decisión de la pareja (carriles disponibles en orden de preferencia)
	const pareja = decidirPareja(neuronaA, neuronaB, { caidas, mismaRed });

	// 2. Construye carriles medidos desde enlaces reales
	const carrilesMedidos = construirCarrilesMedidos(pareja, opciones.enlaces, opciones);

	// 3. Requisitos combinados
	const reqs: RequisitosFuncion = { ...REQUISITOS_POR_DEFECTO, ...opciones.requisitos };

	// 4. Asigna carriles a funciones
	const asignaciones = asignarCarriles(carrilesMedidos, funciones, reqs, opciones);

	// 5. Saludos de las neuronas (para el registro honesto)
	const saludoA = neuronaA.lanas;
	const saludoB = neuronaB.lanas;

	// 6. Resumen
	const resumen = generarResumen(asignaciones, pareja);

	return {
		pareja,
		carrilesMedidos,
		asignaciones,
		saludos: { a: saludoA, b: saludoB },
		ts: Date.now(),
		resumen,
	};
}

/**
 * reevaluarCaminos — vuelve a evaluar si hay que cambiar de carril (histéresis).
 * Devuelve null si no hay cambio, o la nueva EleccionSesion si cambió.
 */
export function reevaluarCaminos(
	anterior: EleccionSesion,
	opciones: OpcionesEleccionSesion,
): EleccionSesion | null {
	const permanenciaMs = opciones.permanenciaMs ?? 6000;
	const ahora = Date.now();

	// Si no pasó el tiempo de permanencia, no reevaluar (salvo fallo explícito)
	if (ahora - anterior.ts < permanenciaMs && !opciones.caudalPrevisto?.size) return null;

	const nueva = elegirCaminosSesion(opciones);

	// Comprueba si alguna asignación de latencia/caudal cambió significativamente
	const umbralClaro = opciones.umbralClaro ?? 0.3;
	const reqs: RequisitosFuncion = { ...REQUISITOS_POR_DEFECTO, ...opciones.requisitos };

	let cambioSignificativo = false;
	for (const nuevaAsig of nueva.asignaciones) {
		const viejaAsig = anterior.asignaciones.find((a) => a.funcion === nuevaAsig.funcion);
		if (!viejaAsig || !viejaAsig.carril || !nuevaAsig.carril) {
			if (viejaAsig?.carril !== nuevaAsig.carril) cambioSignificativo = true;
			continue;
		}
		if (viejaAsig.carril.enlaceId !== nuevaAsig.carril.enlaceId) {
			const req = reqs[nuevaAsig.funcion];
			if (ganaClaramente(nuevaAsig.carril, viejaAsig.carril, nuevaAsig.funcion, req, umbralClaro)) {
				cambioSignificativo = true;
				break;
			}
		}
	}

	if (!cambioSignificativo) return null;
	return nueva;
}

/** Registra la elección en el formato de log honesto. */
export function lineaRegistroEleccion(e: EleccionSesion, neuronaAId: string, neuronaBId: string): string {
	const partes = e.asignaciones.map((a) => {
		if (!a.carril) return `${a.funcion}=ninguno`;
		if (a.fragmentada) {
			const lanes = a.carrilesFragmento.map((c) => c.lana).join("+");
			return `${a.funcion}=fragmentado:${lanes}`;
		}
		const metrica = a.carril.latenciaMs !== null ? `${a.carril.latenciaMs}ms` : `${a.carril.caudalKbps ?? 0}kbps`;
		return `${a.funcion}=${a.carril.lana}:${metrica}`;
	});
	return `control-caminos ${neuronaAId}→${neuronaBId} ${partes.join(" ")} carriles=${e.pareja.lanas.map((d) => d.lana).join(",")}`;
}

/** Convierte una EleccionSesion a un plan para canal-multitrayecto (fragmentación). */
export function aPlanMultitrayecto(e: EleccionSesion): Array<{ funcion: FuncionSesion; enlaces: string[] }> {
	return e.asignaciones.map((a) => ({
		funcion: a.funcion,
		enlaces: a.fragmentada ? a.carrilesFragmento.map((c) => c.enlaceId) : a.carril ? [a.carril.enlaceId] : [],
	}));
}

/** Crea neuronas de prueba para tests. */
export function crearNeuronaTest(id: string, plataforma: "macos" | "android" | "linux" | "windows", lanas: Partial<LanasAnunciadas> = {}): NeuronaLanas {
	const base = {
		"lan-tcp": true,
		"ble-gatt": { central: true, periferico: true },
		"ble-l2cap": true,
		"wifi-direct": { go: true, cliente: true, concurrente: false },
		"wifi-aware": false,
		awdl: false,
		"punto-acceso-optin": false,
	};
	return { id, plataforma, lanas: { ...base, ...lanas } };
}