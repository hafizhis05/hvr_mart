import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('/usr/local/share/bun-global/node_modules/playwright-core');

const OUT = '/tmp/ppt_tools/screenshots';
const URL = 'http://localhost:3000';

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

const browser = await chromium.launch({
  executablePath: '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell',
  headless: true,
  args: [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--window-size=1280,720',
  ],
});

const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const page = await context.newPage();

// Start fresh with clean localStorage
await page.goto(URL, { waitUntil: 'networkidle', timeout: 30000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle', timeout: 30000 });
await sleep(3200);

// 1. Dashboard (initial isometric view + KPI strip)
await page.screenshot({ path: `${OUT}/01_dashboard.png` });
console.log('Saved 01_dashboard.png');

// 2. Capture actual initial KPI values from DOM
const initialMetrics = await page.evaluate(() => {
  const cards = Array.from(document.querySelectorAll('.kpi-card')).map((c) => c.textContent?.trim().replace(/\s+/g, ' '));
  const hdr = document.querySelector('#hdr-status-text')?.textContent?.trim();
  return { hdr, cards };
});
console.log('INITIAL_DOM:', JSON.stringify(initialMetrics));

// 3. Simulasi 3D full view - Interior
await page.click('[data-nav="visualisasi"]');
await sleep(900);
await page.click('[data-cam="interior"]');
await sleep(2200);
await page.screenshot({ path: `${OUT}/03_simulasi_3d_interior.png` });
console.log('Saved 03_simulasi_3d_interior.png');

// 4. Simulasi 3D full view - Gudang (3 distinct warehouse zones!)
await page.click('[data-cam="gudang"]');
await sleep(2200);
await page.screenshot({ path: `${OUT}/02_simulasi_3d_gudang.png` });
console.log('Saved 02_simulasi_3d_gudang.png');

// 5. Open Form Penerimaan Barang dari Truk
await page.click('#btn-act-masuk');
await sleep(700);
await page.screenshot({ path: `${OUT}/05_form_penerimaan.png` });
console.log('Saved 05_form_penerimaan.png');

// Submit form: Air Mineral, 24 unit, Normal/Layak -> switch to Truk camera and capture TRUK TIBA!
await page.selectOption('#in-prod', 'air_mineral');
await page.fill('#in-qty', '24');
await page.selectOption('#in-cond', 'NORMAL');
await page.click('#form-inbound button[type="submit"]');
await sleep(500);
await page.click('[data-cam="depan_truk"]');
// Wait for truck to arrive and park (speed up to 3x briefly so it reaches dock cleanly)
await page.click('.ctrl-btn.speed[data-speed="3"]');
let foundArrived = false;
for (let i = 0; i < 30; i++) {
  await sleep(600);
  const badgeText = await page.textContent('#truck-status-badge');
  if (badgeText && (badgeText.includes('TRUK TIBA') || badgeText.includes('UNLOADING'))) {
    await sleep(600);
    await page.screenshot({ path: `${OUT}/04_simulasi_3d_truk.png` });
    console.log('Saved 04_simulasi_3d_truk.png at state:', badgeText.trim());
    foundArrived = true;
    break;
  }
}
if (!foundArrived) {
  await page.screenshot({ path: `${OUT}/04_simulasi_3d_truk.png` });
  console.log('Saved 04_simulasi_3d_truk.png (fallback timing)');
}
await page.click('.ctrl-btn.speed[data-speed="1"]');

// 6. Karyawan (3)
await page.click('[data-nav="karyawan"]');
await sleep(700);
await page.screenshot({ path: `${OUT}/10_karyawan.png` });
console.log('Saved 10_karyawan.png');

// 7. Data Persediaan (20 products + dynamic capacity + + Tambah Produk)
await page.click('[data-nav="persediaan"]');
await sleep(700);
await page.screenshot({ path: `${OUT}/06_data_persediaan.png` });
console.log('Saved 06_data_persediaan.png');

// 8. Barang Keluar (Kasir) - record 5 units of Mi Instan keluar (real app action!)
await page.click('[data-nav="barang_keluar"]');
await sleep(600);
await page.selectOption('#out-prod', 'mi_instan');
await page.fill('#out-qty', '5');
await page.fill('#out-note', 'Pencatatan contoh untuk dokumentasi presentasi');
await page.click('#form-outbound button[type="submit"]');
await sleep(700);
await page.screenshot({ path: `${OUT}/07_barang_keluar.png` });
console.log('Saved 07_barang_keluar.png');

// 9. Stock and Flow SVG diagram
await page.click('[data-nav="stock_flow"]');
await sleep(700);
await page.screenshot({ path: `${OUT}/08_stock_flow.png` });
console.log('Saved 08_stock_flow.png');

// 10. Grafik Persediaan (after several real ticks)
await page.click('[data-nav="grafik"]');
await sleep(700);
await page.screenshot({ path: `${OUT}/09_grafik.png` });
console.log('Saved 09_grafik.png');

// Capture final live snapshot numbers directly from localStorage
const finalState = await page.evaluate(() => {
  const raw = localStorage.getItem('hvr_mart_sd_state_v2');
  if (!raw) return null;
  const s = JSON.parse(raw);
  const ids = s.productIds;
  let sg = 0, se = 0, sk = 0, sr = 0, tml = 0, tmr = 0, trs = 0, tkl = 0;
  for (const id of ids) {
    const p = s.products[id];
    sg += p.stokGudang; se += p.stokEtalase; sk += p.stokKedaluwarsa; sr += p.stokRusak;
    tml += p.totalMasukLayak; tmr += p.totalMasukRusak; trs += p.totalRestock; tkl += p.totalKeluar;
  }
  return {
    tick: s.tick,
    totalProducts: ids.length,
    stokGudang: sg,
    stokEtalase: se,
    stokNormal: sg + se,
    stokKedaluwarsa: sk,
    stokRusak: sr,
    totalMasukLayak: tml,
    totalMasukRusak: tmr,
    totalRestock: trs,
    totalKeluar: tkl,
    warehouseMaxCapacity: s.warehouseMaxCapacity,
    outboundEntries: s.outboundHistory.length,
    logCount: s.logs.length,
  };
});
console.log('FINAL_LIVE_STATE:', JSON.stringify(finalState));

await browser.close();
