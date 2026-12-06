export type ModeloOfrecido = {
  id: string;
  nombre: string;
  bytes: number;
  huellaSha256: string;
  ramMinimaBytes: number;
  licencia: string;
};

export type AparatoLocal = {
  discoLibreBytes: number;
  ramLibreBytes: number;
};

export function formatearTamano(bytes: number): string {
  if (bytes < 0 || !Number.isFinite(bytes)) {
    throw new Error("El tamaño no puede ser negativo o infinito");
  }
  if (bytes === 0) {
    return "0 B";
  }
  if (bytes >= 1024 ** 3) {
    return `${(bytes / (1024 ** 3)).toFixed(2).replace(".", ",")} GB`;
  }
  if (bytes >= 1024 ** 2) {
    return `${(bytes / (1024 ** 2)).toFixed(2).replace(".", ",")} MB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(2).replace(".", ",")} KB`;
  }
  return `${bytes.toFixed(2).replace(".", ",")} B`;
}

export function huellaValida(h: string): boolean {
  if (h.length !== 64) return false;
  return /^[0-9a-f]+$/.test(h);
}

export function huellaCorta(h: string): string {
  return h.slice(0, 12) + "…";
}

export function fichaConsentimiento(
  m: ModeloOfrecido,
  a: AparatoLocal,
  margenDiscoBytes = 1_073_741_824
) {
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

  const puedeInstalar = motivos.length === 0;
  const tamanoVisible = formatearTamano(m.bytes);
  const corta = huellaCorta(m.huellaSha256);

  let texto: string;
  if (puedeInstalar) {
    texto = `El modelo ${m.nombre} de ${tamanoVisible} con licencia ${m.licencia} cabe en tu dispositivo.`;
  } else {
    const razones = motivos.join(" · ");
    texto = `El modelo ${m.nombre} de ${tamanoVisible} con licencia ${m.licencia} no puede instalarse: ${razones}.`;
  }

  return {
    puedeInstalar,
    motivos,
    tamanoVisible,
    huellaCorta: corta,
    texto,
  };
}