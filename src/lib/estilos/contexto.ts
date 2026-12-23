"use client";

/** Los estilos elegidos, aparte de la apariencia completa: un menú solo se repinta si cambia su estilo (EST1222B). */

import { createContext } from "react";
import type { SeleccionEstilos } from "./seleccion";

export const EstilosContext = createContext<SeleccionEstilos | undefined>(undefined);
