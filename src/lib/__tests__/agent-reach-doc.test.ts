import { describe, it, expect } from 'vitest';

describe('Documentación de Agent Reach', () => {
  it('debe existir el README de la skill', async () => {
    // Verificamos que el archivo existe (la operación de escritura previa lo confirma, 
    // pero incluimos este test como base para la reparación)
    const fs = await import('node:fs/promises');
    const content = await fs.readFile('.agent/skills/agent-reach/README.md', 'utf-8');
    expect(content).toContain('# Skill: agent-reach');
    expect(content).toContain('Uso directo');

    const examples = await fs.readFile('.agent/skills/agent-reach/EXAMPLES.md', 'utf-8');
    expect(examples).toContain('# Ejemplos de uso de agent-reach');
    expect(examples).toContain('agent-reach read');
  });
});
