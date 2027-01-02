export interface PromocionInput {
  agenteId: string;
  titulo: string;
  descripcion: string;
  tags?: string[];
}

export interface PromocionResult {
  ok: boolean;
  mensaje: string;
  enlace?: string;
}

export async function promocionar(
  input: PromocionInput
): Promise<PromocionResult> {
  throw new Error("NOT_IMPLEMENTED");
}