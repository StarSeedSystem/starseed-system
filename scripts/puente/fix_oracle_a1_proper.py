import ast
import sys

with open('oracle_a1.py', 'r') as f:
    source = f.read()

tree = ast.parse(source)

# Find the class Nodo and all module-level functions
class_nodo = None
module_functions = []
module_constants = []

for node in tree.body:
    if isinstance(node, ast.ClassDef) and node.name == 'Nodo':
        class_nodo = node
    elif isinstance(node, ast.FunctionDef):
        module_functions.append(node)
    elif isinstance(node, ast.Assign):
        # Module-level constants
        module_constants.append(node)

print(f"Found class Nodo with {len(class_nodo.body)} body items")
print(f"Found {len(module_functions)} module functions")
print(f"Found {len(module_constants)} module constants")

# The module functions that should stay at module level (pure functions)
pure_function_names = {
    'orquestador_para', 'colas_pendientes', 'esperando_reintento', 'tras_checkout_fallido',
    'cerrojo_git_abandonado', 'cola_de_commit', 'entrantes_pendientes', 'tareas_de_entrante',
    'bundle_por_importar', 'objetivo_guardian', 'guardian_toca', 'pesado_ajeno', '_pid_vivo',
    'pesado_ocupado', 'pantalla_pide_turno_en', 'pantalla_pide_turno', 'maquina_para_otro',
    'murio_por_memoria', 'resumen_paso', 'nombres_entrega', 'entregas_viejas', 'worktrees_a_quitar',
    'carga_por_hora', 'calidad_respuesta', 'resumen_modelos_ollama', 'en_franja_nocturna',
    'capas_encendidas_entrada', 'trabajadores_para', 'sin_secretos',
    '_git', '_git_vivos', 'sha_y_fecha', '_leer', '_escribir', '_entorno',
    '_memoria_libre_mb', '_build_cabe_en_memoria', 'main'
}

# The constants that should stay at module level
constant_names = {
    'HOME', 'RAIZ', 'ESTADO_DIR', 'ORQUESTADOR', 'LOGS', 'ARCHIVO_OLAS', 'PREFIJO_COLA',
    'PREFIJO_ENTREGA', 'BANDEJA', 'PREFIJO_BANDEJA', 'RE_ENTRANTE', 'RE_ID_TAREA',
    'ENTRADA_MAIN', 'REF_MAIN_MAC', 'TRABAJADORES', 'MINUTOS_COLA', 'GUARDIAN_CADA_S',
    'GUARDIAN_MIN_S', 'SONDEO_S', 'REINTENTOS_CHECKOUT', 'ESPERA_CHECKOUT_S',
    'CERROJO_GIT_VIEJO_S', 'DIAS_ENTREGAS', 'DEJAR_ARCHIVO_OLAS', 'HOST_ARCHIVO',
    'CLAVE_BITNET', 'MODELO_BITNET', 'CALIDAD_CADA_S', 'HEAP_TSC_GUARDIAN', 'PASOS_GUARDIAN',
    'PESADO', 'MARCA_TURNO_PANTALLA', 'GOBERNADOR', 'UNIDAD_COLIBRI', 'AUTOMEJORA_CONFIG',
    'FRANJA_NOCTURNA_INI', 'FRANJA_NOCTURNA_FIN', 'UMBRAL_BUILD_MB'
}

# Also need to keep the try/import for modelo_privado_a1
# And the imports

# Now, the issue is that the source has methods at module level with 4-space indent
# that should be in the class. These are not in the AST because they're syntactically
# at module level but with wrong indentation.

# Let's use a different approach: parse the raw lines and restructure
print("Using line-based approach...")

with open('oracle_a1.py', 'r') as f:
    lines = f.readlines()

# Find key line numbers
class_start = None
class_end = None  # where class currently ends (after _mem_pct)
main_start = None
method_block_start = None
method_block_end = None

for i, line in enumerate(lines):
    stripped = line.strip()
    if stripped == 'class Nodo:' and class_start is None:
        class_start = i
    elif stripped == 'def main(argv):' and main_start is None:
        main_start = i
    elif stripped.startswith('@staticmethod') and 'def _memoria_servicio_mb' in lines[i+1] if i+1 < len(lines) else False:
        if method_block_start is None:
            method_block_start = i
    elif stripped == 'def main(argv):' and method_block_start is not None and method_block_end is None:
        method_block_end = i

# Find where class currently ends (first non-indented line after class_start that's not empty)
for i in range(class_start + 1, len(lines)):
    if lines[i].strip() == '':
        continue
    if not (lines[i].startswith(' ') or lines[i].startswith('\t')):
        class_end = i
        break

print(f"Class starts at line {class_start + 1}")
print(f"Class currently ends at line {class_end + 1}")
print(f"Method block at lines {method_block_start + 1} to {method_block_end}")
print(f"Main starts at line {main_start + 1}")

# The module-level functions _memoria_libre_mb, _build_cabe_en_memoria and UMBRAL_BUILD_MB
# are between class_end and method_block_start
# Let's verify
for i in range(class_end, method_block_start):
    if lines[i].strip() and not lines[i].startswith(' '):
        print(f"  Module level at line {i+1}: {lines[i].strip()[:80]}")

# Now, the structure should be:
# 1. Imports and constants (before class)
# 2. Pure module functions (before class)
# 3. _memoria_libre_mb, _build_cabe_en_memoria, UMBRAL_BUILD_MB (before class)
# 4. Class Nodo with ALL methods
# 5. main function

# Extract the method block (lines that should be in class)
method_block = lines[method_block_start:method_block_end]

# The method block currently has 4-space indentation (module level but indented)
# We need to convert to 8-space for method bodies, 4-space for defs/decorators
# Actually, the method block lines start with 4 spaces. Let's check:
print(f"First method block line: {repr(method_block[0][:20])}")

# Remove method block from current position
new_lines = lines[:method_block_start] + lines[method_block_end:]

# Adjust class_end since we removed lines before it
if class_end > method_block_start:
    class_end -= (method_block_end - method_block_start)

# Now insert method block inside class at class_end
# But first, we need to fix indentation of method_block:
# - Lines with 4-space indent that are decorators/defs/comments -> keep 4-space (relative to class = 4-space from file start)
# - Lines with 8-space indent (method bodies) -> 8-space from file start
# The method_block currently has 4-space for everything at module level
# Wait, let's check the actual indentation

# Actually, the method block at module level has 4-space indent for defs and 8-space for bodies
# When we move it inside class, defs should have 4-space, bodies 8-space
# So the relative indentation stays the same! We just need to ensure the block is placed inside class.

# But the method_block was at module level with 4-space indent. When placed inside class,
# the 4-space becomes relative to class (so 4-space from file start = correct for class member)
# The 8-space becomes 8-space from file start = correct for method body.

# So we just need to insert it at class_end without changing indentation!

# However, there might be blank lines at start/end of method_block
# Let's insert
new_lines = new_lines[:class_end] + method_block + new_lines[class_end:]

# Now we need to remove the duplicate _memoria_libre_mb, _build_cabe_en_memoria, UMBRAL_BUILD_MB
# that are between the old class_end and method_block_start (now shifted)
# Find them in new_lines
# They are at the position where class_end was originally
# Let's find UMBRAL_BUILD_MB in new_lines
umbr_idx = None
for i, line in enumerate(new_lines):
    if 'UMBRAL_BUILD_MB = 5120 + 1536' in line:
        umbr_idx = i
        break

if umbr_idx is not None:
    # Find the end of _build_cabe_en_memoria
    end_idx = None
    for i in range(umbr_idx, len(new_lines)):
        if new_lines[i].strip() == 'def main(argv):':
            end_idx = i
            break
        if i > umbr_idx and new_lines[i].strip() == '' and new_lines[i-1].strip() == '':
            # Check if next non-empty is class or main
            for j in range(i+1, len(new_lines)):
                if new_lines[j].strip():
                    if new_lines[j].strip().startswith('class ') or new_lines[j].strip().startswith('def main'):
                        end_idx = i
                        break
            if end_idx:
                break
    if end_idx:
        print(f"Removing duplicate module functions at lines {umbr_idx+1} to {end_idx}")
        # But keep the ones that are before the class!
        # Check if umbr_idx is before class_start
        if umbr_idx < class_start:
            print("UMBRAL is before class, keeping")
        else:
            # Remove from umbr_idx to end_idx
            new_lines = new_lines[:umbr_idx] + new_lines[end_idx:]
            print("Removed duplicate")

# Write back
with open('oracle_a1.py', 'w') as f:
    f.writelines(new_lines)

print("Done!")
