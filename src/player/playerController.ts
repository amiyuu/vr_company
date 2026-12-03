import * as THREE from "three";
import { PointerLockControls } from "three/examples/jsm/controls/PointerLockControls.js";

const EYE_HEIGHT = 1.6;
const RADIUS = 0.3;
const SPEED = 3.0; // m/s
const DASH_MULTIPLIER = 1.8;
const JUMP_VELOCITY = 4.0; // m/s
const GRAVITY = 12.0; // m/s^2

/**
 * 一人称視点のプレーヤー操作（WASD移動＋マウス視点）。
 * 壁・家具とのXZ平面上の当たり判定を行う。
 */
export class PlayerController {
  readonly controls: PointerLockControls;
  private readonly keys = new Set<string>();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly colliders: THREE.Box3[];
  /** 地面からの高さ・上下方向の速度（ジャンプ用） */
  private height = 0;
  private verticalVelocity = 0;

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    colliders: THREE.Box3[],
  ) {
    this.camera = camera;
    this.colliders = colliders;
    this.controls = new PointerLockControls(camera, domElement);

    window.addEventListener("keydown", (e) => {
      this.keys.add(e.code);
      if (e.code === "Space" && !e.repeat && this.controls.isLocked) {
        this.jump();
      }
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => this.keys.clear());
  }

  spawn(x: number, z: number, lookAt: THREE.Vector3) {
    this.camera.position.set(x, EYE_HEIGHT, z);
    this.camera.lookAt(lookAt.x, EYE_HEIGHT, lookAt.z);
  }

  private jump() {
    if (this.height > 0) return;
    this.verticalVelocity = JUMP_VELOCITY;
  }

  update(delta: number) {
    this.updateVertical(delta);
    if (!this.controls.isLocked) return;

    const forward =
      (this.keys.has("KeyW") || this.keys.has("ArrowUp") ? 1 : 0) -
      (this.keys.has("KeyS") || this.keys.has("ArrowDown") ? 1 : 0);
    const right =
      (this.keys.has("KeyD") || this.keys.has("ArrowRight") ? 1 : 0) -
      (this.keys.has("KeyA") || this.keys.has("ArrowLeft") ? 1 : 0);
    if (forward === 0 && right === 0) return;

    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    dir.y = 0;
    dir.normalize();
    const side = new THREE.Vector3().crossVectors(dir, this.camera.up);

    const dashing =
      this.keys.has("ShiftLeft") || this.keys.has("ShiftRight");
    const speed = SPEED * (dashing ? DASH_MULTIPLIER : 1);
    const move = dir
      .multiplyScalar(forward)
      .add(side.multiplyScalar(right))
      .normalize()
      .multiplyScalar(speed * delta);

    // X・Zを別々に動かすことで、壁に沿って滑るように移動できる
    const pos = this.camera.position;
    if (!this.collides(pos.x + move.x, pos.z)) pos.x += move.x;
    if (!this.collides(pos.x, pos.z + move.z)) pos.z += move.z;
  }

  private updateVertical(delta: number) {
    if (this.height === 0 && this.verticalVelocity === 0) return;
    this.verticalVelocity -= GRAVITY * delta;
    this.height += this.verticalVelocity * delta;
    if (this.height <= 0) {
      this.height = 0;
      this.verticalVelocity = 0;
    }
    this.camera.position.y = EYE_HEIGHT + this.height;
  }

  private collides(x: number, z: number): boolean {
    return this.colliders.some(
      (b) =>
        x > b.min.x - RADIUS &&
        x < b.max.x + RADIUS &&
        z > b.min.z - RADIUS &&
        z < b.max.z + RADIUS,
    );
  }
}
