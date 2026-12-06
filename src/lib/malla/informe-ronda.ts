export interface ResultadoPrueba {
  origen: string;
  destino: string;
  estado: "bien" | "mal" | "sin-veredicto";
  via?: string;
}

export function informeRonda(version: string, resultados: ResultadoPrueba[]): string {
  if (resultados.length === 0) {
    return `No hubo pruebas para la ${version}.`;
  }

  const lineas: string[] = [];
  lineas.push("Desde | Hacia | Resultado | Por dónde");

  let bien = 0;
  let mal = 0;
  let sinVeredicto = 0;
  const fallas: { origen: string; destino: string }[] = [];

  for (const r of resultados) {
    const origen = r.origen.replace(/\|/g, "\\|");
    const destino = r.destino.replace(/\|/g, "\\|");
    const porDonde = r.via ? r.via : "";

    lineas.push(`${origen} | ${destino} | ${r.estado} | ${porDonde}`);

    if (r.estado === "bien") bien++;
    else if (r.estado === "mal") {
      mal++;
      fallas.push({ origen: r.origen, destino: r.destino });
    } else if (r.estado === "sin-veredicto") sinVeredicto++;
  }

  const total = resultados.length;
  let frase: string;

  if (mal === 0) {
    frase = `${bien} de ${total} bien con la ${version}.`;
  } else if (sinVeredicto === total) {
    const fallasPares = fallas.slice(0, 2).map((f) => `${f.origen} → ${f.destino}`);
    const fallasStr = fallasPares.length > 0 ? fallasPares.join(" y ") : "";
    frase = `${bien} de ${total} bien;${fallasStr ? ` fallan${fallasStr}.` : `.`}`;
  } else {
    const fallasList = fallas
      .slice(0, 2)
      .map((f) => `${f.origen} → ${f.destino}`);
    const fallasStr = fallasList.length > 0 ? fallasList.join(" y ") : "";
    frase = `${bien} de ${total} bien; fallan ${fallasStr}.`;
  }

  return lineas.join("\n") + "\n" + frase;
}