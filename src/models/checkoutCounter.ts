import * as THREE from 'three';
import { CHECKOUT_LAYOUT } from './layoutCoords';
import { SimulationEvent } from '../types/inventory';

export interface CheckoutCounterVisual {
  group: THREE.Group;
  handleEvents: (events: SimulationEvent[]) => void;
  update: (deltaSec: number) => void;
}

function addBox(
  group: THREE.Group,
  size: THREE.Vector3,
  position: THREE.Vector3,
  material: THREE.Material
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), material);
  mesh.position.copy(position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

export function buildCheckoutCounter(): CheckoutCounterVisual {
  const group = new THREE.Group();
  group.name = 'hvr_checkout_counter';
  group.position.set(CHECKOUT_LAYOUT.counter.x, CHECKOUT_LAYOUT.counter.y, CHECKOUT_LAYOUT.counter.z);

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.62 });
  const greenMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.48 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.4 });
  const topMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.34 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.36, metalness: 0.2 });
  const displayMat = new THREE.MeshStandardMaterial({
    color: 0x0f766e,
    emissive: 0x064e3b,
    emissiveIntensity: 0.35,
    roughness: 0.3,
  });
  const transactionMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    emissive: 0x1e293b,
    emissiveIntensity: 0.12,
    roughness: 0.35,
  });

  addBox(group, new THREE.Vector3(2.0, 0.72, 0.78), new THREE.Vector3(0, 0.45, 0), bodyMat);
  addBox(group, new THREE.Vector3(1.72, 0.32, 0.045), new THREE.Vector3(0, 0.46, 0.414), greenMat);
  addBox(group, new THREE.Vector3(1.72, 0.055, 0.05), new THREE.Vector3(0, 0.72, 0.414), accentMat);
  addBox(group, new THREE.Vector3(2.16, 0.12, 0.92), new THREE.Vector3(0, 0.86, 0), topMat);
  addBox(group, new THREE.Vector3(1.86, 0.07, 0.82), new THREE.Vector3(0, 0.07, 0), greenMat);

  // POS terminal facing the customer side of the counter.
  const posTerminal = addBox(
    group,
    new THREE.Vector3(0.52, 0.38, 0.08),
    new THREE.Vector3(-0.3, 1.18, -0.08),
    darkMat
  );
  posTerminal.name = 'checkout_pos_terminal';
  const display = new THREE.Mesh(
    new THREE.PlaneGeometry(0.44, 0.28),
    displayMat
  );
  display.name = 'checkout_pos_display';
  display.position.set(-0.3, 1.18, -0.033);
  group.add(display);
  addBox(group, new THREE.Vector3(0.34, 0.045, 0.25), new THREE.Vector3(-0.3, 0.98, -0.1), darkMat);
  addBox(group, new THREE.Vector3(0.07, 0.2, 0.07), new THREE.Vector3(-0.3, 1.08, -0.1), darkMat);

  // Barcode scanner and payment pad.
  const scanner = addBox(
    group,
    new THREE.Vector3(0.32, 0.07, 0.24),
    new THREE.Vector3(0.48, 0.97, 0.1),
    darkMat
  );
  scanner.name = 'checkout_barcode_scanner';
  addBox(group, new THREE.Vector3(0.2, 0.018, 0.11), new THREE.Vector3(0.48, 1.012, 0.1), accentMat);
  addBox(group, new THREE.Vector3(0.25, 0.08, 0.2), new THREE.Vector3(0.78, 0.97, -0.15), darkMat);
  const paymentDisplay = new THREE.Mesh(
    new THREE.PlaneGeometry(0.17, 0.1),
    new THREE.MeshBasicMaterial({ color: 0x93c5fd })
  );
  paymentDisplay.rotation.x = -Math.PI / 2;
  paymentDisplay.position.set(0.78, 1.015, -0.15);
  group.add(paymentDisplay);

  // Compact impulse-goods rack on the counter.
  [-0.82, -0.48].forEach((x) => {
    addBox(group, new THREE.Vector3(0.025, 0.28, 0.025), new THREE.Vector3(x, 1.05, 0.1), greenMat);
  });
  addBox(group, new THREE.Vector3(0.36, 0.035, 0.28), new THREE.Vector3(-0.65, 0.98, 0.1), greenMat);
  addBox(group, new THREE.Vector3(0.36, 0.035, 0.28), new THREE.Vector3(-0.65, 1.14, 0.1), greenMat);
  [
    { x: -0.74, y: 1.07, color: 0xf59e0b },
    { x: -0.56, y: 1.07, color: 0x3b82f6 },
    { x: -0.74, y: 1.23, color: 0xef4444 },
    { x: -0.56, y: 1.23, color: 0x84cc16 },
  ].forEach(({ x, y, color }) => {
    const productMat = new THREE.MeshStandardMaterial({ color, roughness: 0.55 });
    addBox(group, new THREE.Vector3(0.12, 0.12, 0.12), new THREE.Vector3(x, y, 0.1), productMat);
  });

  const queueLineMat = new THREE.MeshBasicMaterial({
    color: 0x94a3b8,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    toneMapped: false,
  });
  const queueMarkerMat = new THREE.MeshBasicMaterial({
    color: 0x15803d,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    toneMapped: false,
  });
  const queueRails = [
    {
      size: new THREE.Vector3(1.28, 0.012, 0.025),
      position: new THREE.Vector3(-0.35, 0.015, 0.56),
      material: queueLineMat,
    },
    {
      size: new THREE.Vector3(1.28, 0.012, 0.025),
      position: new THREE.Vector3(-0.35, 0.015, 0.98),
      material: queueLineMat,
    },
  ];
  queueRails.forEach(({ size, position, material }) => {
    const line = addBox(group, size, position, material);
    line.castShadow = false;
    line.receiveShadow = false;
  });
  [-0.75, -0.35, 0.05].forEach((x) => {
    const marker = addBox(
      group,
      new THREE.Vector3(0.025, 0.014, 0.18),
      new THREE.Vector3(x, 0.016, 0.77),
      queueMarkerMat
    );
    marker.castShadow = false;
    marker.receiveShadow = false;
  });

  const transactionLight = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), transactionMat);
  transactionLight.name = 'checkout_transaction_indicator';
  transactionLight.position.set(0.82, 0.88, 0.43);
  group.add(transactionLight);

  let transactionRemaining = 0;
  const setTransactionActive = (active: boolean) => {
    transactionMat.color.setHex(active ? 0x22c55e : 0x64748b);
    transactionMat.emissive.setHex(active ? 0x16a34a : 0x1e293b);
    transactionMat.emissiveIntensity = active ? 0.9 : 0.12;
    displayMat.emissiveIntensity = active ? 0.9 : 0.35;
  };

  return {
    group,
    handleEvents: (events) => {
      if (events.some((event) => event.type === 'BARANG_KELUAR' && event.qty > 0 && event.cashierName)) {
        transactionRemaining = 1.2;
        setTransactionActive(true);
      }
    },
    update: (deltaSec) => {
      if (transactionRemaining <= 0) return;
      transactionRemaining = Math.max(0, transactionRemaining - deltaSec);
      if (transactionRemaining === 0) setTransactionActive(false);
    },
  };
}
