export interface ModeloOfrecido {
  id: string;
  nombre: string;
  bytes: number;
  huellaSha256: string;
  ramMinimaBytes: number;
  licencia: string;
}

export interface AparatoLocal {
  discoLibreBytes: number;
  ramLibreBytes: number;
}

export function formatearTamano(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) {
    throw new Error("El tamaño debe ser un número finito no negativo");
  }

  if (bytes === 0) return "0 B";

  const unidades = ["B", "KB", "MB", "GB"];
  let valor = bytes;
  let indice = 0;

  while (valor >= 1024 && indice < unidades.length - 1) {
    valor /= 1024;
    indice++;
  }

  const formato = new Intl.NumberFormat("es-ES", {
    minimumFractionDigits: indice === 3 ? 2 : 0,
    maximumFractionDigits: indice === 3 ? 2 : 0,
  });

  return `${formato.format(valor).replace(".", ",")} ${unidades[indice]}`;
}

export function huellaValida(h: string): boolean {
  return /^[0-9a-f]{64}$/.test(h);
}

export interface FichaConsentimiento {
  puedeInstalar: boolean;
  motivos: string[];
  tamanoVisible: string;
  huellaCorta: string;
  texto: string;
}

export function fichaConsentimiento(
  m: ModeloOfrecido,
  a: AparatoLocal,
  margenDiscoBytes = 1_073_741_824
): FichaConsentimiento {
  const motivos: string[] = [];
  if (!huellaValida(m.huellaSha256)) {
    motivos.push("huella no válida");
  }
  if (m.bytes + margenDiscoBytes > a.discoLibreBytes) {
    motivos.push("no cabe en el disco");
  }
  if (m.ramMinimaBytes > a.ramLibreBytes) {
    motivos.push("memoria insuficiente para ejecutarlo");
  }

  const tamanoVisible = formatearTamano(m.bytes);
  const huellaCorta = `${m.huellaSha256.substring(0, 12)}…`;
  
  let texto: string;
  if (motivos.length === 0) {
    texto = `Se instalará el modelo ${m.nombre} (${tamanoVisible}, ${m.licencia}). ¿Deseas continuar?`;
  } else {
    texto = `No se puede instalar ${m.nombre} (${tamanoVisible}, ${m.licencia}) porque ${motivos.join(", ")}.`;
  }

  return {
    puedeInstalar: motivos.length === 0,
    motivos,
    tamanoVisible,
    huellaCorta,
    texto,
  };
}
