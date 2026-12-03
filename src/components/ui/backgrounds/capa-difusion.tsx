"use client";

import React from "react";
import { estiloDifusion, estiloTransformDifusion, mascaraDifusion } from "@/lib/appearance/difusion";
import type { BackgroundLayer } from "@/lib/appearance/background-layers";

interface CapaDifusionProps {
    capa: BackgroundLayer;
}

export function CapaDifusion({ capa }: CapaDifusionProps) {
    const { difusion, opacity, blend, transform, mascara, visible } = capa;

    if (!visible || !difusion) return null;

    const transformStyle = estiloTransformDifusion(
        transform ?? { x: 0, y: 0, escala: 1, rotacion: 0, ancho: 1, alto: 1 }
    );
    const maskStyle = mascaraDifusion(mascara ?? "ninguna");
    const diffusionStyle = estiloDifusion(difusion);

    return (
        <div
            className="absolute inset-0 overflow-hidden"
            style={{
                ...transformStyle,
                ...maskStyle,
                opacity,
                mixBlendMode: blend,
            }}
        >
            <div className="absolute inset-0" style={diffusionStyle} />
        </div>
    );
}
