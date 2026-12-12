import { test, expect, type Page } from '@playwright/test';

const BASE_URL = 'http://localhost:9002';
const VIEWPORT = { width: 1280, height: 720 };
const DEVICE_SCALE_FACTOR = 1.5;

const captures = [
  // Cultura
  { id: '01', name: 'red-cultural', url: '/network/culture', waitFor: '[data-testid="culture-feed"], .culture-feed, main' },
  { id: '02', name: 'agenda-unificada', url: '/network/culture?tab=agenda', waitFor: '[data-testid="agenda-view"], .agenda-view, main' },
  { id: '03', name: 'tendencias', url: '/network/culture?tab=tendencias', waitFor: '[data-testid="tendencias-view"], .tendencias-view, main' },
  { id: '04', name: 'buscador', url: '/buscar', waitFor: '[data-testid="search-input"], input[type="search"], main' },
  { id: '05', name: 'galeria', url: '/galeria', waitFor: '[data-testid="gallery-grid"], .gallery-grid, main' },
  { id: '06', name: 'pizarra', url: '/pizarra', waitFor: '[data-testid="whiteboard-canvas"], canvas, main' },
  { id: '07', name: 'documentos', url: '/documentos', waitFor: '[data-testid="documents-list"], .documents-list, main' },
  { id: '08', name: 'estudio', url: '/estudio', waitFor: '[data-testid="recordings-list"], .recordings-list, main' },
  { id: '09', name: 'llamadas', url: '/llamadas', waitFor: '[data-testid="calls-list"], .calls-list, main' },
  { id: '10', name: 'voces', url: '/voces', waitFor: '[data-testid="voices-list"], .voices-list, main' },
  { id: '11', name: 'en-vivo', url: '/estaciones/vivo/asamblea-semanal-001', waitFor: '[data-testid="live-session"], .live-session, main' },
  { id: '12', name: 'juegos-vivo', url: '/juego/gestion-hidrica-01', waitFor: '[data-testid="game-lobby"], .game-lobby, main' },
  { id: '13', name: 'multiverso', url: '/multiverso', waitFor: '[data-testid="multiverso-view"], .multiverso-view, main' },
  { id: '14', name: 'mundo-avatares', url: '/mundo-avatares', waitFor: '[data-testid="avatars-world"], .avatars-world, main' },
  { id: '15', name: 'sala-xr', url: '/sala-xr/reunion-diseno-01', waitFor: '[data-testid="xr-room"], .xr-room, main' },
  { id: '16', name: 'biblioteca', url: '/library', waitFor: '[data-testid="library-catalog"], .library-catalog, main' },
  { id: '17', name: 'traductor', url: '/navegador', waitFor: '[data-testid="translator-panel"], .translator-panel, main' },
  // Educación
  { id: '18', name: 'ecosistema-educativo', url: '/network/education', waitFor: '[data-testid="education-dashboard"], .education-dashboard, main' },
  { id: '19', name: 'red-conocimiento', url: '/conocimiento', waitFor: '[data-testid="knowledge-galaxy"], .knowledge-galaxy, main' },
  { id: '20', name: 'ruta-computacion', url: '/network/education?tab=computacion', waitFor: '[data-testid="computing-path"], .computing-path, main' },
  { id: '21', name: 'wiki-neuronal', url: '/wiki', waitFor: '[data-testid="wiki-home"], .wiki-home, main' },
  { id: '22', name: 'laboratorio', url: '/servicios', waitFor: '[data-testid="services-list"], .services-list, main' },
  { id: '23', name: 'insignias', url: '/insignias', waitFor: '[data-testid="badges-list"], .badges-list, main' },
  { id: '24', name: 'mentoria', url: '/network/education?tab=mentoria', waitFor: '[data-testid="mentorship-view"], .mentorship-view, main' },
  { id: '25', name: 'notas', url: '/recordatorios', waitFor: '[data-testid="notes-list"], .notes-list, main' },
  // Política
  { id: '26', name: 'politica-tres-poderes', url: '/network/politics', waitFor: '[data-testid="politics-view"], .politics-view, main' },
  { id: '27', name: 'nueva-propuesta', url: '/network/politics?action=nueva', waitFor: '[data-testid="proposal-form"], .proposal-form, main' },
  { id: '28', name: 'decisiones', url: '/decisiones', waitFor: '[data-testid="decisions-view"], .decisions-view, main' },
  { id: '29', name: 'programas-vivo', url: '/programa/asamblea-quincenal-12', waitFor: '[data-testid="program-view"], .program-view, main' },
  { id: '30', name: 'tabla-datos', url: '/tabla/inventario-fablab', waitFor: '[data-testid="data-table"], .data-table, main' },
  // Común
  { id: '31', name: 'cuenta-perfiles', url: '/cuenta', waitFor: '[data-testid="account-profiles"], .account-profiles, main' },
  { id: '32', name: 'dashboard-pilares', url: '/dashboard', waitFor: '[data-testid="dashboard-panels"], .dashboard-panels, main' },
  { id: '33', name: 'astraura-aurora', url: '/aurora', waitFor: '[data-testid="astraura-chat"], .astraura-chat, main' },
  { id: '34', name: 'agenda-eventos', url: '/recordatorios?tab=calendario', waitFor: '[data-testid="calendar-view"], .calendar-view, main' },
];

async function login(page: Page) {
  await page.goto(`${BASE_URL}/auth/login`);
  await page.waitForSelector('input[type="email"], input[name="email"]', { timeout: 10000 });
  await page.fill('input[type="email"], input[name="email"]', 'estudio@starseed.local');
  await page.fill('input[type="password"], input[name="password"]', 'estudio123');
  await page.click('button[type="submit"], button:has-text("Entrar"), button:has-text("Iniciar")');
  await page.waitForURL(`${BASE_URL}/dashboard`, { timeout: 15000 });
}

// La densidad de píxeles es una opción del contexto del navegador (`test.use`), no de `emulateMedia`:
// con los tipos reales de Playwright instalados, `emulateMedia({ deviceScaleFactor })` no compila.
test.use({ viewport: VIEWPORT, deviceScaleFactor: DEVICE_SCALE_FACTOR });

for (const capture of captures) {
  test(`Capture ${capture.id}-${capture.name}`, async ({ page }: { page: Page }) => {
    await page.setViewportSize(VIEWPORT);
    
    await login(page);
    
    await page.goto(`${BASE_URL}${capture.url}`);
    
    // Wait for content to load
    const selectors = capture.waitFor.split(', ').map(s => s.trim());
    for (const selector of selectors) {
      try {
        await page.waitForSelector(selector, { timeout: 5000 });
        break;
      } catch {
        // Try next selector
      }
    }
    
    // Wait a bit for animations/transitions
    await page.waitForTimeout(1000);
    
    // Take screenshot
    await page.screenshot({
      path: `docs/ejemplos/capturas/${capture.id}-${capture.name}.png`,
      fullPage: false,
    });
  });
}