import { HistoryPoint, ProductId, ProductState } from '../types/inventory';

function setupCanvas(canvas: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; w: number; h: number } | null {
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(240, Math.round(rect.width || canvas.width || 420));
  const h = Math.max(150, Math.round(rect.height || canvas.height || 190));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

export function drawStockLineChart(canvas: HTMLCanvasElement, history: HistoryPoint[]): void {
  const setup = setupCanvas(canvas);
  if (!setup) return;
  const { ctx, w, h } = setup;

  const pad = { top: 20, right: 16, bottom: 26, left: 46 };
  const cw = w - pad.left - pad.right;
  const ch = h - pad.top - pad.bottom;

  let maxVal = 50;
  for (const pt of history) {
    maxVal = Math.max(
      maxVal,
      pt.stokGudang,
      pt.stokEtalase,
      pt.stokKedaluwarsa,
      pt.stokRusak,
      pt.stokTempatSampah
    );
  }
  maxVal = Math.ceil(maxVal / 50) * 50;

  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#64748b';
  ctx.font = '10px "IBM Plex Mono", monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';

  const steps = 4;
  for (let i = 0; i <= steps; i++) {
    const val = Math.round((maxVal / steps) * i);
    const y = pad.top + ch - (ch * i) / steps;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(w - pad.right, y);
    ctx.stroke();
    ctx.fillText(String(val), pad.left - 6, y);
  }

  const drawSeries = (getter: (p: HistoryPoint) => number, color: string, width = 2) => {
    if (history.length < 2) {
      const val = history[0] ? getter(history[0]) : 0;
      const y = pad.top + ch - (val / maxVal) * ch;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(pad.left + cw / 2, y, 3, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    history.forEach((pt, idx) => {
      const x = pad.left + (idx / Math.max(1, history.length - 1)) * cw;
      const y = pad.top + ch - (getter(pt) / maxVal) * ch;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  };

  drawSeries((p) => p.stokGudang, '#166534', 2.4);
  drawSeries((p) => p.stokEtalase, '#22c55e', 2.4);
  drawSeries((p) => p.stokKedaluwarsa, '#ea580c', 2.0);
  drawSeries((p) => p.stokRusak, '#7c3aed', 2.0);
  drawSeries((p) => p.stokTempatSampah, '#15803d', 2.0);

  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  if (history.length > 0) {
    ctx.fillText(history[0].label, pad.left + 12, pad.top + ch + 6);
    if (history.length > 2) {
      const mid = history[Math.floor(history.length / 2)];
      ctx.fillText(mid.label, pad.left + cw / 2, pad.top + ch + 6);
    }
    ctx.fillText(history[history.length - 1].label, pad.left + cw - 12, pad.top + ch + 6);
  }
}

export function drawFlowTotalsBarChart(
  canvas: HTMLCanvasElement,
  totals: {
    masukLayak: number;
    restock: number;
    barangKeluar: number;
    kedaluwarsa: number;
    rusak: number;
    retur: number;
    pembuangan: number;
    sampahDiangkut: number;
  }
): void {
  const setup = setupCanvas(canvas);
  if (!setup) return;
  const { ctx, w, h } = setup;

  const items = [
    { label: 'Masuk Layak', val: totals.masukLayak, color: '#2563eb' },
    { label: 'Restock', val: totals.restock, color: '#16a34a' },
    { label: 'Keluar (Kasir)', val: totals.barangKeluar, color: '#0891b2' },
    { label: 'Kedaluwarsa', val: totals.kedaluwarsa, color: '#ea580c' },
    { label: 'Rusak/Salah', val: totals.rusak, color: '#7c3aed' },
    { label: 'Retur', val: totals.retur, color: '#0f766e' },
    { label: 'Ke Sampah', val: totals.pembuangan, color: '#b91c1c' },
    { label: 'Truk Sampah', val: totals.sampahDiangkut, color: '#15803d' },
  ];

  const pad = { top: 22, right: 10, bottom: 26, left: 10 };
  const cw = w - pad.left - pad.right;
  const ch = h - pad.top - pad.bottom;
  const maxVal = Math.max(10, ...items.map((i) => i.val));
  const slot = cw / items.length;
  const barW = Math.min(48, slot * 0.56);

  items.forEach((item, i) => {
    const cx = pad.left + slot * i + slot / 2;
    const bh = Math.max(3, (item.val / maxVal) * ch);
    const y = pad.top + ch - bh;

    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.roundRect(cx - barW / 2, y, barW, bh, [4, 4, 0, 0]);
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.font = '600 10px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(String(item.val), cx, y - 4);

    ctx.fillStyle = '#475569';
    ctx.font = '600 9.5px "Plus Jakarta Sans", sans-serif';
    ctx.textBaseline = 'top';
    ctx.fillText(item.label, cx, pad.top + ch + 7, Math.max(1, slot - 2));
  });
}

export function drawProductComparisonChart(
  canvas: HTMLCanvasElement,
  productIds: ProductId[],
  products: Record<ProductId, ProductState>
): void {
  const setup = setupCanvas(canvas);
  if (!setup) return;
  const { ctx, w, h } = setup;

  const list = productIds.slice(0, 12);
  if (list.length === 0) return;

  const pad = { top: 18, right: 10, bottom: 30, left: 36 };
  const cw = w - pad.left - pad.right;
  const ch = h - pad.top - pad.bottom;

  let maxVal = 40;
  for (const id of list) {
    const p = products[id];
    if (!p) continue;
    maxVal = Math.max(maxVal, p.stokGudang + p.stokEtalase);
  }
  maxVal = Math.ceil(maxVal / 20) * 20;

  ctx.strokeStyle = '#e2e8f0';
  ctx.fillStyle = '#64748b';
  ctx.font = '9px "IBM Plex Mono", monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= 2; i++) {
    const val = Math.round((maxVal / 2) * i);
    const y = pad.top + ch - (ch * i) / 2;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(w - pad.right, y);
    ctx.stroke();
    ctx.fillText(String(val), pad.left - 5, y);
  }

  const slot = cw / list.length;
  const bw = Math.min(22, slot * 0.62);

  list.forEach((id, i) => {
    const p = products[id];
    if (!p) return;
    const cx = pad.left + slot * i + slot / 2;
    const hGudang = (p.stokGudang / maxVal) * ch;
    const hEtalase = (p.stokEtalase / maxVal) * ch;

    const etColor =
      p.statusEtalase === 'HABIS' ? '#dc2626' : p.statusEtalase === 'MENIPIS' ? '#eab308' : '#16a34a';
    ctx.fillStyle = etColor;
    ctx.fillRect(cx - bw / 2, pad.top + ch - hEtalase, bw, hEtalase);

    ctx.fillStyle = '#166534';
    ctx.fillRect(cx - bw / 2, pad.top + ch - hEtalase - hGudang, bw, hGudang);

    const shortLabel = p.config.nama.length > 6 ? p.config.nama.slice(0, 5) + '…' : p.config.nama;
    ctx.fillStyle = '#475569';
    ctx.font = '600 8.5px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(shortLabel, cx, pad.top + ch + 7);
  });
}
