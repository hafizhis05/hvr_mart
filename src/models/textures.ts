import * as THREE from 'three';

const createdTextures: THREE.Texture[] = [];

function register(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, maxAniso = 8): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAniso);
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  createdTextures.push(tex);
  return tex;
}

export function disposeProceduralTextures(): void {
  createdTextures.forEach((t) => t.dispose());
  createdTextures.length = 0;
}

export function createSalesTileTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8faf9';
  ctx.fillRect(0, 0, 512, 512);

  // Clean bright architectural porcelain tiles
  const step = 128;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#fbfdfc' : '#f1f5f3';
      ctx.fillRect(x * step + 2, y * step + 2, step - 4, step - 4);
    }
  }
  // Grout lines
  ctx.strokeStyle = '#dde5e0';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * step);
    ctx.lineTo(512, i * step);
    ctx.stroke();
  }
  return register(c, 5, 2.5, maxAniso);
}

export function createConcreteTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#cbd2d9';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle aggregate speckle
  for (let i = 0; i < 3200; i++) {
    const x = (i * 73) % 512;
    const y = (i * 197 + Math.floor(i / 20) * 13) % 512;
    const v = 185 + (i % 34);
    ctx.fillStyle = `rgb(${v},${v + 3},${v + 6})`;
    ctx.fillRect(x, y, 2, 2);
  }
  // Expansion joint lines
  ctx.strokeStyle = '#a8b2bd';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, 256, 256);
  ctx.strokeRect(256, 0, 256, 256);
  ctx.strokeRect(0, 256, 256, 256);
  ctx.strokeRect(256, 256, 256, 256);
  return register(c, 4, 2, maxAniso);
}

export function createAsphaltTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#3d4550';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1800; i++) {
    const x = (i * 53) % 256;
    const y = (i * 139) % 256;
    const shade = 52 + (i % 24);
    ctx.fillStyle = `rgb(${shade},${shade + 4},${shade + 10})`;
    ctx.fillRect(x, y, 2, 2);
  }
  return register(c, 3, 6, maxAniso);
}

export function createStoreSignTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 200;
  const ctx = c.getContext('2d')!;

  // Clean White & HVR Mart Green architectural fascia
  ctx.fillStyle = '#15803d';
  ctx.fillRect(0, 0, 1024, 200);
  ctx.fillStyle = '#166534';
  ctx.fillRect(0, 150, 1024, 26);
  ctx.fillStyle = '#4ade80';
  ctx.fillRect(0, 176, 1024, 24);

  // Crisp white geometric HVR emblem
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(142, 38, 82, 82, 16);
  ctx.fill();
  ctx.fillStyle = '#15803d';
  ctx.fillRect(160, 56, 46, 18);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(160, 82, 20, 22);
  ctx.fillStyle = '#166534';
  ctx.fillRect(186, 82, 20, 22);

  // Main title
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 88px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('HVR MART', 248, 80);

  ctx.fillStyle = '#dcfce7';
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('MANAJEMEN PERSEDIAAN  ·  SYSTEM DYNAMICS', 252, 128);

  return register(c, 1, 1, maxAniso);
}

export function createFixtureSignTexture(title: string, accent: string, maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#166534';
  ctx.fillRect(0, 0, 512, 96);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 80, 512, 16);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title.toUpperCase(), 256, 42, 480);
  return register(c, 1, 1, maxAniso);
}

export function createWarehouseZoneSignTexture(
  line1: string,
  line2: string,
  bgColor: string,
  maxAniso: number
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 148;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 640, 148);
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 624, 132);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 34px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(line1.toUpperCase(), 320, 56, 590);

  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(line2.toUpperCase(), 320, 104, 590);
  return register(c, 1, 1, maxAniso);
}

export function createZoneFloorTexture(label: string, colorHex: string, maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = `${colorHex}26`;
  ctx.fillRect(0, 0, 512, 512);

  // Diagonal hatch pattern inside border
  ctx.save();
  ctx.beginPath();
  ctx.rect(18, 18, 476, 476);
  ctx.clip();
  ctx.strokeStyle = `${colorHex}45`;
  ctx.lineWidth = 10;
  for (let i = -512; i < 1024; i += 48) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 512, 512);
    ctx.stroke();
  }
  ctx.restore();

  // Crisp perimeter border
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 16;
  ctx.strokeRect(10, 10, 492, 492);

  // Readable centered label plaque
  ctx.fillStyle = colorHex;
  ctx.beginPath();
  ctx.roundRect(42, 376, 428, 86, 10);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 30px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 419);

  return register(c, 1, 1, maxAniso);
}

export function createTruckSideTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = '#15803d';
  ctx.fillRect(0, 178, 512, 78);
  ctx.fillStyle = '#2563eb';
  ctx.fillRect(0, 162, 512, 16);

  ctx.fillStyle = '#166534';
  ctx.font = '800 44px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PEMASOK HVR', 256, 84);
  ctx.fillStyle = '#475569';
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('LOGISTIK & DISTRIBUSI', 256, 128);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('BARANG MASUK → GUDANG', 256, 217);
  return register(c, 1, 1, maxAniso);
}

export function createCardboardTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#c99b66';
  ctx.fillRect(0, 0, 128, 128);
  // Packing tape strip
  ctx.fillStyle = '#dfb882';
  ctx.fillRect(54, 0, 20, 128);
  // Subtle shipping stencil lines
  ctx.fillStyle = '#7c5328';
  ctx.fillRect(16, 22, 30, 6);
  ctx.fillRect(16, 34, 20, 4);
  ctx.fillRect(88, 92, 24, 16);
  ctx.strokeStyle = '#9e7242';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 124, 124);
  return register(c, 1, 1, maxAniso);
}
