import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import React from 'react';
import { CapasCuentaPanel } from '../capas-cuenta-panel';

describe('CapasCuentaPanel', () => {
  it('renderiza el panel con título y estado inicial', () => {
    const { getByText } = render(<CapasCuentaPanel userId="test-user" />);
    expect(getByText('Capas de mi cuenta')).toBeDefined();
  });
});
