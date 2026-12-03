import * as THREE from "three";
import type { NpcAvatar } from "./npcAvatar";

const MAX_DISTANCE = 2.2;
const MAX_ANGLE = THREE.MathUtils.degToRad(35);

/**
 * カメラの正面・一定距離内にいるNPCのうち、最も近いものを返す。
 */
export function findTalkTarget(
  camera: THREE.Camera,
  npcs: NpcAvatar[],
): NpcAvatar | null {
  const forward = new THREE.Vector3();
  camera.getWorldDirection(forward);
  forward.y = 0;
  forward.normalize();

  let best: NpcAvatar | null = null;
  let bestDistance = Infinity;
  const toNpc = new THREE.Vector3();

  for (const npc of npcs) {
    toNpc.subVectors(npc.root.position, camera.position);
    toNpc.y = 0;
    const distance = toNpc.length();
    if (distance > MAX_DISTANCE || distance === 0) continue;
    if (forward.angleTo(toNpc.normalize()) > MAX_ANGLE) continue;
    if (distance < bestDistance) {
      best = npc;
      bestDistance = distance;
    }
  }
  return best;
}
