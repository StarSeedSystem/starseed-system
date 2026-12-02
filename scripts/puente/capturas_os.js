const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const URL_BASE = 'https://starseed-os.vercel.app';
const OUTPUT_DIR = process.env.OUTPUT_DIR || 'TALLER/PAZ1202/#03/06 Assets/Material de producción/capturas-os';
const WIDTH = 1920;
const HEIGHT = 1080;

const CAPTURAS_OS = [
  { pantalla: 'Dashboard principal', accion: 'visualizacion general', escena: 'esc01' },
  { pantalla: 'Network feed', accion: 'navegacion al feed holografico', escena: 'esc02' },
  { pantalla: 'Hub de comunidades', accion: 'lista de salas y grupos', escena: 'esc03' },
  { pantalla: 'Biblioteca', accion: 'navegacion por colecciones', escena: 'esc04' },
  { pantalla: 'Perfil de usuario', accion: 'visualizacion de perfil publico', escena: 'esc05' },
  { pantalla: 'Agentes IA', accion: 'interfaz de chat multiagentico', escena: 'esc06' },
  { pantalla: 'Red Mesh 3D', accion: 'visualizacion de topologia en 3D', escena: 'esc07' },
  { pantalla: 'Trinity Dock', accion: 'dock inferior con apps del sistema', escena: 'esc08' },
  { pantalla: 'Conexiones', accion: 'centro de conectividad mesh', escena: 'esc09' },
  { pantalla: 'Configuracion', accion: 'ajustes del sistema', escena: 'esc10' }
];

const RUTAS_PANTALLAS = {
  'Dashboard principal': '/dashboard',
  'Network feed': '/network',
  'Hub de comunidades': '/hub',
  'Biblioteca': '/library',
  'Perfil de usuario': '/profile/test-user',
  'Agentes IA': '/agent',
  'Red Mesh 3D': '/red-mesh',
  'Trinity Dock': '/dashboard',
  'Conexiones': '/conexiones',
  'Configuracion': '/agent?tab=settings'
};

async function capturarPantalla(page, nombre, escena, outputDir) {
  const safeName = nombre.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-');
  const filePath = path.join(outputDir, `${escena}_${safeName}.png`);
  
  await page.waitForLoadState('networkidle');
  await page.screenshot({ 
    path: filePath, 
    fullPage: true 
  });
  
  return filePath;
}

async function grabarVideo(context, duracion = 5) {
  return new Promise((resolve) => {
    setTimeout(() => {
      context.close().then(() => resolve());
    }, duracion * 1000);
  });
}

async function capturarOS() {
  const outputDir = OUTPUT_DIR;
  const videosDir = path.join(outputDir, 'videos');
  const screenshotsDir = path.join(outputDir, 'screenshots');
  
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }
  if (!fs.existsSync(screenshotsDir)) {
    fs.mkdirSync(screenshotsDir, { recursive: true });
  }
  if (!fs.existsSync(videosDir)) {
    fs.mkdirSync(videosDir, { recursive: true });
  }
  
  const browser = await chromium.launch({ headless: true }).catch(err => {
    console.error("No se pudo lanzar navegador:", err);
    return null;
  });
  
  if (!browser) {
    console.log(JSON.stringify({ total: 0, exitosos: 0, errores: 0, capturas: [], salida: outputDir }));
    return;
  }
  const context = await browser.newContext({ 
    viewport: { width: WIDTH, height: HEIGHT },
    recordVideo: { dir: videosDir, size: { width: WIDTH, height: HEIGHT } }
  });
  
  const page = await context.newPage();
  
  const resultados = [];
  
  try {
    await page.goto(URL_BASE, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);
    
    for (const captura of CAPTURAS_OS) {
      try {
        const { pantalla, accion, escena } = captura;
        const destino = RUTAS_PANTALLAS[pantalla] || '/';
        
        if (destino) {
          await page.goto(`${URL_BASE}${destino}`, { waitUntil: 'networkidle' });
          await page.waitForTimeout(500);
        }
        
        const screenshotPath = await capturarPantalla(page, pantalla, escena, screenshotsDir);
        
        resultados.push({
          pantalla,
          accion,
          escena,
          archivo: path.basename(screenshotPath),
          estado: 'exitoso'
        });
        
      } catch (error) {
        resultados.push({
          pantalla: captura.pantalla,
          accion: captura.accion,
          escena: captura.escena,
          archivo: null,
          estado: 'error',
          error: error.message
        });
      }
    }
    
  } finally {
    await context.close();
    await browser.close();
  }
  
  const resumen = {
    total: resultados.length,
    exitosos: resultados.filter(r => r.estado === 'exitoso').length,
    errores: resultados.filter(r => r.estado === 'error').length,
    capturas: resultados,
    salida: outputDir
  };
  
  fs.writeFileSync(path.join(outputDir, 'resumen.json'), JSON.stringify(resumen, null, 2));
  
  console.log(JSON.stringify(resumen, null, 2));
  return resumen;
}

if (require.main === module) {
  capturarOS().catch(console.error);
}

module.exports = { capturarOS, CAPTURAS_OS, URL_BASE, OUTPUT_DIR, WIDTH, HEIGHT };