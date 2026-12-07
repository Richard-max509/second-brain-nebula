import test from "node:test";
import assert from "node:assert/strict";

import {
  ROLES,
  TASK_STATUS,
  createDefaultOrg,
  createGoal,
  createTask,
  computeGoalProgress,
  createDefaultLevelConfig,
  applyXp,
  createInviteForSubgraph,
  selectSubgraph,
} from "../shared/model.mjs";
import { LocalStorageAdapter, MemoryStorage } from "../shared/storage.mjs";

test("默认组织模板：社长、部门、频道、等级开关", () => {
  const snap = createDefaultOrg({ name: "测试社团", ownerName: "小林" });
  assert.equal(snap.orgs.length, 1);
  assert.equal(snap.members.length, 3);
  assert.equal(snap.members[0].role, ROLES.OWNER);
  assert.equal(snap.members[1].role, ROLES.ADMIN);
  assert.equal(snap.members[2].role, ROLES.MEMBER);
  assert.equal(snap.members[2].isNonDepartment, true);
  assert.equal(snap.departments.length, 3);
  assert.deepEqual(
    snap.departments.map((d) => d.name),
    ["秘书部", "宣传部", "项目/技术组"]
  );
  assert.ok(snap.channels.some((c) => c.name === "公告" && c.readOnly));
  assert.ok(snap.channels.some((c) => c.name === "自由讨论"));
  assert.equal(snap.levelConfigs.length, 1);
  assert.equal(snap.levelConfigs[0].enabled, false);
});

test("目标进度：任务完成率", () => {
  const snap = createDefaultOrg();
  const orgId = snap.orgs[0].id;
  const owner = snap.members[0];
  const goal = createGoal({
    orgId,
    title: "迎新项目",
    ownerId: owner.id,
    dueAt: new Date(Date.now() + 86400000).toISOString(),
  });
  const t1 = createTask({ orgId, goalId: goal.id, title: "A", status: TASK_STATUS.DONE });
  const t2 = createTask({ orgId, goalId: goal.id, title: "B", status: TASK_STATUS.DOING });
  const progress = computeGoalProgress(goal, [t1, t2]);
  assert.equal(progress.percent, 50);
  assert.equal(progress.done, 1);
  assert.equal(progress.total, 2);
  assert.equal(progress.risk, null);
});

test("等级引擎：开关、加分、每日上限、升级", () => {
  const config = createDefaultLevelConfig("org_1", true);
  const member = { xp: 90, level: 1 };
  const r1 = applyXp(config, member, "task_done");
  assert.equal(r1.delta, 20);
  assert.equal(r1.xp, 110);
  assert.equal(r1.level, 2);

  const r2 = applyXp(config, { xp: 100 }, "task_done", { todayXp: 50 });
  assert.equal(r2.delta, 10);
  assert.equal(r2.xp, 110);

  const off = applyXp(createDefaultLevelConfig("org_1", false), member, "task_done");
  assert.equal(off.delta, 0);
  assert.equal(off.disabled, true);
});

test("局部星云：只包含所选子树，不泄露其他节点", () => {
  const nodes = [
    { id: "sub_1", title: "书籍" },
    { id: "note_1", sub: "sub_1", title: "深度工作" },
    { id: "note_2", sub: "sub_1", title: "卡片笔记" },
    { id: "sub_2", title: "目标" },
    { id: "note_3", sub: "sub_2", title: "私人目标" },
  ];
  const edges = [
    ["sub_1", "note_1"],
    ["sub_1", "note_2"],
    ["sub_2", "note_3"],
  ];
  const sub = selectSubgraph(nodes, edges, { rootId: "sub_1" });
  assert.deepEqual(sub.nodes.map((n) => n.id).sort(), ["note_1", "note_2", "sub_1"]);
  assert.equal(sub.edges.length, 2);
  assert.ok(!sub.nodes.some((n) => n.id === "note_3"));
});

test("邀请码只保存局部快照", () => {
  const inv = createInviteForSubgraph({
    orgId: "org_1",
    ownerId: "mem_1",
    nodes: [
      { id: "sub_1", title: "书籍" },
      { id: "note_1", sub: "sub_1", title: "深度工作" },
      { id: "sub_2", title: "目标" },
    ],
    edges: [["sub_1", "note_1"]],
    rootNodeId: "sub_1",
    permission: "read",
  });
  assert.equal(inv.scope, "subtree");
  assert.equal(inv.snapshot.nodes.length, 2);
  assert.ok(inv.code.length >= 6);
});

test("本地存储适配器：保存/加载/导入快照", () => {
  const memory = new MemoryStorage();
  const store = new LocalStorageAdapter({ storage: memory, broadcast: false });
  const snap = createDefaultOrg({ name: "本地社团" });
  store.save(snap);

  const loaded = store.load();
  assert.equal(loaded.orgs[0].name, "本地社团");
  assert.equal(loaded.schemaVersion, 1);

  const exported = store.exportSnapshot();
  assert.ok(exported.includes("本地社团"));
  const imported = store.importSnapshot(JSON.parse(exported));
  assert.equal(imported.orgs[0].name, "本地社团");
  assert.deepEqual(store.getStatus().mode, "local");
});
