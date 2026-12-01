import { NextResponse } from "next/server";
import { getCapaProduccionIndex } from "@/lib/capas-personales/produccion-starseed";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const indice = getCapaProduccionIndex();
    return NextResponse.json(indice, {
      headers: {
        "Cache-Control": "no-store, max-age=0",
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch (error) {
    console.error("[produccion-starseed] Error generando índice:", error);
    return NextResponse.json(
      { error: "No se pudo generar el índice de la capa" },
      { status: 500 }
    );
  }
}