import * as THREE from "three";

export const ROOM = {
  width: 20,
  depth: 14,
  height: 3,
};

export interface Office {
  root: THREE.Group;
  colliders: THREE.Box3[];
}

const materials = {
  floor: new THREE.MeshStandardMaterial({ color: 0xb8b2a7 }),
  wall: new THREE.MeshStandardMaterial({ color: 0xf2efe9 }),
  ceiling: new THREE.MeshStandardMaterial({ color: 0xffffff }),
  deskTop: new THREE.MeshStandardMaterial({ color: 0xc8a27a }),
  deskLeg: new THREE.MeshStandardMaterial({ color: 0x555555 }),
  chair: new THREE.MeshStandardMaterial({ color: 0x2f4f6f }),
  monitor: new THREE.MeshStandardMaterial({ color: 0x222222 }),
  glass: new THREE.MeshStandardMaterial({
    color: 0x9fc7d8,
    transparent: true,
    opacity: 0.3,
  }),
  whiteboard: new THREE.MeshStandardMaterial({ color: 0xffffff }),
  frame: new THREE.MeshStandardMaterial({ color: 0x888888 }),
  reception: new THREE.MeshStandardMaterial({ color: 0x3a3a3a }),
  plant: new THREE.MeshStandardMaterial({ color: 0x3f8f4f }),
  pot: new THREE.MeshStandardMaterial({ color: 0x8a5a3c }),
};

function box(
  w: number,
  h: number,
  d: number,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = !(material as THREE.MeshStandardMaterial).transparent;
  mesh.receiveShadow = true;
  return mesh;
}

function createDesk(x: number, z: number, rotationY = 0): THREE.Group {
  const desk = new THREE.Group();
  desk.add(box(1.6, 0.05, 0.8, materials.deskTop, 0, 0.73, 0));
  for (const [lx, lz] of [
    [-0.75, -0.35],
    [0.75, -0.35],
    [-0.75, 0.35],
    [0.75, 0.35],
  ]) {
    desk.add(box(0.05, 0.72, 0.05, materials.deskLeg, lx, 0.36, lz));
  }
  desk.add(box(0.6, 0.38, 0.03, materials.monitor, 0, 1.0, -0.25));
  desk.add(box(0.5, 0.45, 0.5, materials.chair, 0, 0.45, 0.65));
  desk.position.set(x, 0, z);
  desk.rotation.y = rotationY;
  return desk;
}

function createMeetingTable(x: number, z: number): THREE.Group {
  const table = new THREE.Group();
  table.add(box(3, 0.06, 1.2, materials.deskTop, 0, 0.73, 0));
  table.add(box(0.15, 0.7, 0.15, materials.deskLeg, -1.2, 0.36, 0));
  table.add(box(0.15, 0.7, 0.15, materials.deskLeg, 1.2, 0.36, 0));
  for (const cx of [-1, 0, 1]) {
    table.add(box(0.5, 0.45, 0.5, materials.chair, cx, 0.45, -0.95));
    table.add(box(0.5, 0.45, 0.5, materials.chair, cx, 0.45, 0.95));
  }
  table.position.set(x, 0, z);
  return table;
}

function createPlant(x: number, z: number): THREE.Group {
  const plant = new THREE.Group();
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.25, 0.2, 0.4, 16),
    materials.pot,
  );
  pot.position.y = 0.2;
  const leaves = new THREE.Mesh(
    new THREE.SphereGeometry(0.45, 16, 12),
    materials.plant,
  );
  leaves.position.y = 0.8;
  plant.add(pot, leaves);
  plant.position.set(x, 0, z);
  return plant;
}

/**
 * 小規模な仮想オフィスを生成する。
 * - 手前（+Z側）：エントランス・受付
 * - 左側：執務スペース（デスク）
 * - 右奥：ガラス張りの会議室
 */
export function createOffice(): Office {
  const root = new THREE.Group();
  const colliders: THREE.Box3[] = [];
  const { width: W, depth: D, height: H } = ROOM;

  const addSolid = (obj: THREE.Object3D) => {
    root.add(obj);
    obj.updateMatrixWorld(true);
    colliders.push(new THREE.Box3().setFromObject(obj));
  };

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), materials.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    materials.ceiling,
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = H;
  root.add(ceiling);

  const t = 0.2;
  addSolid(box(W, H, t, materials.wall, 0, H / 2, -D / 2));
  addSolid(box(W, H, t, materials.wall, 0, H / 2, D / 2));
  addSolid(box(t, H, D, materials.wall, -W / 2, H / 2, 0));
  addSolid(box(t, H, D, materials.wall, W / 2, H / 2, 0));

  // 受付カウンター
  addSolid(box(2.4, 1.1, 0.6, materials.reception, -5, 0.55, 4.5));

  // 執務スペース（2列×2行のデスク）
  for (const x of [-7, -4.5]) {
    for (const z of [-4, -1]) {
      addSolid(createDesk(x, z));
    }
  }

  // 会議室（右奥）：ガラスの仕切り。入口として隙間を空ける
  const roomLeft = 3;
  const roomFront = 0;
  const doorWidth = 1.6;
  const sideLength = roomFront + D / 2;
  addSolid(
    box(0.08, H, sideLength, materials.glass, roomLeft, H / 2, roomFront - sideLength / 2),
  );
  const frontStart = roomLeft + doorWidth;
  const frontLength = W / 2 - frontStart;
  addSolid(
    box(frontLength, H, 0.08, materials.glass, frontStart + frontLength / 2, H / 2, roomFront),
  );
  addSolid(createMeetingTable(6.5, -3.5));

  // ホワイトボード（会議室の奥の壁）
  const whiteboard = new THREE.Group();
  whiteboard.add(box(2.6, 1.3, 0.04, materials.frame, 0, 0, 0));
  whiteboard.add(box(2.5, 1.2, 0.05, materials.whiteboard, 0, 0, 0.01));
  whiteboard.position.set(6.5, 1.6, -D / 2 + 0.15);
  root.add(whiteboard);

  addSolid(createPlant(-9.2, 6.2));
  addSolid(createPlant(9.2, 6.2));
  addSolid(createPlant(2.4, 0.6));

  return { root, colliders };
}
