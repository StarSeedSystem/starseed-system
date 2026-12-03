export type ClaseAparato = "servidor" | "computadora" | "telefono" | "web";

export interface ModeloLocal {
  id: string;
  nombre: string;
  tamanoGb: number;
}

export interface Aparato {
  clase: ClaseAparato;
  ramLibreGb: number;
}

export type Reparto = {
  clase: ClaseAparato;
  ejecucion: "local" | "remoto";
  modeloId: string | null;
};

function redondearDosDecimales(valor: number): number {
  return Math.round(valor * 100) / 100;
}

export function margenSeguridadGb(clase: ClaseAparato): number {
  switch (clase) {
    case "servidor":
      return 2;
    case "computadora":
      return 1;
    case "telefono":
      return 0.5;
    case "web":
      return 0.25;
  }
}

export function cabeEnAparato(aparato: Aparato, modelo: ModeloLocal): boolean {
  const margen = margenSeguridadGb(aparato.clase);
  const requerido = redondearDosDecimales(modelo.tamanoGb + margen);
  const disponible = redondearDosDecimales(aparato.ramLibreGb);
  return requerido <= disponible;
}

export function elegirModelo(
  aparato: Aparato,
  catalogo: readonly ModeloLocal[]
): ModeloLocal | null {
  let mejor: ModeloLocal | null = null;
  for (const modelo of catalogo) {
    if (cabeEnAparato(aparato, modelo)) {
      if (!mejor || modelo.tamanoGb > mejor.tamanoGb) {
        mejor = modelo;
      }
    }
  }
  return mejor;
}

export function repartirPorAparato(
  aparatos: readonly Aparato[],
  catalogo: readonly ModeloLocal[]
): Reparto[] {
  return aparatos.map((aparato) => {
    const modelo = elegirModelo(aparato, catalogo);
    return {
      clase: aparato.clase,
      ejecucion: modelo ? "local" : "remoto",
      modeloId: modelo?.id ?? null,
    };
  });
}