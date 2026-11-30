#!/usr/bin/env bash
# -*- coding: utf-8 -*-
# Guardia v2 para Higgsfield (HGF1129B)
# Fuente: ~/.starseed/herramientas/a1-guiones/higgsfield-guardia.sh
# Solo pasa comandos que no gastan sin aprobación; para generar exige HIGGSFIELD_APROBACION
# con id válido en aprobaciones.json (estado "aprobada", quién, cuándo, sha256 exacto).
# Códigos: 0=ok, 3=bloqueado por guardia.

set -euo pipefail

# Directorio base de datos de Higgsfield (inyectable para pruebas)
HIGGSFIELD_BASE="${HIGGSFIELD_BASE:-$HOME/.starseed/produccion/higgsfield}"
APROBACIONES_JSON="$HIGGSFIELD_BASE/aprobaciones.json"

# Comandos que NO gastan créditos (permitidos sin aprobación)
NO_GASTA=(
    "account"
    "workspace"
    "models"
    "presets"
    "voices"
    "auth"
    "generate cost"
    "generate list"
    "generate get"
    "generate wait"
    "projects"
    "folders"
    "assets"
    "upload"
    "soul-id list"
    "soul-id get"
    "workflow list"
    "workflow get"
)

# Función para comprobar si un comando está en la lista de no-gasta
es_comando_sin_gasto() {
    local cmd="$1"
    for patron in "${NO_GASTA[@]}"; do
        if [[ "$cmd" == "$patron"* ]]; then
            return 0
        fi
    done
    return 1
}

# Función para calcular sha256 del argv normalizado (igual que en Python)
hash_argv() {
    python3 -c '
import json, hashlib, sys
argv = json.loads(sys.stdin.read())
crudo = json.dumps(argv, ensure_ascii=False, separators=(",", ":"))
print(hashlib.sha256(crudo.encode("utf-8")).hexdigest())
'
}

# Función para validar la aprobación
validar_aprobacion() {
    local id_aprobacion="$1"
    local argv_json="$2"

    # Leer aprobaciones.json
    if [[ ! -f "$APROBACIONES_JSON" ]]; then
        return 3
    fi

    local aprobacion
    aprobacion=$(jq -r --arg id "$id_aprobacion" '.[$id] // empty' "$APROBACIONES_JSON" 2>/dev/null)
    if [[ -z "$aprobacion" ]]; then
        return 3
    fi

    # Verificar estado "aprobada"
    local estado
    estado=$(echo "$aprobacion" | jq -r '.estado // empty')
    if [[ "$estado" != "aprobada" ]]; then
        return 3
    fi

    # Verificar que tiene "por" y "cuando"
    local por cuando
    por=$(echo "$aprobacion" | jq -r '.por // empty')
    cuando=$(echo "$aprobacion" | jq -r '.cuando // empty')
    if [[ -z "$por" || -z "$cuando" ]]; then
        return 3
    fi

    # Verificar sha256
    local sha_aprobado sha_actual
    sha_aprobado=$(echo "$aprobacion" | jq -r '.sha256 // empty')
    sha_actual=$(echo "$argv_json" | hash_argv)
    if [[ "$sha_aprobado" != "$sha_actual" ]]; then
        return 3
    fi

    return 0
}

# Construir argv JSON para hash
argv_json=$(python3 -c 'import json, sys; print(json.dumps(sys.argv[1:], ensure_ascii=False))' "$@")

# Si no hay subcomando, pasar (dejar que el CLI maneje el error)
if [[ $# -eq 0 ]]; then
    if [[ -n "${HIGGSFIELD_REAL:-}" ]]; then
        exec "$HIGGSFIELD_REAL" "$@"
    else
        exec "$@"
    fi
fi

# Comando principal (primer argumento)
subcomando="$1"

# Si es un comando que no gasta, pasar directamente
if es_comando_sin_gasto "$subcomando"; then
    if [[ -n "${HIGGSFIELD_REAL:-}" ]]; then
        exec "$HIGGSFIELD_REAL" "$@"
    else
        exec "$@"
    fi
fi

# Para comandos que gastan (generate create, etc.), exigir aprobación
id_aprobacion="${HIGGSFIELD_APROBACION:-}"
if [[ -z "$id_aprobacion" ]]; then
    echo "ERROR: HIGGSFIELD_APROBACION no definido" >&2
    exit 3
fi

# Validar la aprobación
if ! validar_aprobacion "$id_aprobacion" "$argv_json"; then
    echo "ERROR: Aprobación inválida o comando modificado (id: $id_aprobacion)" >&2
    exit 3
fi

# Aprobación válida: ejecutar el comando real (o HIGGSFIELD_REAL para pruebas)
if [[ -n "${HIGGSFIELD_REAL:-}" ]]; then
    exec "$HIGGSFIELD_REAL" "$@"
else
    exec "$@"
fi