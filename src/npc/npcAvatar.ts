import * as THREE from "three";
import type { NpcDefinition } from "../data/npcs";

export interface NpcAvatar {
  definition: NpcDefinition;
  root: THREE.Group;
  collider: THREE.Box3;
  setHighlighted(on: boolean): void;
  faceTowards(target: THREE.Vector3): void;
}

const skinMaterial = new THREE.MeshStandardMaterial({ color: 0xf1c9a5 });

function createNameLabel(text: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "rgba(0, 0, 0, 0.6)";
  ctx.beginPath();
  ctx.roundRect(0, 8, 256, 48, 24);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.font = "bold 28px 'Hiragino Sans', 'Noto Sans JP', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 128, 33);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, depthTest: false }),
  );
  sprite.scale.set(1.0, 0.25, 1);
  return sprite;
}

/** 簡易アバター（胴体・頭・名前ラベル）を生成する */
export function createNpcAvatar(definition: NpcDefinition): NpcAvatar {
  const root = new THREE.Group();

  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: definition.color,
  });
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.25, 0.8, 4, 12),
    bodyMaterial,
  );
  body.position.y = 0.75;
  body.castShadow = true;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), skinMaterial);
  head.position.y = 1.55;
  head.castShadow = true;

  // 正面が分かるように目を付ける
  const eyeMaterial = new THREE.MeshBasicMaterial({ color: 0x222222 });
  for (const ex of [-0.06, 0.06]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), eyeMaterial);
    eye.position.set(ex, 1.58, 0.16);
    root.add(eye);
  }

  const label = createNameLabel(definition.name);
  label.position.y = 2.0;

  root.add(body, head, label);
  root.position.set(definition.position.x, 0, definition.position.z);
  root.rotation.y = definition.facing;

  const collider = new THREE.Box3(
    new THREE.Vector3(definition.position.x - 0.3, 0, definition.position.z - 0.3),
    new THREE.Vector3(definition.position.x + 0.3, 1.8, definition.position.z + 0.3),
  );

  return {
    definition,
    root,
    collider,
    setHighlighted(on) {
      bodyMaterial.emissive.setHex(on ? 0x333333 : 0x000000);
      label.scale.set(on ? 1.15 : 1.0, on ? 0.29 : 0.25, 1);
    },
    faceTowards(target) {
      root.rotation.y = Math.atan2(
        target.x - root.position.x,
        target.z - root.position.z,
      );
    },
  };
}
