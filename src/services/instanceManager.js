import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BaileysInstance } from './BaileysInstance.js';
import { normalizePhone, safeInstanceName } from '../utils/phone.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SESSIONS_ROOT = path.resolve(
  process.env.SESSIONS_DIR || path.join(__dirname, '../../sessions')
);

class InstanceManager {
  constructor() {
    /** @type {Map<string, BaileysInstance>} */
    this.instances = new Map();
    this.listeners = new Set();
  }

  ensureRoot() {
    fs.mkdirSync(SESSIONS_ROOT, { recursive: true });
  }

  subscribe(listener) {
    this.listeners.add(listener);
    listener(this.snapshot());
    return () => this.listeners.delete(listener);
  }

  emit() {
    const snap = this.snapshot();
    for (const listener of this.listeners) {
      try {
        listener(snap);
      } catch {
        // ignore
      }
    }
  }

  snapshot() {
    return {
      instances: [...this.instances.values()].map((i) => i.getState()),
    };
  }

  get(name) {
    const key = safeInstanceName(name);
    const inst = this.instances.get(key);
    if (!inst) throw new Error(`Instância "${name}" não encontrada`);
    return inst;
  }

  list() {
    return [...this.instances.values()].map((i) => i.getState());
  }

  /**
   * Cria instância (padrão Evolution). number = WhatsApp origem.
   */
  create({ instanceName, number, name }) {
    const key = safeInstanceName(instanceName || name || number);
    if (!key) throw new Error('Informe instanceName');
    if (this.instances.has(key)) {
      throw new Error(`Instância "${key}" já existe`);
    }

    const origin = number ? normalizePhone(number) : null;
    const inst = new BaileysInstance({
      name: key,
      sessionsRoot: SESSIONS_ROOT,
      number: origin,
    });
    this.instances.set(key, inst);

    // proxy emit quando estado mudar — poll leve
    const tick = setInterval(() => this.emit(), 1000);
    inst._tick = tick;

    this.emit();
    return inst.getState();
  }

  async connect(name, number) {
    const inst = this.get(name);
    const state = await inst.connect(number || inst.number);
    this.emit();
    return state;
  }

  async logout(name) {
    const inst = this.get(name);
    const state = await inst.logout();
    this.emit();
    return state;
  }

  async delete(name) {
    const key = safeInstanceName(name);
    const inst = this.instances.get(key);
    if (!inst) throw new Error(`Instância "${name}" não encontrada`);
    if (inst._tick) clearInterval(inst._tick);
    await inst.destroy();
    this.instances.delete(key);
    this.emit();
    return { deleted: key };
  }

  async sendText(name, { number, text }) {
    const inst = this.get(name);
    const result = await inst.sendText(number, text);
    this.emit();
    return result;
  }

  async sendBulk(name, payload) {
    const inst = this.get(name);
    const state = await inst.sendBulk(payload);
    this.emit();
    return state;
  }

  /**
   * Restaura pastas de sessão do volume Docker.
   */
  async restoreAll() {
    this.ensureRoot();
    const dirs = fs
      .readdirSync(SESSIONS_ROOT, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);

    for (const name of dirs) {
      if (this.instances.has(name)) continue;
      const inst = new BaileysInstance({
        name,
        sessionsRoot: SESSIONS_ROOT,
      });
      const tick = setInterval(() => this.emit(), 1000);
      inst._tick = tick;
      this.instances.set(name, inst);
      await inst.tryRestore();
    }
    this.emit();
  }
}

export const instanceManager = new InstanceManager();
