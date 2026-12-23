/* 阿修罗拾剑 / 术士灵魂清算 回归测试：node server/test_asura_warlock.js */
const assert = require("assert");
const R = require("./rules");
const HEROES = require("./heroes");
const DEFS = Object.fromEntries(HEROES.map((h) => [h.id, h]));

function unit(id, player) {
  const d = DEFS[id];
  assert(d, "unknown hero " + id);
  const skills = [d.skill].concat(d.extraSkills || []);
  return {
    uid: 0, heroId: id, player, hp: d.hp, maxHp: d.hp,
    shield: 0, shieldLayers: [], frozen: 0, swords: d.blades || 0,
    usesLeft: d.skill.uses == null ? 9999 : d.skill.uses,
    statuses: {}, lockUsed: false, sdStage: 0, dragonMoves: 0, empowerTurns: 0,
    chaseStage: 0, chaseMark: 0, guixiongUsed: false, wxtStage: 0,
    stealth: null, ravenBuff: false, ravenDouble: false, ravenDoubleUsed: false,
    metalBuff: false, metalTide: 0, meditate: null, timeStop: null, timeStopPending: [],
    skillTurnUsed: {}, size: 1, titanTurns: 0, hammerBuff: false,
    guardMark: null, bondTargetUid: null, bondGuardianUid: null,
    elementsUsed: [], soulDebt: 0, inheritedElement: null, inheritedElementUsed: false,
    elementLegacyUsed: false, waterGuard: null,
    dragonForm: "human", dragonPending: false, dragonAwakened: false,
    dragonHumanUses: 1, dragonDragonUses: 1,
    wolfForm: "human", wolfHumanTargets: [], wolfAttackChain: false,
    wolfActionsLeft: 0, wolfDashStage: 0, wolfShiftGrantTurn: 0, wolfExtraUsed: false, wolfKillRefresh: false,
    facing: player === 1 ? [0, 1] : [0, -1], rbStage: 0, rbBlade: null, rbDir: null,
    crowForm: null, copiedSkill: null, copiedUses: 0, copiedFrom: null,
    usesArr: skills.length > 1 ? skills.map((sk) => (sk.uses == null ? 9999 : sk.uses)) : undefined,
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
  s.talismanUsed = { 1: true, 2: true };
  return s;
}
function put(s, id, player, r, c) {
  const u = unit(id, player);
  u.uid = s.unitSeq++;
  s.board[r][c] = u;
  return u;
}
function at(s, id, player) {
  for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) {
    const u = s.board[r][c];
    if (u && u.heroId === id && u.player === player) return u;
  }
  return null;
}
function action(s, player, a) {
  const res = R.applyAction(s, player, a);
  assert.strictEqual(res.ok, true, res.error);
  return res.state;
}

/* 1. 阿修罗普通移动可以进入剑格并回收（此前被目标格占用提前拦截） */
{
  let s = state();
  const asura = put(s, "asura", 1, 2, 2);
  s.board[2][3] = { sword: true, uid: s.unitSeq++ };
  s = action(s, 1, { type: "move", from: { r: 2, c: 2 }, to: { r: 2, c: 3 } });
  assert.strictEqual(s.board[2][3] && s.board[2][3].heroId, "asura", "阿修罗应移动到剑格");
  assert.strictEqual(s.board[2][3].uid, asura.uid);
  assert.strictEqual(s.board[2][2], null);
  assert.strictEqual(s.board[2][3].swords, 4, "阿修罗应回收一把剑");
}

/* 2. 其他英雄仍不能进入剑格；没有锻剑被动时剑刃继续阻挡 */
{
  let s = state();
  put(s, "knight", 1, 2, 2);
  s.board[2][3] = { sword: true, uid: s.unitSeq++ };
  const res = R.applyAction(s, 1, { type: "move", from: { r: 2, c: 2 }, to: { r: 2, c: 3 } });
  assert.strictEqual(res.ok, false, "非阿修罗不能进入剑格");
}

/* 3. 阿修罗剑圣突进穿过/停在剑格仍会回收剑刃 */
{
  let s = state();
  const asura = put(s, "asura", 1, 2, 1);
  s.board[2][2] = { sword: true, uid: s.unitSeq++ };
  s.board[2][4] = { sword: true, uid: s.unitSeq++ };
  s = action(s, 1, { type: "skill", from: { r: 2, c: 1 }, to: { r: 2, c: 4 }, idx: 0 });
  assert.strictEqual(s.board[2][4] && s.board[2][4].uid, asura.uid);
  assert.strictEqual(s.board[2][4].swords, 4, "突进沿途应回收两把剑（消耗 1 把后净 +1）");
  assert.strictEqual(s.board[2][1], null);
  assert.strictEqual(s.board[2][4].heroId, "asura");
}

/* 4. 术士：灵魂烙印 → 队友造成伤害记录债务 → 下一回合灵魂清算完整可用 */
{
  let s = state();
  let warlock = put(s, "warlock", 1, 2, 2);
  warlock.hp = 3;
  put(s, "knight", 1, 2, 4);
  const target = put(s, "mage", 2, 2, 3);

  // 灵魂烙印（不耗行动）
  s = action(s, 1, { type: "skill", from: { r: 2, c: 2 }, to: { r: 2, c: 3 }, idx: 0 });
  let marked = at(s, "mage", 2);
  assert(marked.statuses.soulMark && marked.statuses.soulMark.turns > 0, "应施加灵魂烙印");

  // 骑士普通攻击造成 1 点实际伤害，记录为灵魂债务
  s = action(s, 1, { type: "attack", from: { r: 2, c: 4 }, to: { r: 2, c: 3 } });
  let tgt = at(s, "mage", 2);
  assert.strictEqual(tgt.hp, 3, "夹击造成 2 点实际伤害");
  assert.strictEqual(tgt.soulDebt, 2, "灵魂烙印应记录实际伤害为债务");

  // 模拟进入术士下一个自己的回合（重置行动与每回合标记）
  s.currentPlayer = 1;
  s.turnActionUsed = false;
  s.turnActionsLeft = 1;
  s.turnActionsMax = 1;
  s.turnActorUid = 0;
  s.turnSerial = (s.turnSerial || 0) + 1;
  for (const u of Object.values(s.board).flat()) if (u && u.skillTurnUsed) u.skillTurnUsed = {};
  warlock = at(s, "warlock", 1);
  tgt = at(s, "mage", 2);
  assert.strictEqual(warlock.usesArr[1], 1, "灵魂清算次数应为 1");
  assert.strictEqual(tgt.soulDebt, 2, "债务在回合切换后仍保留");

  // 灵魂清算（第二技能）造成真实伤害并回复术士
  s = action(s, 1, { type: "skill", from: { r: 2, c: 2 }, to: { r: 2, c: 3 }, idx: 1 });
  tgt = at(s, "mage", 2);
  warlock = at(s, "warlock", 1);
  assert.strictEqual(tgt.hp, 1, "灵魂清算应造成等同债务的真实伤害");
  assert.strictEqual(tgt.soulDebt, 0, "清算后债务归零");
  assert.strictEqual(warlock.usesArr[1], 0, "灵魂清算次数应消耗");
  assert.strictEqual(warlock.hp, 4, "术士应回复实际伤害 0.5 倍生命");
}

console.log("asura / warlock tests passed");
