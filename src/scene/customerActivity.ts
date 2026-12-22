import * as THREE from 'three';
import { CharacterRig } from '../models/actorsAndTruck';
import {
  BUILDING,
  CHECKOUT_LAYOUT,
  FIXTURE_POSITIONS,
  FRONT_AISLE_Z,
  MAIN_AISLE_Z,
} from '../models/layoutCoords';
import { getUnexpiredBatchQty } from '../simulation/systemDynamics';
import { FixtureId, ProductId, SimulationSnapshot } from '../types/inventory';

export function getAvailableCustomerProduct(
  snapshot: SimulationSnapshot,
  fixtureIds: FixtureId[]
): ProductId | null {
  return snapshot.productIds.find((productId) => {
    const product = snapshot.products[productId];
    return Boolean(
      product &&
      fixtureIds.includes(product.config.fixtureId) &&
      product.stokEtalase > 0 &&
      getUnexpiredBatchQty(product.batches) > 0
    );
  }) ?? null;
}

export interface CustomerVehicle {
  group: THREE.Group;
  type: 'car' | 'motorcycle';
  parking: THREE.Vector3;
  spawn: THREE.Vector3;
}

interface CustomerActivityCallbacks {
  getAvailableProduct: (fixtureIds: FixtureId[]) => ProductId | null;
  confirmPayment: (productId: ProductId) => boolean;
}

type CustomerStage =
  | 'waiting_vehicle'
  | 'vehicle_arriving'
  | 'entering_store'
  | 'browsing_walk'
  | 'browsing_wait'
  | 'sale_to_shelf'
  | 'sale_pick'
  | 'sale_to_checkout'
  | 'checkout_move'
  | 'checkout_wait'
  | 'sale_transaction'
  | 'walking_to_vehicle'
  | 'vehicle_departing';

interface Shopper {
  rig: CharacterRig;
  bag: THREE.Group;
  vehicle: CustomerVehicle;
  vehicleWheels: THREE.Object3D[];
  headlightMaterials: THREE.MeshStandardMaterial[];
  entry: THREE.Vector3;
  vehicleExit: THREE.Vector3;
  browseCycle: FixtureId[];
  browseIndex: number;
  initialDelay: number;
  route: THREE.Vector3[];
  routeIndex: number;
  stage: CustomerStage;
  timer: number;
  gaitPhase: number;
  saleProductId: ProductId | null;
  saleProductFixture: FixtureId | null;
  queueIndex: number;
}

const CUSTOMER_BROWSE_CYCLES: FixtureId[][] = [
  ['rak_snack', 'rak_mie', 'chiller_minuman'],
  ['rak_susu', 'rak_deterjen', 'freezer_nugget'],
  ['freezer_eskrim', 'rak_sikat_pasta', 'rak_snack'],
  ['rak_mie', 'rak_susu', 'freezer_nugget'],
];

const CUSTOMER_BAG_COLORS = [0x15803d, 0x2563eb, 0xd97706, 0x7c3aed];
const CUSTOMER_SPEED = 2.35;
const VEHICLE_SPEED = 5.4;
const CHECKOUT_QUEUE_GAP = 1.35;
const BAG_BODY_GEOMETRY = new THREE.BoxGeometry(0.24, 0.25, 0.15);
const BAG_HANDLE_GEOMETRY = new THREE.BoxGeometry(0.025, 0.12, 0.025);
const BAG_TOP_HANDLE_GEOMETRY = new THREE.BoxGeometry(0.16, 0.025, 0.025);
function point(x: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(x, BUILDING.floorY, z);
}

function createShoppingBag(color: number): THREE.Group {
  const bag = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.72 });
  const handleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78 });
  const body = new THREE.Mesh(BAG_BODY_GEOMETRY, bodyMat);
  body.castShadow = true;
  bag.add(body);

  [-0.07, 0.07].forEach((x) => {
    const handle = new THREE.Mesh(BAG_HANDLE_GEOMETRY, handleMat);
    handle.position.set(x, 0.17, 0);
    bag.add(handle);
  });
  const handleTop = new THREE.Mesh(BAG_TOP_HANDLE_GEOMETRY, handleMat);
  handleTop.position.y = 0.23;
  bag.add(handleTop);

  bag.position.set(0, -0.4, 0.14);
  bag.visible = false;
  return bag;
}

export class CustomerActivityManager {
  private shoppers: Shopper[];
  private checkoutQueue: Shopper[] = [];
  private callbacks: CustomerActivityCallbacks;
  private nightLights = false;

  constructor(
    customerRigs: CharacterRig[],
    vehicles: CustomerVehicle[],
    callbacks: CustomerActivityCallbacks
  ) {
    this.callbacks = callbacks;
    this.shoppers = customerRigs.slice(0, 4).map((rig, index) => {
      const vehicle = vehicles[index];
      if (!vehicle) throw new Error(`Kendaraan pelanggan ke-${index + 1} tidak tersedia.`);

      const vehicleWheels: THREE.Object3D[] = [];
      const headlightMaterials: THREE.MeshStandardMaterial[] = [];
      vehicle.group.traverse((object) => {
        if (object.userData.customerWheel) vehicleWheels.push(object);
        if (object.userData.customerHeadlight && (object as THREE.Mesh).isMesh) {
          const mesh = object as THREE.Mesh;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((material) => {
            if (material instanceof THREE.MeshStandardMaterial) headlightMaterials.push(material);
          });
        }
      });

      const entry = point((index - 1.5) * 0.72, BUILDING.entranceZ - 0.3);
      const sideOffset = vehicle.type === 'car' ? -1.3 : -0.75;
      const vehicleExit = point(vehicle.parking.x + sideOffset, vehicle.parking.z - 1.45);
      const shopper: Shopper = {
        rig,
        bag: createShoppingBag(CUSTOMER_BAG_COLORS[index % CUSTOMER_BAG_COLORS.length]),
        vehicle,
        vehicleWheels,
        headlightMaterials,
        entry,
        vehicleExit,
        browseCycle: CUSTOMER_BROWSE_CYCLES[index % CUSTOMER_BROWSE_CYCLES.length],
        browseIndex: 0,
        initialDelay: index * 2.4,
        route: [],
        routeIndex: 0,
        stage: 'waiting_vehicle',
        timer: index * 2.4,
        gaitPhase: index * 1.7,
        saleProductId: null,
        saleProductFixture: null,
        queueIndex: -1,
      };
      rig.group.add(shopper.bag);
      this.resetShopper(shopper);
      return shopper;
    });
  }

  public update(delta: number, simulationEnabled: boolean, simulationSpeed = 1): void {
    if (!simulationEnabled) return;
    const dt = Math.min(0.1, Math.max(0, delta)) * Math.max(0.5, Math.min(3, simulationSpeed));
    this.shoppers.forEach((shopper) => this.updateShopper(shopper, dt));
    this.updateCheckoutQueue();
  }

  public hasPendingTransactions(): boolean {
    return this.checkoutQueue.length > 0 ||
      this.shoppers.some((shopper) => shopper.saleProductId !== null);
  }

  public getActiveCustomerCount(): number {
    return this.shoppers.filter((shopper) => shopper.vehicle.group.visible || shopper.rig.group.visible).length;
  }

  public setNightLighting(enabled: boolean): void {
    if (this.nightLights === enabled) return;
    this.nightLights = enabled;
    this.shoppers.forEach((shopper) => {
      shopper.headlightMaterials.forEach((material) => {
        material.emissiveIntensity = enabled ? 1.6 : 0.35;
      });
    });
  }

  public reset(): void {
    this.checkoutQueue = [];
    this.shoppers.forEach((shopper) => this.resetShopper(shopper));
  }

  private resetShopper(shopper: Shopper): void {
    shopper.vehicle.group.visible = false;
    shopper.vehicle.group.position.copy(shopper.vehicle.spawn);
    shopper.vehicle.group.rotation.y = Math.PI;
    shopper.rig.group.visible = false;
    shopper.rig.group.position.copy(shopper.entry);
    shopper.rig.group.rotation.y = Math.PI;
    shopper.rig.carriedBox.visible = false;
    shopper.bag.visible = false;
    shopper.browseIndex = 0;
    shopper.timer = shopper.initialDelay;
    shopper.saleProductId = null;
    shopper.saleProductFixture = null;
    shopper.queueIndex = -1;
    shopper.stage = 'waiting_vehicle';
    shopper.gaitPhase = 0;
    this.setRoute(shopper, []);
    this.setIdlePose(shopper);
  }

  private updateShopper(shopper: Shopper, delta: number): void {
    if (shopper.stage === 'waiting_vehicle') {
      shopper.timer -= delta;
      if (shopper.timer <= 0) {
        shopper.vehicle.group.visible = true;
        shopper.vehicle.group.position.copy(shopper.vehicle.spawn);
        shopper.vehicle.group.rotation.y = Math.PI;
        shopper.stage = 'vehicle_arriving';
      }
      return;
    }

    if (shopper.stage === 'vehicle_arriving') {
      const vehicle = shopper.vehicle.group;
      const remaining = vehicle.position.z - shopper.vehicle.parking.z;
      const travel = Math.min(Math.max(0, remaining), VEHICLE_SPEED * delta);
      vehicle.position.z -= travel;
      shopper.vehicleWheels.forEach((wheel) => (wheel.rotation.x -= travel * 2.2));
      if (remaining <= travel + 0.015) {
        vehicle.position.copy(shopper.vehicle.parking);
        shopper.rig.group.visible = true;
        shopper.rig.group.position.copy(shopper.vehicleExit);
        shopper.browseIndex = 0;
        this.setRoute(shopper, this.routeFromVehicleToEntry(shopper.vehicleExit, shopper.entry));
        shopper.stage = 'entering_store';
      }
      return;
    }

    if (shopper.stage === 'entering_store' || shopper.stage === 'browsing_walk' ||
        shopper.stage === 'sale_to_shelf' || shopper.stage === 'sale_to_checkout' ||
        shopper.stage === 'walking_to_vehicle') {
      this.animateWalk(shopper, delta);
      if (!this.moveAlongRoute(shopper, delta)) return;

      if (shopper.stage === 'entering_store') {
        this.setRoute(shopper, this.routeToFixture(shopper.entry, shopper.browseCycle[0]));
        shopper.stage = 'browsing_walk';
      } else if (shopper.stage === 'browsing_walk') {
        shopper.stage = 'browsing_wait';
        shopper.timer = 0.85;
        this.setIdlePose(shopper);
      } else if (shopper.stage === 'sale_to_shelf') {
        shopper.stage = 'sale_pick';
        shopper.timer = 0.8;
        this.faceShelf(shopper);
      } else if (shopper.stage === 'sale_to_checkout') {
        shopper.stage = 'checkout_move';
        shopper.queueIndex = this.checkoutQueue.length;
        this.checkoutQueue.push(shopper);
        this.moveQueueMember(shopper, shopper.queueIndex);
      } else {
        shopper.rig.group.visible = false;
        shopper.stage = 'vehicle_departing';
        shopper.vehicle.group.rotation.y = 0;
      }
      return;
    }

    if (shopper.stage === 'browsing_wait') {
      shopper.timer -= delta;
      shopper.rig.leftArm.rotation.x = -0.08 - Math.sin((0.85 - Math.max(0, shopper.timer)) * 2.2) * 0.08;
      if (shopper.timer <= 0) {
        shopper.browseIndex += 1;
        if (shopper.browseIndex < shopper.browseCycle.length) {
          this.setRoute(
            shopper,
            this.routeToFixture(shopper.rig.group.position, shopper.browseCycle[shopper.browseIndex])
          );
          shopper.stage = 'browsing_walk';
        } else {
          shopper.saleProductId = this.callbacks.getAvailableProduct(shopper.browseCycle);
          if (shopper.saleProductId) {
            const productFixture = shopper.browseCycle.find(
              (fixtureId) => FIXTURE_POSITIONS[fixtureId] &&
                this.callbacks.getAvailableProduct([fixtureId]) === shopper.saleProductId
            ) ?? shopper.browseCycle[0];
            shopper.saleProductFixture = productFixture;
            this.setRoute(shopper, this.routeToFixture(shopper.rig.group.position, productFixture));
            shopper.stage = 'sale_to_shelf';
          } else {
            this.setRoute(shopper, this.routeToVehicle(shopper.rig.group.position, shopper.vehicleExit));
            shopper.stage = 'walking_to_vehicle';
          }
        }
      }
      return;
    }

    if (shopper.stage === 'sale_pick') {
      shopper.timer -= delta;
      const progress = 1 - Math.max(0, shopper.timer / 0.8);
      shopper.rig.rightArm.rotation.x = -0.15 - Math.sin(progress * Math.PI * 0.5) * 0.85;
      shopper.rig.leftArm.rotation.x = -0.12;
      if (shopper.timer <= 0) {
        shopper.bag.visible = true;
        shopper.rig.rightArm.rotation.x = -0.42;
        const fixtureId = shopper.saleProductFixture ?? shopper.browseCycle[0];
        this.setRoute(shopper, this.routeToCheckout(shopper.rig.group.position, fixtureId));
        shopper.stage = 'sale_to_checkout';
      }
      return;
    }

    if (shopper.stage === 'checkout_move') {
      if (this.moveAlongRoute(shopper, delta)) {
        shopper.stage = 'checkout_wait';
        this.setIdlePose(shopper);
      } else {
        this.animateWalk(shopper, delta);
      }
      return;
    }

    if (shopper.stage === 'checkout_wait') {
      return;
    }

    if (shopper.stage === 'sale_transaction') {
      shopper.timer -= delta;
      const progress = 1 - Math.max(0, shopper.timer / 1.6);
      const handoffMotion = Math.sin(progress * Math.PI);
      shopper.rig.rightArm.rotation.x = -0.35 - handoffMotion * 0.55;
      shopper.rig.leftArm.rotation.x = -0.25 - handoffMotion * 0.4;
      shopper.bag.position.z = 0.14 + handoffMotion * 0.12;
      if (shopper.timer <= 0) {
        const productId = shopper.saleProductId;
        shopper.bag.visible = false;
        shopper.bag.position.z = 0.14;
        const paid = productId ? this.callbacks.confirmPayment(productId) : false;
        shopper.saleProductId = null;
        this.checkoutQueue.shift();
        this.setRoute(shopper, this.routeToVehicle(shopper.rig.group.position, shopper.vehicleExit));
        shopper.stage = 'walking_to_vehicle';
        shopper.queueIndex = -1;
        if (!paid) shopper.bag.visible = false;
        this.reindexCheckoutQueue();
      }
      return;
    }

    if (shopper.stage === 'vehicle_departing') {
      const vehicle = shopper.vehicle.group;
      const remaining = shopper.vehicle.spawn.z - vehicle.position.z;
      const travel = Math.min(Math.max(0, remaining), VEHICLE_SPEED * delta);
      vehicle.position.z += travel;
      shopper.vehicleWheels.forEach((wheel) => (wheel.rotation.x += travel * 2.2));
      if (remaining <= travel + 0.015) {
        vehicle.position.copy(shopper.vehicle.spawn);
        vehicle.visible = false;
        shopper.saleProductId = null;
        shopper.timer = 2.0 + (shopper.browseCycle.length % 3) * 1.1;
        shopper.stage = 'waiting_vehicle';
      }
    }
  }

  private updateCheckoutQueue(): void {
    const first = this.checkoutQueue[0];
    if (first?.stage === 'checkout_wait') {
      first.stage = 'sale_transaction';
      first.timer = 1.6;
      first.rig.group.rotation.y = Math.PI;
    }
    this.checkoutQueue.forEach((shopper, index) => (shopper.queueIndex = index));
  }

  private reindexCheckoutQueue(): void {
    this.checkoutQueue.forEach((shopper, index) => {
      if (shopper.stage === 'checkout_wait' || shopper.stage === 'checkout_move') {
        shopper.stage = 'checkout_move';
        this.moveQueueMember(shopper, index);
      }
      shopper.queueIndex = index;
    });
  }

  private moveQueueMember(shopper: Shopper, index: number): void {
    const target = point(CHECKOUT_LAYOUT.customer.x - index * CHECKOUT_QUEUE_GAP, CHECKOUT_LAYOUT.customer.z);
    this.setRoute(shopper, [point(6.05, FRONT_AISLE_Z), target]);
    shopper.stage = 'checkout_move';
  }

  private routeToFixture(start: THREE.Vector3, fixtureId: FixtureId): THREE.Vector3[] {
    const fixture = FIXTURE_POSITIONS[fixtureId];
    const target = new THREE.Vector3(fixture.standPos.x, BUILDING.floorY, fixture.standPos.z);
    const startsInFrontAisle = start.z > (FRONT_AISLE_Z + MAIN_AISLE_Z) / 2;
    const targetInFrontAisle = fixture.pos.z > 0.8;

    if (startsInFrontAisle && targetInFrontAisle) {
      return [point(start.x, FRONT_AISLE_Z), point(target.x, FRONT_AISLE_Z), target];
    }
    if (!startsInFrontAisle && !targetInFrontAisle) {
      return [point(start.x, MAIN_AISLE_Z), point(target.x, MAIN_AISLE_Z), target];
    }
    if (targetInFrontAisle) {
      return [
        point(start.x, MAIN_AISLE_Z),
        point(0, MAIN_AISLE_Z),
        point(0, FRONT_AISLE_Z),
        point(target.x, FRONT_AISLE_Z),
        target,
      ];
    }
    return [
      point(start.x, FRONT_AISLE_Z),
      point(0, FRONT_AISLE_Z),
      point(0, MAIN_AISLE_Z),
      point(target.x, MAIN_AISLE_Z),
      target,
    ];
  }

  private routeToCheckout(start: THREE.Vector3, fixtureId: FixtureId): THREE.Vector3[] {
    const startsInFrontAisle = FIXTURE_POSITIONS[fixtureId].pos.z > 0.8;
    const points = startsInFrontAisle
      ? [point(start.x, FRONT_AISLE_Z), point(6.05, FRONT_AISLE_Z)]
      : [
          point(start.x, MAIN_AISLE_Z),
          point(0, MAIN_AISLE_Z),
          point(0, FRONT_AISLE_Z),
          point(6.05, FRONT_AISLE_Z),
        ];
    points.push(point(6.05, FRONT_AISLE_Z));
    return points;
  }

  private routeFromVehicleToEntry(start: THREE.Vector3, entry: THREE.Vector3): THREE.Vector3[] {
    return [point(start.x, 7.0), point(0, 7.0), point(0, BUILDING.entranceZ + 0.3), entry.clone()];
  }

  private routeToVehicle(start: THREE.Vector3, exit: THREE.Vector3): THREE.Vector3[] {
    const startsInFrontAisle = start.z > (FRONT_AISLE_Z + MAIN_AISLE_Z) / 2;
    const route = startsInFrontAisle
      ? [point(start.x, FRONT_AISLE_Z), point(0, FRONT_AISLE_Z), point(0, 7.0)]
      : [point(start.x, MAIN_AISLE_Z), point(0, MAIN_AISLE_Z), point(0, 7.0)];
    route.push(point(exit.x, 7.0), exit.clone());
    return route;
  }

  private setRoute(shopper: Shopper, route: THREE.Vector3[]): void {
    shopper.route = route.filter((waypoint) => shopper.rig.group.position.distanceTo(waypoint) > 0.06);
    shopper.routeIndex = 0;
  }

  private moveAlongRoute(shopper: Shopper, delta: number): boolean {
    const position = shopper.rig.group.position;
    while (shopper.routeIndex < shopper.route.length) {
      const target = shopper.route[shopper.routeIndex];
      const dx = target.x - position.x;
      const dz = target.z - position.z;
      const distance = Math.hypot(dx, dz);
      if (distance <= 0.06) {
        position.copy(target);
        shopper.routeIndex += 1;
        continue;
      }
      const travel = Math.min(distance, CUSTOMER_SPEED * delta);
      position.x += (dx / distance) * travel;
      position.z += (dz / distance) * travel;
      shopper.rig.group.rotation.y = Math.atan2(dx, dz);
      if (travel >= distance - 0.06) shopper.routeIndex += 1;
      return false;
    }
    return true;
  }

  private animateWalk(shopper: Shopper, delta: number): void {
    shopper.gaitPhase += delta * CUSTOMER_SPEED * 5.2;
    const stride = Math.sin(shopper.gaitPhase) * 0.42;
    shopper.rig.leftLeg.rotation.x = stride;
    shopper.rig.rightLeg.rotation.x = -stride;
    shopper.rig.leftArm.rotation.x = -stride * 0.52;
    shopper.rig.rightArm.rotation.x = stride * 0.52;
  }

  private setIdlePose(shopper: Shopper): void {
    shopper.rig.leftLeg.rotation.x = 0;
    shopper.rig.rightLeg.rotation.x = 0;
    shopper.rig.leftArm.rotation.set(0, 0, 0);
    shopper.rig.rightArm.rotation.set(0, 0, 0);
  }

  private faceShelf(shopper: Shopper): void {
    shopper.rig.group.rotation.y = Math.PI;
    this.setIdlePose(shopper);
  }
}
