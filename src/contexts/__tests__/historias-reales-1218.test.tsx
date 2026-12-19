import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { StoriesProvider, useStories, loadStories } from '../stories-context';
import React from 'react';

describe('StoriesProvider (historias reales - HIS1218A)', () => {
  beforeEach(() => {
    vi.resetModules();
    if (typeof window !== 'undefined') {
      window.localStorage.clear();
    }
  });

  it('arranca sin historias de semilla (lista vacía)', () => {
    const stories = loadStories();
    expect(stories).toEqual([]);
  });

  it('el proveedor se monta y expone stories vacías inicialmente', () => {
    function TestComponent() {
      const { stories } = useStories();
      return <div data-testid="count">{stories.length}</div>;
    }

    render(
      <StoriesProvider>
        <TestComponent />
      </StoriesProvider>
    );

    expect(screen.getByTestId('count').textContent).toBe('0');
  });

  it('addStory añade una historia real del usuario', () => {
    function TestComponent() {
      const { stories, addStory } = useStories();
      return (
        <div>
          <button
            data-testid="add"
            onClick={() =>
              addStory({
                ownerKind: 'profile',
                ownerId: 'user-123',
                ownerLabel: 'Usuario Real',
                media: 'text',
                content: 'Mi primera historia real',
                expiresAt: new Date(Date.now() + 3600000).toISOString(),
                visibility: 'seguidores',
              })
            }
          >
            Añadir
          </button>
          <div data-testid="count">{stories.length}</div>
        </div>
      );
    }

    render(
      <StoriesProvider>
        <TestComponent />
      </StoriesProvider>
    );

    act(() => {
      screen.getByTestId('add').click();
    });

    expect(screen.getByTestId('count').textContent).toBe('1');
  });
});

describe('Layout monta StoriesProvider una vez', () => {
  it('StoriesProvider se renderiza sin errores junto a CalendarProvider', async () => {
    const { CalendarProvider } = await import('@/contexts/calendar-context');
    function TestLayout({ children }: { children: React.ReactNode }) {
      return (
        <CalendarProvider>
          <StoriesProvider>{children}</StoriesProvider>
        </CalendarProvider>
      );
    }

    render(
      <TestLayout>
        <div data-testid="content">Contenido</div>
      </TestLayout>
    );

    expect(screen.getByTestId('content')).toBeDefined();
  });
});