"use client";

import { createContext, useContext } from "react";

/** `true` cuando `MetaGenesisRemoto` ya comprobó que la consola responde (Mac, túnel, A1…). */
const ConsolaConectadaContext = createContext(false);

export const ConsolaConectadaProvider = ConsolaConectadaContext.Provider;

export function useConsolaConectada(): boolean {
    return useContext(ConsolaConectadaContext);
}

/** El aviso «esta página aún no está conectada a Genesis» solo sale si de verdad no hay consola. */
export function avisarSinConsola(sinConsolaMedido: boolean, consolaConectada: boolean): boolean {
    return sinConsolaMedido && !consolaConectada;
}
