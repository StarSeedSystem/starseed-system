// src/lib/ejemplos/estudio/presupuesto.ts
// Tabla de presupuesto común con cifras plausibles marcadas "ejemplo"
// Basado en BudgetAllocation de src/lib/governance/types.ts y datos de la comunidad

export interface PresupuestoComun {
    ejemplo: true;
    comunidad: "semilla-del-sur" | "fruto-norte" | "fruto-este";
    periodo: { inicio: string; fin: string }; // ISO dates
    moneda: "EUR" | "SEEDS"; // Seeds = moneda interna StarSeed
    totalIngresos: number;
    totalGastos: number;
    superavitDeficit: number;
    desgloseIngresos: PartidaPresupuesto[];
    desgloseGastos: PartidaPresupuesto[];
    fondoReserva: number;
    notas: string[];
    ultimaActualizacion: string;
    actualizadoPor: string; // perfil id
}

export interface PartidaPresupuesto {
    id: string;
    categoria: string;
    subcategoria: string;
    concepto: string;
    importe: number; // en EUR o SEEDS según moneda
    tipo: "ingreso" | "gasto";
    recurrencia: "mensual" | "trimestral" | "anual" | "unica";
    estado: "confirmado" | "estimado" | "pendiente" | "ejecutado";
    nota?: string;
    etiquetaEjemplo: true; // marca obligatoria para datos de ejemplo
}

export const presupuestoSemillaDelSur: PresupuestoComun = {
    ejemplo: true,
    comunidad: "semilla-del-sur",
    periodo: { inicio: "2026-01-01", fin: "2026-12-31" },
    moneda: "EUR",
    totalIngresos: 48_700,
    totalGastos: 44_300,
    superavitDeficit: 4_400,
    fondoReserva: 4_200,
    ultimaActualizacion: "2026-11-15",
    actualizadoPor: "perfil-elena-vazquez",
    notas: [
        "Cifras de ejemplo para grabación. No son datos reales de la comunidad.",
        "Ingresos por cuotas: 28 socios × 35 €/mes = 11.760 €/año (estimado).",
        "Donaciones y actividades: variable, se conserva prudente.",
        "Gastos de personal: no hay contrataciones, todo voluntario. Solo seguros y formación.",
        "Fondo de reserva objetivo: 6 meses de gastos fijos (~12.000 €).",
    ],
    desgloseIngresos: [
        {
            id: "ing-cuotas-socios",
            categoria: "Cuotas societarias",
            subcategoria: "Ordinas",
            concepto: "Cuotas mensuales de 28 socios (35 €/mes)",
            importe: 11_760,
            tipo: "ingreso",
            recurrencia: "mensual",
            estado: "estimado",
            nota: "Basado en 28 socios activos a noviembre 2026. Ejemplo.",
            etiquetaEjemplo: true,
        },
        {
            id: "ing-cuotas-apoyo",
            categoria: "Cuotas societarias",
            subcategoria: "Apoyo",
            concepto: "Cuotas de apoyo (12 personas × 15 €/mes)",
            importe: 2_160,
            tipo: "ingreso",
            recurrencia: "mensual",
            estado: "estimado",
            nota: "Personas que no pueden comprometer cuota completa. Ejemplo.",
            etiquetaEjemplo: true,
        },
        {
            id: "ing-donaciones-regulares",
            categoria: "Donaciones",
            subcategoria: "Regulares",
            concepto: "Donaciones mensuales recurrentes (domiciliadas)",
            importe: 3_600,
            tipo: "ingreso",
            recurrencia: "mensual",
            estado: "estimado",
            nota: "Media 300 €/mes. Ejemplo.",
            etiquetaEjemplo: true,
        },
        {
            id: "ing-donaciones-puntuales",
            categoria: "Donaciones",
            subcategoria: "Puntuales",
            concepto: "Donaciones una vez (eventos, campañas, herencias)",
            importe: 5_200,
            tipo: "ingreso",
            recurrencia: "anual",
            estado: "estimado",
            nota: "Incluye campaña solsticio (1.200 €) y donación anónima (2.000 €). Ejemplo.",
            etiquetaEjemplo: true,
        },
        {
            id: "ing-actividades-talleres",
            categoria: "Actividades",
            subcategoria: "Talleres",
            concepto: "Aportaciones voluntarias en talleres (precio libre)",
            importe: 4_800,
            tipo: "ingreso",
            recurrencia: "anual",
            estado: "estimado",
            nota: "Media 400 €/taller × 12 talleres/año. Ejemplo.",
            etiquetaEjemplo: true,
        },
        {
            id: "ing-actividades-eventos",
            categoria: "Actividades",
            subcategoria: "Eventos",
            concepto: "Entrada precio libre en conciertos, fiestas, encuentros",
            importe: 3_200,
            tipo: "ingreso",
            recurrencia: "anual",
            estado: "estimado",
            nota: "4 eventos grandes × 800 € media. Ejemplo.",
            etiquetaEjemplo: true,
        },
        {
            id: "ing-alquiler-espacios",
            categoria: "Alquiler espacios",
            subcategoria: "Cesiones",
            concepto: "Cesión de salas a colectivos externos (yoga, terapia, reuniones)",
            importe: 2_400,
            tipo: "ingreso",
            recurrencia: "mensual",
            estado: "confirmado",
            nota: "200 €/mes convenio con 2 colectivos. Ejemplo.",
            etiquetaEjemplo: true,
        },
        {
            id: "ing-ventas-cocina",
            categoria: "Ventas",
            subcategoria: "Cocina abierta",
            concepto: "Menú diario precio libre (media 8 € × 30 comensales × 20 días/mes)",
            importe: 11_520,
            tipo: "ingreso",
            recurrencia: "mensual",
            estado: "estimado",
            nota: "No contabilizado como ingreso neto: cubre coste materia prima. Ejemplo.",
            etiquetaEjemplo: true,
        },
        {
            id: "ing-subvencion-local",
            categoria: "Subvenciones",
            subcategoria: "Locales",
            concepto: "Subvención Ayuntamiento de Álora: proyecto huerto comunitario",
            importe: 4_000,
            tipo: "ingreso",
            recurrencia: "anual",
            estado: "confirmado",
            nota: "Concedida mayo 2026. Ejemplo.",
            etiquetaEjemplo: true,
        },
    ],
    desgloseGastos: [
        {
            id: "gas-alquiler",
            categoria: "Inmueble",
            subcategoria: "Alquiler",
            concepto: "Alquiler Centro Social (300 m²) + huerto (2,5 ha)",
            importe: 12_000,
            tipo: "gasto",
            recurrencia: "anual",
            estado: "confirmado",
            nota: "1.000 €/mes todo incluido. Contrato 3 años. Ejemplo.",
            etiquetaEjemplo: true,
        },
        {
            id: "gas-suministros-luz",
            categoria: "Inmueble",
            subcategoria: "Suministros",
            concepto: "Electricidad (incluye FabLab, cocina, climatización)",
            importe: 3_600,
            tipo: "gasto",
            recurrencia: "anual",
            estado: "estimado",
            nota: "300 €/mes media. Bajará con cooperativa solar. Ejemplo.",
            etiquetaEjemplo: true,
        },
        {
            id: "gas-suministros-agua",
            categoria: "Inmueble",
            subcategoria: "Suministros",
            concepto: "Agua potable y riego (hasta captación lluvia)",
            importe: 1_200,
            tipo: "gasto",
            recurrencia: "anual",
            estado: "estimado",
            nota: "100 €/mes. Bajará 70 % con cisternas. Ejemplo.",
            etiquetaEjemplo: true,
        },
        {
            id: "gas-suministros-internet",
            categoria: "Inmueble",
            subcategoria: "Suministros",
            concepto: "Fibra 1 Gbps + backup 4G + servidor propio",
            importe: 1_080,
            tipo: "gasto",
            recurrencia: "anual",
            estado: "confirmado",
            nota: "90 €/mes. Ejemplo.",
            etiquetaEjemplo: true,
        },
        {
            id: "gas-seguros",
            categoria: "Inmueble",
            subcategoria: "Seguros",
            concepto: "RC actividades, incendios, robo, voluntariado",
            importe: 1_500,
            tipo: "gasto",
            recurrencia: "anual",
            estado: "confirmado",
            nota: "Póliza colectiva federación. Ejemplo.",
            etiquetaEjemplo: true,
        },
        {
            id: "gas-mantenimiento",
            categoria: "Inmueble",
            subcategoria: "Mantenimiento",
            concepto: "Reparaciones, pintura, fontanería, electricidad, tejado ludoteca",
            importe: 2_800,
            tipo: "gasto",
            recurrencia: "anual",
            estado: "estimado",
            nota: "Incluye 800 € tejado ludoteca (aprobado). Ejemplo.",
            etiquetaEjemplo: true,
        },
        {
            id: "gas-materiales-fablab",
            categoria: "Actividades",
            subcategoria: "FabLab",
            concepto: "Filamentos, resinas, madera, electrónica, consumibles",
            importe: 3_200,
            tipo: "gasto",
            recurrencia: "anual",
            estado: "estimado",
            nota: "Reposición por uso. Parcialmente cubierto por aportaciones talleres. Ejemplo.",
            etiquetaEjemplo: true,
        },
        {
            id: "gas-materiales-huerto",
            categoria: "Actividades",
            subcategoria: "Huerto",
            concepto: "Semillas, herramientas, compost, riego, invernadero",
            importe: 2_400,
            tipo: "gasto",
            recurrencia: "anual",
            estado: "estimado",
            nota: "Parcialmente cubierto por subvención. Ejemplo.",
            etiquetaEjemplo: true,
        },
        {
            id: "gas-materiales-cocina",
            categoria: "Actividades",
            subcategoria: "Cocina",
            concepto: "Materia prima alimentaria (verduras, legumbres, cereales, conservas)",
            importe: 8_400,
            tipo: "gasto",
            recurrencia: "anual",
            estado: "estimado",
            nota: "700 €/mes. Cubierto por precio libre menús. Ejemplo.",
            etiquetaEjemplo: true,
        },
        {
            id: "gas-materiales-ludoteca",
            categoria: "Actividades",
            subcategoria: "Ludoteca",
            concepto: "Juegos, materiales manuales, reparaciones, renovación",
            importe: 1_000,
            tipo: "gasto",
            recurrencia: "anual",
            estado: "estimado",
            nota: "Ejemplo.",
            etiquetaEjemplo: true,
        },
        {
            id: "gas-formacion",
            categoria: "Actividades",
            subcategoria: "Formación",
            concepto: "Cursos externos, certificaciones, viajes formativos (permacultura, mediación, solar)",
            importe: 2_500,
            tipo: "gasto",
            recurrencia: "anual",
            estado: "estimado",
            nota: "Fondo formación voluntariado. Ejemplo.",
            etiquetaEjemplo: true,
        },
        {
            id: "gas-comunicacion",
            categoria: "Administración",
            subcategoria: "Comunicación",
            concepto: "Web, dominio, correo, herramientas colaborativas, diseño",
            importe: 600,
            tipo: "gasto",
            recurrencia: "anual",
            estado: "confirmado",
            nota: "Ejemplo.",
            etiquetaEjemplo: true,
        },
        {
            id: "gas-gestion-administrativa",
            categoria: "Administración",
            subcategoria: "Gestión",
            concepto: "Gestoría fiscal, contabilidad, legal, bancarios",
            importe: 1_200,
            tipo: "gasto",
            recurrencia: "anual",
            estado: "confirmado",
            nota: "100 €/mes gestoría. Ejemplo.",
            etiquetaEjemplo: true,
        },
        {
            id: "gas-fondo-solidaridad",
            categoria: "Fondos",
            subcategoria: "Solidaridad",
            concepto: "Fondo de ayuda mutua para socios en dificultad (alquiler, comida, salud)",
            importe: 1_800,
            tipo: "gasto",
            recurrencia: "anual",
            estado: "estimado",
            nota: "150 €/mes. Gestionado por asamblea. Ejemplo.",
            etiquetaEjemplo: true,
        },
        {
            id: "gas-imprevistos",
            categoria: "Fondos",
            subcategoria: "Imprevistos",
            concepto: "Reserva para gastos no planificados",
            importe: 1_020,
            tipo: "gasto",
            recurrencia: "anual",
            estado: "pendiente",
            nota: "2 % del presupuesto. Ejemplo.",
            etiquetaEjemplo: true,
        },
    ],
};

export const presupuestoFrutoNorte: PresupuestoComun = {
    ejemplo: true,
    comunidad: "fruto-norte",
    periodo: { inicio: "2026-01-01", fin: "2026-12-31" },
    moneda: "EUR",
    totalIngresos: 185_000,
    totalGastos: 162_000,
    superavitDeficit: 23_000,
    fondoReserva: 45_000,
    ultimaActualizacion: "2026-11-10",
    actualizadoPor: "perfil-amina-diallo",
    notas: [
        "Comunidad en Fase Fruto: infraestructura productiva generando ingresos.",
        "Cifras de ejemplo. Incluyen venta de excedentes agrícolas y energéticos.",
        "25 familias residentes + 15 asociadas.",
    ],
    desgloseIngresos: [
        { id: "fn-ing-produccion-agricola", categoria: "Producción", subcategoria: "Agrícola", concepto: "Venta excedentes huerto/frutales (eco, canal corto)", importe: 45_000, tipo: "ingreso", recurrencia: "anual", estado: "estimado", nota: "Ejemplo.", etiquetaEjemplo: true },
        { id: "fn-ing-energia-solar", categoria: "Producción", subcategoria: "Energía", concepto: "Venta excedentes cooperativa solar 50 kWp", importe: 18_000, tipo: "ingreso", recurrencia: "anual", estado: "confirmado", nota: "Ejemplo.", etiquetaEjemplo: true },
        { id: "fn-ing-cuotas", categoria: "Cuotas", subcategoria: "Residentes", concepto: "25 familias × 200 €/mes (vivienda + servicios)", importe: 60_000, tipo: "ingreso", recurrencia: "mensual", estado: "confirmado", nota: "Incluye hipoteca comunitaria. Ejemplo.", etiquetaEjemplo: true },
        { id: "fn-ing-talleres", categoria: "Actividades", subcategoria: "Formación", concepto: "Cursos agroecología, bioconstrucción, energías (externos)", importe: 22_000, tipo: "ingreso", recurrencia: "anual", estado: "estimado", nota: "Ejemplo.", etiquetaEjemplo: true },
        { id: "fn-ing-subvenciones", categoria: "Subvenciones", subcategoria: "Europeas", concepto: "Proyecto Life+ regeneración suelos", importe: 40_000, tipo: "ingreso", recurrencia: "anual", estado: "confirmado", nota: "Ejemplo.", etiquetaEjemplo: true },
    ],
    desgloseGastos: [
        { id: "fn-gas-hipoteca", categoria: "Inmueble", subcategoria: "Hipoteca", concepto: "Hipoteca terreno y naves (15 años)", importe: 48_000, tipo: "gasto", recurrencia: "anual", estado: "confirmado", nota: "Ejemplo.", etiquetaEjemplo: true },
        { id: "fn-gas-infraestructura", categoria: "Inmueble", subcategoria: "Infraestructura", concepto: "Mantenimiento viviendas, redes, depuradoras, accesos", importe: 25_000, tipo: "gasto", recurrencia: "anual", estado: "estimado", nota: "Ejemplo.", etiquetaEjemplo: true },
        { id: "fn-gas-produccion", categoria: "Producción", subcategoria: "Insumos", concepto: "Semillas, abonos, piensos, veterinario, maquinaria", importe: 30_000, tipo: "gasto", recurrencia: "anual", estado: "estimado", nota: "Ejemplo.", etiquetaEjemplo: true },
        { id: "fn-gas-energia", categoria: "Producción", subcategoria: "Energía", concepto: "Mantenimiento solar, baterías, red distribución", importe: 8_000, tipo: "gasto", recurrencia: "anual", estado: "estimado", nota: "Ejemplo.", etiquetaEjemplo: true },
        { id: "fn-gas-personal", categoria: "Personal", subcategoria: "Contratado", concepto: "2 media jornada (agricultura, mantenimiento)", importe: 24_000, tipo: "gasto", recurrencia: "anual", estado: "confirmado", nota: "Ejemplo.", etiquetaEjemplo: true },
        { id: "fn-gas-formacion", categoria: "Actividades", subcategoria: "Formación", concepto: "Impartición cursos, materiales, desplazamientos", importe: 12_000, tipo: "gasto", recurrencia: "anual", estado: "estimado", nota: "Ejemplo.", etiquetaEjemplo: true },
        { id: "fn-gas-administracion", categoria: "Administración", subcategoria: "Gestión", concepto: "Gestoría, legal, seguros, bancarios, software", importe: 15_000, tipo: "gasto", recurrencia: "anual", estado: "confirmado", nota: "Ejemplo.", etiquetaEjemplo: true },
    ],
};

export const presupuestoFrutoEste: PresupuestoComun = {
    ejemplo: true,
    comunidad: "fruto-este",
    periodo: { inicio: "2026-01-01", fin: "2026-12-31" },
    moneda: "EUR",
    totalIngresos: 142_000,
    totalGastos: 128_000,
    superavitDeficit: 14_000,
    fondoReserva: 32_000,
    ultimaActualizacion: "2026-11-12",
    actualizadoPor: "perfil-yuki-tanaka",
    notas: [
        "Comunidad en Fase Fruto: vivienda bioclimática + salud integrativa.",
        "Cifras de ejemplo. 18 familias residentes + 10 asociadas.",
    ],
    desgloseIngresos: [
        { id: "fe-ing-vivienda", categoria: "Vivienda", subcategoria: "Cuotas", concepto: "18 familias × 250 €/mes (hipoteca bioclimática + servicios)", importe: 54_000, tipo: "ingreso", recurrencia: "mensual", estado: "confirmado", nota: "Ejemplo.", etiquetaEjemplo: true },
        { id: "fe-ing-salud", categoria: "Salud", subcategoria: "Consultas", concepto: "Consultas medicina integrativa, talleres mindfulness (externos)", importe: 28_000, tipo: "ingreso", recurrencia: "anual", estado: "estimado", nota: "Ejemplo.", etiquetaEjemplo: true },
        { id: "fe-ing-ceramica", categoria: "Producción", subcategoria: "Artesanía", concepto: "Venta cerámica, talleres, residencias artísticas", importe: 18_000, tipo: "ingreso", recurrencia: "anual", estado: "estimado", nota: "Ejemplo.", etiquetaEjemplo: true },
        { id: "fe-ing-bioconstruccion", categoria: "Producción", subcategoria: "Servicios", concepto: "Proyectos bioclimáticos externos, asesorías", importe: 22_000, tipo: "ingreso", recurrencia: "anual", estado: "estimado", nota: "Ejemplo.", etiquetaEjemplo: true },
        { id: "fe-ing-subvenciones", categoria: "Subvenciones", subcategoria: "Autonómicas", concepto: "Programa vivienda sostenible Junta de Andalucía", importe: 20_000, tipo: "ingreso", recurrencia: "anual", estado: "confirmado", nota: "Ejemplo.", etiquetaEjemplo: true },
    ],
    desgloseGastos: [
        { id: "fe-gas-hipoteca", categoria: "Vivienda", subcategoria: "Hipoteca", concepto: "Hipoteca terrenos y 18 viviendas bioclimáticas", importe: 50_000, tipo: "gasto", recurrencia: "anual", estado: "confirmado", nota: "Ejemplo.", etiquetaEjemplo: true },
        { id: "fe-gas-mantenimiento", categoria: "Vivienda", subcategoria: "Mantenimiento", concepto: "Reparaciones, aislamiento, sistemas pasivos, huertos", importe: 15_000, tipo: "gasto", recurrencia: "anual", estado: "estimado", nota: "Ejemplo.", etiquetaEjemplo: true },
        { id: "fe-gas-salud", categoria: "Salud", subcategoria: "Insumos", concepto: "Fitoterapia, suplementos, material consultas, formación", importe: 18_000, tipo: "gasto", recurrencia: "anual", estado: "estimado", nota: "Ejemplo.", etiquetaEjemplo: true },
        { id: "fe-gas-ceramica", categoria: "Producción", subcategoria: "Taller", concepto: "Arcilla, esmaltes, hornos, energía, herramientas", importe: 12_000, tipo: "gasto", recurrencia: "anual", estado: "estimado", nota: "Ejemplo.", etiquetaEjemplo: true },
        { id: "fe-gas-personal", categoria: "Personal", subcategoria: "Contratado", concepto: "1 media jornada (taller cerámica / admin)", importe: 14_000, tipo: "gasto", recurrencia: "anual", estado: "confirmado", nota: "Ejemplo.", etiquetaEjemplo: true },
        { id: "fe-gas-administracion", categoria: "Administración", subcategoria: "Gestión", concepto: "Gestoría, legal, seguros, software, comunicación", importe: 12_000, tipo: "gasto", recurrencia: "anual", estado: "confirmado", nota: "Ejemplo.", etiquetaEjemplo: true },
        { id: "fe-gas-fondo-solidaridad", categoria: "Fondos", subcategoria: "Solidaridad", concepto: "Fondo salud/vivienda para socios en dificultad", importe: 7_000, tipo: "gasto", recurrencia: "anual", estado: "estimado", nota: "Ejemplo.", etiquetaEjemplo: true },
    ],
};

export function presupuestoPorComunidad(comunidad: PresupuestoComun["comunidad"]): PresupuestoComun | undefined {
    switch (comunidad) {
        case "semilla-del-sur":
            return presupuestoSemillaDelSur;
        case "fruto-norte":
            return presupuestoFrutoNorte;
        case "fruto-este":
            return presupuestoFrutoEste;
    }
}

export function totalIngresosComunidad(comunidad: PresupuestoComun["comunidad"]): number {
    return presupuestoPorComunidad(comunidad)?.totalIngresos ?? 0;
}

export function totalGastosComunidad(comunidad: PresupuestoComun["comunidad"]): number {
    return presupuestoPorComunidad(comunidad)?.totalGastos ?? 0;
}