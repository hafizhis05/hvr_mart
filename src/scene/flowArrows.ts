import * as THREE from 'three';
import {
  BUILDING,
  CHECKOUT_LAYOUT,
  FIXTURE_POSITIONS,
  FRONT_AISLE_Z,
  MAIN_AISLE_Z,
  TRUCK_DOCK_YAW,
  TRUCK_PATH,
  TRUCK_SIDE_LOADING_ANCHOR,
  DESTRUCTION_CONTAINER_POSITION,
  EXPIRED_ACCESS_OUTSIDE_DOOR,
  EXPIRED_ACCESS_TO_CONTAINER_ROUTE,
  EXPIRED_ACCESS_TO_TRUCK_ROUTE,
  EXPIRED_AREA_PICKUP_POINT,
  EXPIRED_TRUCK_LOADING_POINT,
  WASTE_TRUCK_PATH,
  ZONE_CENTERS,
} from '../models/layoutCoords';
import { FixtureId, SimulationEvent, StockLocation, TruckDeliveryState } from '../types/inventory';

interface FlowRoute {
  group: THREE.Group;
  curve: THREE.CatmullRomCurve3;
  pulses: Array<{ mesh: THREE.Mesh; phase: number; speed: number }>;
}

interface TimedFlowRoute {
  route: FlowRoute;
  remaining: number;
}

const FLOW_Y = BUILDING.floorY + 0.075;
const DOCK_DECK_Y = 0.61;
const FLOW_DURATION = 6;
const RECEIVING_FLOW_ANCHOR = {
  x: ZONE_CENTERS.receiving_dock.x + 1.15,
  z: ZONE_CENTERS.receiving_dock.z,
};
const FLOW_COLORS = {
  receiving: 0x3b72b8,
  storage: 0x438863,
  checkout: 0x47899b,
  expired: 0xc98642,
  damaged: 0x8069ad,
  waste: 0x15803d,
};

export class FlowArrowSystem {
  public group = new THREE.Group();
  private truckRoute: FlowRoute;
  private truckState: TruckDeliveryState = 'WAITING_FOR_TRUCK';
  private timedRoutes = new Map<string, TimedFlowRoute>();
  private visible = true;
  private readonly up = new THREE.Vector3(0, 1, 0);

  constructor() {
    this.group.name = 'system_dynamics_flow_arrows';

    const truckDockPosition = new THREE.Vector3(
      TRUCK_PATH.dockStop.x,
      TRUCK_PATH.dockStop.y,
      TRUCK_PATH.dockStop.z
    );
    const truckSideAnchor = new THREE.Vector3(
      TRUCK_SIDE_LOADING_ANCHOR.x,
      TRUCK_SIDE_LOADING_ANCHOR.y,
      TRUCK_SIDE_LOADING_ANCHOR.z
    )
      .applyAxisAngle(this.up, TRUCK_DOCK_YAW)
      .add(truckDockPosition);
    this.truckRoute = this.createRoute('truck_to_receiving', FLOW_COLORS.receiving, [
      truckSideAnchor,
      new THREE.Vector3(TRUCK_PATH.dockDrop.x, DOCK_DECK_Y, TRUCK_PATH.dockDrop.z),
      new THREE.Vector3(BUILDING.maxX + 0.15, DOCK_DECK_Y, TRUCK_PATH.dockStop.z),
      new THREE.Vector3(BUILDING.maxX - 0.12, BUILDING.floorY + 0.42, TRUCK_PATH.dockStop.z),
      new THREE.Vector3(BUILDING.maxX - 0.78, FLOW_Y, TRUCK_PATH.dockStop.z),
      new THREE.Vector3(RECEIVING_FLOW_ANCHOR.x + 0.85, FLOW_Y, RECEIVING_FLOW_ANCHOR.z),
      new THREE.Vector3(RECEIVING_FLOW_ANCHOR.x, FLOW_Y, RECEIVING_FLOW_ANCHOR.z),
    ]);
  }

  private createRoute(id: string, color: number, points: THREE.Vector3[]): FlowRoute {
    const group = new THREE.Group();
    group.name = `flow_${id}`;
    group.visible = false;

    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, Math.max(32, Math.ceil(curve.getLength() * 8)), 0.05, 8, false),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.06,
        roughness: 0.45,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      })
    );
    tube.renderOrder = 2;
    group.add(tube);

    const direction = new THREE.Vector3();
    const arrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.26, 10),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.08,
        roughness: 0.4,
      })
    );
    arrow.position.copy(curve.getPointAt(0.96));
    curve.getTangentAt(0.96, direction);
    arrow.quaternion.setFromUnitVectors(this.up, direction);
    arrow.renderOrder = 3;
    group.add(arrow);

    const markerGeometry = new THREE.SphereGeometry(0.09, 10, 8);
    const startMarker = new THREE.Mesh(markerGeometry, new THREE.MeshBasicMaterial({ color }));
    startMarker.position.copy(curve.getPointAt(0));
    startMarker.renderOrder = 3;
    group.add(startMarker);

    const endMarker = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 10, 8),
      new THREE.MeshBasicMaterial({ color })
    );
    endMarker.position.copy(curve.getPointAt(1));
    endMarker.renderOrder = 3;
    group.add(endMarker);

    const pulseGeometry = new THREE.SphereGeometry(0.085, 10, 8);
    const pulseMaterial = new THREE.MeshBasicMaterial({ color });
    const pulse = new THREE.Mesh(pulseGeometry, pulseMaterial);
    pulse.position.copy(curve.getPointAt(0));
    pulse.renderOrder = 4;
    group.add(pulse);

    this.group.add(group);
    return { group, curve, pulses: [{ mesh: pulse, phase: 0, speed: 0.19 }] };
  }

  private makePoints(points: Array<[number, number]>): THREE.Vector3[] {
    return points.map(([x, z]) => new THREE.Vector3(x, FLOW_Y, z));
  }

  private fixtureRoutePoints(
    fixtureId: FixtureId,
    destination: 'expired' | 'damaged',
    sourceLocation: StockLocation = 'etalase'
  ): THREE.Vector3[] {
    if (sourceLocation === 'gudang') {
      const zone = destination === 'expired' ? ZONE_CENTERS.expired_zone : ZONE_CENTERS.damaged_zone;
      return this.makePoints([
        [ZONE_CENTERS.warehouse_storage.x, ZONE_CENTERS.warehouse_storage.z],
        [ZONE_CENTERS.warehouse_storage.x, -4.65],
        [-3.9, -4.55],
        [-4.8, -4.55],
        [-5.15, zone.z > -4.5 ? -3.95 : -4.9],
        [-5.85, zone.z],
      ]);
    }

    const fixture = FIXTURE_POSITIONS[fixtureId];
    const aisle =
      fixture.pos.z > 0.8
        ? this.makePoints([
            [fixture.staffPos.x, fixture.staffPos.z],
            [fixture.staffPos.x, FRONT_AISLE_Z],
            [0, FRONT_AISLE_Z],
            [0, MAIN_AISLE_Z],
            [-0.25, MAIN_AISLE_Z],
            [-0.25, -2.35],
            [0, -3.35],
            [-4.95, -3.35],
          ])
        : this.makePoints([
            [fixture.staffPos.x, fixture.staffPos.z],
            [fixture.staffPos.x, MAIN_AISLE_Z],
            [-0.25, MAIN_AISLE_Z],
            [-0.25, -2.35],
            [0, -3.35],
            [-4.95, -3.35],
          ]);

    if (destination === 'expired') {
      aisle.push(
        ...this.makePoints([
          [-4.95, -4.4],
          [-4.95, -5.85],
          [-5.85, ZONE_CENTERS.expired_zone.z],
        ])
      );
    } else {
      aisle.push(...this.makePoints([[-5.85, ZONE_CENTERS.damaged_zone.z]]));
    }

    return aisle;
  }

  private checkoutRoutePoints(fixtureId: FixtureId): THREE.Vector3[] {
    const fixture = FIXTURE_POSITIONS[fixtureId];
    const points =
      fixture.pos.z > 0.8
        ? this.makePoints([
            [fixture.staffPos.x, fixture.staffPos.z],
            [fixture.staffPos.x, FRONT_AISLE_Z],
            [6.05, FRONT_AISLE_Z],
          ])
        : this.makePoints([
            [fixture.staffPos.x, fixture.staffPos.z],
            [fixture.staffPos.x, MAIN_AISLE_Z],
            [0, MAIN_AISLE_Z],
            [0, FRONT_AISLE_Z],
            [6.05, FRONT_AISLE_Z],
          ]);

    points.push(
      new THREE.Vector3(6.05, FLOW_Y, 3.58),
      new THREE.Vector3(7.0, FLOW_Y, 3.58),
      new THREE.Vector3(7.08, BUILDING.floorY + 1.0, 3.43),
      new THREE.Vector3(
        CHECKOUT_LAYOUT.counter.x + 0.48,
        BUILDING.floorY + 1.0,
        CHECKOUT_LAYOUT.counter.z + 0.1
      )
    );
    return points;
  }

  private activateRoute(id: string, color: number, points: THREE.Vector3[]): void {
    let active = this.timedRoutes.get(id);
    if (!active) {
      active = { route: this.createRoute(id, color, points), remaining: FLOW_DURATION };
      this.timedRoutes.set(id, active);
    } else {
      active.remaining = FLOW_DURATION;
      active.route.pulses.forEach((pulse) => (pulse.phase = 0));
    }
    active.route.group.visible = this.visible;
  }

  public handleEvents(events: SimulationEvent[]): void {
    for (const event of events) {
      if (event.qty <= 0) continue;

      if (event.type === 'BARANG_MASUK') {
        this.activateRoute(
          'receiving_to_storage',
          FLOW_COLORS.storage,
          this.makePoints([
            [RECEIVING_FLOW_ANCHOR.x, RECEIVING_FLOW_ANCHOR.z],
            [7.3, -3.95],
            [4.7, -3.95],
            [2.5, -4.2],
            [0.8, -4.55],
            [-0.2, -4.65],
            [ZONE_CENTERS.warehouse_storage.x, -4.72],
            [ZONE_CENTERS.warehouse_storage.x, ZONE_CENTERS.warehouse_storage.z],
          ])
        );
      } else if ((event.type === 'RESTOCK_BERHASIL' || event.type === 'RESTOCK') && event.fixtureId) {
        const fixture = FIXTURE_POSITIONS[event.fixtureId];
        const points = this.makePoints([
          [ZONE_CENTERS.warehouse_storage.x, ZONE_CENTERS.warehouse_storage.z],
          [-0.2, -4.65],
          [0.0, -3.2],
          [0.0, -2.0],
          [0, MAIN_AISLE_Z],
          [fixture.staffPos.x, MAIN_AISLE_Z],
          [fixture.staffPos.x, fixture.staffPos.z],
        ]);
        this.activateRoute(
          `restock_${event.fixtureId}`,
          FLOW_COLORS.storage,
          points
        );
      } else if (event.type === 'BARANG_KELUAR' && event.fixtureId) {
        this.activateRoute(
          `checkout_outflow_${event.fixtureId}`,
          FLOW_COLORS.checkout,
          this.checkoutRoutePoints(event.fixtureId)
        );
      } else if (event.type === 'KEDALUWARSA' && event.fixtureId) {
        this.activateRoute(
          `expired_${event.fixtureId}`,
          FLOW_COLORS.expired,
          this.fixtureRoutePoints(event.fixtureId, 'expired', event.sourceLocation)
        );
      } else if (event.type === 'RUSAK' && event.fixtureId) {
        this.activateRoute(
          `damaged_${event.fixtureId}`,
          FLOW_COLORS.damaged,
          this.fixtureRoutePoints(event.fixtureId, 'damaged', event.sourceLocation)
        );
      } else if (event.type === 'SALAH_KIRIM') {
        const points = this.makePoints([
          [RECEIVING_FLOW_ANCHOR.x, RECEIVING_FLOW_ANCHOR.z],
          [7.3, -3.95],
          [4.8, -3.95],
          [2.0, -3.9],
          [0, -3.4],
          [-4.5, -3.3],
          [-5.85, ZONE_CENTERS.damaged_zone.z],
        ]);
        this.activateRoute(
          'incoming_damaged',
          FLOW_COLORS.damaged,
          points
        );
      } else if (event.type === 'RETUR_KE_SUPPLIER') {
        this.activateRoute(
          `expired_return_${event.productId ?? event.id}`,
          0x0f766e,
          [
            new THREE.Vector3(EXPIRED_AREA_PICKUP_POINT.x, FLOW_Y, EXPIRED_AREA_PICKUP_POINT.z),
            new THREE.Vector3(EXPIRED_ACCESS_OUTSIDE_DOOR.x, FLOW_Y, EXPIRED_ACCESS_OUTSIDE_DOOR.z),
            ...EXPIRED_ACCESS_TO_TRUCK_ROUTE.map(({ x, z }) => new THREE.Vector3(x, FLOW_Y, z)),
            new THREE.Vector3(EXPIRED_TRUCK_LOADING_POINT.x, FLOW_Y, EXPIRED_TRUCK_LOADING_POINT.z),
          ]
        );
      } else if (event.type === 'PEMBUANGAN_KE_TEMPAT_SAMPAH') {
        this.activateRoute(
          `expired_disposal_${event.productId ?? event.id}`,
          FLOW_COLORS.waste,
          [
            new THREE.Vector3(EXPIRED_AREA_PICKUP_POINT.x, FLOW_Y, EXPIRED_AREA_PICKUP_POINT.z),
            new THREE.Vector3(EXPIRED_ACCESS_OUTSIDE_DOOR.x, FLOW_Y, EXPIRED_ACCESS_OUTSIDE_DOOR.z),
            ...EXPIRED_ACCESS_TO_CONTAINER_ROUTE.map(({ x, z }) => new THREE.Vector3(x, FLOW_Y, z)),
            new THREE.Vector3(DESTRUCTION_CONTAINER_POSITION.x, FLOW_Y, DESTRUCTION_CONTAINER_POSITION.z),
          ]
        );
      } else if (event.type === 'PENGANGKUTAN_SAMPAH') {
        this.activateRoute(
          `waste_pickup_${event.productId ?? event.id}`,
          FLOW_COLORS.waste,
          [
            new THREE.Vector3(DESTRUCTION_CONTAINER_POSITION.x, FLOW_Y, DESTRUCTION_CONTAINER_POSITION.z),
            new THREE.Vector3(-6.8, FLOW_Y, DESTRUCTION_CONTAINER_POSITION.z),
            new THREE.Vector3(WASTE_TRUCK_PATH.dockStop.x, FLOW_Y, DESTRUCTION_CONTAINER_POSITION.z),
            new THREE.Vector3(WASTE_TRUCK_PATH.dockStop.x, FLOW_Y, WASTE_TRUCK_PATH.dockStop.z),
            new THREE.Vector3(WASTE_TRUCK_PATH.dockStop.x + 1.18, FLOW_Y, WASTE_TRUCK_PATH.dockStop.z),
          ]
        );
      }
    }
  }

  public update(deltaSec: number, animate = true): void {
    if (animate && this.truckRoute.group.visible) this.updatePulses(this.truckRoute, deltaSec);
    for (const [id, active] of this.timedRoutes) {
      if (animate) active.remaining -= deltaSec;
      if (active.remaining <= 0) {
        this.disposeRoute(active.route);
        this.timedRoutes.delete(id);
        continue;
      }
      if (animate && active.route.group.visible) this.updatePulses(active.route, deltaSec);
    }
  }

  private disposeRoute(route: FlowRoute): void {
    this.group.remove(route.group);
    route.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => material.dispose());
    });
  }

  private updatePulses(route: FlowRoute, deltaSec: number): void {
    for (const pulse of route.pulses) {
      pulse.phase = (pulse.phase + deltaSec * pulse.speed) % 1;
      route.curve.getPointAt(pulse.phase, pulse.mesh.position);
    }
  }

  public setTruckState(state: TruckDeliveryState): void {
    this.truckState = state;
    const truckIsAtDock =
      state === 'DOOR_OPENING' ||
      state === 'READY_TO_UNLOAD' ||
      state === 'UNLOADING' ||
      state === 'UNLOADING_COMPLETED';
    this.truckRoute.group.visible = this.visible && truckIsAtDock;
  }

  public reset(): void {
    this.timedRoutes.forEach(({ route }) => this.disposeRoute(route));
    this.timedRoutes.clear();
    this.truckState = 'WAITING_FOR_TRUCK';
    this.truckRoute.group.visible = false;
    this.truckRoute.pulses.forEach((pulse) => {
      pulse.phase = 0;
      pulse.mesh.position.copy(this.truckRoute.curve.getPointAt(0));
    });
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.group.visible = visible;
    this.setTruckState(this.truckState);
    this.timedRoutes.forEach(({ route }) => (route.group.visible = visible));
  }
}
