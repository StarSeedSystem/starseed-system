"use client";

// /abrir-con — la ventana de «Abrir con StarSeed OS»: ver, guardar en la Biblioteca y compartir.
// Contrato: `architecture/abrir-con-starseed-os-1223.md`.

import { Suspense } from "react";

import { VentanaAbrirCon } from "@/components/abrir-con/ventana-abrir-con";

export const dynamic = "force-dynamic";

export default function PaginaAbrirCon() {
    return (
        <Suspense fallback={null}>
            <VentanaAbrirCon />
        </Suspense>
    );
}
