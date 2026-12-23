import { NextResponse } from "next/server";

/**
 * «Compartir» de la app web instalada (share_target). Lo atiende el service worker SIN mandar el archivo a ningún
 * servidor; aquí solo se llega si todavía no estaba activo. No se lee ni se guarda nada: se avisa y se vuelve a pedir.
 */
export function POST(req: Request) {
    return NextResponse.redirect(new URL("/abrir-con?reintentar=1", req.url), 303);
}

export function GET(req: Request) {
    return NextResponse.redirect(new URL("/abrir-con", req.url), 303);
}
