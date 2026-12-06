export type ResultadoPrueba = {
  origen: string;
  destino: string;
  estado: "bien" | "mal" | "sin-veredicto";
  via?: string;
};

export function informeRonda(version: string, resultados: ResultadoPrueba[]): string {
  if (resultados.length === 0) {
    return `No hubo pruebas en la ${version}.`;
  }

  const escape = (s: string) => s.replace(/\|/g, "\\|");

  const filas = resultados.map((r) =>
    `| ${escape(r.origen)} | ${escape(r.destino)} | ${r.estado} | ${escape(r.via ?? "")} |`
  );

  const bien = resultados.filter((r) => r.estado === "bien").length;
  const mal = resultados.filter((r) => r.estado === "mal");
  const sinVeredicto = resultados.filter((r) => r.estado === "sin-veredicto").length;

  let frase = `${bien} de ${resultados.length} bien`;
  if (mal.length > 0) {
    const fallos = mal.map((r) => `${r.origen} → ${r.destino}`).join(" y ");
    frase += `; fallan ${fallos}.`;
  } else if (sinVeredicto > 0) {
    frase += `; ${sinVeredicto} sin veredicto.`;
  } else {
    frase += ` con la ${version}.`;
  }

  const tabla =
    "| Desde | Hacia | Resultado | Por dónde |\n" +
    "| --- | --- | --- | --- |\n" +
    filas.join("\n");

  return `${tabla}\n\n${frase}`;
}