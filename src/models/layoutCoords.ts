import { FixtureId, ZoneId } from '../types/inventory';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

// Building footprint (centered around X=0, cutaway front faces +Z)
export const BUILDING = {
  width: 18.0, // x: -9.0 .. +9.0
  minX: -9.0,
  maxX: 9.0,
  minZ: -7.6,
  maxZ: 4.0,
  wallHeight: 3.55,
  partitionZ: -1.7,
  corridorHalfWidth: 1.5, // doorway x: -1.5 .. +1.5
  entranceX: 0.0,
  entranceZ: 4.0,
  floorY: 0.14,
  groundY: 0.0,
};

// Exact world positions of the 8 interior fixtures (ZERO POS / NO CASHIER)
export const FIXTURE_POSITIONS: Record<
  FixtureId,
  { pos: Vec3; rotY: number; standPos: Vec3; staffPos: Vec3; width: number; depth: number; height: number }
> = {
  chiller_minuman: {
    pos: { x: -6.0, y: BUILDING.floorY, z: -0.95 },
    rotY: 0,
    standPos: { x: -6.0, y: BUILDING.floorY, z: 0.18 },
    staffPos: { x: -6.0, y: BUILDING.floorY, z: 0.35 },
    width: 2.8,
    depth: 0.9,
    height: 2.25,
  },
  rak_susu: {
    pos: { x: -2.4, y: BUILDING.floorY, z: -0.95 },
    rotY: 0,
    standPos: { x: -2.4, y: BUILDING.floorY, z: 0.18 },
    staffPos: { x: -2.4, y: BUILDING.floorY, z: 0.32 },
    width: 2.4,
    depth: 0.85,
    height: 1.9,
  },
  rak_deterjen: {
    pos: { x: 2.4, y: BUILDING.floorY, z: -0.95 },
    rotY: 0,
    standPos: { x: 2.4, y: BUILDING.floorY, z: 0.18 },
    staffPos: { x: 2.4, y: BUILDING.floorY, z: 0.32 },
    width: 2.4,
    depth: 0.85,
    height: 1.9,
  },
  rak_sikat_pasta: {
    pos: { x: 6.0, y: BUILDING.floorY, z: -0.95 },
    rotY: 0,
    standPos: { x: 6.0, y: BUILDING.floorY, z: 0.18 },
    staffPos: { x: 6.0, y: BUILDING.floorY, z: 0.32 },
    width: 2.5,
    depth: 0.82,
    height: 1.85,
  },
  rak_snack: {
    pos: { x: -5.4, y: BUILDING.floorY, z: 1.75 },
    rotY: 0,
    standPos: { x: -5.4, y: BUILDING.floorY, z: 2.85 },
    staffPos: { x: -5.4, y: BUILDING.floorY, z: 0.82 },
    width: 2.8,
    depth: 0.9,
    height: 1.55,
  },
  rak_mie: {
    pos: { x: -2.0, y: BUILDING.floorY, z: 1.75 },
    rotY: 0,
    standPos: { x: -2.0, y: BUILDING.floorY, z: 2.85 },
    staffPos: { x: -2.0, y: BUILDING.floorY, z: 0.82 },
    width: 2.4,
    depth: 0.9,
    height: 1.55,
  },
  freezer_eskrim: {
    pos: { x: 2.5, y: BUILDING.floorY, z: 1.85 },
    rotY: 0,
    standPos: { x: 2.5, y: BUILDING.floorY, z: 2.9 },
    staffPos: { x: 2.5, y: BUILDING.floorY, z: 0.9 },
    width: 2.5,
    depth: 1.15,
    height: 1.02,
  },
  freezer_nugget: {
    pos: { x: 5.9, y: BUILDING.floorY, z: 1.85 },
    rotY: 0,
    standPos: { x: 5.9, y: BUILDING.floorY, z: 2.9 },
    staffPos: { x: 5.9, y: BUILDING.floorY, z: 0.9 },
    width: 2.6,
    depth: 1.15,
    height: 1.02,
  },
};

export const ZONE_CENTERS: Record<ZoneId, Vec3> = {
  receiving_dock: { x: 6.4, y: BUILDING.floorY, z: -4.4 },
  warehouse_storage: { x: -1.4, y: BUILDING.floorY, z: -5.0 },
  staging_restock: { x: 2.8, y: BUILDING.floorY, z: -3.4 },
  damaged_zone: { x: -7.1, y: BUILDING.floorY, z: -3.15 },
  expired_zone: { x: -7.1, y: BUILDING.floorY, z: -5.85 },
  expired_loading_dock: { x: -14.25, y: BUILDING.floorY, z: -5.85 },
  destruction_container: { x: -8.0, y: BUILDING.floorY, z: -12.8 },
  staff_corridor: { x: 0.0, y: BUILDING.floorY, z: -1.7 },
};

export const CHECKOUT_LAYOUT = {
  counter: { x: 7.65, y: BUILDING.floorY, z: 3.0 },
  cashier: { x: 7.65, y: BUILDING.floorY, z: 2.4 },
  customer: { x: 8.15, y: BUILDING.floorY, z: 3.65 },
};

// Straight truck lane beside the east loading dock (x=13.1).
export const TRUCK_DOCK_YAW = Math.PI;
export const TRUCK_SIDE_LOADING_ANCHOR = { x: 1.18, y: 0.98, z: 0.0 };
export const TRUCK_SIDE_WORKER_STANDOFF = 0.65;

export const TRUCK_PATH = {
  spawn: { x: 13.1, y: 0.03, z: 17.0 },
  dockStop: { x: 13.1, y: 0.03, z: -4.2 },
  despawn: { x: 13.1, y: 0.03, z: -16.5 },
  // Flow-line waypoint on the loading-dock platform.
  dockDrop: { x: 9.7, y: BUILDING.floorY + 0.3, z: -4.2 },
};

export const EXPIRED_TRUCK_DOCK_YAW = 0;
export const EXPIRED_TRUCK_PATH = {
  spawn: { x: -16.1, y: 0.03, z: -20.0 },
  dockStop: { x: -16.1, y: 0.03, z: -5.85 },
  despawn: { x: -16.1, y: 0.03, z: -20.0 },
};
export const WASTE_TRUCK_PATH = {
  spawn: { x: -5.7, y: 0.03, z: -22.0 },
  dockStop: { x: -5.7, y: 0.03, z: -11.2 },
  despawn: { x: -5.7, y: 0.03, z: -22.0 },
};
export const WASTE_TRUCK_DOCK_YAW = 0;
export const EXPIRED_TRUCK_LOADING_POINT = { x: -14.27, y: BUILDING.floorY, z: -5.85 };
export const EXPIRED_TRUCK_WORKER_STANDOFF = 0.65;
export const DESTRUCTION_CONTAINER_POSITION = { x: -8.0, y: BUILDING.floorY, z: -12.8 };
export const DESTRUCTION_CONTAINER_STAFF_POINT = { x: -9.35, y: BUILDING.floorY, z: -12.8 };

export const EXPIRED_ACCESS_DOOR = {
  centerZ: -4.5,
  width: 1.5,
  height: 2.45,
};
export const EXPIRED_AREA_PICKUP_POINT = {
  x: ZONE_CENTERS.expired_zone.x,
  y: BUILDING.floorY,
  z: -4.85,
};
export const DAMAGED_AREA_PICKUP_POINT = {
  x: ZONE_CENTERS.damaged_zone.x,
  y: BUILDING.floorY,
  z: ZONE_CENTERS.damaged_zone.z,
};
export const EXPIRED_AREA_STAFF_HOME = { x: -8.42, y: BUILDING.floorY, z: -4.85 };
export const EXPIRED_ACCESS_DOOR_APPROACH = { x: -8.42, y: BUILDING.floorY, z: EXPIRED_ACCESS_DOOR.centerZ };
export const EXPIRED_ACCESS_OUTSIDE_DOOR = { x: -9.8, y: BUILDING.floorY, z: EXPIRED_ACCESS_DOOR.centerZ };
export const EXPIRED_ACCESS_TO_TRUCK_ROUTE = [
  { x: EXPIRED_ACCESS_OUTSIDE_DOOR.x, y: BUILDING.floorY, z: EXPIRED_TRUCK_LOADING_POINT.z },
  EXPIRED_TRUCK_LOADING_POINT,
];
export const EXPIRED_ACCESS_TO_CONTAINER_ROUTE = [
  { x: EXPIRED_ACCESS_OUTSIDE_DOOR.x, y: BUILDING.floorY, z: -7.8 },
  { x: DESTRUCTION_CONTAINER_STAFF_POINT.x, y: BUILDING.floorY, z: -7.8 },
  DESTRUCTION_CONTAINER_STAFF_POINT,
];

// Main interior aisle coordinates (NO shoppers/customers)
export const MAIN_AISLE_Z = 0.45;
export const FRONT_AISLE_Z = 3.05;
