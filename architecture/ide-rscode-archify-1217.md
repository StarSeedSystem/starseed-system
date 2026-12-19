# Integración de RSCode y Archify en StarSeed OS (Ola LIB1217)

> **Fecha:** 2026-12-17 · **Estado:** plan de integración · **Contrato:** `architecture/repos-libreria-1217.md`

## 1. Propósito

Incorporar dos paquetes de código abierto preinstalados en la Biblioteca de StarSeed OS:

- **RSCode** (`rokartur/rscode`): editor de código multiplataforma escrito en Rust + Tauri, Apache-2.0.
- **Archify** (`tt-a1i/archify`): habilidad de agente para generar diagramas de arquitectura interactivos HTML, Apache-2.0.

Ambos vienen `preinstalar: "siempre"` en la tanda 1217, lo que significa que sus fichas aparecen en la Biblioteca al iniciar sesión y registran el enlace sin descargar ni ejecutar nada en el navegador.

## 2. RSCode — Editor de código nativo

### 2.1 Descripción

[rokartur/rscode](https://github.com/rokartur/rscode) — Visual Studio Code rebuilt in Rust, Apache-2.0. Editor de código nativo para macOS, Linux y Windows. Usa ajustes y extensiones de VS Code, pero corre como aplicación nativa independiente.

### 2.2 Integración en StarSeed OS

| Aspecto | Detalle |
|---|---|
| **Tipo** | `kind: "tool"` (paquete funcional, no se ejecuta en el navegador) |
| **Ruta de instalación** | `registerInstalled` + `saveLinkEntry` — solo guarda la ficha y el enlace `externalUrl` |
| **Acción** | `action: "external"` — abre la URL de GitHub/la app instalada en el SO |
| **Efecto** | `efecto: "FUNCIONAL"` — código libre, cero costo de ejecución en el OS |
| **No compatible** | No corre dentro de una web: es una app de escritorio independiente |
| **Requisitos** | Rust + Tauri; binarios para macOS (Apple Silicon/Intel), Linux (AppImage/.deb/.rpm), Windows (MSI) |
| **Licencia** | Apache-2.0 (verificada el 2026-12-17) |

### 2.3 Flujo de instalación

1. El usuario entra a Biblioteca → "RSCode · Editor de código open source"
2. Pulsar "Instalar": el sistema guarda la ficha en `starseed.library.installed.v1` y registra el enlace en `starseed.library.links.v1`
3. No se descarga ni ejecuta nada en el navegador: la instalación real la hacen los nodos de MetaGenesis según `architecture/repos-libreria-1217.md`
4. El usuario puede abrir el editor desde Biblioteca o acceder al repositorio en GitHub

### 2.4 Uso en el ecosistema

- RSCode se usa como editor de código cuando el usuario necesita editar archivos en modo escritorio
- Se integra con el flujo de trabajo de agentes: un agente puede sugerir "abrir RSCode" para editar un archivo
- Compatible con ajustes y extensiones de VS Code, pero corre nativo en el SO

## 3. Archify — Habilidad de agente para diagramas

### 3.1 Descripción

[tt-a1i/archify](https://github.com/tt-a1i/archify) — Convierte ideas, planes o código en diagramas interactivos HTML. Apache-2.0. Genera diagramas C4, secuencia, flujo y despliegue desde descripciones en lenguaje natural.

### 3.2 Integración en StarSeed OS

| Aspecto | Detalle |
|---|---|
| **Tipo** | `kind: "tool"` (skill de agente, no servidor web) |
| **Ruta de instalación** | `registerInstalled` + `saveLinkEntry` — solo guarda la ficha y el enlace |
| **Acción** | `action: "external"` — abre `https://github.com/tt-a1i/archify`; la skill se registra en Aurora |
| **Efecto** | `efecto: "HERRAMIENTA-AGENTE"` — habilidad de agente, efecto local, cero costo de servidor |
| **Habilitada** | `claude: "skill"` — se registra como skill de Aurora para su uso en agentes |
| **Requisitos** | Python 3.10+; funciona como skill de agente (no requiere servidor) |
| **Licencia** | Apache-2.0 (verificada el 2026-12-17) |

### 3.3 Flujo de instalación

1. El usuario entra a Biblioteca → "Archify · Habilidad de agentes para generar diagramas de arquitectura"
2. Pulsar "Instalar": el sistema guarda la ficha en `starseed.library.installed.v1` y registra el enlace
3. Se registra la skill `archify` en el catálogo de habilidades de Aurora
4. El agente puede invocar `archify` para generar diagramas a partir de descripciones

### 3.4 Uso en el ecosistema

- Archify se usa como skill de agente: un agente puede decir "genera un diagrama C4 de esta arquitectura" y Archify produce HTML interactivo
- Los diagramas generados se pueden incrustar en la Biblioteca, mapas de MetaGenesis, o cualquier superficie del OS
- Se integra con el panel de agentes de Astraura 1.58 y la vista de mapas del OS
- Los diagramas son código estático HTML: no requiere ejecución en el navegador para renderizarse

## 4. Dónde quedan en la Biblioteca

Ambos paquetes están en la sección `ola-1217` de las tags y tienen `preinstalar: "siempre"`, lo que significa que aparecen automáticamente en la Biblioteca de todo usuario que actualice tras la tanda 1217.

- **RSCode**: `id: "lib-rokartur-rscode"`, grupo `infra`, tags: `[infra, metagenesis, libreria, referencias, ola-1217]`
- **Archify**: `id: "lib-tt-a1i-archify"`, grupo `agentes`, tags: `[agentes, metagenesis, libreria, referencias, diagramas, ola-1217]`

## 5. Limitaciones

- RSCode: **no corre dentro de una web** — es una aplicación de escritorio nativa. En entornos solo web (Android, PWA), el usuario accede al enlace de GitHub.
- Archify: **skill de agente only** — no se ejecuta como servicio standalone; se invoca desde un agente Aurora con la skill registrada.
- Ambos: instalación honesta — `registerInstalled` + `saveLinkEntry`, sin ejecución en el navegador, cero créditos gastados.

## 6. Próximos pasos (cola de seguimiento)

Ver `starseed_memory_root/olas/cola-ide-rscode-archify-1217.json` para tareas pequeñas de seguimiento.