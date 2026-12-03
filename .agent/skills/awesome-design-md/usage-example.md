# Ejemplo de uso de awesome-design-md en el enjambre

Este archivo muestra cómo los agentes pueden usar la skill `awesome-design-md` en la práctica.

## Escenario: Crear brief para tarea DSN1025B

```bash
# 1. Director de diseño solicita usar la skill
starseed-puente decir "usar awesome-design-md para brief DSN1025B" --de astra --tipo hecho

# 2. Agente lee el INDICE.md y elige 2-3 carpetas por categoría
#    Ejemplo: eleccion "linear.app" (para patrón de navegación) y "notion" (para panel de datos)

# 3. Agente lee los DESIGN.md de esas carpetas (solo lectura HTTPS, sin clonar)
#    - linear.app: patrón de navegación ultra-minimal con acento morado
#    - notion: patrón de espacio en blanco con jerarquía serif-sans

# 4. Agente escribe lecturas breves (máx. 120 palabras cada una):
#    ### linear.app
#    - **Qué resuelve**: navegación densa sin ruido, descubrimiento rápido de funciones
#    - **Cómo**: barra lateral izquierda, labels cortos, acento morado (#6b01c2) en CTAs
#    - **Por qué funciona**: ultra-minimal reduce carga cognitiva
#    - **En StarSeed**: traducir acento morado al token `paleta[]` con rol "anchor" 
#    - **No tomar**: código de marca lineal, solo patrón de barra lateral

#    ### notion
#    - **Qué resuelve**: panel de datos con mucha información y aún así legible
#    - **Cómo**: tarjetas superpuestas, jerarquía serif para títulos, espacio generoso entre secciones
#    - **Por qué funciona**: serifs guían el ojo, espaciado evita saturación
#    - **En StarSeed**: mapear a `alma.adjetivos` → "translucido, cardinal"
#    - **No tomar**: fuentes propietarias de Notion, solo concepto de tarjetas superpuestas

# 5. Agente traduce decisiones al ADN de StarSeed actual (starseed-os/dna.json):
#    - Acento morado → token paleta con rol "anchor" (aunque en StarSeed el anchor es carmesí)
#    - Espacio en blanco → `espacio` en Layout Principles con ritmo adaptativo
#    - Tarjetas superpuestas → `firmas[]` con jugada "paneles cardinales entran desde perimetro"

# 6. Resultado: brief enriquecido guardado en la tarea DSN1025B
```

## Flujo de trabajo típico

```mermaid
flowchart TD
    A[Inicia tarea de diseño] --> B{¿Necesita patrones?}
    B -->|Sí| C[Usar starseed-puente para awesome-design-md]
    B -->|No| D[Usar ADN directo]
    C --> E[Leer INDICE.md por categoría]
    E --> F[Seleccionar 1-3 marcas]
    F --> G[Leer DESIGN.md (solo HTTPS)]
    G --> H[Escribir lectura breve]
    H --> I[Traducir a tokens ADN]
    I --> J[Enriquecer brief/o DESIGN.md]
    J --> K[Validar con check.py]
    K -->|Aprobado| L[Integrar en tarea]
    K -->|Rechazado| M[Ajustar traducciones]
```

## Casos de uso en agentes

### Agente de referencias (architecture/agente-referencias-diseno.md)

- Consultar `awesome-design-md` cuando un usuario pide "¿cómo se diseña un formulario denso?"
- Leer 2-3 marcas de categorías diferentes
- Devolver: resumen + traducciones al ADN + advertencias de marca

### Astraura (capacidad design-md)

- Responder "escribe el DESIGN.md de este contexto"
- Usar formato numerado con correspondencia al ADN
- Entregar como tarjeta, resumen o completa según necesidad

### Director de diseño (scripts/puente/diseno_brief.py)

- Invocar skill al iniciar briefs DSN1025B, DSN1025C
- Añadir "patrones de referencia" sección al brief
- Verificar que no hay hexadecimales de marca ajena

## Buenas prácticas recordatorias

- ✅ **Máximo 3 marcas por consulta** (archivos pesan KB)
- ✅ **Siempre HTTPS, nunca clone** (regla 5 de SKILL.md)
- ✅ **Traducir patrones, no copiar identidad** (regla 2 de SKILL.md)
- ✅ **Usar tokens del ADN** (dna.json, no hex codes sueltos)
- ✅ **Declara origen y fecha** en todo DESIGN.md propio
- ✅ **Verifica con check.py** antes de integrar