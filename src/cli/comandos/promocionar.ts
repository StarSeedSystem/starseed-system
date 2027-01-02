import { promocionar } from "@/lib/mando/puente-promocion";

export default async function handler(
  agenteId: string,
  titulo: string,
  descripcion: string,
  tags: string[] = []
) {
  const input: {
    agenteId: string;
    titulo: string;
    descripcion: string;
    tags: string[];
  } = {
    agenteId,
    titulo,
    descripcion,
    tags,
  };

  try {
    const result = await promocionar(input);

    if (!result.ok) {
      return { ok: false, error: result.mensaje };
    }

    return {
      ok: true,
      mensaje: result.mensaje,
      enlace: result.enlace,
    };
  } catch (error: any) {
    if (error.message === "NOT_IMPLEMENTED") {
      return {
        ok: false,
        error: "La función promocionar no está implementada aún. Verifique el contrato.",
      };
    }
    return { ok: false, error: error.message ?? "Error inesperado" };
  }
}