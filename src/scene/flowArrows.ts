import * as THREE from 'three';

interface FlowArrowDef {
  id: string;
  color: number;
  points: THREE.Vector3[];
  speed: number;
}

export class FlowArrowSystem {
  public group = new THREE.Group();
  private pulses: Array<{
    curve: THREE.CatmullRomCurve3;
    mesh: THREE.Mesh;
    phase: number;
    speed: number;
  }> = [];

  constructor() {
    this.group.name = 'system_dynamics_flow_arrows';

    // Pure inventory flow arrows (ZERO sales arrow!)
    const defs: FlowArrowDef[] = [
      // 1. Pemasok (Truk) -> Area Penerimaan -> Gudang Stok Normal (Biru)
      {
        id: 'barang_masuk',
        color: 0x2563eb,
        speed: 0.42,
        points: [
          new THREE.Vector3(12.2, 3.1, -4.2),
          new THREE.Vector3(9.4, 3.9, -4.2),
          new THREE.Vector3(6.4, 3.3, -4.4),
          new THREE.Vector3(1.5, 3.5, -5.2),
        ],
      },
      // 2. Penerimaan -> Barang Rusak / Salah Kirim langsung (Ungu)
      {
        id: 'salah_kirim',
        color: 0x7c3aed,
        speed: 0.35,
        points: [
          new THREE.Vector3(6.0, 2.8, -3.5),
          new THREE.Vector3(0.0, 3.8, -3.1),
          new THREE.Vector3(-7.1, 2.6, -3.15),
        ],
      },
      // 3. Gudang Stok Normal -> Koridor -> Etalase (Hijau - Restock)
      {
        id: 'restock',
        color: 0x16a34a,
        speed: 0.48,
        points: [
          new THREE.Vector3(0.4, 3.25, -5.0),
          new THREE.Vector3(0.0, 4.15, -1.7),
          new THREE.Vector3(0.0, 3.15, 0.45),
        ],
      },
      // 4. Etalase -> Area Barang Kedaluwarsa (Oranye)
      {
        id: 'kedaluwarsa',
        color: 0xea580c,
        speed: 0.34,
        points: [
          new THREE.Vector3(-4.2, 2.95, -0.5),
          new THREE.Vector3(-6.2, 4.25, -2.1),
          new THREE.Vector3(-7.1, 2.7, -5.85),
        ],
      },
      // 5. Etalase -> Area Barang Rusak (Ungu)
      {
        id: 'rusak',
        color: 0x7c3aed,
        speed: 0.36,
        points: [
          new THREE.Vector3(-5.8, 2.75, 1.1),
          new THREE.Vector3(-6.8, 4.15, -1.6),
          new THREE.Vector3(-7.1, 2.65, -3.15),
        ],
      },
    ];

    const coneGeo = new THREE.ConeGeometry(0.18, 0.46, 8);
    coneGeo.rotateX(Math.PI / 2);

    const pulseGeo = new THREE.SphereGeometry(0.13, 8, 8);
    const _tan = new THREE.Vector3();

    defs.forEach((d) => {
      const curve = new THREE.CatmullRomCurve3(d.points);
      const tubeGeo = new THREE.TubeGeometry(curve, 24, 0.055, 6, false);
      const tubeMat = new THREE.MeshStandardMaterial({
        color: d.color,
        emissive: d.color,
        emissiveIntensity: 0.3,
        roughness: 0.35,
        transparent: true,
        opacity: 0.8,
      });
      const tube = new THREE.Mesh(tubeGeo, tubeMat);
      this.group.add(tube);

      const endPos = curve.getPointAt(1);
      curve.getTangentAt(1, _tan);
      const head = new THREE.Mesh(
        coneGeo,
        new THREE.MeshStandardMaterial({ color: d.color, emissive: d.color, emissiveIntensity: 0.42, roughness: 0.3 })
      );
      head.position.copy(endPos);
      head.lookAt(endPos.clone().add(_tan));
      this.group.add(head);

      for (let i = 0; i < 2; i++) {
        const bead = new THREE.Mesh(
          pulseGeo,
          new THREE.MeshBasicMaterial({ color: 0xffffff })
        );
        this.group.add(bead);
        this.pulses.push({
          curve,
          mesh: bead,
          phase: i * 0.5,
          speed: d.speed,
        });
      }
    });
  }

  private _pos = new THREE.Vector3();

  public update(deltaSec: number): void {
    if (!this.group.visible) return;
    for (let i = 0; i < this.pulses.length; i++) {
      const p = this.pulses[i];
      p.phase = (p.phase + deltaSec * p.speed) % 1;
      p.curve.getPointAt(p.phase, this._pos);
      p.mesh.position.copy(this._pos);
    }
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
  }
}
