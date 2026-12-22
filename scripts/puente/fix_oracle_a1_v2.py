with open('oracle_a1.py', 'r') as f:
    lines = f.readlines()

# Find the class Nodo definition
class_start = None
for i, line in enumerate(lines):
    if line.strip() == 'class Nodo:':
        class_start = i
        break

if class_start is None:
    print("Class not found")
    exit(1)

# Find the end of the class (where indentation returns to 0 after the class body)
# The class body starts at class_start + 1
# We need to find where the class currently ends (after _mem_pct)
class_end = None
in_class = False
for i in range(class_start + 1, len(lines)):
    line = lines[i]
    if line.strip() == '':
        continue
    if line.startswith(' ') or line.startswith('\t'):
        in_class = True
    elif in_class:
        # First non-indented line after class body = class end
        class_end = i
        break

print(f"Class starts at line {class_start + 1}, ends at line {class_end + 1 if class_end else 'EOF'}")

# Find the method block that's at module level (starts with 8 spaces)
method_start = None
method_end = None
for i in range(len(lines)):
    if lines[i].startswith('        @staticmethod\n') or lines[i].startswith('        def _memoria_servicio_mb'):
        method_start = i
        break

if method_start is None:
    print("Method block start not found")
    exit(1)

# Find end of method block (before "def main(argv):")
for i in range(method_start, len(lines)):
    if lines[i].startswith('def main(argv):'):
        method_end = i
        break

if method_end is None:
    print("Method block end not found")
    exit(1)

print(f"Method block at lines {method_start + 1} to {method_end}")

# Extract method block
method_block = lines[method_start:method_end]

# Remove method block from current position
lines = lines[:method_start] + lines[method_end:]

# Adjust class_end since we removed lines before it
if class_end > method_start:
    class_end -= (method_end - method_start)

# Insert method block inside the class (before class_end)
# The class body should have 4-space indentation, methods have 8-space
# But the method_block already has 8-space indentation (from previous fix)
# We need to insert it at class_end
lines = lines[:class_end] + method_block + lines[class_end:]

# Write back
with open('oracle_a1.py', 'w') as f:
    f.writelines(lines)

print("Fixed!")
