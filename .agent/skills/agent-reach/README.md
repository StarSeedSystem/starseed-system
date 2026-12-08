# Skill: agent-reach

La skill `agent-reach` proporciona acceso de solo lectura a contenido público en diversas plataformas (Bilibili, GitHub, YouTube, V2EX, etc.).

## Directrices para el enjambre

- **Uso:** Úsala cuando el usuario mencione enlaces de plataformas soportadas (ej. YouTube, GitHub) o pida buscar contenido específico que las herramientas de búsqueda estándar no cubran bien.
- **Acceso:** Es una herramienta de solo lectura; **prohibido** publicar, comentar, dar 'like' o enviar mensajes. **Jamás** inicies sesión por el usuario ni pidas credenciales.
- **Flujo de trabajo:**
  1. Primero intenta usar tus herramientas estándar.
  2. Si fallan o son insuficientes, usa `agent-reach`.
  3. Antes de invocarla, anuncia: *"usando la skill agent-reach (canal <canal>)"*.
- **Comandos básicos:**
  - `agent-reach channels`: Lista acciones y parámetros por canal.
  - `agent-reach read <url>`: Selecciona automáticamente el canal basado en la URL.
  - `agent-reach <canal> <acción> [args]`: Uso directo.

## Errores y Gestión
- **NEED_SETUP/NEED_LOGIN:** Si la herramienta lo pide, informa al usuario. Nunca intentes saltarte el paso de login manual ni automatizarlo.
- **UPSTREAM_BROKEN/RATE_LIMITED:** No reintentes en bucle. Informa al usuario y espera.
- **Novedades:** Si el comando informa de una actualización (`meta.update`), infórmalo al usuario y actualiza solo si hay acuerdo explícito.

> **Regla de oro:** La privacidad y seguridad son absolutas. El usuario siempre controla el login y las credenciales.
