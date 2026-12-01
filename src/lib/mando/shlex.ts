/**
 * shlex.split simple para Node (sin dependencias externas).
 * Divide una cadena de comandos respetando comillas y escapes.
 */

export function shlexSplit(s: string): string[] {
    const resultado: string[] = [];
    let actual = "";
    let enComillas: '"' | "'" | null = null;
    let escape = false;

    for (let i = 0; i < s.length; i++) {
        const c = s[i];

        if (escape) {
            actual += c;
            escape = false;
            continue;
        }

        if (c === "\\") {
            escape = true;
            continue;
        }

        if ((c === '"' || c === "'") && !enComillas) {
            enComillas = c;
            continue;
        }

        if (c === enComillas) {
            enComillas = null;
            continue;
        }

        if (c === " " && !enComillas) {
            if (actual) {
                resultado.push(actual);
                actual = "";
            }
            continue;
        }

        actual += c;
    }

    if (actual) resultado.push(actual);
    return resultado;
}