import * as THREE from 'three';
import { ProductId } from '../types/inventory';

/**
 * Creates a recognizable Low Poly composite product geometry group for each of the 8 product categories.
 * Every group is pivoted bottom-center (y = 0) so items sit flush on shelves and freezer trays.
 */
export function buildProductMesh(productId: ProductId, variantIndex = 0): THREE.Group {
  const g = new THREE.Group();
  g.name = `product_${productId}_${variantIndex}`;

  const meshFamily = (() => {
    if (['air_mineral', 'teh_kemasan', 'minuman_jus', 'minuman_soda', 'minuman'].includes(productId)) return 'minuman';
    if (['snack_kemasan', 'biskuit', 'roti', 'keripik', 'snack'].includes(productId)) return 'snack';
    if (['mi_instan', 'makanan_kaleng', 'mie'].includes(productId)) return 'mie';
    if (['deterjen', 'pembersih_lantai', 'tisu'].includes(productId)) return 'deterjen';
    if (['susu_kotak', 'susu'].includes(productId)) return 'susu';
    if (['pasta_gigi', 'sabun_mandi', 'sampo', 'sikat_pasta'].includes(productId)) return 'sikat_pasta';
    if (['cokelat', 'es_krim'].includes(productId)) return 'es_krim';
    return 'nugget_sosis';
  })();

  switch (meshFamily) {
    case 'minuman': {
      // Beverage bottle: Lathe silhouette + label band + cap
      const pts = [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(0.055, 0),
        new THREE.Vector2(0.06, 0.03),
        new THREE.Vector2(0.058, 0.16),
        new THREE.Vector2(0.032, 0.22),
        new THREE.Vector2(0.024, 0.265),
        new THREE.Vector2(0, 0.265),
      ];
      const colors = [0x38bdf8, 0x0ea5e9, 0x16a34a, 0xf97316];
      const labelColor = colors[variantIndex % colors.length];
      const bodyMat = new THREE.MeshStandardMaterial({
        color: 0xdcf2ff,
        roughness: 0.18,
        metalness: 0.05,
        transparent: true,
        opacity: 0.9,
      });
      const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 8), bodyMat);
      g.add(body);
      const label = new THREE.Mesh(
        new THREE.CylinderGeometry(0.061, 0.061, 0.075, 8),
        new THREE.MeshStandardMaterial({ color: labelColor, roughness: 0.55 })
      );
      label.position.y = 0.105;
      g.add(label);
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.026, 0.026, 0.032, 8),
        new THREE.MeshStandardMaterial({ color: labelColor, roughness: 0.4 })
      );
      cap.position.y = 0.275;
      g.add(cap);
      break;
    }

    case 'snack': {
      // Pillow-pack snack bag with crimped top/bottom seals
      const colors = [0xf59e0b, 0xef4444, 0x10b981, 0x8b5cf6];
      const c = colors[variantIndex % colors.length];
      const bagMat = new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0.15 });
      const belly = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.19, 0.07), bagMat);
      belly.position.y = 0.115;
      belly.scale.set(1, 1, 1.0);
      g.add(belly);
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(0.148, 0.05, 0.073),
        new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.5 })
      );
      stripe.position.y = 0.13;
      g.add(stripe);
      const sealMat = new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 });
      const topSeal = new THREE.Mesh(new THREE.BoxGeometry(0.148, 0.024, 0.015), sealMat);
      topSeal.position.y = 0.22;
      g.add(topSeal);
      const botSeal = new THREE.Mesh(new THREE.BoxGeometry(0.148, 0.022, 0.015), sealMat);
      botSeal.position.y = 0.011;
      g.add(botSeal);
      break;
    }

    case 'mie': {
      // Instant noodle packs & mini carton bundle
      const colors = [0xdc2626, 0xfacc15, 0xea580c];
      const c = colors[variantIndex % colors.length];
      const pack = new THREE.Mesh(
        new THREE.BoxGeometry(0.17, 0.115, 0.075),
        new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 })
      );
      pack.position.y = 0.058;
      g.add(pack);
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(0.174, 0.036, 0.078),
        new THREE.MeshStandardMaterial({ color: 0xfff7ed, roughness: 0.6 })
      );
      band.position.y = 0.068;
      g.add(band);
      const seal = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.03, 0.081),
        new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.55 })
      );
      seal.position.set(0.03, 0.068, 0);
      g.add(seal);
      break;
    }

    case 'deterjen': {
      // Alternate liquid detergent jug (body + handle + spout cap) and refill pouch
      const isJug = variantIndex % 2 === 0;
      if (isJug) {
        const jugColor = variantIndex % 4 === 0 ? 0x0284c7 : 0x16a34a;
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(0.15, 0.22, 0.095),
          new THREE.MeshStandardMaterial({ color: jugColor, roughness: 0.35 })
        );
        body.position.y = 0.11;
        g.add(body);
        const shoulder = new THREE.Mesh(
          new THREE.CylinderGeometry(0.035, 0.068, 0.055, 6),
          new THREE.MeshStandardMaterial({ color: jugColor, roughness: 0.35 })
        );
        shoulder.position.set(-0.02, 0.245, 0);
        g.add(shoulder);
        const cap = new THREE.Mesh(
          new THREE.CylinderGeometry(0.034, 0.036, 0.042, 8),
          new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })
        );
        cap.position.set(-0.02, 0.285, 0);
        g.add(cap);
        const handle = new THREE.Mesh(
          new THREE.BoxGeometry(0.032, 0.11, 0.038),
          new THREE.MeshStandardMaterial({ color: jugColor, roughness: 0.4 })
        );
        handle.position.set(0.078, 0.155, 0);
        g.add(handle);
        const label = new THREE.Mesh(
          new THREE.BoxGeometry(0.11, 0.105, 0.098),
          new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.55 })
        );
        label.position.y = 0.1;
        g.add(label);
      } else {
        const pouch = new THREE.Mesh(
          new THREE.BoxGeometry(0.135, 0.195, 0.062),
          new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.38, metalness: 0.12 })
        );
        pouch.position.y = 0.098;
        g.add(pouch);
        const accent = new THREE.Mesh(
          new THREE.BoxGeometry(0.138, 0.055, 0.066),
          new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 })
        );
        accent.position.y = 0.115;
        g.add(accent);
        const nozzle = new THREE.Mesh(
          new THREE.CylinderGeometry(0.018, 0.02, 0.034, 6),
          new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.3 })
        );
        nozzle.position.set(-0.035, 0.21, 0);
        g.add(nozzle);
      }
      break;
    }

    case 'susu': {
      // Gable-top UHT milk carton with blue/cream label and pour cap
      const colors = [0x1d4ed8, 0xdc2626, 0x92400e];
      const accent = colors[variantIndex % colors.length];
      const carton = new THREE.Mesh(
        new THREE.BoxGeometry(0.105, 0.21, 0.09),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 })
      );
      carton.position.y = 0.105;
      g.add(carton);
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(0.108, 0.095, 0.094),
        new THREE.MeshStandardMaterial({ color: accent, roughness: 0.5 })
      );
      band.position.y = 0.11;
      g.add(band);
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(0.072, 0.052, 4),
        new THREE.MeshStandardMaterial({ color: accent, roughness: 0.5 })
      );
      roof.position.y = 0.236;
      roof.rotation.y = Math.PI / 4;
      g.add(roof);
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.015, 0.015, 0.018, 8),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 })
      );
      cap.position.set(0.022, 0.245, 0.02);
      g.add(cap);
      break;
    }

    case 'sikat_pasta': {
      // Toothpaste box + upright toothbrush blister card
      const isToothbrush = variantIndex % 2 === 1;
      if (isToothbrush) {
        const card = new THREE.Mesh(
          new THREE.BoxGeometry(0.075, 0.235, 0.022),
          new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.4 })
        );
        card.position.y = 0.118;
        g.add(card);
        const brush = new THREE.Mesh(
          new THREE.BoxGeometry(0.02, 0.175, 0.028),
          new THREE.MeshStandardMaterial({ color: variantIndex % 4 === 1 ? 0x0d9488 : 0xec4899, roughness: 0.3 })
        );
        brush.position.y = 0.115;
        g.add(brush);
        const bristle = new THREE.Mesh(
          new THREE.BoxGeometry(0.022, 0.036, 0.035),
          new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 })
        );
        bristle.position.set(0, 0.185, 0.006);
        g.add(bristle);
      } else {
        const boxColor = variantIndex % 4 === 0 ? 0x0d9488 : 0x2563eb;
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(0.165, 0.055, 0.052),
          new THREE.MeshStandardMaterial({ color: boxColor, roughness: 0.45 })
        );
        box.position.y = 0.028;
        g.add(box);
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(0.168, 0.022, 0.055),
          new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 })
        );
        stripe.position.y = 0.036;
        g.add(stripe);
      }
      break;
    }

    case 'es_krim': {
      // Ice cream tub & popsicles pack
      const flavors = [0xf472b6, 0x38bdf8, 0xfde047, 0x92400e];
      const f = flavors[variantIndex % flavors.length];
      const tub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.095, 0.08, 0.125, 10),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.38 })
      );
      tub.position.y = 0.063;
      g.add(tub);
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.093, 0.088, 0.05, 10),
        new THREE.MeshStandardMaterial({ color: f, roughness: 0.42 })
      );
      band.position.y = 0.072;
      g.add(band);
      const lid = new THREE.Mesh(
        new THREE.CylinderGeometry(0.102, 0.102, 0.022, 10),
        new THREE.MeshStandardMaterial({ color: f, roughness: 0.28 })
      );
      lid.position.y = 0.132;
      g.add(lid);
      break;
    }

    case 'nugget_sosis': {
      // Frozen nugget / sausage tray packs
      const isSausage = variantIndex % 2 === 1;
      const trayColor = isSausage ? 0xb91c1c : 0xd97706;
      const pack = new THREE.Mesh(
        new THREE.BoxGeometry(0.21, 0.085, 0.155),
        new THREE.MeshStandardMaterial({ color: trayColor, roughness: 0.42 })
      );
      pack.position.y = 0.043;
      g.add(pack);
      const label = new THREE.Mesh(
        new THREE.BoxGeometry(0.15, 0.088, 0.105),
        new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.5 })
      );
      label.position.y = 0.044;
      g.add(label);
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.091, 0.11),
        new THREE.MeshStandardMaterial({ color: isSausage ? 0x7f1d1d : 0x16a34a, roughness: 0.45 })
      );
      strip.position.set(-0.045, 0.045, 0);
      g.add(strip);
      break;
    }
  }

  // Slight shadow performance hygiene
  g.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = false;
      obj.receiveShadow = true;
    }
  });
  return g;
}
