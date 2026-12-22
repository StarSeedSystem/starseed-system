/**
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar)
 */

export interface ResultadoDiagnostico {
  responde: boolean;
  latenciaMs: number;
  objetivoMs: number;
  pasa: boolean;
  motivo?: string;
}

export interface CapaDiagnostico {
  nombre: string;
  url: string;
  objetivoMs: number;
}

export async function revisarCapas(
  capas: CapaDiagnostico[],
  { transporte, reloj }: { transporte: any; reloj: () => number }
): Promise<Record<string, ResultadoDiagnostico>> {
  const resultados: Record<string, ResultadoDiagnostico> = {};

  await Promise.all(
    capas.map(async (capa) => {
      const inicio = reloj();
      try {
        const responde = await transporte.ping(capa.url, { timeout: 500 });
        const fin = reloj();
        const latenciaMs = fin - inicio;
        const pasa = responde && latenciaMs <= capa.objetivoMs;
        resultados[capa.nombre] = {
          responde,
          latenciaMs,
          objetivoMs: capa.objetivoMs,
          pasa,
          motivo: !responde ? "No responde" : !pasa ? "Latencia excedida" : undefined,
        };
      } catch (error) {
        resultados[capa.nombre] = {
          responde: false,
          latenciaMs: 0,
          objetivoMs: capa.objetivoMs,
          pasa: false,
          motivo: "Error de conexión",
        };
      }
    })
  );

  return resultados;
}

export { arreglosPara, type ArregloDiagnostico } from "./diagnostico-arreglos";
