import { describe, it, expect, vi } from 'vitest';
import { checkHealth } from '../providers';

describe('checkHealth', () => {
  it('returns true when status is 200', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
    });
    const provider = { id: 'test', name: 'test', endpoint: 'https://test.com' };
    const result = await checkHealth(provider, 1000);
    expect(result).toBe(true);
  });

  it('returns false when status is 429', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
    });
    const provider = { id: 'test', name: 'test', endpoint: 'https://test.com' };
    const result = await checkHealth(provider, 1000);
    expect(result).toBe(false);
  });
});
