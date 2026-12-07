/**
 * Nebula OS · 存储适配层（Stage 1）
 *
 * 统一接口：
 *   load() / save(snapshot) / subscribe(fn) / getStatus()
 *   exportSnapshot() / importSnapshot(json)
 *
 * 两种实现：
 *   LocalStorageAdapter  —— 零配置、单机/演示
 *   HttpStorageAdapter   —— 自托管后端 + WebSocket
 *
 * 约束：
 * - 不存本机绝对路径。
 * - 本地适配器只存一个 JSON 快照；文件内容由未来 FileStore 处理。
 * - HTTP 适配器只定义接口，服务端在阶段 5 落地。
 */

import { createEmptySnapshot, migrateSnapshot } from "./model.mjs";

export class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}

export class LocalStorageAdapter {
  constructor({
    key = "nebula.os.v1",
    storage = globalThis.localStorage,
    broadcast = true,
  } = {}) {
    this.key = key;
    this.storage = storage || new MemoryStorage();
    this.broadcast = broadcast;
    this.listeners = new Set();
    this.channel = null;

    if (broadcast && typeof globalThis.BroadcastChannel === "function") {
      try {
        this.channel = new globalThis.BroadcastChannel("nebula.os.sync");
        this.channel.onmessage = (ev) => {
          if (ev.data && ev.data.type === "snapshot" && ev.data.key === this.key) {
            this.emit(ev.data.snapshot, "remote");
          }
        };
      } catch (e) {
        this.channel = null;
      }
    }
  }

  load() {
    const raw = this.storage.getItem(this.key);
    if (!raw) return createEmptySnapshot();
    try {
      return migrateSnapshot(JSON.parse(raw));
    } catch (e) {
      return createEmptySnapshot();
    }
  }

  save(snapshot) {
    const next = migrateSnapshot({ ...snapshot, updatedAt: new Date().toISOString() });
    this.storage.setItem(this.key, JSON.stringify(next));
    this.emit(next, "local");
    if (this.channel) {
      try {
        this.channel.postMessage({ type: "snapshot", key: this.key, snapshot: next });
      } catch (e) {}
    }
    return next;
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(snapshot, source) {
    for (const fn of this.listeners) {
      try { fn(snapshot, source); } catch (e) {}
    }
  }

  getStatus() {
    return {
      mode: "local",
      connected: true,
      label: "本机存储 · 仅此浏览器",
      lastSyncedAt: null,
    };
  }

  exportSnapshot() {
    return JSON.stringify(this.load(), null, 2);
  }

  importSnapshot(json) {
    const parsed = typeof json === "string" ? JSON.parse(json) : json;
    return this.save(migrateSnapshot(parsed));
  }

  dispose() {
    if (this.channel) {
      try { this.channel.close(); } catch (e) {}
      this.channel = null;
    }
    this.listeners.clear();
  }
}

export class HttpStorageAdapter {
  constructor({
    baseUrl = "http://127.0.0.1:8787",
    token = "",
    orgId,
    fetchImpl = globalThis.fetch,
    WebSocketImpl = globalThis.WebSocket,
  } = {}) {
    this.baseUrl = String(baseUrl).replace(/\/+$/, "");
    this.token = token;
    this.orgId = orgId;
    this.fetchImpl = fetchImpl;
    this.WebSocketImpl = WebSocketImpl;
    this.listeners = new Set();
    this.socket = null;
    this.online = false;
  }

  headers() {
    const h = { "Content-Type": "application/json" };
    if (this.token) h.Authorization = `Bearer ${this.token}`;
    return h;
  }

  async request(path, options = {}) {
    if (!this.fetchImpl) throw new Error("当前环境没有 fetch");
    const res = await this.fetchImpl(this.baseUrl + path, {
      ...options,
      headers: { ...this.headers(), ...(options.headers || {}) },
      credentials: "include",
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status} ${text}`.trim());
    }
    if (res.status === 204) return null;
    return res.json();
  }

  async load() {
    const snapshot = await this.request(`/api/v1/orgs/${encodeURIComponent(this.orgId)}/snapshot`);
    this.online = true;
    this.emit(migrateSnapshot(snapshot), "remote");
    return migrateSnapshot(snapshot);
  }

  async save(snapshot) {
    const next = migrateSnapshot(snapshot);
    await this.request(`/api/v1/orgs/${encodeURIComponent(this.orgId)}/snapshot`, {
      method: "PUT",
      body: JSON.stringify(next),
    });
    this.online = true;
    this.emit(next, "local");
    return next;
  }

  subscribe(fn) {
    this.listeners.add(fn);
    this.connectWs();
    return () => this.listeners.delete(fn);
  }

  connectWs() {
    if (!this.WebSocketImpl || this.socket || !this.orgId) return;
    const wsBase = this.baseUrl.replace(/^http/, "ws");
    const url = `${wsBase}/ws?org=${encodeURIComponent(this.orgId)}&token=${encodeURIComponent(this.token)}`;
    try {
      this.socket = new this.WebSocketImpl(url);
      this.socket.onopen = () => { this.online = true; };
      this.socket.onclose = () => { this.online = false; this.socket = null; };
      this.socket.onerror = () => { this.online = false; };
      this.socket.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data);
          if (data.type === "snapshot") this.emit(migrateSnapshot(data.snapshot), "remote");
        } catch (e) {}
      };
    } catch (e) {
      this.socket = null;
    }
  }

  emit(snapshot, source) {
    for (const fn of this.listeners) {
      try { fn(snapshot, source); } catch (e) {}
    }
  }

  getStatus() {
    return {
      mode: "http",
      connected: this.online,
      label: this.online ? "已连接社团服务" : "未连接 · 本地缓存",
      lastSyncedAt: null,
    };
  }

  exportSnapshot() {
    return JSON.stringify(createEmptySnapshot(), null, 2);
  }

  dispose() {
    if (this.socket) {
      try { this.socket.close(); } catch (e) {}
      this.socket = null;
    }
    this.listeners.clear();
  }
}

export function createStorageAdapter({ mode = "local", ...options } = {}) {
  if (mode === "http") return new HttpStorageAdapter(options);
  return new LocalStorageAdapter(options);
}
