"use client";

import React from "react";

const REINTENTO_MS = 60_000;

/**
 * Una escena de Spline que no carga (sin internet, servidor caído, sin WebGL) relanza su error
 * al pintar. Con la escena en el layout raíz, eso dejaba el OS entero en «error al cargar».
 * Aquí se queda sin escena y se vuelve a intentar al recuperar la conexión, y también cada minuto: una VPN
 * que cae y vuelve (VPN1223B) no avisa con «online».
 */
export class LimiteSpline extends React.Component<{ children: React.ReactNode }, { fallo: boolean }> {
    state = { fallo: false };
    private reloj: ReturnType<typeof setTimeout> | undefined;

    static getDerivedStateFromError() {
        return { fallo: true };
    }

    componentDidMount() {
        window.addEventListener("online", this.reintentar);
    }

    componentWillUnmount() {
        window.removeEventListener("online", this.reintentar);
        clearTimeout(this.reloj);
    }

    reintentar = () => {
        if (this.state.fallo) this.setState({ fallo: false });
    };

    componentDidCatch(error: unknown) {
        console.warn("[Spline] la escena no se pudo cargar; sigue el fondo estático", error);
        clearTimeout(this.reloj);
        this.reloj = setTimeout(this.reintentar, REINTENTO_MS);
    }

    render() {
        return this.state.fallo ? null : this.props.children;
    }
}
