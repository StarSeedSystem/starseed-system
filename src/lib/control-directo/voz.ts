/* Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar) */
export function escucharPeticion(transcripcion: string): string {
  if (!transcripcion?.trim()) return "";
  let t = transcripcion.trim().toLowerCase();
  // Quita prefijos tipo "[ruido]" al inicio (corchetes y contenido)
  t = t.replace(/^\[[^\]]*\]\s*/, "").trim();
  // Quita cualquier otro corchete suelto restante
  t = t.replace(/[\[\]]/g, "").trim();
  // Reemplaza corridos de puntuación por espacio para no fusionar palabras
  t = t.replace(/[.,;!?]/g, " ").trim();
  return t;
}

export type OpcionesEscucha = {
  motor?: boolean;
  fuenteAudio?: string;
  alParcial?: (texto: string) => void;
  alFinal?: (texto: string) => void;
};

export function esComandoConocido(texto: string): boolean {
  const t = texto.trim().toLowerCase();
  const primerPalabra = t.split(/\s/)[0];
  const conocidos = new Set(["alta", "baja", "detener", "reanudar", "confirmar", "cancelar", "silencio", "empezar", "parar", "voz"]);
  return conocidos.has(primerPalabra);
}