"use client";

import React from "react";
import dynamic from "next/dynamic";
import type { BackgroundLayer } from "@/lib/appearance/background-layers";

const createShader = dynamic(
    () => import("shaders/js").then((m) => m.createShader),
    { ssr: false, loading: () => null },
);

interface CapaShaderProps {
    capa: BackgroundLayer;
    vistaPrevia?: string;
}

function ShaderContent({ capa, vistaPrevia }: CapaShaderProps) {
    const { preset, opacity, blend, visible } = capa;

    if (!visible) return null;

    const ShaderComponent = createShader();

    // Modo fijo (sin WebGPU): muestra la vista previa si se pasa
    if (vistaPrevia) {
        return (
            <img
                src={vistaPrevia}
                alt=""
                className="absolute inset-0 h-full w-full object-cover"
                style={{
                    opacity,
                    mixBlendMode: blend,
                }}
            />
        );
    }

    // Modo WebGPU: renderiza el componente de shaders
    return (
        <ShaderComponent
            preset={preset}
            style={{
                opacity,
                mixBlendMode: blend,
            } as React.CSSProperties}
        />
    );
}

export function CapaShader({ capa, vistaPrevia }: CapaShaderProps) {
    return <ShaderContent capa={capa} vistaPrevia={vistaPrevia} />;
}
