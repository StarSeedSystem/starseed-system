export interface Neurona {
  id: string;
  estado: "activa" | "detenida";
  tokensProcesados: number;
  colaMensajes: number;
  ultimoHeartbeat: number;
}

export interface ResultadoOrganizacion {
  neuronas_ordenadas: Neurona[];
  neuronas_con_fallos: Neurona[];
  tiempo_organizacion_ms: number;
  salud_general: "saludable" | "con_fallos" | "crítica";
}

export function organizarEstados(neuronas: Neurona[]): ResultadoOrganizacion {
  const inicio = Date.now();

  const ordenadas = [...neuronas].sort(
    (a, b) => b.ultimoHeartbeat - a.ultimoHeartbeat
  );

  const falloLimite = 30_000;

  const falladas = ordenadas.filter(
    (n) => n.estado === "detenida" && n.ultimoHeartbeat < Date.now() - falloLimite
  );

  const salud: ResultadoOrganizacion["salud_general"] =
    falladas.length === 0
      ? "saludable"
      : falladas.length < neuronas.length / 2
      ? "con_fallos"
      : "crítica";

  const tiempo = Date.now() - inicio;

  return {
    neuronas_ordenadas: ordenadas,
    neuronas_con_fallos: falladas,
    tiempo_organizacion_ms: tiempo,
    salud_general: salud,
  };
}

export function detectarFallos(neuronas: Neurona[]): Neurona[] {
  const falloLimite = 30_000;

  return neuronas.filter(
    (n) => n.estado === "detenida" && n.ultimoHeartbeat < Date.now() - falloLimite
  );
}