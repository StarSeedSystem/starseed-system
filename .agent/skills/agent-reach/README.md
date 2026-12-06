# Skill: agent-reach

La skill `agent-reach` permite al enjambre realizar búsquedas web y lecturas de contenido de forma gratuita y descentralizada, utilizando la herramienta `agent-reach` (CLI).

## Ejemplo de uso

Para realizar una búsqueda web:

```typescript
import { web_search } from "@/lib/integrations/clients/agent-reach";

const resultado = await web_search({}, { q: "StarSeed OS" });
if (resultado.ok) {
  console.log(resultado.data.items);
} else {
  console.error(resultado.error);
}
```

Para leer una página web:

```typescript
import { read_web } from "@/lib/integrations/clients/agent-reach";

const contenido = await read_web({}, { url: "https://starseed-os.vercel.app" });
```

## Reglas de área

- Gratis primero: se deben usar las funciones del cliente de `agent-reach` (`web_search`, `read_web`, `read_youtube`, `read_github`).
- Sin sesiones iniciadas: esta herramienta solo soporta canales públicos (R1).
- Bloqueo de SSRF: no se permiten hosts locales, privados o internos.
