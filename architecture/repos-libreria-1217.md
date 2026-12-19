# Tanda 1217 · RSCode, Archify y Freefall preinstalados en la Biblioteca

Contrato de la Ola LIB1217. Léelo antes de tocar cualquier ficha, instalación o cableado de esta tanda.
Datos: `config/repos-libreria-1217.json` (3 fichas). Fecha: 17-12-2026 (dirección, a petición de Maggasukha).

## 1. Qué pidió Maggasukha

Añadir tres herramientas al catálogo de la Biblioteca, **preinstaladas y autoactualizables**:

- **RSCode** (`rokartur/rscode`): editor de código open source multiplataforma (macOS/Linux/Windows), Rust + Tauri, Apache-2.0.
- **Archify** (`tt-a1i/archify`): habilidad de agentes para generar diagramas de arquitectura (C4, secuencia, flujo, despliegue), Python 3.10+, Apache-2.0.
- **Freefall** (`walidboulanouar/freefall`): cerebro del control directo de Astraura, MIT, **preinstalado como módulo de Astraura y de la Protomolécula y autoactualizable por releases**.

El contrato del control directo de Astraura (Freefall) es `architecture/control-directo-freefall-1217.md`; esta tanda solo
mete su ficha en la Librería.

## 2. Verificación (17-12-2026, API autenticada de GitHub)

Nombre canónico, archivado, licencia y último commit comprobados con `gh api` para los tres repos:

| Repo | Licencia | Uso en StarSeed OS |
|---|---|---|
| `rokartur/rscode` | Apache-2.0 | Referencia de editor; el OS ya escribe con sus IDE. |
| `tt-a1i/archify` | Apache-2.0 | Habilidad de agentes y del enjambre para diagramas. |
| `walidboulanouar/freefall` | MIT | **Motor alternativo** del control directo en Mac y Linux (`freefall serve` apuntado a los modelos locales de StarSeed) y **servidor MCP** para los directores. El control directo nativo es la integración principal (contrato `architecture/control-directo-freefall-1217.md`). |

Plataformas reales de Freefall (§2 del contrato): app de macOS 14+ **sin firmar** («Abrir de todos modos» + permisos de
Accesibilidad y Grabación de pantalla), Linux x86_64 **solo en vista previa**, cerebro en Python 3.11+, servidor MCP.
Sin Android ni Windows. Controla un solo equipo, con un planificador cada vez. Nada simulado: lo que no corre aquí se
declara en `payload.corre_aqui: false` y en `payload.aviso`.

## 3. Cómo entran en la Librería (3 fichas)

- Mismo contrato que las tandas 1025–1213: instalar en la Librería **solo registra la ficha y el enlace**; nada se
  descarga ni se ejecuta en la neurona del usuario. Autoactualización por `canal: "commits"` contra GitHub
  (`/api/library/actualizaciones`).
- Las 3 fichas entran con `preinstalar: "siempre"` (licencia libre, ficha ligera, sin descarga) y la siembra
  (`defaults-seed.ts`) las ofrece por defecto.
- Importación **estática** del JSON en `repos-1217.ts` (poco peso, igual que las tandas 1025–1104): módulo puro, sin
  `node:fs` ni `node:*`, sin `"use client"`, compartido por `packages.ts` (cliente) y la ruta de actualizaciones (servidor).
- Los ids de siembra salen del propio módulo (`IDS_SIEMBRA_1217`, como la tanda 1217 previa); el JSON no necesita módulo
  aparte de ids por su tamaño.

## 4. Tareas

LIB1217B añade Freefall a la tanda con su ficha y su prueba. Cada tarea ≤ 3 archivos y ≤ 120 líneas nuevas o cambiadas
por archivo.
