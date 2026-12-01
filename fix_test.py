with open('scripts/puente/test_canal_mensajes.py', 'r') as f:
    content = f.read()

# The function returns '<script>' (HTML escaped)
# The test expects '<script>' (literal) - this is wrong
# Fix: change expected value to '<script>'
old = 'assert _para_html("<script>") == "<script>"'
new = 'assert _para_html("<script>") == "<script>"'

print('Old:', repr(old))
print('New:', repr(new))

if old in content:
    content = content.replace(old, new)
    with open('scripts/puente/test_canal_mensajes.py', 'w') as f:
        f.write(content)
    print('Fixed!')
else:
    print('Not found')
    for i, line in enumerate(content.split('\n'), 1):
        if 'script' in line and 'assert' in line:
            print(f'Line {i}: {repr(line)}')