/* 请神令服务端测试：node server/test_divine.js */
const assert = require("assert");
const R = require("./rules");
const HEROES = require("./heroes");
const DEFS = Object.fromEntries(HEROES.map((h) => [h.id, h]));

function unit(id, player) {
  const d = DEFS[id];
  return {
    uid: 0, heroId: id, player, hp: d.hp, maxHp: d.hp, shield: 0, shieldLayers: [],
    frozen: 0, swords: 0, usesLeft: d.skill && d.skill.uses != null ? d.skill.uses : 9999,
    statuses: {}, lockUsed: false, sdStage: 0, dragonMoves: 0, empowerTurns: 0,
    chaseStage: 0, chaseMark: 0, guixiongUsed: false, wxtStage: 0, stealth: null,
    ravenBuff: false, ravenDouble: false, ravenDoubleUsed: false, metalBuff: false,
    metalTide: 0, meditate: null, timeStop: null, timeStopPending: [], skillTurnUsed: {},
    size: 1, titanTurns: 0, hammerBuff: false, guardMark: null,
    bondTargetUid: null, bondGuardianUid: null, elementsUsed: [], soulDebt: 0,
    inheritedElement: null, inheritedElementUsed: false, elementLegacyUsed: false,
    waterGuard: null, wolfForm: "human", wolfHumanTargets: [], wolfAttackChain: false,
    wolfActionsLeft: 0, wolfDashStage: 0, wolfDashAnchor: null, wolfShiftGrantTurn: 0,
    wolfExtraUsed: false, wolfKillRefresh: false,
    dragonForm: "human", dragonPending: false, dragonAwakened: false, dragonHumanUses: 1, dragonDragonUses: 1,
    facing: player === 1 ? [0, 1] : [0, -1], rbStage: 0, rbBlade: null, rbDir: null,
    crowForm: null, copiedSkill: null, copiedUses: 0, copiedFrom: null,
    divineSkill: null, divineUses: 0, divineFrom: null,
    usesArr: [].concat(d.skill ? [d.skill.uses == null ? 9999 : d.skill.uses] : [], (d.extraSkills || []).map((s) => s.uses == null ? 9999 : s.uses)),
  };
}
function state() {
  const s = R.createState();
  s.phase = "battle";
  s.currentPlayer = 1;
  s.talismanChoice = { done: true };
  s.pools = { 1: null, 2: null };
  s.cardSlots = { 1: null, 2: null };
  s.wildcards = { 1: 0, 2: 0 };
  s.placementDone = { 1: true, 2: true };
  s.turnActionUsed = false;
  s.turnActionsLeft = 1;
  s.turnActionsMax = 1;
  s.turnActorUid = 0;
  s.talismanUsed = { 1: false, 2: false };
  s.talisman = { 1: "divine", 2: "assault" };
  s.placed = { 1: ["berserker", "mage", "knight"], 2: ["dragonknight", "wolfking", "warlock"] };
  return s;
}
function put(s, id, player, r, c) {
  const u = unit(id, player);
  u.uid = s.unitSeq++;
  s.board[r][c] = u;
  return u;
}
function act(s, player, action) {
  const res = R.applyAction(s, player, action);
  assert.strictEqual(res.ok, true, res.error);
  return res.state;
}

{
  let s = state();
  const target = put(s, "berserker", 1, 4, 2);
  const originalSkillName = DEFS.berserker.skill.name;
  const offerState = act(s, 1, { type: "talisman", id: "divine" });
  assert(offerState.divineOffer, "应生成请神令候选");
  assert.strictEqual(offerState.divineOffer.player, 1);
  assert(offerState.divineOffer.options.length >= 1);
  assert(offerState.divineOffer.options.length <= 2);
  for (const opt of offerState.divineOffer.options) {
    assert(!offerState.placed[1].includes(opt.sourceHeroId), "已登场英雄不应进入技能池");
    assert(!offerState.placed[2].includes(opt.sourceHeroId), "对手已登场英雄不应进入技能池");
  }
  assert.strictEqual(offerState.talismanUsed[1], false, "抽卡阶段不应消耗锦囊");
  const badTarget = R.applyAction(offerState, 1, { type: "talisman", id: "divine", choice: 0, to: { r: 0, c: 0 } });
  assert.strictEqual(badTarget.ok, false, "非法目标不能完成请神令");
  assert.strictEqual(badTarget.state.talismanUsed[1], false);
  assert(badTarget.state.divineOffer, "非法目标应保留候选");
  const chosen = offerState.divineOffer.options[0];
  const finalState = act(offerState, 1, {
    type: "talisman", id: "divine", choice: 0, to: { r: 4, c: 2 },
  });
  assert.strictEqual(finalState.talismanUsed[1], true);
  assert.strictEqual(finalState.divineOffer, null);
  const target2 = finalState.board[4][2];
  assert(target2.divineSkill, "应获得请神令技能");
  assert.strictEqual(target2.divineSkill.name, chosen.skillName);
  assert.strictEqual(target2.divineFrom.heroId, chosen.sourceHeroId);
  assert.strictEqual(target2.divineUses, target2.divineSkill.uses == null ? 9999 : target2.divineSkill.uses);
  assert.strictEqual(DEFS.berserker.skill.name, originalSkillName, "原英雄技能不得被覆盖");
}

/* 全能锦囊 -> 请神令：两阶段转化 */
{
  let s = state();
  put(s, "berserker", 1, 4, 2);
  put(s, "mage", 2, 0, 0);
  s.talisman[1] = "omni";
  s.talismanUsed[1] = false;
  s = act(s, 1, { type: "talisman", id: "omni", choice: "divine" });
  assert(s.divineOffer && s.divineOffer.omni, "全能锦囊应能生成请神令候选");
  assert.strictEqual(s.talismanUsed[1], false);
  s = act(s, 1, { type: "talisman", id: "omni", choice: "divine", divineChoice: 0, to: { r: 4, c: 2 } });
  assert.strictEqual(s.talismanUsed[1], true);
  assert(s.board[4][2].divineSkill, "全能锦囊转化请神令应赋予技能");
}

/* 坚守令：持续两个对手回合，额外回合不扣减 */
{
  let s = state();
  put(s, "berserker", 1, 4, 2);
  put(s, "mage", 2, 0, 0);
  s.talisman[1] = "guard";
  s.talismanUsed[1] = false;
  s = act(s, 1, { type: "talisman", id: "guard" });
  assert.strictEqual(s.guardPlayer, 1);
  assert.strictEqual(s.guardTurns, 2);
  s.turnActionsLeft = 0; s.turnActionUsed = true;
  s = act(s, 1, { type: "end" }); // 玩家2的对手回合
  s.turnActionsLeft = 0; s.turnActionUsed = true;
  s = act(s, 2, { type: "end" }); // 回到玩家1，剩余1
  assert.strictEqual(s.guardTurns, 1);
  s.turnActionsLeft = 0; s.turnActionUsed = true;
  s = act(s, 1, { type: "end" });
  s.turnActionsLeft = 0; s.turnActionUsed = true;
  s = act(s, 2, { type: "end" });
  assert.strictEqual(s.guardTurns, 0);
  assert.strictEqual(s.guardPlayer, 0);
}

/* 风眼：第一个碰到中心的敌人受 0.5，且只触发一次 */
{
  let s = state();
  put(s, "mage", 1, 4, 2);
  const enemy = put(s, "berserker", 2, 2, 2);
  s.elementFields = [{ id: 99, kind: "wind", owner: 1, r: 2, c: 2, turns: 3, triggered: false, hitUid: null }];
  s.elementFieldSeq = 99;
  s.turnActionsLeft = 0; s.turnActionUsed = true;
  s = act(s, 1, { type: "end" });
  assert.strictEqual(s.board[2][2].hp, 5.5, "风眼首次接触应造成 0.5 伤害");
  assert.strictEqual(s.elementFields.find((f) => f.id === 99).triggered, true);
}

/* 镜影本体 / 镜影分身受到伤害：锁定本回合悔棋 */
{
  let s = state();
  const m = put(s, "mirror", 1, 4, 2);
  const e = put(s, "mage", 2, 4, 3);
  R.applyDamage(s, m, 1, e);
  assert.strictEqual(s.undoLocked, true, "镜影本体受伤应锁悔棋");

  s = state();
  const src = put(s, "mage", 1, 4, 2);
  const clone = { mirror: true, uid: s.unitSeq++, player: 2, heroId: "mirror", hp: 1, maxHp: 1 };
  s.board[4][3] = clone;
  R.applyDamage(s, clone, 1, src);
  assert.strictEqual(s.undoLocked, true, "镜影分身受伤应锁悔棋");
}

console.log("divine talisman tests passed");
