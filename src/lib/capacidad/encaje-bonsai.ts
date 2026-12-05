/**
 * Encaje de modelo Bonsai por memoria libre en cada neurona.
 * Módulo puro sin dependencias externas.
 */

export type Neurona = "servidor" | "computadora" | "movil" | "web";

export const ETIQUETA_NEURONA: Record<Neurona, string> = {
  servidor: "Servidor",
  computadora: "Computadora",
  movil: "Móvil",
  web: "Web",
};

export interface CandidatoBonsai {
  id: string;
  nombre: string;
  tamanoMb: number;
  neuronaMinima: Neurona;
  soloWeb?: boolean;
}

export const CANDIDATOS_BONSAI: readonly CandidatoBonsai[] = [
  {
    id: "bonsai-2.5-27b",
    nombre: "Bonsai 2.5 27B",
    tamanoMb: 7670,
    neuronaMinima: "servidor",
  },
  {
    id: "bonsai-2-9b",
    nombre: "Bonsai 2 9B",
    tamanoMb: 2560,
    neuronaMinima: "servidor",
  },
{
    id: "bonsai-2-4b",
    nombre: "Bonsai 2 4B",
    tamanoMb: 1200,
    neuronaMinima: "computadora",
},
  {
    id: "bonsai-2-2b",
    nombre: "Bonsai 2 2B",
    tamanoMb: 550,
    neuronaMinima: "movil",
  },
  {
    id: "bonsai-1.7b-onnx",
    nombre: "Bonsai 1.7B ONNX",
    tamanoMb: 500,
    neuronaMinima: "web",
    soloWeb: true,
  },
] as const;

export interface ResultadoEncaje {
  modelo: CandidatoBonsai["id"] | null;
  cabe: boolean;
  sugerenciaRemota?: boolean;
  motivo?: string;
}

export function encajeBonsai(params: { neurona: Neurona; memoriaLibreMb: number }): ResultadoEncaje {
  const { neurona, memoriaLibreMb } = params;

  const ordenNeurona: Record<Neurona, number> = {
    servidor: 4,
    computadora: 3,
    movil: 2,
    web: 1,
  };

  const nivelNeurona = ordenNeurona[neurona];

  const candidatosPermitidos = CANDIDATOS_BONSAI.filter((c) => {
    if (c.soloWeb && neurona !== "web") return false;
    if (neurona === "web" && !c.soloWeb) return false;
    return ordenNeurona[c.neuronaMinima] <= nivelNeurona;
  });

  const candidatosQueCaben = candidatosPermitidos
    .filter((c) => c.tamanoMb <= memoriaLibreMb)
    .sort((a, b) => b.tamanoMb - a.tamanoMb);

  if (candidatosQueCaben.length > 0) {
    return { modelo: candidatosQueCaben[0].id, cabe: true };
  }

  const menorPermitido = candidatosPermitidos.sort((a, b) => a.tamanoMb - b.tamanoMb)[0];
  const motivo = menorPermitido
    ? `Memoria insuficiente: se necesitan al menos ${menorPermitido.tamanoMb} MB para ${menorPermitido.nombre} (${menorPermitido.id}) y hay ${memoriaLibreMb} MB libres`
    : `No hay modelos permitidos para neurona ${ETIQUETA_NEURONA[neurona]}`;

  return {
    modelo: null,
    cabe: false,
    sugerenciaRemota: true,
    motivo,
  };
}

export interface ResumenEncajeItem {
  modelo: CandidatoBonsai["id"];
  nombre: string;
  tamanoMb: number;
  count: number;
}

export function resumenEncaje(lista: Array<{ modelo: CandidatoBonsai["id"] | null; cabe: boolean }>): ResumenEncajeItem[] {
  const conteo = new Map<string, number>();

  for (const item of lista) {
    if (item.cabe && item.modelo) {
      conteo.set(item.modelo, (conteo.get(item.modelo) ?? 0) + 1);
    }
  }

  return Array.from(conteo.entries())
    .map(([modelo, count]) => {
      const candidato = CANDIDATOS_BONSAI.find((c) => c.id === modelo);
      return {
        modelo,
        nombre: candidato?.nombre ?? modelo,
        tamanoMb: candidato?.tamanoMb ?? 0,
        count,
      };
    })
    .sort((a, b) => b.tamanoMb - a.tamanoMb);
}
