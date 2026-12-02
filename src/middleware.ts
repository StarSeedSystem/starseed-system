import { type NextRequest, NextResponse } from 'next/server'
import { aplicarCorsMando, preflightCorsMando } from '@/lib/metagenesis/cors-mando'

/**
 * (2026-12-01) MetaGenesis desde la app nativa y otras neuronas: CORS de /api/mando/*.
 *
 * POR QUÉ ESTÁ EN src/: con `src/app`, Next.js SOLO carga el middleware de `src/middleware.ts`;
 * el `middleware.ts` de la raíz nunca se compiló (el build de la Mac tenía
 * `.next/server/middleware-manifest.json` vacío). Sin estas cabeceras, la app nativa
 * (http://127.0.0.1:47610) no podía leer el motor local (http://127.0.0.1:9002/api/mando/latido)
 * y caía al túnel: «La Mac está apagada o sin túnel» desde la propia Mac.
 *
 * Solo hace CORS (lo que el middleware de la raíz pretendía y nunca hizo) y solo en /api/mando,
 * para no añadir una consulta de sesión a cada petición. Reglas y pruebas: cors-mando.ts.
 */
export function middleware(request: NextRequest) {
    const preflight = preflightCorsMando(request)
    if (preflight) return preflight
    return aplicarCorsMando(request, NextResponse.next())
}

export const config = {
    matcher: ['/api/mando/:path*'],
}
