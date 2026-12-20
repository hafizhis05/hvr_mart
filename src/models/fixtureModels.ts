import * as THREE from 'three';
import { FixtureId, ProductId, StockStatus } from '../types/inventory';
import { FIXTURE_TO_DEFAULT_PRODUCT, PRODUCT_CATALOG } from '../simulation/productCatalog';
import { FIXTURE_POSITIONS } from './layoutCoords';
import { createFixtureSignTexture } from './textures';
import { buildProductMesh } from './productModels';

export interface FixtureVisual {
  id: FixtureId;
  productId: ProductId;
  group: THREE.Group;
  statusBarMat: THREE.MeshStandardMaterial;
  items: THREE.Group[];
  hitbox: THREE.Mesh;
  labelAnchor: THREE.Vector3;
  updateFill: (ratio: number, status: StockStatus) => void;
}

const STATUS_COLORS: Record<StockStatus, number> = {
  NORMAL: 0x16a34a,
  MENIPIS: 0xeab308,
  HABIS: 0xdc2626,
};

function createHitbox(w: number, h: number, d: number, id: FixtureId): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.16, h + 0.16, d + 0.16),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  mesh.position.set(0, h / 2, 0);
  mesh.userData.selectableId = id;
  return mesh;
}

function addSignHeader(
  group: THREE.Group,
  text: string,
  accentHex: string,
  width: number,
  y: number,
  z: number,
  maxAniso: number
): THREE.MeshStandardMaterial {
  const tex = createFixtureSignTexture(text, accentHex, maxAniso);
  const signMesh = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.92, 0.34, 0.08),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42 })
  );
  signMesh.position.set(0, y, z);
  group.add(signMesh);

  // Clean status light strip right below sign (Hijau: Normal, Kuning: Menipis, Merah: Habis)
  const statusBarMat = new THREE.MeshStandardMaterial({
    color: STATUS_COLORS.NORMAL,
    emissive: STATUS_COLORS.NORMAL,
    emissiveIntensity: 0.65,
    roughness: 0.3,
  });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(width * 0.88, 0.065, 0.11), statusBarMat);
  bar.position.set(0, y - 0.21, z + 0.02);
  group.add(bar);
  return statusBarMat;
}

export function buildAllFixtures(
  isSoftwareGl: boolean,
  maxAniso: number
): Record<FixtureId, FixtureVisual> {
  const fixtures = {} as Record<FixtureId, FixtureVisual>;

  (Object.keys(FIXTURE_POSITIONS) as FixtureId[]).forEach((fixtureId) => {
    const spec = FIXTURE_POSITIONS[fixtureId];
    const productId = FIXTURE_TO_DEFAULT_PRODUCT[fixtureId];
    const cfg = PRODUCT_CATALOG[productId];
    const group = new THREE.Group();
    group.name = `fixture_${fixtureId}`;
    group.position.set(spec.pos.x, spec.pos.y, spec.pos.z);
    group.rotation.y = spec.rotY;

    const items: THREE.Group[] = [];
    let statusBarMat: THREE.MeshStandardMaterial;

    if (fixtureId === 'chiller_minuman') {
      // Lemari Pendingin Minuman: Glass-front double-door beverage chiller with cool rim lighting
      const shellMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.35 });
      const innerMat = new THREE.MeshStandardMaterial({ color: 0xe6f4fb, roughness: 0.35, metalness: 0.05 });
      const rimGlowMat = new THREE.MeshStandardMaterial({
        color: 0xbae6fd,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.85,
        roughness: 0.25,
      });

      const back = new THREE.Mesh(new THREE.BoxGeometry(spec.width, spec.height, 0.12), shellMat);
      back.position.set(0, spec.height / 2, -spec.depth / 2 + 0.06);
      back.castShadow = true;
      group.add(back);

      const innerBack = new THREE.Mesh(new THREE.PlaneGeometry(spec.width - 0.18, spec.height - 0.42), innerMat);
      innerBack.position.set(0, spec.height / 2 - 0.05, -spec.depth / 2 + 0.13);
      group.add(innerBack);

      // Left / right insulated walls
      [-1, 1].forEach((s) => {
        const side = new THREE.Mesh(new THREE.BoxGeometry(0.11, spec.height, spec.depth), shellMat);
        side.position.set(s * (spec.width / 2 - 0.055), spec.height / 2, 0);
        side.castShadow = true;
        group.add(side);
        // Cool vertical LED rim strip inside
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.03, spec.height - 0.55, 0.03), rimGlowMat);
        strip.position.set(s * (spec.width / 2 - 0.13), spec.height / 2 - 0.05, spec.depth / 2 - 0.1);
        group.add(strip);
      });

      // Top canopy & bottom compressor plinth
      const base = new THREE.Mesh(new THREE.BoxGeometry(spec.width, 0.32, spec.depth), shellMat);
      base.position.set(0, 0.16, 0);
      group.add(base);
      const top = new THREE.Mesh(new THREE.BoxGeometry(spec.width, 0.26, spec.depth), shellMat);
      top.position.set(0, spec.height - 0.13, 0);
      group.add(top);

      // Cool interior glow light (lightweight, non-shadow)
      const coolGlow = new THREE.Mesh(new THREE.BoxGeometry(spec.width - 0.3, 0.04, 0.08), rimGlowMat);
      coolGlow.position.set(0, spec.height - 0.29, 0.18);
      group.add(coolGlow);

      // 4 interior shelves stocked with bottles
      const shelfYs = [0.36, 0.78, 1.2, 1.62];
      const shelfMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.25 });
      shelfYs.forEach((sy, row) => {
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(spec.width - 0.24, 0.035, spec.depth - 0.22), shelfMat);
        shelf.position.set(0, sy, 0.02);
        group.add(shelf);
        for (let col = 0; col < 8; col++) {
          const item = buildProductMesh('minuman', row + col);
          item.position.set(-1.05 + col * 0.3, sy + 0.018, 0.16);
          group.add(item);
          items.push(item);
        }
      });

      // Double glass sliding doors (depthWrite:false for clean sorting)
      const glassMat = new THREE.MeshPhysicalMaterial({
        color: 0xdff5ff,
        roughness: 0.08,
        metalness: 0.05,
        transparent: true,
        opacity: isSoftwareGl ? 0.24 : 0.22,
        depthWrite: false,
      });
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(spec.width - 0.28, spec.height - 0.62), glassMat);
      glass.position.set(0, spec.height / 2 + 0.02, spec.depth / 2 - 0.02);
      glass.renderOrder = 2;
      group.add(glass);

      // Center door mullion + chrome handles
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.25, metalness: 0.8 });
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.055, spec.height - 0.58, 0.05), frameMat);
      mullion.position.set(0, spec.height / 2 + 0.02, spec.depth / 2);
      group.add(mullion);
      [-0.14, 0.14].forEach((hx) => {
        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.38, 0.06), frameMat);
        handle.position.set(hx, 1.05, spec.depth / 2 + 0.03);
        group.add(handle);
      });

      statusBarMat = addSignHeader(group, 'PENDINGIN MINUMAN', '#0ea5e9', spec.width, spec.height + 0.22, 0.08, maxAniso);
    } else if (fixtureId === 'freezer_eskrim' || fixtureId === 'freezer_nugget') {
      // Island chest freezer with frosted rim, interior well, glass sliding tops, and distinct frozen goods
      const isIceCream = fixtureId === 'freezer_eskrim';
      const bodyColor = isIceCream ? 0xf8fafc : 0xe2e8f0;
      const bumperColor = isIceCream ? 0xec4899 : 0xd97706;
      const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.38, metalness: 0.08 });
      const bumperMat = new THREE.MeshStandardMaterial({ color: bumperColor, roughness: 0.45 });
      const rimMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.28, metalness: 0.65 });
      const frostMat = new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: 0x7dd3fc,
        emissiveIntensity: 0.28,
        roughness: 0.6,
      });

      // Lower insulated chest walls
      const base = new THREE.Mesh(new THREE.BoxGeometry(spec.width, 0.56, spec.depth), bodyMat);
      base.position.y = 0.28;
      base.castShadow = true;
      base.receiveShadow = true;
      group.add(base);

      // Upper chest frame walls around recessed interior tray
      const wallT = 0.1;
      const frontW = new THREE.Mesh(new THREE.BoxGeometry(spec.width, 0.42, wallT), bodyMat);
      frontW.position.set(0, 0.77, spec.depth / 2 - wallT / 2);
      group.add(frontW);
      const backW = new THREE.Mesh(new THREE.BoxGeometry(spec.width, 0.42, wallT), bodyMat);
      backW.position.set(0, 0.77, -spec.depth / 2 + wallT / 2);
      group.add(backW);
      [-1, 1].forEach((s) => {
        const sideW = new THREE.Mesh(new THREE.BoxGeometry(wallT, 0.42, spec.depth - wallT * 2), bodyMat);
        sideW.position.set(s * (spec.width / 2 - wallT / 2), 0.77, 0);
        group.add(sideW);
      });

      // Color bumper band around middle
      const bumper = new THREE.Mesh(new THREE.BoxGeometry(spec.width + 0.04, 0.12, spec.depth + 0.04), bumperMat);
      bumper.position.y = 0.52;
      group.add(bumper);

      // Brushed metal top rim
      const topRim = new THREE.Mesh(new THREE.BoxGeometry(spec.width + 0.03, 0.04, spec.depth + 0.03), rimMat);
      topRim.position.y = 0.99;
      group.add(topRim);

      // Cold floor plate inside freezer
      const tray = new THREE.Mesh(new THREE.BoxGeometry(spec.width - 0.24, 0.05, spec.depth - 0.24), frostMat);
      tray.position.y = 0.64;
      group.add(tray);

      // Center divider inside freezer
      const div = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.26, spec.depth - 0.22), rimMat);
      div.position.y = 0.78;
      group.add(div);

      // Translucent sliding glass top (subtle so contents shine clearly)
      const topGlass = new THREE.Mesh(
        new THREE.PlaneGeometry(spec.width - 0.2, spec.depth - 0.2),
        new THREE.MeshPhysicalMaterial({
          color: 0xdff5ff,
          transparent: true,
          opacity: isSoftwareGl ? 0.2 : 0.18,
          roughness: 0.08,
          depthWrite: false,
        })
      );
      topGlass.rotation.x = -Math.PI / 2;
      topGlass.position.y = 1.02;
      topGlass.renderOrder = 2;
      group.add(topGlass);

      // Populate frozen products inside the chest well (2 rows x 7 cols = 14)
      const prodId: ProductId = isIceCream ? 'es_krim' : 'nugget_sosis';
      const cols = isIceCream ? 7 : 6;
      const rows = 2;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const item = buildProductMesh(prodId, r * 3 + c);
          const xStart = -(spec.width - 0.62) / 2;
          const xStep = cols > 1 ? (spec.width - 0.62) / (cols - 1) : 0;
          item.position.set(xStart + c * xStep, 0.67, r === 0 ? -0.22 : 0.22);
          item.scale.setScalar(isIceCream ? 1.15 : 1.08);
          group.add(item);
          items.push(item);
        }
      }

      // Elevated crisp pole sign on back of island freezer
      const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.6 });
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.65, 8), poleMat);
      pole.position.set(0, 1.28, -spec.depth / 2 + 0.08);
      group.add(pole);

      statusBarMat = addSignHeader(
        group,
        isIceCream ? 'FREEZER ES KRIM' : 'FREEZER NUGGET / SOSIS',
        isIceCream ? '#ec4899' : '#d97706',
        spec.width,
        1.64,
        -spec.depth / 2 + 0.08,
        maxAniso
      );
    } else {
      // Standard Retail Gondola Shelving Unit (Snack, Mie, Deterjen, Susu, Sikat & Pasta Gigi)
      const frameColor = fixtureId === 'rak_susu' ? 0xeef2ff : 0xf1f5f9;
      const trimHex = cfg.warnaUtama;
      const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.55 });
      const shelfMat = new THREE.MeshStandardMaterial({ color: frameColor, roughness: 0.5, metalness: 0.1 });
      const trimMat = new THREE.MeshStandardMaterial({ color: trimHex, roughness: 0.48 });

      // Back panel
      const back = new THREE.Mesh(new THREE.BoxGeometry(spec.width - 0.1, spec.height - 0.15, 0.06), shelfMat);
      back.position.set(0, spec.height / 2, -spec.depth / 2 + 0.08);
      back.castShadow = true;
      back.receiveShadow = true;
      group.add(back);

      // Steel uprights & end caps
      [-1, 1].forEach((s) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, spec.height, 0.09), steelMat);
        post.position.set(s * (spec.width / 2 - 0.035), spec.height / 2, -spec.depth / 2 + 0.08);
        post.castShadow = true;
        group.add(post);
        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, spec.depth - 0.08), steelMat);
        foot.position.set(s * (spec.width / 2 - 0.04), 0.06, 0);
        group.add(foot);
      });

      // Kickplate base
      const kick = new THREE.Mesh(new THREE.BoxGeometry(spec.width - 0.08, 0.16, spec.depth - 0.12), trimMat);
      kick.position.set(0, 0.08, 0.02);
      group.add(kick);

      // Tiered shelves (3 or 4 levels depending on fixture height)
      const shelfCount = spec.height > 1.7 ? 4 : 3;
      const shelfYs =
        shelfCount === 4 ? [0.22, 0.64, 1.06, 1.48] : [0.22, 0.68, 1.12];
      const cols = fixtureId === 'rak_sikat_pasta' ? 8 : 7;

      shelfYs.forEach((sy, r) => {
        const d = spec.depth - 0.16 - r * 0.04;
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(spec.width - 0.12, 0.04, d), shelfMat);
        shelf.position.set(0, sy, -spec.depth / 2 + 0.08 + d / 2);
        shelf.receiveShadow = true;
        group.add(shelf);

        // Price rail accent strip
        const rail = new THREE.Mesh(new THREE.BoxGeometry(spec.width - 0.12, 0.038, 0.02), trimMat);
        rail.position.set(0, sy, -spec.depth / 2 + 0.08 + d);
        group.add(rail);

        for (let c = 0; c < cols; c++) {
          const item = buildProductMesh(productId, r * 2 + c);
          const span = spec.width - 0.48;
          const x = -span / 2 + (span / (cols - 1)) * c;
          item.position.set(x, sy + 0.02, -spec.depth / 2 + 0.08 + d * 0.62);
          group.add(item);
          items.push(item);
        }
      });

      const shortLabels: Partial<Record<FixtureId, string>> = {
        rak_snack: 'RAK JAJAN / SNACK',
        rak_mie: 'RAK MIE INSTAN',
        rak_deterjen: 'RAK DETERJEN',
        rak_susu: 'RAK SUSU',
        rak_sikat_pasta: 'SIKAT & PASTA GIGI',
      };
      statusBarMat = addSignHeader(
        group,
        shortLabels[fixtureId] ?? cfg.namaRak,
        trimHex,
        spec.width,
        spec.height + 0.18,
        0.05,
        maxAniso
      );
    }

    const hitbox = createHitbox(spec.width, spec.height + 0.4, spec.depth, fixtureId);
    group.add(hitbox);

    const updateFill = (ratio: number, status: StockStatus) => {
      const clamped = Math.max(0, Math.min(1, ratio));
      const visibleCount = Math.round(clamped * items.length);
      for (let i = 0; i < items.length; i++) {
        items[i].visible = i < visibleCount;
      }
      const col = STATUS_COLORS[status];
      statusBarMat.color.setHex(col);
      statusBarMat.emissive.setHex(col);
      statusBarMat.emissiveIntensity = status === 'HABIS' ? 1.1 : status === 'MENIPIS' ? 0.85 : 0.6;
    };

    fixtures[fixtureId] = {
      id: fixtureId,
      productId,
      group,
      statusBarMat,
      items,
      hitbox,
      labelAnchor: new THREE.Vector3(spec.pos.x, spec.pos.y + spec.height + 0.65, spec.pos.z),
      updateFill,
    };
  });

  return fixtures;
}
