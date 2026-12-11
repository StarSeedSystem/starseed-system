import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const BASE_URL = 'http://localhost:9002';
const VIEWPORT = { width: 1280, height: 720 };
const DEVICE_SCALE_FACTOR = 1.5;

const captures = [
  // Cultura
  { id: '01', name: 'red-cultural', url: '/network/culture' },
  { id: '02', name: 'agenda-unificada', url: '/network/culture?tab=agenda' },
  { id: '03', name: 'tendencias', url: '/network/culture?tab=tendencias' },
  { id: '04', name: 'buscador', url: '/buscar' },
  { id: '05', name: 'galeria', url: '/galeria' },
  { id: '06', name: 'pizarra', url: '/pizarra' },
  { id: '07', name: 'documentos', url: '/documentos' },
  { id: '08', name: 'estudio', url: '/estudio' },
  { id: '09', name: 'llamadas', url: '/llamadas' },
  { id: '10', name: 'voces', url: '/voces' },
  { id: '11', name: 'en-vivo', url: '/estaciones/vivo/asamblea-semanal-001' },
  { id: '12', name: 'juegos-vivo', url: '/juego/gestion-hidrica-01' },
  { id: '13', name: 'multiverso', url: '/multiverso' },
  { id: '14', name: 'mundo-avatares', url: '/mundo-avatares' },
  { id: '15', name: 'sala-xr', url: '/sala-xr/reunion-diseno-01' },
  { id: '16', name: 'biblioteca', url: '/library' },
  { id: '17', name: 'traductor', url: '/navegador' },
  // Educación
  { id: '18', name: 'ecosistema-educativo', url: '/network/education' },
  { id: '19', name: 'red-conocimiento', url: '/conocimiento' },
  { id: '20', name: 'ruta-computacion', url: '/network/education?tab=computacion' },
  { id: '21', name: 'wiki-neuronal', url: '/wiki' },
  { id: '22', name: 'laboratorio', url: '/servicios' },
  { id: '23', name: 'insignias', url: '/insignias' },
  { id: '24', name: 'mentoria', url: '/network/education?tab=mentoria' },
  { id: '25', name: 'notas', url: '/recordatorios' },
  // Política
  { id: '26', name: 'politica-tres-poderes', url: '/network/politics' },
  { id: '27', name: 'nueva-propuesta', url: '/network/politics?action=nueva' },
  { id: '28', name: 'decisiones', url: '/decisiones' },
  { id: '29', name: 'programas-vivo', url: '/programa/asamblea-quincenal-12' },
  { id: '30', name: 'tabla-datos', url: '/tabla/inventario-fablab' },
  // Común
  { id: '31', name: 'cuenta-perfiles', url: '/cuenta' },
  { id: '32', name: 'dashboard-pilares', url: '/dashboard' },
  { id: '33', name: 'astraura-aurora', url: '/aurora' },
  { id: '34', name: 'agenda-eventos', url: '/recordatorios?tab=calendario' },
];

async function login(page) {
  console.log('Logging in...');
  await page.goto(`${BASE_URL}/auth/login`, { waitUntil: 'networkidle' });
  
  try {
    await page.waitForSelector('input[type="email"], input[name="email"]', { timeout: 10000 });
    await page.fill('input[type="email"], input[name="email"]', 'estudio@starseed.local');
    await page.fill('input[type="password"], input[name="password"]', 'estudio123');
    await page.click('button[type="submit"], button:has-text("Entrar"), button:has-text("Iniciar")');
    await page.waitForURL(`${BASE_URL}/dashboard`, { timeout: 15000 });
    console.log('Login successful');
  } catch (e) {
    console.log('Login form not found, trying alternative...');
    // Maybe already logged in or different auth flow
    await page.waitForTimeout(2000);
  }
}

async function captureAll() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: DEVICE_SCALE_FACTOR,
  });
  const page = await context.newPage();
  
  await login(page);
  
  const outputDir = 'docs/ejemplos/capturas';
  fs.mkdirSync(outputDir, { recursive: true });
  
  for (const capture of captures) {
    console.log(`\nCapturing ${capture.id}-${capture.name} (${capture.url})...`);
    try {
      await page.goto(`${BASE_URL}${capture.url}`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(2000); // Wait for animations
      
      const filename = `${capture.id}-${capture.name}.png`;
      const filepath = path.join(outputDir, filename);
      
      await page.screenshot({ path: filepath, fullPage: false });
      console.log(`  ✓ Saved: ${filepath}`);
    } catch (error) {
      console.error(`  ✗ Failed: ${error.message}`);
    }
  }
  
  await browser.close();
  console.log('\nAll captures completed!');
}

captureAll().catch(console.error);