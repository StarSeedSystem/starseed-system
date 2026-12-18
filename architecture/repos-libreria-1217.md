# Tanda 1217 · walidboulanouar/freefall preinstalado (Freefall) y funciones del dock

Contrato de la Ola LIB1217. Léelo antes de tocar cualquier ficha, instalación o cableado de esta tanda.
Datos: `config/repos-libreria-1217.json`. Fecha: 17-12-2026 (petición de Maggasukha).

## 1. Qué pidió Maggasukha

Freefall (github.com/walidboulanouar/freefall) debe estar en la Librería: preinstalado, autoactualizable y modificable por caso. Freefall es el motor de control directo de Astraura: permite controlar el equipo de forma directa e instantánea desde la orbe.

Además, se añaden RSCode (editor de código) y Archify (habilidad de agentes para diagramas) como fichas preinstaladas relacionadas.

## 2. Verificación

- **freefall**: repo verificado en GitHub, licencia MIT, activo.
- **RSCode**: repo verificado en GitHub, licencia Apache-2.0, activo con ★1.2k+.
- **Archify**: repo verificado en GitHub, licencia Apache-2.0, activo.

## 3. Cómo entra en la Librería

- Mismo contrato que las tandas 1025–1213: instalar en la Librería **solo registra la ficha y el enlace**; nada se descarga ni se ejecuta en la neurona del usuario.
- Autoactualización por `canal: "commits"` contra GitHub (`/api/library/actualizaciones`).
- Las 3 fichas son `preinstalar: "siempre"` porque son LSP/Apache-2.0 compatibles con la red gratuita de Astraura.

## 4. Fichas incluidas

| Repo | Nombre | Grupo | Licencia | Preinstalar |
|---|---|---|---|---|
| walidboulanouar/freefall | Freefall | agentes | MIT | siempre |
| rokartur/rscode | RSCode | infra | Apache-2.0 | siempre |
| tt-a1i/archify | Archify | agentes | Apache-2.0 | siempre |

## 5. Tareas

LIB1217A módulo perezoso de la tanda (`repos-1217.ts`) · LIB1217B la Librería y actualizaciones (`packages.ts`, `actualizaciones.ts`) · LIB1217C siembra de las 3 «siempre» (`defaults-seed.ts`) · LIB1217D integración en defaults-seed.ts. Cada una ≤ 3 archivos y ≤ 120 líneas por archivo.

## 6. Uso en StarSeed OS

- **Freefall**: motor de control directo de Astraura, integra los permisos de accesibilidad y grabación de pantalla del OS. Skill disponible para Aurora y el enjambre.
- **RSCode**: editor de código open source, preinstalado pero sin ejecutar (requiere instalación por el usuario).
- **Archify**: habilidad de agente para generar diagramas de arquitectura (C4, secuencia, flujo, despliegue). Skill disponible para Aurora y el enjambre.