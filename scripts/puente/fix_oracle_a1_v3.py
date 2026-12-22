with open('oracle_a1.py', 'r') as f:
    content = f.read()

# The issue: methods inside class have 8-space indent for def/@staticmethod, should be 4-space
# Method bodies should have 8-space indent (currently 12-space)

# Fix: replace 8-space indent at class level with 4-space, and 12-space with 8-space
# But only inside the class Nodo

# Find class Nodo
class_start = content.find('class Nodo:')
if class_start == -1:
    print("Class not found")
    exit(1)

# Find the end of the class (before "def main(argv):")
main_start = content.find('\ndef main(argv):', class_start)
if main_start == -1:
    print("main not found")
    exit(1)

class_content = content[class_start:main_start]

# Fix indentation inside class:
# Lines that start with 8 spaces followed by @staticmethod or def or # (comments) should have 4 spaces
# Lines that start with 12 spaces should have 8 spaces
# Lines that start with 16 spaces should have 12 spaces, etc.

lines = class_content.split('\n')
fixed_lines = []
for line in lines:
    if line.startswith('        @staticmethod') or line.startswith('        def ') or line.startswith('        #') or line.startswith('        \"\"\"') or line.startswith('        \'') or line.startswith('        \"'):
        # 8 spaces -> 4 spaces (class-level decorators, method defs, comments, docstrings)
        fixed_lines.append('    ' + line[8:])
    elif line.startswith('            '):
        # 12 spaces -> 8 spaces (method body)
        fixed_lines.append('        ' + line[12:])
    elif line.startswith('                '):
        # 16 spaces -> 12 spaces (nested blocks)
        fixed_lines.append('            ' + line[16:])
    elif line.startswith('                    '):
        # 20 spaces -> 16 spaces
        fixed_lines.append('                ' + line[20:])
    elif line.startswith('                        '):
        # 24 spaces -> 20 spaces
        fixed_lines.append('                    ' + line[24:])
    else:
        fixed_lines.append(line)

fixed_class_content = '\n'.join(fixed_lines)

# Reconstruct file
new_content = content[:class_start] + fixed_class_content + content[main_start:]

with open('oracle_a1.py', 'w') as f:
    f.write(new_content)

print("Indentation fixed!")
