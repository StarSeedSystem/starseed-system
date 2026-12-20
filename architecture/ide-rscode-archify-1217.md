# Plan IDE1217P — RSCode y Archify en StarSeed OS

> Maggasukha (17-12): instalar RSCode (editor VS Code en Rust, Apache-2.0) y
> Archify (habilidad de agentes para diagramas HTML, Apache-2.0) preinstalados
> en la Biblioteca de StarSeed OS. Plan honesto: qué se integra, cómo, qué no
> se puede. Cola: starseed_memory_root/olas/cola-ide-rscode-archify-1217.json.

## 1 · RSCode (rokartur/rscode) — editor de código, Apache-2.0

**Qué es:** «Visual Studio Code, rebuilt in Rust». App nativa de escritorio
(macOS Apple Silicon/Intel, Linux AppImage/.deb/.rpm, Windows MSI) en Rust +
Tauri, con LSP, Git, terminal integrada y extensiones/ajustes de VS Code.
**Licencia:** Apache-2.0 (verificada 2026-12-17). **Tamaño:** binarios
~100–200 MB; sin dependencias de nube.

**Integración en StarSeed OS:**
- Escritorio (macOS/Linux/Windows): RSCode como app nativa que se abre desde el
  OmniDock / App Launcher de StarSeed. La Biblioteca ya registra la ficha
  `lib-rokartur-rscode` (preinstalada: cero descarga, cero ejecución; registra
  el enlace y abre el binario local).
- Web / Android: RSCode **no corre dentro del navegador**. Allí se ofrece un
  editor web compatible con los ajustes y extensiones de VS Code (no es RSCode)
  para editar lienzos, Astraura, Protomolécula y cualquier capa pública o
  privada desde el código.

## 2 · Archify (tt-a1i/archify) — habilidad de agentes y diagramas, Apache-2.0

**Qué es:** convierte ideas, planes o código en diagramas interactivos HTML
(C4, secuencia, flujo, despliegue) desde lenguaje natural. Python 3.10+,
funciona como skill de agente sin servidor.
**Licencia:** Apache-2.0 (verificada 2026-12-17). **Tamaño:** módulo ligero,
sin dependencias de nube.

**Integración en StarSeed OS:**
- Skill preinstalada de Aurora y del enjambre (`lib-tt-a1i-archify`,
  `corre_aqui: true`, `claude: skill`).
- Vista de diagramas en la Biblioteca para cualquier archivo y en los mapas de
  MetaGenesis (canvas, flujo de dependencias, topología de capas).

## 3 · Qué NO se puede (honestidad radical)

- RSCode no corre dentro de una web ni del navegador del OS: solo app nativa.
- Instalar en la Biblioteca solo registra la ficha y el enlace; la instalación
  real (binario / skill) la hace cada nodo de MetaGenesis según su plataforma.

## 4 · Cola de seguimiento

`starseed_memory_root/olas/cola-ide-rscode-archify-1217.json`: tareas pequeñas
(≤ 3 archivos, con pruebas).
