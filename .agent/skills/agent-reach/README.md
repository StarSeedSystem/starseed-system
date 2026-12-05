# Documentación de la skill 'agent-reach'

La skill `agent-reach` proporciona capacidades de búsqueda y lectura web seguras para el enjambre, utilizando un CLI local proxyado a través de `/api/agent-reach`.

## Capacidades Disponibles
- `web-search`: Búsqueda web (alias: `search`)
- `read-web`: Lectura de páginas web (alias: `web`, `rss`)
- `youtube-transcript`: Transcripción de YouTube (alias: `youtube`)
- `github-read`: Lectura de repositorios/archivos de GitHub (alias: `github`)
- `health`: Comprobación de estado del servicio

## Reglas de Seguridad
- Se utiliza SSRF y validación de argumentos para prevenir acceso a recursos privados o internos (metadatos de nube, localhost).
- Las capacidades que requieren sesión (Reddit, X) están deshabilitadas por defecto (`STARSEED_AGENT_REACH_LOGIN=1` requerido).
- El acceso está limitado por rate-limiting: 30 peticiones por minuto.
- El binario (`agent-reach`) debe estar instalado en `~/.local/bin/` o `/usr/local/bin/`.

## Integración
- Cliente: `src/lib/integrations/clients/agent-reach.ts`
- Comandos y validaciones: `src/lib/integrations/agent-reach-comandos.ts`
- Ruta del proxy: `src/app/api/agent-reach/[capability]/route.ts`

Para utilizar una capacidad, el cliente envía un POST a `/api/agent-reach/<capacidad>` con el cuerpo requerido (e.g., `q` para `web-search`, `url` para `read-web`).
