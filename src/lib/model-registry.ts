export interface ModeloInfo {
	id: string;
	version: string;
	ramRequiredGB: number;
	filePath: string;
	tamanoGB: number;
	hash: string;
	compatibleCon: string[];
}

export interface CatalogoModelos {
	readonly [id: string]: ModeloInfo;
}

export function registrarModelo(catalogo: CatalogoModelos, modelo: ModeloInfo): CatalogoModelos {
	if (!modelo.id) {
		return catalogo;
	}
	if (!modelo.version) {
		return catalogo;
	}
	if (!modelo.ramRequiredGB || modelo.ramRequiredGB < 0) {
		return catalogo;
	}
	if (!modelo.filePath) {
		return catalogo;
	}
	if (!modelo.tamanoGB || modelo.tamanoGB < 0) {
		return catalogo;
	}
	if (!modelo.hash) {
		return catalogo;
	}
	if (modelo.compatibleCon === undefined) {
		return catalogo;
	}

	const id = modelo.id;
	if (catalogo[id]) {
		return catalogo;
	}

	return {
		...catalogo,
		[id]: modelo,
	};
}

export function obtenerCompatibles(catalogo: CatalogoModelos, ramDisponibleGB: number): ModeloInfo[] {
	if (ramDisponibleGB <= 0 || !catalogo) {
		return [];
	}

	const resultado: ModeloInfo[] = [];

	for (const modelo of Object.values(catalogo)) {
		if (modelo.ramRequiredGB <= ramDisponibleGB) {
			resultado.push(modelo);
		}
	}

	return resultado;
}

export function validarHash(modelo: ModeloInfo | undefined, hashCalculado: string | undefined): boolean {
    if (!modelo || !hashCalculado) {
        return false;
    }
    if (modelo.hash === hashCalculado) {
        return true;
    }
    return false;
}

export function catalogoVacio(catalogo: CatalogoModelos): boolean {
	if (!catalogo) {
		return true;
	}
	return Object.keys(catalogo).length === 0;
}
