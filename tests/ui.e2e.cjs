// Prueba de interfaz en un iPhone emulado: navega, registra, recarga y verifica persistencia.
const { chromium, devices } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 15 Pro Max'], timezoneId: 'America/Lima', locale: 'es-PE' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const url = process.env.URL || 'http://localhost:8765/';
  await page.goto(url);
  await page.waitForSelector('.tabbar');
  const shot = async (n) => page.screenshot({ path: `/tmp/claude-0/shots/${n}.png`, fullPage: false });
  await shot('01-inicio');
  for (const t of ['movimientos', 'planificacion', 'patrimonio', 'mas']) {
    await page.click(`[data-tab=${t}]`); await page.waitForTimeout(250); await shot('02-' + t);
  }
  // Configurar saldo Interbank Soles
  await page.click('[data-tab=patrimonio]');
  await page.click('[data-acc=ibk-pen]');
  await page.fill('#acf [name=opening]', '2500');
  await page.click('#acf button.primary');
  await page.waitForTimeout(400);
  // Registrar un gasto rápido
  await page.click('[data-tab=movimientos]');
  await page.click('#fab');
  await page.click('[data-full]');
  await page.waitForSelector('#qa');
  await page.fill('#qa [name=amount]', '12.50');
  await page.click('[data-pay="ibk-pen"]');
  await page.fill('#qa [name=description]', 'Almuerzo');
  await shot('03-quickadd');
  await page.click('#qa button[type=submit]');
  await page.waitForTimeout(500);
  // Planificación: subpestañas
  await page.click('[data-tab=planificacion]');
  for (const sub of ['calendario', 'obligaciones', 'fondos']) { await page.click(`[data-sub=${sub}]`); await page.waitForTimeout(200); await shot('04-' + sub); }
  // Recargar: persistencia
  await page.reload();
  await page.waitForSelector('.tabbar');
  await page.click('[data-tab=movimientos]');
  await page.waitForTimeout(300);
  const txt = await page.textContent('#view');
  console.log('persistencia almuerzo:', txt.includes('Almuerzo'));
  await page.click('[data-tab=patrimonio]');
  await page.waitForTimeout(400);
  const w = await page.textContent('#view');
  console.log('saldo ibk tras gasto 2,487.50:', w.includes('2,487.50'));
  console.log(await page.evaluate(() => JSON.stringify(window.CAPITAL.store.get().transactions.map(t=>[t.accountId,t.amount]))), await page.evaluate(() => window.CAPITAL.store.get().accounts[0].opening));
  await shot('05-patrimonio-after');
  await page.click('[data-tab=inicio]'); await page.waitForTimeout(300); await shot('06-inicio-after');

  // Respaldo JSON -> borrar -> restaurar
  await page.click('[data-tab=mas]'); await page.waitForTimeout(300);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=backup]')]);
  const file = '/tmp/claude-0/backup.json'; await dl.saveAs(file); await page.waitForSelector('[data-copy]'); await page.click('.sheet [data-close]'); await page.waitForTimeout(400);
  await page.click('[data-act=wipe]'); await page.click('[data-yes]'); await page.waitForTimeout(500);
  console.log('tras borrar, movimientos:', await page.evaluate(() => window.CAPITAL.store.get().transactions.length));
  await page.click('[data-act=restore]'); await page.setInputFiles('[data-file]', file); await page.click('[data-yes]'); await page.waitForTimeout(600);
  console.log('tras restaurar, movimientos:', await page.evaluate(() => window.CAPITAL.store.get().transactions.length), 'saldo ibk:', await page.evaluate(() => window.CAPITAL.store.get().accounts[0].opening));
  // Sin conexión (service worker)
  await page.waitForTimeout(800);
  await ctx.setOffline(true); await page.reload(); await page.waitForSelector('.tabbar', { timeout: 5000 }).then(() => console.log('offline: carga OK')).catch(() => console.log('offline: FALLA'));
  await ctx.setOffline(false);
  // Mi panorama: abre las cinco páginas a pantalla completa y se cierra
  await page.click('[data-tab=inicio]'); await page.click('.pano [data-pano=save]'); await page.waitForTimeout(500);
  console.log('panorama:', await page.locator('.pf-pages section').count(), 'páginas, meta visible:', await page.locator('[data-goal]').isVisible());
  await page.click('[data-x]'); console.log('panorama cerrado:', await page.locator('.pano-full').count() === 0);
  // Desbordamiento horizontal
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  console.log('overflow horizontal:', overflow);
  console.log('errores:', errors.length ? errors : 'ninguno');
  await browser.close();
})();
