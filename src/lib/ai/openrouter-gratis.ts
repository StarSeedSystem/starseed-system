/**
 * Utilidades para el acceso comunitario a modelos :free de OpenRouter.
 * La clave compartida SOLO permite modelos de coste 0.
 */

/** ¿Es un modelo de coste 0 permitido por la clave compartida? */
export function isFreeModel(model: unknown): model is string {
  return (
    typeof model === "string" &&
    (model === "openrouter/free" || (model.length > 5 && model.endsWith(":free")))
  );
}
