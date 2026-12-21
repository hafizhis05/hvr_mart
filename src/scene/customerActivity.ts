import * as THREE from 'three';
import { CharacterRig } from '../models/actorsAndTruck';
import {
  BUILDING,
  CHECKOUT_LAYOUT,
  FIXTURE_POSITIONS,
  FRONT_AISLE_Z,
  MAIN_AISLE_Z,
} from '../models/layoutCoords';
import { FixtureId, SimulationEvent } from '../types/inventory';

type CustomerStage =
  | 'browsing_walk'
  | 'browsing_wait'
  | 'leaving_store'
  | 'outside'
  | 'sale_to_shelf'
  | 'sale_pick'
  | 'sale_to_checkout'
  | 'sale_transaction'
  | 'sale_exit';

interface Shopper {
  rig: CharacterRig;
  bag: THREE.Group;
  entry: THREE.Vector3;
  browseCycle: FixtureId[];
  browseIndex: number;
  route: THREE.Vector3[];
  routeIndex: number;
  stage: CustomerStage;
  timer: number;
  gaitPhase: number;
  sale: SimulationEvent | null;
}

const CUSTOMER_BROWSE_CYCLES: FixtureId[][] = [
  ['rak_snack', 'rak_mie', 'chiller_minuman'],
  ['rak_susu', 'rak_deterjen', 'freezer_nugget'],
  ['freezer_eskrim', 'rak_sikat_pasta', 'rak_snack'],
];

const CUSTOMER_BAG_COLORS = [0x15803d, 0x2563eb, 0xd97706];
const CUSTOMER_SPEED = 2.35;

function point(x: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(x, BUILDING.floorY, z);
}

function createShoppingBag(color: number): THREE.Group {
  const bag = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.72 });
  const handleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.25, 0.15), bodyMat);
  body.castShadow = true;
  bag.add(body);

  [-0.07, 0.07].forEach((x) => {
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.12, 0.025), handleMat);
    handle.position.set(x, 0.17, 0);
    bag.add(handle);
  });
  const handleTop = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.025), handleMat);
  handleTop.position.y = 0.23;
  bag.add(handleTop);

  bag.position.set(0, -0.4, 0.14);
  bag.visible = false;
  return bag;
}

export class CustomerActivityManager {
  private shoppers: Shopper[];
  private pendingSales: SimulationEvent[] = [];
  private processedEventIds = new Set<number>();
  private nextCustomerIndex = 0;
  private onCheckout: (event: SimulationEvent) => void;

  constructor(customerRigs: CharacterRig[], onCheckout: (event: SimulationEvent) => void) {
    this.onCheckout = onCheckout;
    this.shoppers = customerRigs.map((rig, index) => {
      const entry = point((index - 1) * 0.78, BUILDING.entranceZ - 0.3);
      const shopper: Shopper = {
        rig,
        bag: createShoppingBag(CUSTOMER_BAG_COLORS[index % CUSTOMER_BAG_COLORS.length]),
        entry,
        browseCycle: CUSTOMER_BROWSE_CYCLES[index % CUSTOMER_BROWSE_CYCLES.length],
        browseIndex: 0,
        route: [],
        routeIndex: 0,
        stage: 'browsing_walk',
        timer: 0,
        gaitPhase: index * 1.7,
        sale: null,
      };
      rig.group.add(shopper.bag);
      this.resetShopper(shopper);
      return shopper;
    });
  }

  public handleEvents(events: SimulationEvent[]): void {
    for (const event of events) {
      if (
        event.type !== 'BARANG_KELUAR' ||
        event.qty <= 0 ||
        !event.cashierName ||
        this.processedEventIds.has(event.id)
      ) {
        continue;
      }

      this.processedEventIds.add(event.id);
      this.pendingSales.push(event);
    }
    this.assignPendingSales();
  }

  public update(delta: number, browsingEnabled: boolean): void {
    this.shoppers.forEach((shopper) => {
      if (shopper.sale) {
        this.updateSale(shopper, delta);
      } else if (browsingEnabled) {
        this.updateBrowse(shopper, delta);
      }
    });
    this.assignPendingSales();
  }

  public hasPendingTransactions(): boolean {
    return (
      this.pendingSales.length > 0 ||
      this.shoppers.some((shopper) => shopper.sale !== null && shopper.stage !== 'sale_exit')
    );
  }

  public reset(): void {
    this.pendingSales = [];
    this.processedEventIds.clear();
    this.nextCustomerIndex = 0;
    this.shoppers.forEach((shopper) => this.resetShopper(shopper));
  }

  private resetShopper(shopper: Shopper): void {
    shopper.rig.group.visible = true;
    shopper.rig.group.position.copy(shopper.entry);
    shopper.rig.group.rotation.y = Math.PI;
    shopper.rig.carriedBox.visible = false;
    shopper.bag.visible = false;
    shopper.browseIndex = 0;
    shopper.timer = 0;
    shopper.sale = null;
    shopper.stage = 'browsing_walk';
    shopper.gaitPhase = 0;
    this.setRoute(shopper, this.routeToFixture(shopper.entry, shopper.browseCycle[0]));
    this.setIdlePose(shopper);
  }

  private assignPendingSales(): void {
    if (this.shoppers.length === 0) return;
    while (this.pendingSales.length > 0) {
      let selected: Shopper | undefined;
      let selectedIndex = -1;
      for (let offset = 0; offset < this.shoppers.length; offset++) {
        const index = (this.nextCustomerIndex + offset) % this.shoppers.length;
        if (!this.shoppers[index].sale) {
          selected = this.shoppers[index];
          selectedIndex = index;
          break;
        }
      }
      if (!selected) return;

      const event = this.pendingSales.shift();
      if (!event) return;
      this.nextCustomerIndex = (selectedIndex + 1) % this.shoppers.length;
      selected.rig.group.visible = true;
      selected.sale = event;
      selected.bag.visible = false;
      const fixtureId = event.fixtureId ?? 'rak_mie';
      this.setRoute(selected, this.routeToFixture(selected.rig.group.position, fixtureId));
      selected.stage = 'sale_to_shelf';
    }
  }

  private updateBrowse(shopper: Shopper, delta: number): void {
    if (shopper.stage === 'browsing_walk') {
      this.animateWalk(shopper, delta);
      if (this.moveAlongRoute(shopper, delta)) {
        shopper.stage = 'browsing_wait';
        shopper.timer = 1.25;
        this.setIdlePose(shopper);
      }
      return;
    }

    if (shopper.stage === 'browsing_wait') {
      shopper.timer -= delta;
      const browseMotion = Math.sin((1.25 - Math.max(0, shopper.timer)) * 2.2);
      shopper.rig.leftArm.rotation.x = -0.08 - browseMotion * 0.08;
      if (shopper.timer <= 0) {
        shopper.browseIndex += 1;
        if (shopper.browseIndex >= shopper.browseCycle.length) {
          this.setRoute(shopper, this.routeToEntry(shopper.rig.group.position, shopper.entry));
          shopper.stage = 'leaving_store';
        } else {
          this.setRoute(
            shopper,
            this.routeToFixture(shopper.rig.group.position, shopper.browseCycle[shopper.browseIndex])
          );
          shopper.stage = 'browsing_walk';
        }
      }
      return;
    }

    if (shopper.stage === 'leaving_store') {
      this.animateWalk(shopper, delta);
      if (this.moveAlongRoute(shopper, delta)) {
        shopper.rig.group.visible = false;
        shopper.stage = 'outside';
        shopper.timer = 1.2 + (shopper.browseIndex % 3) * 0.35;
        shopper.browseIndex = 0;
      }
      return;
    }

    if (shopper.stage === 'outside') {
      shopper.timer -= delta;
      if (shopper.timer <= 0) {
        shopper.rig.group.position.copy(shopper.entry);
        shopper.rig.group.visible = true;
        this.setRoute(shopper, this.routeToFixture(shopper.entry, shopper.browseCycle[0]));
        shopper.stage = 'browsing_walk';
      }
    }
  }

  private updateSale(shopper: Shopper, delta: number): void {
    if (shopper.stage === 'sale_to_shelf' || shopper.stage === 'sale_to_checkout' || shopper.stage === 'sale_exit') {
      this.animateWalk(shopper, delta);
      if (!this.moveAlongRoute(shopper, delta)) return;

      if (shopper.stage === 'sale_to_shelf') {
        shopper.stage = 'sale_pick';
        shopper.timer = 0.75;
        this.faceShelf(shopper);
      } else if (shopper.stage === 'sale_to_checkout') {
        shopper.stage = 'sale_transaction';
        shopper.timer = 1.6;
        shopper.rig.group.rotation.y = Math.PI;
        this.setIdlePose(shopper);
        if (shopper.sale) this.onCheckout(shopper.sale);
      } else {
        shopper.sale = null;
        shopper.rig.group.visible = false;
        shopper.stage = 'outside';
        shopper.timer = 1.5;
        shopper.browseIndex = 0;
      }
      return;
    }

    if (shopper.stage === 'sale_pick') {
      shopper.timer -= delta;
      const progress = 1 - Math.max(0, shopper.timer / 0.75);
      shopper.rig.rightArm.rotation.x = -0.15 - Math.sin(progress * Math.PI * 0.5) * 0.85;
      shopper.rig.leftArm.rotation.x = -0.12;
      if (shopper.timer <= 0) {
        shopper.bag.visible = true;
        shopper.rig.rightArm.rotation.x = -0.42;
        const fixtureId = shopper.sale?.fixtureId ?? 'rak_mie';
        this.setRoute(shopper, this.routeToCheckout(shopper.rig.group.position, fixtureId));
        shopper.stage = 'sale_to_checkout';
      }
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
        shopper.bag.visible = false;
        shopper.bag.position.z = 0.14;
        this.setRoute(shopper, this.routeToEntry(shopper.rig.group.position, shopper.entry));
        shopper.stage = 'sale_exit';
      }
    }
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
    points.push(point(6.45, 3.55), point(CHECKOUT_LAYOUT.customer.x, CHECKOUT_LAYOUT.customer.z));
    return points;
  }

  private routeToEntry(start: THREE.Vector3, entry: THREE.Vector3): THREE.Vector3[] {
    const startsInFrontAisle = start.z > (FRONT_AISLE_Z + MAIN_AISLE_Z) / 2;
    return startsInFrontAisle
      ? [point(start.x, FRONT_AISLE_Z), point(entry.x, FRONT_AISLE_Z), entry.clone()]
      : [
          point(start.x, MAIN_AISLE_Z),
          point(0, MAIN_AISLE_Z),
          point(0, FRONT_AISLE_Z),
          point(entry.x, FRONT_AISLE_Z),
          entry.clone(),
        ];
  }

  private setRoute(shopper: Shopper, route: THREE.Vector3[]): void {
    const current = shopper.rig.group.position;
    shopper.route = route.filter((waypoint) => current.distanceTo(waypoint) > 0.06);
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
