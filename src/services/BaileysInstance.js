import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import pino from 'pino';
import fs from 'node:fs';
import path from 'node:path';
import { normalizePhone, toWhatsAppJid } from '../utils/phone.js';

const logger = pino({ level: process.env.LOG_LEVEL || 'silent' });

/** @typedef {'close'|'connecting'|'open'} EvolutionConnection */
/** @typedef {'disconnected'|'connecting'|'pairing'|'connected'|'error'} UiStatus */

/**
 * Uma instância Baileys — padrão Evolution (sessão por pasta, pairing 1x).
 */
export class BaileysInstance {
  /**
   * @param {{ name: string, sessionsRoot: string, number?: string|null }} opts
   */
  constructor({ name, sessionsRoot, number = null }) {
    this.name = name;
    this.authDir = path.join(sessionsRoot, name);
    this.number = number ? normalizePhone(number) : null;
    /** @type {import('@whiskeysockets/baileys').WASocket | null} */
    this.sock = null;
    /** @type {UiStatus} */
    this.status = 'disconnected';
    /** @type {EvolutionConnection} */
    this.connection = 'close';
    this.pairingCode = null;
    this.lastError = null;
    this.generation = 0;
    this.reconnectTimer = null;
    this.reconnectAttempts = 0;
    this._intentionalLogout = false;
    this._pairingRequested = false;
    this.sendJob = null;
    this.sendAbort = false;
    this.createdAt = new Date().toISOString();
  }

  getState() {
    return {
      instance: this.name,
      status: this.status,
      connection: this.connection,
      pairingCode: this.pairingCode,
      number: this.number,
      lastError: this.lastError,
      registered: Boolean(this.sock?.authState?.creds?.registered),
      sendJob: this.sendJob
        ? {
            id: this.sendJob.id,
            total: this.sendJob.total,
            sent: this.sendJob.sent,
            failed: this.sendJob.failed,
            running: this.sendJob.running,
            finished: this.sendJob.finished,
            lastResult: this.sendJob.lastResult,
            results: (this.sendJob.results || []).slice(-50),
          }
        : null,
      createdAt: this.createdAt,
    };
  }

  ensureAuthDir() {
    fs.mkdirSync(this.authDir, { recursive: true });
  }

  clearReconnectTimer() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  cancelSendJob(reason = 'cancelado') {
    this.sendAbort = true;
    if (this.sendJob?.running) {
      this.sendJob.running = false;
      this.sendJob.finished = true;
      this.sendJob.lastResult = {
        phone: null,
        ok: false,
        error: reason,
        at: new Date().toISOString(),
      };
    }
  }

  async endSocketQuietly() {
    const sock = this.sock;
    this.sock = null;
    if (!sock) return;
    try {
      sock.ev.removeAllListeners('connection.update');
      sock.ev.removeAllListeners('creds.update');
    } catch {
      // ignore
    }
    try {
      sock.end(undefined);
    } catch {
      // ignore
    }
  }

  /**
   * Conecta / gera pairing. Depois de parear 1x, a sessão em disco reconecta sozinha.
   */
  async connect(number) {
    const origin = normalizePhone(number || this.number);
    if (!origin || origin.length < 12) {
      throw new Error('Informe o número da instância com DDI (ex: 5531998600203)');
    }

    this.ensureAuthDir();
    const credsPath = path.join(this.authDir, 'creds.json');
    if (fs.existsSync(credsPath)) {
      try {
        const creds = JSON.parse(fs.readFileSync(credsPath, 'utf8'));
        const me = creds?.me?.id?.split('@')[0]?.split(':')[0];
        if (creds?.registered && me && me !== origin) {
          throw new Error(
            `Esta instância já está vinculada a ${me}. Faça logout ou use outra instância.`
          );
        }
        // Novo connect explícito: limpa auth incompleta para novo pairing
        if (!creds.registered) {
          fs.rmSync(this.authDir, { recursive: true, force: true });
          this.ensureAuthDir();
        }
      } catch (err) {
        if (err.message?.includes('já está vinculada')) throw err;
        fs.rmSync(this.authDir, { recursive: true, force: true });
        this.ensureAuthDir();
      }
    }

    this.number = origin;
    this._intentionalLogout = false;
    this.sendAbort = false;
    this.clearReconnectTimer();
    this.generation += 1;
    this.pairingCode = null;
    this.lastError = null;
    this.status = 'connecting';
    this.connection = 'connecting';
    this._pairingRequested = false;

    await this.startSocket(this.generation);
    return this.getState();
  }

  async startSocket(generation) {
    if (generation !== this.generation) return;

    this.ensureAuthDir();
    await this.endSocketQuietly();

    this._pairingRequested = false;
    const { state, saveCreds } = await useMultiFileAuthState(this.authDir);
    let version;
    try {
      ({ version } = await fetchLatestBaileysVersion());
    } catch {
      version = [2, 3000, 1015901307];
    }

    if (generation !== this.generation) return;

    const sock = makeWASocket({
      version,
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, logger),
      },
      logger,
      printQRInTerminal: false,
      browser: Browsers.ubuntu('Chrome'),
      syncFullHistory: false,
      markOnlineOnConnect: false,
      getMessage: async () => undefined,
    });

    this.sock = sock;
    const origin = this.number;

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
      if (generation !== this.generation) return;

      const { connection, lastDisconnect, qr } = update;

      if (qr && !sock.authState.creds.registered && !this._pairingRequested) {
        this._pairingRequested = true;
        try {
          await new Promise((r) => setTimeout(r, 1500));
          if (generation !== this.generation || this.sock !== sock) return;
          const code = await sock.requestPairingCode(origin);
          this.pairingCode = code?.match(/.{1,4}/g)?.join('-') || code;
          this.status = 'pairing';
          this.connection = 'connecting';
          this.lastError = null;
        } catch (err) {
          this.status = 'error';
          this.lastError = err?.message || 'Falha ao gerar código de pareamento';
        }
      }

      if (connection === 'open') {
        this.reconnectAttempts = 0;
        this.pairingCode = null;
        this.status = 'connected';
        this.connection = 'open';
        this.lastError = null;
        // sincroniza número real da sessão
        const me = sock.user?.id?.split('@')[0]?.split(':')[0];
        if (me) this.number = me;
      }

      if (connection === 'close') {
        this.connection = 'close';
        const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
        const loggedOut = statusCode === DisconnectReason.loggedOut;

        if (this._intentionalLogout || loggedOut) {
          this.status = 'disconnected';
          this.pairingCode = null;
          return;
        }

        if (this.reconnectAttempts < 5 && generation === this.generation) {
          this.reconnectAttempts += 1;
          this.status = 'connecting';
          this.lastError = `Reconectando (${this.reconnectAttempts}/5)…`;
          this.clearReconnectTimer();
          const gen = generation;
          this.reconnectTimer = setTimeout(() => {
            if (gen !== this.generation || this._intentionalLogout) return;
            this.startSocket(gen).catch((err) => {
              if (gen !== this.generation) return;
              this.status = 'error';
              this.lastError = err?.message || 'Falha na reconexão';
            });
          }, 2000 * this.reconnectAttempts);
        } else {
          this.status = 'disconnected';
          this.lastError = lastDisconnect?.error?.message || 'Conexão encerrada';
        }
      }
    });
  }

  async logout() {
    this._intentionalLogout = true;
    this.clearReconnectTimer();
    this.generation += 1;
    this.cancelSendJob('logout');

    try {
      if (this.sock) await this.sock.logout();
    } catch {
      // ignore
    }

    await this.endSocketQuietly();

    try {
      fs.rmSync(this.authDir, { recursive: true, force: true });
    } catch {
      // ignore
    }

    this.status = 'disconnected';
    this.connection = 'close';
    this.pairingCode = null;
    this.lastError = null;
    return this.getState();
  }

  async destroy() {
    await this.logout();
  }

  /**
   * Tenta restaurar sessão salva (Docker volume).
   */
  async tryRestore() {
    const credsPath = path.join(this.authDir, 'creds.json');
    if (!fs.existsSync(credsPath)) return false;
    try {
      const creds = JSON.parse(fs.readFileSync(credsPath, 'utf8'));
      if (!creds.registered) return false;
      const me = creds?.me?.id?.split('@')[0]?.split(':')[0];
      if (me) this.number = me;
      this.status = 'connecting';
      this.connection = 'connecting';
      this.generation += 1;
      await this.startSocket(this.generation);
      return true;
    } catch {
      return false;
    }
  }

  async sendText(to, text) {
    if (this.status !== 'connected' || !this.sock) {
      throw new Error('Instância não conectada. Conecte uma vez (pairing) e tente de novo.');
    }
    const jid = toWhatsAppJid(to);
    const result = await this.sock.sendMessage(jid, { text: String(text) });
    return {
      key: result?.key,
      to: normalizePhone(to),
      message: text,
    };
  }

  async sendBulk({ destinations, message, delayMs = 1500 }) {
    if (this.status !== 'connected' || !this.sock) {
      throw new Error('Instância não conectada.');
    }
    if (!message?.trim()) throw new Error('Informe a mensagem.');
    if (!destinations?.length) throw new Error('Informe ao menos um destino.');
    if (this.sendJob?.running) throw new Error('Já existe um disparo nesta instância.');

    const sockAtStart = this.sock;
    const generation = this.generation;
    const delay = Math.max(500, Number(delayMs) || 1500);
    const jobId = `job_${Date.now()}`;

    this.sendAbort = false;
    this.sendJob = {
      id: jobId,
      total: destinations.length,
      sent: 0,
      failed: 0,
      running: true,
      finished: false,
      results: [],
      lastResult: null,
    };

    (async () => {
      for (const dest of destinations) {
        if (
          this.sendAbort ||
          generation !== this.generation ||
          this.sock !== sockAtStart
        ) {
          break;
        }

        const entry = {
          phone: dest,
          ok: false,
          error: null,
          at: new Date().toISOString(),
        };

        try {
          await sockAtStart.sendMessage(toWhatsAppJid(dest), {
            text: String(message),
          });
          entry.ok = true;
          this.sendJob.sent += 1;
        } catch (err) {
          entry.error = err?.message || 'Falha no envio';
          this.sendJob.failed += 1;
        }

        this.sendJob.lastResult = entry;
        this.sendJob.results.push(entry);

        if (dest !== destinations[destinations.length - 1] && !this.sendAbort) {
          await new Promise((r) => setTimeout(r, delay));
        }
      }

      this.sendJob.running = false;
      this.sendJob.finished = true;
    })().catch((err) => {
      if (this.sendJob) {
        this.sendJob.running = false;
        this.sendJob.finished = true;
        this.sendJob.lastResult = {
          phone: null,
          ok: false,
          error: err?.message || 'Erro no lote',
          at: new Date().toISOString(),
        };
      }
    });

    return this.getState();
  }
}
