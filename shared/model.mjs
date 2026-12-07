/**
 * Nebula OS · 统一数据模型（Stage 1）
 *
 * 这是纯数据层，不依赖 DOM、不依赖网络、不依赖第三方库。
 * 浏览器和 Node 都可以直接 import。
 *
 * 设计原则：
 * - 所有实体都带 orgId，天然支持多组织/多社团。
 * - 所有文件只存相对 storageKey，绝不存本机绝对路径。
 * - 所有时间使用 ISO 8601 字符串。
 * - schemaVersion 用于后续迁移。
 */

export const SCHEMA_VERSION = 1;

export const ROLES = Object.freeze({
  OWNER: "owner",
  ADMIN: "admin",
  MEMBER: "member",
});

export const CHANNEL_TYPES = Object.freeze({
  PUBLIC: "public",
  DEPARTMENT: "department",
  PROJECT: "project",
  DM: "dm",
});

export const TASK_STATUS = Object.freeze({
  TODO: "todo",
  DOING: "doing",
  REVIEW: "review",
  DONE: "done",
});

export const INVITE_PERMISSIONS = Object.freeze({
  READ: "read",
  MERGE: "merge",
});

export const STORAGE_MODES = Object.freeze({
  LOCAL: "local",
  HTTP: "http",
});

export function nowIso() {
  return new Date().toISOString();
}

export function newId(prefix = "id") {
  const c = globalThis.crypto;
  const raw = c && typeof c.randomUUID === "function"
    ? c.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36) + Math.random().toString(36).slice(2);
  return `${prefix}_${String(raw).replace(/-/g, "").slice(0, 20)}`;
}

export function createEmptySnapshot() {
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: nowIso(),
    orgs: [],
    members: [],
    departments: [],
    channels: [],
    messages: [],
    files: [],
    goals: [],
    tasks: [],
    levelConfigs: [],
    invites: [],
    audit: [],
  };
}

// ---------------------------------------------------------------------------
// 实体工厂
// ---------------------------------------------------------------------------

export function createMember({
  orgId,
  name,
  role = ROLES.MEMBER,
  departmentIds = [],
  avatarColor = "#7fd4ff",
} = {}) {
  return {
    id: newId("mem"),
    orgId,
    name: String(name || "未命名成员"),
    role,
    departmentIds: Array.from(new Set(departmentIds)),
    isNonDepartment: departmentIds.length === 0,
    avatarColor,
    status: "active",
    xp: 0,
    level: 1,
    joinedAt: nowIso(),
  };
}

export function createDepartment({
  orgId,
  name,
  kind = "general",
  description = "",
  color = "#7fd4ff",
} = {}) {
  return {
    id: newId("dep"),
    orgId,
    name: String(name || "未命名部门"),
    kind,
    description,
    color,
    archived: false,
    createdAt: nowIso(),
  };
}

export function createChannel({
  orgId,
  name,
  type = CHANNEL_TYPES.PUBLIC,
  departmentId = null,
  projectId = null,
  memberIds = [],
  visibility = "org",
  readOnly = false,
} = {}) {
  return {
    id: newId("ch"),
    orgId,
    name: String(name || "未命名频道"),
    type,
    departmentId,
    projectId,
    memberIds: Array.from(new Set(memberIds)),
    visibility,
    readOnly,
    pinnedMessageIds: [],
    archived: false,
    createdAt: nowIso(),
  };
}

export function createMessage({
  orgId,
  channelId,
  senderId,
  text,
  replyToId = null,
  mentions = [],
  attachments = [],
  source = "user",
} = {}) {
  return {
    id: newId("msg"),
    orgId,
    channelId,
    senderId,
    text: String(text || ""),
    replyToId,
    mentions,
    attachments,
    source,
    pinned: false,
    createdAt: nowIso(),
    editedAt: null,
    deletedAt: null,
  };
}

export function createFile({
  orgId,
  name,
  storageKey,
  mime = "application/octet-stream",
  size = 0,
  ownerId,
  visibility = { scope: "org", ids: [] },
  tags = [],
  previousVersionId = null,
} = {}) {
  const id = newId("file");
  return {
    id,
    orgId,
    name: String(name || "未命名文件"),
    storageKey: storageKey || `files/${orgId}/${id}`,
    mime,
    size: Number(size) || 0,
    version: previousVersionId ? 2 : 1,
    previousVersionId,
    ownerId,
    visibility,
    tags: Array.from(new Set(tags)),
    createdAt: nowIso(),
  };
}

export function createGoal({
  orgId,
  title,
  description = "",
  ownerId,
  departmentIds = [],
  memberIds = [],
  startAt = nowIso(),
  dueAt = null,
  milestones = [],
  status = "active",
} = {}) {
  return {
    id: newId("goal"),
    orgId,
    title: String(title || "未命名目标"),
    description,
    ownerId,
    departmentIds: Array.from(new Set(departmentIds)),
    memberIds: Array.from(new Set(memberIds)),
    startAt,
    dueAt,
    milestones: milestones.map((m) => ({
      id: m.id || newId("ms"),
      title: String(m.title || "里程碑"),
      dueAt: m.dueAt || null,
      done: !!m.done,
    })),
    status,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
}

export function createTask({
  orgId,
  goalId,
  title,
  description = "",
  assigneeIds = [],
  priority = "normal",
  dueAt = null,
  status = TASK_STATUS.TODO,
  attachments = [],
  nebulaRef = null,
  createdBy,
} = {}) {
  return {
    id: newId("task"),
    orgId,
    goalId,
    title: String(title || "未命名任务"),
    description,
    assigneeIds: Array.from(new Set(assigneeIds)),
    priority,
    dueAt,
    status,
    attachments,
    nebulaRef,
    createdBy,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    completedAt: status === TASK_STATUS.DONE ? nowIso() : null,
  };
}

export function createDefaultLevelConfig(orgId, enabled = false) {
  return {
    orgId,
    enabled,
    levels: [
      { id: "lv1", title: "新成员", minXp: 0 },
      { id: "lv2", title: "参与者", minXp: 100 },
      { id: "lv3", title: "骨干", minXp: 300 },
      { id: "lv4", title: "核心", minXp: 600 },
      { id: "lv5", title: "创始人", minXp: 1000 },
    ],
    rules: [
      { action: "task_done", points: 20, dailyCap: 60, requiresApproval: false },
      { action: "file_upload", points: 10, dailyCap: 30, requiresApproval: false },
      { action: "brainstorm", points: 15, dailyCap: 30, requiresApproval: false },
      { action: "finance_task", points: 25, dailyCap: 50, requiresApproval: true },
      { action: "manual", points: 0, dailyCap: null, requiresApproval: true },
    ],
    updatedAt: nowIso(),
  };
}

export function createInviteForSubgraph({
  orgId,
  ownerId,
  nodes,
  edges,
  rootNodeId,
  permission = INVITE_PERMISSIONS.READ,
  ttlDays = 7,
} = {}) {
  const subgraph = selectSubgraph(nodes, edges, { rootId: rootNodeId });
  const code = Math.random().toString(36).slice(2, 10).toUpperCase();
  const expiresAt = ttlDays == null ? null : new Date(Date.now() + ttlDays * 86400000).toISOString();
  return {
    id: newId("inv"),
    orgId: orgId || null,
    ownerId,
    rootNodeId,
    permission,
    scope: "subtree",
    code,
    codeHash: null, // 服务端应只存 hash
    revoked: false,
    expiresAt,
    snapshot: subgraph,
    createdAt: nowIso(),
  };
}

// ---------------------------------------------------------------------------
// 规则与计算
// ---------------------------------------------------------------------------

export function levelForXp(config, xp) {
  const levels = [...(config?.levels || [])].sort((a, b) => a.minXp - b.minXp);
  let level = 1;
  for (const l of levels) {
    if (xp >= l.minXp) level = levels.indexOf(l) + 1;
    else break;
  }
  return level;
}

/**
 * 纯函数：根据组织规则计算一次加分。
 * todayXp 由调用方传入（该成员今天已获得的经验），用于每日上限。
 */
export function applyXp(config, member, action, { amount, todayXp = 0 } = {}) {
  const oldXp = Number(member?.xp) || 0;
  if (!config || !config.enabled) {
    return { xp: oldXp, level: Number(member?.level) || 1, delta: 0, disabled: true };
  }
  const rule = (config.rules || []).find((r) => r.action === action);
  if (!rule && amount == null) {
    return { xp: oldXp, level: Number(member?.level) || 1, delta: 0, rule: null };
  }
  let delta = amount == null ? Number(rule?.points) || 0 : Number(amount) || 0;
  if (rule?.dailyCap != null) {
    delta = Math.min(delta, Math.max(0, Number(rule.dailyCap) - Number(todayXp || 0)));
  }
  const xp = Math.max(0, oldXp + delta);
  return {
    xp,
    level: levelForXp(config, xp),
    delta,
    rule: rule || null,
  };
}

/**
 * 目标进度：任务 70% + 里程碑 30%；只有一类时按 100% 计算。
 * 返回风险标记：已过截止时间但进度未满 100。
 */
export function computeGoalProgress(goal, tasks = []) {
  const list = tasks.filter((t) => t.goalId === goal.id);
  const done = list.filter((t) => t.status === TASK_STATUS.DONE).length;
  const taskRatio = list.length ? done / list.length : 0;

  const ms = goal.milestones || [];
  const msDone = ms.filter((m) => m.done).length;
  const msRatio = ms.length ? msDone / ms.length : null;

  let ratio;
  if (list.length && ms.length) ratio = taskRatio * 0.7 + msRatio * 0.3;
  else if (ms.length) ratio = msRatio;
  else ratio = taskRatio;

  const percent = Math.round(ratio * 100);
  const overdue = goal.dueAt ? Date.now() > new Date(goal.dueAt).getTime() : false;
  return {
    percent,
    total: list.length,
    done,
    taskRatio,
    milestoneRatio: msRatio,
    risk: overdue && percent < 100 ? "overdue" : null,
  };
}

/**
 * 只取出被邀请的那一小块星云。
 * 兼容两种节点：
 * - 个人星云：根是副星团，笔记用 sub 指向根
 * - 通用树：节点用 parentId 指向父节点
 * 返回的边只保留两端都在子图内的边。
 */
export function selectSubgraph(nodes, edges, { rootId } = {}) {
  if (!Array.isArray(nodes)) throw new Error("nodes 必须是数组");
  const root = nodes.find((n) => n.id === rootId || n.i === rootId);
  if (!root) throw new Error("找不到要共享的星云节点");

  const rootKey = root.id != null ? root.id : root.i;
  const keep = new Set();
  const keyOf = (n) => (n.id != null ? n.id : n.i);

  keep.add(rootKey);
  for (const n of nodes) {
    if (n.sub != null && n.sub === rootKey) keep.add(keyOf(n));
  }

  // 递归包含 parentId 子树
  let changed = true;
  while (changed) {
    changed = false;
    for (const n of nodes) {
      if (n.parentId != null && keep.has(n.parentId) && !keep.has(keyOf(n))) {
        keep.add(keyOf(n));
        changed = true;
      }
    }
  }

  const picked = nodes.filter((n) => keep.has(keyOf(n)));
  const pickedEdges = (edges || []).filter((e) => {
    const a = Array.isArray(e) ? e[0] : e.from;
    const b = Array.isArray(e) ? e[1] : e.to;
    return keep.has(a) && keep.has(b);
  });

  return {
    root: rootKey,
    nodes: JSON.parse(JSON.stringify(picked)),
    edges: JSON.parse(JSON.stringify(pickedEdges)),
  };
}

// ---------------------------------------------------------------------------
// 默认高校社团模板（普适内核，可整体替换）
// ---------------------------------------------------------------------------

export function createDefaultOrg({ name = "未命名社团", ownerName = "社长" } = {}) {
  const snapshot = createEmptySnapshot();
  const orgId = newId("org");
  const owner = createMember({
    orgId,
    name: ownerName,
    role: ROLES.OWNER,
    departmentIds: [],
    avatarColor: "#ffd479",
  });
  const admin = createMember({
    orgId,
    name: "管理员（待指定）",
    role: ROLES.ADMIN,
    departmentIds: [],
    avatarColor: "#7fd4ff",
  });
  const freeMember = createMember({
    orgId,
    name: "自由社员（示例）",
    role: ROLES.MEMBER,
    departmentIds: [],
    avatarColor: "#9bffcb",
  });
  admin.isPlaceholder = true;
  freeMember.isPlaceholder = true;

  const secretary = createDepartment({
    orgId, name: "秘书部", kind: "finance",
    description: "资金、赞助、报销对接", color: "#ffd479",
  });
  const publicity = createDepartment({
    orgId, name: "宣传部", kind: "publicity",
    description: "内容、视觉、宣发", color: "#ff9ecb",
  });
  const project = createDepartment({
    orgId, name: "项目/技术组", kind: "project",
    description: "项目、技术、产品", color: "#7fd4ff",
  });
  const departments = [secretary, publicity, project];

  const channels = [
    createChannel({ orgId, name: "公告", visibility: "org", readOnly: true }),
    createChannel({ orgId, name: "全员大厅", visibility: "org" }),
    createChannel({
      orgId, name: "秘书部", type: CHANNEL_TYPES.DEPARTMENT,
      departmentId: secretary.id, visibility: "department",
    }),
    createChannel({
      orgId, name: "宣传部", type: CHANNEL_TYPES.DEPARTMENT,
      departmentId: publicity.id, visibility: "department",
    }),
    createChannel({
      orgId, name: "项目/技术组", type: CHANNEL_TYPES.DEPARTMENT,
      departmentId: project.id, visibility: "department",
    }),
    createChannel({ orgId, name: "自由讨论", visibility: "org" }),
  ];

  const org = {
    id: orgId,
    name,
    slug: "",
    ownerId: owner.id,
    template: "club-default",
    settings: {
      levelsEnabled: false,
      timezone: "Asia/Shanghai",
      allowGuest: false,
    },
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };

  snapshot.orgs.push(org);
  snapshot.members.push(owner, admin, freeMember);
  snapshot.departments.push(...departments);
  snapshot.channels.push(...channels);
  snapshot.levelConfigs.push(createDefaultLevelConfig(orgId, false));
  snapshot.updatedAt = nowIso();
  return snapshot;
}

export function migrateSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object") throw new Error("快照格式不对");
  const out = { ...createEmptySnapshot(), ...snapshot };
  if (!out.schemaVersion || out.schemaVersion < 1) out.schemaVersion = SCHEMA_VERSION;
  for (const key of ["orgs", "members", "departments", "channels", "messages", "files", "goals", "tasks", "levelConfigs", "invites", "audit"]) {
    if (!Array.isArray(out[key])) out[key] = [];
  }
  out.updatedAt = out.updatedAt || nowIso();
  return out;
}
