# Awesome Design-md · Biblioteca de referencias de diseño

## ¿Qué es?

Esta skill es una **biblioteca de lectura** de 84 análisis de interfaces reales, escritos para que un agente de diseño los entienda. Sirve para dos propósitos:

1. **Aprender patrones**: ver cómo resuelve una navegación, panel de datos, formulario, héroe u otro elemento común
2. **Crear DESIGN.md**: escribir el sistema de diseño de un contexto de StarSeed

## Instalación

La skill ya está registrada en el sistema como `awesome-design-md`. Se activa automáticamente como capacidad `design-md` con:

- **Tarjeta** (≤ 60 palabras) para Needle y BitNet
- **Resumen** (≤ 120 palabras) para Bonsai pequeño
- **Ruta completa** para capas profunda y nube

## Ejemplo de prompt

```text
Analiza cómo resuelve una tabla densa sin ruido el sitio de Supabase y escribe el DESIGN.md de Genesis.
```

```text
Escribe el DESIGN.md para el contexto "Salas" de StarSeed usando el formato numerado.
```

## Estructura de la skill

```text
awesome-design-md/
├── SKILL.md           — Instrucciones principales y flujo de trabajo
├── README.md          — Este archivo
└── examples/          — Ejemplos de DESIGN.md generados
    └── DESIGN.md      — Ejemplo completo para contexto nuevo
```

## ¿Cómo funciona?

### Modo A: leer referencias

1. Abre `vendor/habilidades/awesome-design-md/INDICE.md` y elige 1-3 carpetas por categoría
2. Descarga los `DESIGN.md` de esas referencias (máximo 3)
3. Anota: qué problema resuelven, cómo lo hacen, por qué funciona, cómo se traduce al ADN del contexto

### Modo B: escribir DESIGN.md de un contexto

Usa el formato numerado (9 secciones):

1. Visual Theme & Atmosphere
2. Color Palette & Roles
3. Typography Rules
4. Component Stylings
5. Layout Principles
6. Depth & Elevation
7. Do's and Don'ts
8. Responsive Behavior
9. Agent Prompt Guide

**Fuente de verdad**: el ADN del contexto (`memory/diseno/adn/<contexto>/dna.json`). Los colores llevan nombre descriptivo, no hexadecimales sueltos.

## Reglas clave

- **Solo lectura** de los DESIGN.md ajenos
- **No copias** la identidad de marca (colores exactos, fuentes propietarias)
- **Traduce** al ADN del contexto con tokens existentes
- **Máximo 3 lecturas** por consulta

## Licencia

MIT License — VoltAgent/awesome-design-md (github.com/VoltAgent/awesome-design-md)

## Véase también

- `.agent/skills/design-md` — Para generar DESIGN.md desde proyectos Stitch
- `memory/diseno/identidades.md` — Identidades visuales por contexto
- `memory/diseno/armonia.md` — Proporciones y geometría sagrada