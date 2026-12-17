/* 满月狼王规则回归测试：node server/test_wolfking.js */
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
    wolfForm: "human", wolfHumanTargets: [], wolfAttackChain: false,
    wolfActionsLeft: 0, wolfDashStage: 0, wolfShiftGrantTurn: 0, wolfExtraUsed: false,
    facing: player === 1 ? [0, 1] : [0, -1], rbStage: 0, rbBlade: null, rbDir: null,
    crowForm: null, copiedSkill: null, copiedUses: 0, copiedFrom: null,
    usesArr: [9999, 1, 1],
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

/* 1. 初始数据 */
assert.strictEqual(DEFS.wolfking.hp, 5);
{
  const s = state();
  const w = put(s, "wolfking", 1, 4, 2);
  assert.strictEqual(w.wolfForm, "human");
  assert.strictEqual(w.hp, 5);
}

/* 2. 转换无限次、不耗行动、不刷新次数 */
{
  let s = state();
  put(s, "wolfking", 1, 4, 2);
  put(s, "mage", 2, 0, 0);
  for (let i = 0; i < 6; i++) {
    s = action(s, 1, { type: "skill", from: { r: 4, c: 2 }, idx: 0 });
    assert.strictEqual(s.turnActionUsed, false);
    assert.strictEqual(s.turnActionsLeft, 1);
  }
  const w = s.board[4][2];
  assert.strictEqual(w.wolfForm, "human");
  assert.strictEqual(w.usesArr[0], 9999);
  assert.strictEqual(w.usesArr[1], 1);
  assert.strictEqual(w.usesArr[2], 1);
}

/* 3. 人形态穿越普攻：伤害、落点、刷新、目标记录、重复拒绝 */
{
  let s = state();
  put(s, "wolfking", 1, 4, 2);
  const enemy = put(s, "berserker", 2, 4, 3);
  put(s, "mage", 2, 0, 0);
  s = action(s, 1, { type: "attack", from: { r: 4, c: 2 }, to: { r: 4, c: 3 } });
  const w = s.board[4][4];
  assert(w && w.heroId === "wolfking", "穿越后应落在敌人另一侧");
  assert.strictEqual(at(s, "berserker", 2).hp, 5);
  assert.deepStrictEqual(w.wolfHumanTargets, [enemy.uid]);
  assert.strictEqual(w.wolfAttackChain, true);
  assert.strictEqual(s.turnActionUsed, true);
  assert.strictEqual(s.turnActorUid, w.uid);
  const repeat = R.applyAction(s, 1, { type: "attack", from: { r: 4, c: 4 }, to: { r: 4, c: 3 } });
  assert.strictEqual(repeat.ok, false, "未悔棋时同一目标不能重复穿越普攻");
  const undo = R.applyAction(s, 1, { type: "undo" });
  assert.strictEqual(undo.ok, true, "穿越普攻后应可悔棋");
  const s2 = undo.state;
  const reAtk = R.applyAction(s2, 1, { type: "attack", from: { r: 4, c: 2 }, to: { r: 4, c: 3 } });
  assert.strictEqual(reAtk.ok, true, "悔棋后可以再次攻击同一目标");
  const wolfMoon = R.applyAction(reAtk.state, 1, { type: "skill", from: { r: 4, c: 4 }, idx: 2, to: { r: 4, c: 4 } });
  assert.strictEqual(wolfMoon.ok, true, "刷新普攻后仍可使用不耗步技能");
  s = action(s, 1, { type: "skill", from: { r: 4, c: 4 }, idx: 0 });
  s = action(s, 1, { type: "skill", from: { r: 4, c: 4 }, idx: 0 });
  assert.deepStrictEqual(s.board[4][4].wolfHumanTargets, [enemy.uid], "切换形态后目标记录仍保留");
  const afterForms = R.applyAction(s, 1, { type: "attack", from: { r: 4, c: 4 }, to: { r: 4, c: 3 } });
  assert.strictEqual(afterForms.ok, false, "切换形态不能绕过同一目标限制");
}

/* 4. 无合法落点不能穿越 */
{
  let s = state();
  put(s, "wolfking", 1, 4, 2);
  put(s, "berserker", 2, 4, 3);
  put(s, "knight", 1, 4, 4); // 友军占据穿越落点
  const res = R.applyAction(s, 1, { type: "attack", from: { r: 4, c: 2 }, to: { r: 4, c: 3 } });
  assert.strictEqual(res.ok, false);
}

/* 5. 人形态满月：九宫格敌人 1 伤、不伤友军、行动不消耗、次数共享 */
{
  let s = state();
  put(s, "wolfking", 1, 3, 3);
  const enemy1 = put(s, "berserker", 2, 2, 2);
  const enemy2 = put(s, "mage", 2, 4, 4);
  const ally = put(s, "knight", 1, 2, 4);
  put(s, "mage", 2, 0, 0);
  s = action(s, 1, { type: "skill", from: { r: 3, c: 3 }, idx: 2, to: { r: 3, c: 3 } });
  const w = s.board[3][3];
  assert.strictEqual(s.board[2][2].hp, 5);
  assert.strictEqual(s.board[4][4].hp, 4);
  assert.strictEqual(s.board[2][4].hp, 7);
  assert.strictEqual(w.usesArr[2], 0);
  assert.strictEqual(s.turnActionsLeft, 1, "满月不消耗行动");
  s = action(s, 1, { type: "skill", from: { r: 3, c: 3 }, idx: 0 });
  s = action(s, 1, { type: "skill", from: { r: 3, c: 3 }, idx: 0 });
  const again = R.applyAction(s, 1, { type: "skill", from: { r: 3, c: 3 }, idx: 2, to: { r: 3, c: 3 } });
  assert.strictEqual(again.ok, false, "切换形态不能刷新已用完的满月");
}

/* 6. 狼形态两段冲刺：一段命中、二段命中、只消耗 1 次 */
{
  let s = state();
  put(s, "wolfking", 1, 4, 2);
  const e1 = put(s, "berserker", 2, 4, 3);
  const e2 = put(s, "mage", 2, 4, 1);
  s = action(s, 1, { type: "skill", from: { r: 4, c: 2 }, idx: 0, wolfForm: "human" });
  let w = s.board[4][2];
  assert.strictEqual(w.wolfForm, "wolf");
  assert.strictEqual(w.wolfActionsLeft, 2);
  const staleShift = R.applyAction(s, 1, { type: "skill", from: { r: 4, c: 2 }, idx: 0, wolfForm: "human" });
  assert.strictEqual(staleShift.ok, false, "重复的转换请求不能再次切换形态");
  s = action(s, 1, { type: "skill", from: { r: 4, c: 2 }, idx: 1, to: { r: 4, c: 3 }, wolfStage: 0 });
  w = at(s, "wolfking", 1);
  assert.strictEqual(w.wolfDashStage, 1);
  assert.strictEqual(w.usesArr[1], 0);
  assert.strictEqual(s.board[4][3].hp, 5);
  const staleDash = R.applyAction(s, 1, { type: "skill", from: { r: 4, c: 2 }, idx: 1, to: { r: 4, c: 3 }, wolfStage: 0 });
  assert.strictEqual(staleDash.ok, false, "重复的第一段冲刺请求不能再次结算");
  s = action(s, 1, { type: "skill", from: R.findPos(s, w), idx: 1, to: { r: 4, c: 1 } });
  w = at(s, "wolfking", 1);
  assert.strictEqual(w.wolfDashStage, 0);
  assert.strictEqual(w.usesArr[1], 0);
  assert.strictEqual(s.board[4][1].hp, 4);
}

/* 6c. 第二段以命中敌人为中心：可以跳到敌人身后的十字架格 */
{
  let s = state();
  put(s, "wolfking", 1, 4, 2);
  const enemy = put(s, "berserker", 2, 4, 3);
  put(s, "mage", 2, 0, 0);
  s = action(s, 1, { type: "skill", from: { r: 4, c: 2 }, idx: 0 });
  s = action(s, 1, { type: "skill", from: { r: 4, c: 2 }, idx: 1, to: { r: 4, c: 3 }, wolfStage: 0 });
  s = action(s, 1, { type: "skill", from: { r: 4, c: 2 }, idx: 1, to: { r: 4, c: 4 }, wolfStage: 1 });
  const w = at(s, "wolfking", 1);
  assert.deepStrictEqual(R.findPos(s, w), { r: 4, c: 4 }, "第二段应能跳到敌人身后");
  assert.strictEqual(s.board[4][3].hp, 5, "第二段不能伤害作为踏板的敌人");
}

/* 6e. 第一段命中距离 2 的敌人：仍必须进入第二段（选中落点后不能丢失） */
{
  let s = state();
  put(s, "wolfking", 1, 4, 0);
  put(s, "berserker", 2, 4, 2);
  put(s, "mage", 2, 3, 2);
  s = action(s, 1, { type: "skill", from: { r: 4, c: 0 }, idx: 0 }); // 转换
  s = action(s, 1, { type: "skill", from: { r: 4, c: 0 }, idx: 1, to: { r: 4, c: 2 }, wolfStage: 0 });
  let w = at(s, "wolfking", 1);
  assert.deepStrictEqual(R.findPos(s, w), { r: 4, c: 1 }, "第一段应落在目标前一格");
  assert.strictEqual(w.wolfDashStage, 1, "命中距离 2 的敌人后应进入第二段");
  s = action(s, 1, { type: "skill", from: R.findPos(s, w), idx: 1, to: { r: 3, c: 2 }, wolfStage: 1 });
  assert.strictEqual(s.board[3][2].hp, 4, "第二段应命中十字架上的另一名敌人");
  assert.strictEqual(s.board[4][2].hp, 5, "作为踏板的第一段敌人不受第二段伤害");
}

/* 6b. 第一段没撞到敌人：只移动到终点，不触发第二段 */
{
  let s = state();
  put(s, "wolfking", 1, 4, 2);
  put(s, "mage", 2, 0, 0);
  s = action(s, 1, { type: "skill", from: { r: 4, c: 2 }, idx: 0 });
  s = action(s, 1, { type: "skill", from: { r: 4, c: 2 }, idx: 1, to: { r: 4, c: 0 } });
  const w = at(s, "wolfking", 1);
  assert.deepStrictEqual(R.findPos(s, w), { r: 4, c: 0 });
  assert.strictEqual(w.wolfDashStage, 0);
  assert.strictEqual(w.usesArr[1], 0);
}

/* 6d. 猎人心流使用后悔棋，整套技能次数恢复 */
{
  let s = state();
  const w = put(s, "wolfking", 1, 4, 2);
  put(s, "berserker", 2, 4, 3);
  put(s, "mage", 2, 0, 0);
  s = action(s, 1, { type: "skill", from: { r: 4, c: 2 }, idx: 0 }); // 转换
  s = action(s, 1, { type: "skill", from: { r: 4, c: 2 }, idx: 1, to: { r: 4, c: 3 }, wolfStage: 0 });
  assert.strictEqual(s.board[4][2].usesArr[1], 0);
  s = action(s, 1, { type: "skill", from: { r: 4, c: 2 }, idx: 1, to: { r: 4, c: 4 }, wolfStage: 1 });
  assert.strictEqual(s.board[4][4].usesArr[1], 0);
  const undone = R.applyAction(s, 1, { type: "undo" });
  assert.strictEqual(undone.ok, true, "猎人心流使用后应能悔棋");
  const w2 = at(undone.state, "wolfking", 1);
  assert.strictEqual(w2.usesArr[1], 1, "悔棋后猎人心流次数应恢复");
  assert.strictEqual(w2.wolfDashStage, 0);
  assert.deepStrictEqual(R.findPos(undone.state, w2), { r: 4, c: 2 });
}

/* 7. 狼形态走走：两次行动后结束；队友不能使用满月狼王的额外行动 */
{
  let s = state();
  put(s, "wolfking", 1, 4, 2);
  const ally = put(s, "berserker", 1, 5, 0);
  put(s, "mage", 2, 0, 0);
  s = action(s, 1, { type: "skill", from: { r: 4, c: 2 }, idx: 0 });
  s = action(s, 1, { type: "move", from: { r: 4, c: 2 }, to: { r: 4, c: 1 } });
  assert.strictEqual(s.turnActionUsed, false);
  assert.strictEqual(s.turnActorUid, at(s, "wolfking", 1).uid);
  const allyMove = R.applyAction(s, 1, { type: "move", from: { r: 5, c: 0 }, to: { r: 5, c: 1 } });
  assert.strictEqual(allyMove.ok, false, "额外行动只能由满月狼王使用");
  s = action(s, 1, { type: "move", from: { r: 4, c: 1 }, to: { r: 4, c: 0 } });
  assert.strictEqual(s.turnActionUsed, true);
  assert.strictEqual(ally.wolfActionsLeft || 0, 0);
}

/* 8. 狼形态击杀刷新自己的步数；切回人形态失去连续行动 */
{
  let s = state();
  put(s, "wolfking", 1, 4, 2);
  const victim = put(s, "mage", 2, 4, 3);
  victim.hp = 1;
  put(s, "berserker", 2, 0, 0);
  s = action(s, 1, { type: "skill", from: { r: 4, c: 2 }, idx: 0 });
  s = action(s, 1, { type: "attack", from: { r: 4, c: 2 }, to: { r: 4, c: 3 } });
  let w = at(s, "wolfking", 1);
  assert.strictEqual(w.wolfActionsLeft, 2);
  assert.strictEqual(s.turnActionUsed, false);
  assert.strictEqual(s.stats.kills[1], 1);
  s = action(s, 1, { type: "skill", from: R.findPos(s, w), idx: 0 });
  w = at(s, "wolfking", 1);
  assert.strictEqual(w.wolfForm, "human");
  assert.strictEqual(w.wolfActionsLeft, 0);
  assert.strictEqual(s.turnActionUsed, true, "切回人形态后不能保留狼形态额外行动");
}

console.log("wolfking tests passed");
