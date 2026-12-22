import re

with open('oracle_a1.py', 'r') as f:
    content = f.read()

# The file has this structure:
# 1. Imports and constants (lines 1-132)
# 2. Pure decision functions (lines 133-600)
# 3. Module-level _memoria_libre_mb, _build_cabe_en_memoria, UMBRAL_BUILD_MB (lines 603-628)
# 4. Class Nodo starts at line 560 but ends at line 600 (only 3 methods)
# 5. Methods that should be in class (lines 631-1266) at module level with 4-space indent
# 6. main function (lines 1269-1285)

# Strategy:
# 1. Extract the module-level functions _memoria_libre_mb, _build_cabe_en_memoria, UMBRAL_BUILD_MB
# 2. Move them before the class (after the pure decision functions)
# 3. Indent all the class methods (currently at lines 631-1266) by 4 more spaces
# 4. Remove the duplicate module-level definitions

# Find the class definition
class_start = content.find('class Nodo:')
if class_start == -1:
    print("Class Nodo not found")
    exit(1)

# Find the end of the pure decision functions (before the class)
# The class starts at line 560, but the pure functions end around line 558
# Let's find the last pure function before the class
# Looking for the pattern: the class is preceded by blank lines and _entorno function

# Find _entorno function end (last pure function before class)
entorno_end = content.rfind('return e\n\n\nclass Nodo:')
if entorno_end == -1:
    # Try alternative
    entorno_end = content.rfind('return e\n\nclass Nodo:')
if entorno_end == -1:
    print("Could not find insertion point")
    exit(1)

insert_pos = entorno_end + len('return e\n\n')

# Extract the module-level functions that are between the class start and the method block
# They are at lines 603-628 in original: UMBRAL_BUILD_MB, _memoria_libre_mb, _build_cabe_en_memoria
# Find them in the content
umbr_start = content.find('UMBRAL_BUILD_MB = 5120 + 1536')
if umbr_start == -1:
    print("UMBRAL_BUILD_MB not found")
    exit(1)

# Find the end of _build_cabe_en_memoria
build_end = content.find('\n\n\n    @staticmethod\n    def _memoria_servicio_mb', umbr_start)
if build_end == -1:
    print("Could not find end of module-level functions")
    exit(1)

module_level_code = content[umbr_start:build_end]
print(f"Extracted module-level code ({len(module_level_code)} chars)")

# Remove the module-level code from its current position
content = content[:umbr_start] + content[build_end:]

# Insert the module-level code before the class
content = content[:insert_pos] + module_level_code + '\n\n' + content[insert_pos:]

# Now find the class methods that are at module level (they start with 4 spaces + @staticmethod or 4 spaces + def)
# They begin after the class originally ended
# Find the start of the method block: "    @staticmethod\n    def _memoria_servicio_mb"
method_block_start = content.find('    @staticmethod\n    def _memoria_servicio_mb')
if method_block_start == -1:
    print("Method block start not found")
    exit(1)

# Find the end of the method block: before "def main(argv):"
method_block_end = content.find('\n\ndef main(argv):', method_block_start)
if method_block_end == -1:
    print("Method block end not found")
    exit(1)

method_block = content[method_block_start:method_block_end]
print(f"Extracted method block ({len(method_block)} chars)")

# Indent the method block by 4 more spaces
indented_method_block = ''
for line in method_block.split('\n'):
    if line.strip() == '':
        indented_method_block += '\n'
    else:
        indented_method_block += '    ' + line + '\n'

# Replace the method block with indented version
content = content[:method_block_start] + indented_method_block + content[method_block_end:]

# Write the fixed file
with open('oracle_a1.py', 'w') as f:
    f.write(content)

print("File fixed successfully")
