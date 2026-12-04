import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import pino from 'pino';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { normalizePhone, toWhatsAppJid } from '../utils/phone.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SESSIONS_DIR = path.resolve(__dirname, '../../sessions');
const logger = pino({ level: process.env.LOG_LEVEL || 'silent' });

/** @typedef {'disconnected'|'connecting'|'pairing'|'connected'|'error'} ConnectionStatus */

class WhatsAppService {
  constructor() {
    /** @type {import('@whiskeysockets/baileys').WASocket | null} */
    this.sock = null;
    /** @type {ConnectionStatus} */
    this.status = 'disconnected';
    this.pairingCode = null;
    this.originNumber = null;
    this.lastError = null;
    this.listeners = new Set();
    this.reconnectAttempts = 0;
    this.sendJob = null;
    this._pairingRequested = false;
    this._intentionalLogout = false;
  }

  getState() {
    return {
      status: this.status,
      pairingCode: this.pairingCode,
      originNumber: this.originNumber,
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
            results: this.sendJob.results,
          }
        : null,
    };
  }

  subscribe(listener) {
    this.listeners.add(listener);
    listener(this.getState());
    return () => this.listeners.delete(listener);
  }

  emit() {
    const state = this.getState();
    for (const listener of this.listeners) {
      try {
        listener(state);
      } catch {
        // ignore listener errors
      }
    }
  }

  setStatus(status, extra = {}) {
    this.status = status;
    if (extra.pairingCode !== undefined) this.pairingCode = extra.pairingCode;
    if (extra.originNumber !== undefined) this.originNumber = extra.originNumber;
    if (extra.lastError !== undefined) this.lastError = extra.lastError;
    this.emit();
  }

  ensureSessionsDir() {
    if (!fs.existsSync(SESSIONS_DIR)) {
      fs.mkdirSync(SESSIONS_DIR, { recursive: true });
    }
  }

  async connect(phoneNumber) {
    const origin = normalizePhone(phoneNumber);
    if (!origin || origin.length < 10) {
      throw new Error('Informe o número de origem com DDI (ex: 5511999999999)');
    }

    this._intentionalLogout = false;
    this._pairingRequested = false;
    this.pairingCode = null;
    this.lastError = null;
    this.originNumber = origin;
    this.setStatus('connecting', { originNumber: origin, pairingCode: null, lastError: null });

    await this.startSocket(origin);
    return this.getState();
  }

  async startSocket(origin) {
    this.ensureSessionsDir();

    if (this.sock) {
      try {
        this.sock.end(undefined);
      } catch {
        // ignore
      }
      this.sock = null;
    }

    const { state, saveCreds } = await useMultiFileAuthState(SESSIONS_DIR);
    const { version } = await fetchLatestBaileysVersion();

    const sock = makeWASocket({
      version,
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, logger),
      },
      logger,
      printQRInTerminal: false,
      browser: ['DisparoDireto', 'Chrome', '1.0.0'],
      syncFullHistory: false,
      markOnlineOnConnect: false,
      getMessage: async () => undefined,
    });

    this.sock = sock;

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      // Mesmo em modo pairing, o evento qr dispara — usamos como gatilho
      if (qr && !sock.authState.creds.registered && !this._pairingRequested) {
        this._pairingRequested = true;
        try {
          // Pequeno delay evita Precondition Required
          await new Promise((r) => setTimeout(r, 1500));
          const code = await sock.requestPairingCode(origin);
          const formatted = code?.match(/.{1,4}/g)?.join('-') || code;
          this.setStatus('pairing', {
            pairingCode: formatted,
            originNumber: origin,
            lastError: null,
          });
        } catch (err) {
          this.setStatus('error', {
            lastError: err?.message || 'Falha ao gerar código de pareamento',
          });
        }
      }

      if (connection === 'open') {
        this.reconnectAttempts = 0;
        this.pairingCode = null;
        this.setStatus('connected', {
          pairingCode: null,
          originNumber: origin,
          lastError: null,
        });
      }

      if (connection === 'close') {
        const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
        const shouldReconnect =
          statusCode !== DisconnectReason.loggedOut && !this._intentionalLogout;

        if (this._intentionalLogout || statusCode === DisconnectReason.loggedOut) {
          this.clearSessionFiles();
          this.sock = null;
          this.setStatus('disconnected', {
            pairingCode: null,
            lastError: null,
          });
          return;
        }

        if (shouldReconnect && this.reconnectAttempts < 5) {
          this.reconnectAttempts += 1;
          this.setStatus('connecting', {
            lastError: `Reconectando (${this.reconnectAttempts}/5)...`,
          });
          setTimeout(() => {
            this.startSocket(origin).catch((err) => {
              this.setStatus('error', { lastError: err?.message || 'Falha na reconexão' });
            });
          }, 2000 * this.reconnectAttempts);
        } else {
          this.setStatus('disconnected', {
            lastError: lastDisconnect?.error?.message || 'Conexão encerrada',
          });
        }
      }
    });
  }

  clearSessionFiles() {
    try {
      if (fs.existsSync(SESSIONS_DIR)) {
        fs.rmSync(SESSIONS_DIR, { recursive: true, force: true });
      }
    } catch {
      // ignore
    }
  }

  async logout() {
    this._intentionalLogout = true;
    try {
      if (this.sock) {
        await this.sock.logout();
      }
    } catch {
      // ignore
    }
    this.sock = null;
    this.clearSessionFiles();
    this.pairingCode = null;
    this.originNumber = null;
    this.setStatus('disconnected', {
      pairingCode: null,
      originNumber: null,
      lastError: null,
    });
    return this.getState();
  }

  async sendBulk({ destinations, message, delayMs = 1500 }) {
    if (this.status !== 'connected' || !this.sock) {
      throw new Error('WhatsApp não está conectado. Conecte o número de origem primeiro.');
    }

    if (!message || !String(message).trim()) {
      throw new Error('Informe a mensagem a ser enviada.');
    }

    if (!destinations?.length) {
      throw new Error('Informe ao menos um número de destino.');
    }

    if (this.sendJob?.running) {
      throw new Error('Já existe um disparo em andamento.');
    }

    const delay = Math.max(500, Number(delayMs) || 1500);
    const jobId = `job_${Date.now()}`;

    this.sendJob = {
      id: jobId,
      total: destinations.length,
      sent: 0,
      failed: 0,
      running: true,
      finished: false,
      results: [],
    };
    this.emit();

    // Disparo assíncrono — progresso via SSE/status
    (async () => {
      for (const dest of destinations) {
        const result = { phone: dest, ok: false, error: null, at: new Date().toISOString() };
        try {
          const jid = toWhatsAppJid(dest);
          await this.sock.sendMessage(jid, { text: String(message) });
          result.ok = true;
          this.sendJob.sent += 1;
        } catch (err) {
          result.error = err?.message || 'Falha no envio';
          this.sendJob.failed += 1;
        }
        this.sendJob.results.push(result);
        this.emit();

        if (dest !== destinations[destinations.length - 1]) {
          await new Promise((r) => setTimeout(r, delay));
        }
      }

      this.sendJob.running = false;
      this.sendJob.finished = true;
      this.emit();
    })().catch((err) => {
      if (this.sendJob) {
        this.sendJob.running = false;
        this.sendJob.finished = true;
        this.sendJob.results.push({
          phone: null,
          ok: false,
          error: err?.message || 'Erro no lote',
          at: new Date().toISOString(),
        });
        this.emit();
      }
    });

    return this.getState();
  }

  /**
   * Tenta restaurar sessão salva ao subir o servidor.
   */
  async tryRestoreSession() {
    this.ensureSessionsDir();
    const credsPath = path.join(SESSIONS_DIR, 'creds.json');
    if (!fs.existsSync(credsPath)) return;

    try {
      const creds = JSON.parse(fs.readFileSync(credsPath, 'utf8'));
      const meId = creds?.me?.id || '';
      const origin = meId.split('@')[0]?.split(':')[0] || null;
      if (!origin) return;

      this.originNumber = origin;
      this.setStatus('connecting', { originNumber: origin });
      await this.startSocket(origin);
    } catch (err) {
      this.setStatus('disconnected', {
        lastError: err?.message || 'Não foi possível restaurar a sessão',
      });
    }
  }
}

export const whatsappService = new WhatsAppService();
