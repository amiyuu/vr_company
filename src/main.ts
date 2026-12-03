import { REQUIREMENTS_DOC_BUTTON } from "./data/requirementsDoc";
import { isRequirementsDocSubmitted } from "./game/requirementsDoc";
import { RequirementsDocUI } from "./ui/requirementsDocUI";
import { JointMeetingUI } from "./ui/jointMeetingUI";
import { JOINT_MEETING_BUTTON } from "./data/jointMeeting";
import { needsJointMeeting } from "./game/jointMeeting";
import type { RequirementsDocRecord } from "./state/gameStore";
import { groupFromUrl } from "./data/feedback";
import * as THREE from "three";
import { createOffice } from "./world/office";
import { PlayerController } from "./player/playerController";
import { NPCS } from "./data/npcs";
import { createNpcAvatar, type NpcAvatar } from "./npc/npcAvatar";
import { findTalkTarget } from "./npc/interaction";
import { DialogueUI } from "./ui/dialogueUI";
import { NotebookUI } from "./ui/notebookUI";
import { RecordForm } from "./ui/recordForm";
import { GameStore } from "./state/gameStore";
import { INFO_ITEMS } from "./data/infoItems";
import type { NpcDefinition } from "./data/npcs";
import { requestExtraction } from "./api/chatClient";
import { DIFFICULTIES, DIFFICULTY_ORDER } from "./data/difficulty";
import {
  debugJumpToPhase,
  getCurrentPhase,
  getObjective,
  getPendingDecisionId,
  initScenario,
  onDecisionMade,
  onIntroFinished,
  onRequirementsDocSubmitted,
  onJointMeetingFinished,
  reportToManager,
} from "./game/scenario";
import { DECISIONS, describeChoices, type DecisionChoices } from "./data/decisions";
import { submitDecision } from "./game/decisions";
import { DecisionUI } from "./ui/decisionUI";
import { EndingUI } from "./ui/endingUI";
import { downloadLogExport } from "./state/exportLog";
import { DEBUG_MODE } from "./debug";
import type { Phase } from "./data/scenario";
import { ObjectiveHUD } from "./ui/objectiveHUD";
import { showToast } from "./ui/toast";
import type { NoteRecord } from "./state/gameStore";

type Mode = "paused" | "explore" | "dialogue" | "notebook";

const container = document.getElementById("app")!;
const overlay = document.getElementById("overlay")!;
const crosshair = document.getElementById("crosshair")!;
const talkPrompt = document.getElementById("talk-prompt")!;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdfe6ec);

const camera = new THREE.PerspectiveCamera(
  70,
  window.innerWidth / window.innerHeight,
  0.1,
  100,
);

scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8070, 1.2));
const light = new THREE.DirectionalLight(0xffffff, 1.0);
light.position.set(4, 8, 3);
light.castShadow = true;
light.shadow.mapSize.set(2048, 2048);
light.shadow.camera.left = -12;
light.shadow.camera.right = 12;
light.shadow.camera.top = 10;
light.shadow.camera.bottom = -10;
scene.add(light);

const office = createOffice();
scene.add(office.root);

const npcs: NpcAvatar[] = NPCS.map(createNpcAvatar);
for (const npc of npcs) {
  scene.add(npc.root);
  office.colliders.push(npc.collider);
}

const player = new PlayerController(
  camera,
  renderer.domElement,
  office.colliders,
);
player.spawn(0, 5.5, new THREE.Vector3(0, 0, 0));

const store = new GameStore();
initScenario(store);
// 実験のグループ（教員が配る URL の ?group=A / ?group=B）
const group = groupFromUrl(location.search);
if (group) store.setGroup(group);
store.logEvent({ type: "session_start", ...store.getSettings() });
new ObjectiveHUD(store);
const recordForm = new RecordForm(store, NPCS, INFO_ITEMS);
recordForm.onSaved = (record) => void detectRecordInfo(record);
const notebook = new NotebookUI(store, NPCS, INFO_ITEMS, recordForm);
const decisionUI = new DecisionUI(store);
const requirementsDocUI = new RequirementsDocUI(store);
const jointMeetingUI = new JointMeetingUI(store);
const endingUI = new EndingUI(store, () => downloadLogExport(store));
const dialogue = new DialogueUI(store, {
  onExchange: (npc, question, reply, replyIndex) =>
    void detectInfo(npc, question, reply, replyIndex),
  onRecord: (source) => recordForm.open(source),
  onConsult: () => {
    const result = reportToManager(store);
    store.logEvent({
      type: "report",
      advancedTo: result.advancedTo.map((p) => p.id),
      message: result.message,
    });
    announcePhases(result.advancedTo);
    // 最後の報告で結末が出たら、結末の画面を出す（会話には部長のひとことが残る）
    if (result.showEnding) window.setTimeout(() => endingUI.open(), 400);
    return result.message;
  },
  onIntroFinished: () => {
    store.logEvent({ type: "intro_finished", npcId: currentDialogueNpcId ?? "" });
    announcePhases(onIntroFinished(store));
  },
  getProgress: () => {
    const phase = getCurrentPhase(store);
    return { phaseTitle: phase.title, objective: getObjective(store) };
  },
  getPendingDecisionLabel: () =>
    DECISIONS.find((d) => d.id === getPendingDecisionId(store))?.buttonLabel ??
    (needsRequirementsDoc() ? REQUIREMENTS_DOC_BUTTON : needsJointMeeting(store) ? JOINT_MEETING_BUTTON : null),
  onDecide: (npc) => {
    if (needsRequirementsDoc()) {
      store.logEvent({ type: "deliverable_open", deliverableId: "requirementsDoc" });
      requirementsDocUI.open((doc) => submitRequirementsDoc(npc.id, doc));
      return;
    }
    if (needsJointMeeting(store)) {
      openJointMeeting(npc.id);
      return;
    }
    const def = DECISIONS.find((d) => d.id === getPendingDecisionId(store));
    if (!def) return;
    store.logEvent({ type: "decision_open", decisionId: def.id });
    decisionUI.open(def, (choices, reason) => decide(npc.id, def.id, choices, reason));
  },
  onNotebookButton: () => {
    if (notebook.isOpen) notebook.close();
    else notebook.open(() => {}, currentDialogueNpcId ?? undefined);
  },
});

let mode: Mode = "paused";
let talkTarget: NpcAvatar | null = null;
let currentDialogueNpcId: string | null = null;

function setMode(next: Mode) {
  mode = next;
  overlay.classList.toggle("hidden", mode !== "paused");
  crosshair.classList.toggle("hidden", mode !== "explore");
  if (mode !== "explore") setTalkTarget(null);
}

function setTalkTarget(npc: NpcAvatar | null) {
  if (npc === talkTarget) return;
  talkTarget?.setHighlighted(false);
  talkTarget = npc;
  talkTarget?.setHighlighted(true);
  talkPrompt.classList.toggle("hidden", !talkTarget);
  if (talkTarget) {
    talkPrompt.textContent = `E：${talkTarget.definition.name}に話しかける`;
  }
}

/** 操作に戻る。ポインターロックを再取得できなかった場合は開始画面のまま */
function resumeExplore() {
  setMode("paused");
  player.controls.lock();
}

function startDialogue(npc: NpcAvatar) {
  setMode("dialogue");
  currentDialogueNpcId = npc.definition.id;
  store.logEvent({ type: "talk_open", npcId: npc.definition.id });
  npc.faceTowards(camera.position);
  player.controls.unlock();
  dialogue.open(npc.definition, () => {
    store.logEvent({ type: "talk_close", npcId: npc.definition.id });
    currentDialogueNpcId = null;
    recordForm.close();
    notebook.close();
    resumeExplore();
  });
}

function openNotebook() {
  setMode("notebook");
  player.controls.unlock();
  notebook.open(() => {
    recordForm.close();
    resumeExplore();
  });
}

/**
 * 返答に含まれる重要情報をAIで検出し、発言に紐づけて保存する（会話の邪魔をしないよう裏で実行）。
 * 自動でノートには記録しない。ヒント表示と、後の評価に使う。
 */
async function detectInfo(
  npc: NpcDefinition,
  question: string,
  reply: string,
  replyIndex: number,
) {
  try {
    const found = await requestExtraction({ npcId: npc.id, question, reply });
    store.setDetected(npc.id, replyIndex, found);
  } catch (err) {
    console.warn("情報の検出に失敗しました", err);
  }
}

/**
 * 見出しを自由に書くモードでは、記録の文面からも重要情報を判定する。
 * 発言側の判定が外れても、記録の内容で進行条件を満たせるようにするため。
 */
async function detectRecordInfo(record: NoteRecord) {
  const { difficulty } = store.getSettings();
  if (DIFFICULTIES[difficulty].recordMode !== "free") return;
  try {
    const found = await requestExtraction({
      npcId: record.source?.npcId,
      question: `（新人が業務ノートに記録した見出し）${record.heading}`,
      reply: record.summary,
    });
    store.setRecordDetected(record.id, found);
  } catch (err) {
    console.warn("記録の判定に失敗しました", err);
  }
}

/**
 * 判断を決めたとき：結果を状態に反映し、上司との会話に「伝えた内容」と上司の返答を残す。
 * 分岐はプログラムが決める（AIは使わない）。
 */
function decide(managerId: string, decisionId: string, choices: DecisionChoices, reason: string) {
  const def = DECISIONS.find((d) => d.id === decisionId)!;
  const response = submitDecision(store, def, choices, reason);
  const result = onDecisionMade(store, decisionId);
  store.addMessage(managerId, {
    speaker: "player",
    text: `（${def.title.split("：")[0]}の案を伝えた）${describeChoices(def, choices)}。理由：${reason}`,
  });
  store.addMessage(managerId, { speaker: "npc", text: response + result.message });
  announcePhases(result.advancedTo);
}

/** 最後のフェーズで、要件定義書をまだ提出していないか */
function needsRequirementsDoc(): boolean {
  // 要件定義書の前に結末が出ていた古い保存データでは、作らなくてよい
  return getCurrentPhase(store).id === "policy" && !isRequirementsDocSubmitted(store) && !store.getEnding();
}

/** 要件定義書を提出したとき：部長との会話に残し、合同会議の画面を出す */
function submitRequirementsDoc(managerId: string, doc: RequirementsDocRecord) {
  store.submitRequirementsDoc(doc);
  const result = onRequirementsDocSubmitted(store);
  store.addMessage(managerId, { speaker: "player", text: "（要件定義書を提出した）" });
  store.addMessage(managerId, { speaker: "npc", text: result.message });
  store.logEvent({ type: "report", advancedTo: [], message: result.message });
  window.setTimeout(() => openJointMeeting(managerId), 400);
}

/** 合同会議（6e）：終わったら結末を判定し、部長との会話にも残す。「結果を見る」で結末の画面を出す */
function openJointMeeting(managerId: string) {
  store.logEvent({ type: "deliverable_open", deliverableId: "jointMeeting" });
  jointMeetingUI.open(
    () => {
      const message = onJointMeetingFinished(store);
      store.addMessage(managerId, { speaker: "player", text: "（合同会議で、関係者に要件定義書を説明した）" });
      store.addMessage(managerId, { speaker: "npc", text: message });
    },
    () => endingUI.open(),
  );
}

/** 開発・確認用（?debug）：判断1の場面まで一気に進めるボタン */
function setupDebugJump() {
  const button = document.querySelector<HTMLButtonElement>(".notebook-debug-jump")!;
  button.classList.toggle("hidden", !DEBUG_MODE);
  if (!DEBUG_MODE) return;
  button.addEventListener("click", () => {
    const advanced = debugJumpToPhase(store, "adjustment");
    showToast(advanced.length > 0 ? "🛠 判断1の場面まで進めました（記録はしていません）" : "🛠 すでに判断1の場面以降です");
    announcePhases(advanced);
  });
}
setupDebugJump();

// 開発・確認用（?debug）：ブラウザのコンソールから会話を開けるようにする（例：vrDebug.talkTo("manager")）
if (DEBUG_MODE) {
  (window as unknown as { vrDebug: unknown }).vrDebug = {
    store,
    talkTo: (npcId: string) => {
      const npc = npcs.find((n) => n.definition.id === npcId);
      if (npc) startDialogue(npc);
    },
  };
}

/** 新しく始まったフェーズを通知する */
function announcePhases(phases: Phase[]) {
  for (const phase of phases) {
    showToast(`▶ 新しい業務：${phase.title}`, 5000);
  }
}

/** 開始画面の難易度選択 */
function setupDifficultySelect() {
  const buttons = overlay.querySelector<HTMLElement>(".difficulty-buttons")!;
  const description = overlay.querySelector<HTMLElement>(".difficulty-description")!;
  overlay
    .querySelector(".difficulty-select")!
    .addEventListener("click", (e) => e.stopPropagation());

  const render = () => {
    const current = store.getSettings().difficulty;
    buttons.replaceChildren(
      ...DIFFICULTY_ORDER.map((d) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = DIFFICULTIES[d].label;
        button.classList.toggle("active", d === current);
        button.addEventListener("click", () => store.setDifficulty(d));
        return button;
      }),
    );
    description.textContent = DIFFICULTIES[current].description;
  };
  store.subscribe(render);
  render();
}
setupDifficultySelect();

overlay.addEventListener("click", () => player.controls.lock());
player.controls.addEventListener("lock", () => setMode("explore"));
player.controls.addEventListener("unlock", () => {
  if (mode === "explore") setMode("paused");
});

window.addEventListener("keydown", (e) => {
  if (e.repeat || e.isComposing) return;
  const inPanel =
    e.target instanceof HTMLElement &&
    !!e.target.closest("#notebook, #record-form, #decision, #reqdoc, #jmeeting, #ending");

  // Esc は、記録フォーム → （会話中の）業務ノート の順に閉じる
  if (e.code === "Escape" && recordForm.isOpen) {
    recordForm.close();
    return;
  }
  if (e.code === "Escape" && notebook.isOpen && mode === "dialogue") {
    notebook.close();
    return;
  }
  if (recordForm.isOpen) return;
  if (endingUI.isOpen) {
    if (e.code === "Escape") endingUI.close();
    return;
  }
  // 判断の画面は Esc で閉じる（決めずに戻る）。開いているあいだは他のキー操作を受け付けない
  if (decisionUI.isOpen) {
    if (e.code === "Escape") decisionUI.close();
    return;
  }
  if (requirementsDocUI.isOpen) {
    if (e.code === "Escape") requirementsDocUI.close();
    return;
  }
  if (jointMeetingUI.isOpen) {
    if (e.code === "Escape") jointMeetingUI.close();
    return;
  }

  if (mode === "explore") {
    if (e.code === "KeyE" && talkTarget) {
      // 入力欄に「e」が入らないようにする
      e.preventDefault();
      startDialogue(talkTarget);
    } else if (e.code === "KeyN") {
      e.preventDefault();
      openNotebook();
    }
  } else if (mode === "notebook") {
    const typing =
      e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement;
    if (e.code === "Escape" || (e.code === "KeyN" && !typing)) {
      e.preventDefault();
      notebook.close();
    }
  } else if (mode === "dialogue" && !inPanel) {
    dialogue.handleKey(e);
  }
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

setMode("paused");

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const delta = Math.min(clock.getDelta(), 0.1);
  player.update(delta);
  if (mode === "explore") setTalkTarget(findTalkTarget(camera, npcs));
  renderer.render(scene, camera);
});
