/* 龙骑士规则回归测试：node server/test_dragonknight.js */
const assert = require("assert");
const R = require("./rules");
const HEROES = require("./heroes");
const DEFS = Object.fromEntries(HEROES.map((h) => [h.id, h]));

function unit(id, player) {
  const d = DEFS[id];
  assert(d, "unknown hero " + id);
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
    usesArr: [9999, 1],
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
function enemy(s) {
  return put(s, "mage", 2, 0, 0);
}

/* 1. 初始 7 HP / 人形态 */
assert.strictEqual(DEFS.dragonknight.hp, 7);
{
  const s = state();
  const d = put(s, "dragonknight", 1, 4, 2);
  assert.strictEqual(d.hp, 7);
  assert.strictEqual(d.dragonForm, "human");
  assert.strictEqual(d.dragonPending, false);
}

/* 2. 生命 > 3 不觉醒；降至 3 自动待选择；选择后不能更改 */
{
  let s = state();
  const d = put(s, "dragonknight", 1, 4, 2);
  const e = enemy(s);
  R.applyDamage(s, d, 3, e);
  assert.strictEqual(s.board[4][2].hp, 4);
  assert.strictEqual(s.board[4][2].dragonPending, false);
  R.applyDamage(s, s.board[4][2], 1, e);
  assert.strictEqual(s.board[4][2].hp, 3);
  assert.strictEqual(s.board[4][2].dragonPending, true);
  const blocked = R.applyAction(s, 1, { type: "move", from: { r: 4, c: 2 }, to: { r: 4, c: 1 } });
  assert.strictEqual(blocked.ok, false, "选择龙形态前不能行动");
  s = action(s, 1, { type: "dragonForm", form: "fire", uid: s.board[4][2].uid });
  const d2 = s.board[4][2];
  assert.strictEqual(d2.dragonForm, "fire");
  assert.strictEqual(d2.dragonAwakened, true);
  assert.strictEqual(d2.dragonPending, false);
  const again = R.applyAction(s, 1, { type: "dragonForm", form: "ice", uid: d2.uid });
  assert.strictEqual(again.ok, false, "龙形态本局不能重新选择");
  d2.hp = 7;
  assert.strictEqual(d2.dragonForm, "fire", "生命恢复不能退回人形态");
}

/* 2b. 龙魂选择可在对手回合完成，且不锁定悔棋 */
{
  let s = state();
  s.currentPlayer = 1;
  put(s, "berserker", 1, 4, 2);
  const d = put(s, "dragonknight", 2, 1, 2);
  d.hp = 3;
  d.dragonPending = true;
  s = action(s, 2, { type: "dragonForm", form: "ice", uid: d.uid });
  assert.strictEqual(s.board[1][2].dragonForm, "ice");
  assert.strictEqual(s.undoLocked, false, "龙魂觉醒选择不应锁定悔棋");
}

/* 3. 冰龙每次独立伤害抵消 0.5，不能变负 */
{
  const s = state();
  const d = put(s, "dragonknight", 1, 4, 2);
  d.dragonForm = "ice";
  d.dragonAwakened = true;
  const e = enemy(s);
  assert.strictEqual(R.applyDamage(s, d, 1, e), 0.5);
  assert.strictEqual(d.hp, 6.5);
  assert.strictEqual(R.applyDamage(s, d, 0.5, e), 0);
  assert.strictEqual(d.hp, 6.5);
}

/* 4. 火龙普通攻击 +1；技能不受影响（通过 normalDamage 验证） */
{
  const s = state();
  const d = put(s, "dragonknight", 1, 4, 2);
  d.dragonForm = "fire";
  d.dragonAwakened = true;
  const e = put(s, "mage", 2, 4, 3);
  assert.strictEqual(R.normalDamage(s, d, e), 2);
}

/* 5. 龙形态普攻范围与天穹射手相同：相邻或同行/列 2 格，可越过中间单位 */
{
  let s = state();
  const d = put(s, "dragonknight", 1, 4, 2);
  d.dragonForm = "fire";
  d.dragonAwakened = true;
  put(s, "berserker", 2, 4, 3); // 中间格阻挡单位
  const far = put(s, "mage", 2, 4, 4);
  s = action(s, 1, { type: "attack", from: { r: 4, c: 2 }, to: { r: 4, c: 4 } });
  assert.strictEqual(s.board[4][4].hp, 3, "龙形态两格普攻应越过中间单位并造成 2 点伤害");
  s = state();
  const d2 = put(s, "dragonknight", 1, 4, 2);
  d2.dragonForm = "fire";
  d2.dragonAwakened = true;
  const behind = put(s, "mage", 2, 4, 1);
  s = action(s, 1, { type: "attack", from: { r: 4, c: 2 }, to: { r: 4, c: 1 } });
  assert.strictEqual(s.board[4][1].hp, 3, "龙形态可攻击相邻敌人，不需要正前方");
}

/* 6. 人形态冲阵：最多 3 格，撞敌 1 伤 / 眩晕 / 护盾 2 回合；独立次数 */
{
  let s = state();
  const d = put(s, "dragonknight", 1, 4, 2);
  const e = put(s, "mage", 2, 4, 3);
  enemy(s);
  s = action(s, 1, { type: "skill", from: { r: 4, c: 2 }, idx: 1, to: { r: 4, c: 3 } });
  const d2 = at(s, "dragonknight", 1);
  const e2 = s.board[4][3];
  assert.strictEqual(d2.dragonHumanUses, 0);
  assert.strictEqual(d2.dragonDragonUses, 1);
  assert.strictEqual(d2.shield, 1);
  assert.strictEqual(d2.shieldLayers[0].turns, 2);
  assert.strictEqual(e2.hp, 4);
  assert.strictEqual(e2.statuses.stun.turns, 1);
  const second = R.applyAction(s, 1, { type: "skill", from: { r: 4, c: 2 }, idx: 1, to: { r: 4, c: 3 } });
  assert.strictEqual(second.ok, false, "人形态冲阵每局只有 1 次");
}

/* 7. 龙之冲阵：穿越单位和障碍，宽度 3 路径，各 2 伤且不重复 */
{
  let s = state();
  const d = put(s, "dragonknight", 1, 4, 2);
  d.dragonForm = "ice";
  d.dragonAwakened = true;
  const e1 = put(s, "berserker", 2, 4, 3);
  const e2 = put(s, "mage", 2, 5, 3);
  put(s, "knight", 2, 4, 4); // 路径上的障碍/单位也不能阻挡
  s = action(s, 1, { type: "skill", from: { r: 4, c: 2 }, idx: 1, to: { r: 4, c: 5 } });
  const d2 = at(s, "dragonknight", 1);
  assert.deepStrictEqual(R.findPos(s, d2), { r: 4, c: 5 });
  assert.strictEqual(d2.dragonDragonUses, 0);
  assert.strictEqual(at(s, "berserker", 2).hp, 4);
  assert.strictEqual(at(s, "mage", 2).hp, 3);
  const second = R.applyAction(s, 1, { type: "skill", from: { r: 4, c: 5 }, idx: 1, to: { r: 4, c: 2 } });
  assert.strictEqual(second.ok, false, "龙形态龙之冲阵每局只有 1 次");
}

/* 8. 人形态次数耗尽后觉醒，龙形态次数仍独立为 1 */
{
  let s = state();
  const d = put(s, "dragonknight", 1, 4, 2);
  enemy(s);
  s = action(s, 1, { type: "skill", from: { r: 4, c: 2 }, idx: 1, to: { r: 4, c: 5 } });
  s.turnActionUsed = false;
  s.turnActionsLeft = 1;
  const d1 = at(s, "dragonknight", 1);
  d1.hp = 3;
  // 直接同步待选择状态（等价于受伤触发）
  d1.dragonPending = true;
  s = action(s, 1, { type: "dragonForm", form: "ice", uid: d1.uid });
  const d2 = at(s, "dragonknight", 1);
  assert.strictEqual(d2.dragonHumanUses, 0);
  assert.strictEqual(d2.dragonDragonUses, 1);
}

console.log("dragonknight tests passed");
