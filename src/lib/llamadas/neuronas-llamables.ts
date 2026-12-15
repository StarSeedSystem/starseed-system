export interface NeuronaLlamable {
	id: string;
	nombre: string;
	enLinea: boolean;
	esEsteAparato: boolean;
	ultimaVez?: string;
	medios: {
		enlaceLocal: boolean;
		bluetooth: boolean;
		internet: boolean;
	};
}

export interface FilaLlamable {
	id: string;
	nombre: string;
	puedeLlamar: boolean;
	motivo: string;
	mejorMedio: "enlace-local" | "bluetooth" | "internet" | null;
	tipos: ("audio" | "video" | "pantalla")[];
}

export function filasLlamables(neuronas: readonly NeuronaLlamable[]): FilaLlamable[] {
	const sinAparato = neuronas.filter((n) => !n.esEsteAparato);

	return sinAparato.map((n) => {
		const tieneMedio =
			n.medios.enlaceLocal || n.medios.bluetooth || n.medios.internet;

		if (!n.enLinea) {
			const ultimaVez = n.ultimaVez
				? `Desconectada· visto ${n.ultimaVez}`
				: "Desconectada";
			return {
				id: n.id,
				nombre: n.nombre,
				puedeLlamar: false,
				motivo: ultimaVez,
				mejorMedio: null,
				tipos: [],
			};
		}

		if (!tieneMedio) {
			return {
				id: n.id,
				nombre: n.nombre,
				puedeLlamar: false,
				motivo: "Sin enlace con esa neurona",
				mejorMedio: null,
				tipos: [],
			};
		}

		let mejorMedio: "enlace-local" | "bluetooth" | "internet" | null = null;
		if (n.medios.enlaceLocal) {
			mejorMedio = "enlace-local";
		} else if (n.medios.bluetooth) {
			mejorMedio = "bluetooth";
		} else if (n.medios.internet) {
			mejorMedio = "internet";
		}

		let tipos: ("audio" | "video" | "pantalla")[] = [];

		if (mejorMedio === "bluetooth") {
			tipos = ["audio", "video"];
		} else {
			tipos = ["audio", "video", "pantalla"];
		}

		return {
			id: n.id,
			nombre: n.nombre,
			puedeLlamar: true,
			motivo: "",
			mejorMedio,
			tipos,
		};
	}).sort((a, b) => {
		if (a.puedeLlamar !== b.puedeLlamar) {
			return a.puedeLlamar ? -1 : 1;
		}
		return a.nombre.localeCompare(b.nombre, "es");
	});
}