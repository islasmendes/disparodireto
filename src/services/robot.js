import { instanceManager } from './instanceManager.js';
import { normalizePhone, parseDestinationList, safeInstanceName } from '../utils/phone.js';

const DEFAULT_NAME = process.env.ROBOT_INSTANCE || 'robo';

/**
 * Robô DisparoDireto — 1 instância Baileys dedicada.
 * Ligar 1x (pairing) → sessão no volume → envios diretos depois.
 */
class RobotService {
  name() {
    return safeInstanceName(DEFAULT_NAME) || 'robo';
  }

  ensure() {
    const name = this.name();
    try {
      return instanceManager.get(name);
    } catch {
      instanceManager.create({ instanceName: name });
      return instanceManager.get(name);
    }
  }

  status() {
    try {
      return this.ensure().getState();
    } catch {
      return {
        instance: this.name(),
        status: 'disconnected',
        connection: 'close',
        pairingCode: null,
        number: null,
        lastError: null,
        registered: false,
        sendJob: null,
        robot: true,
      };
    }
  }

  /**
   * Liga o robô no número origem (gera pairing se ainda não registrou).
   */
  async start(number) {
    const origin = normalizePhone(number);
    if (!origin || origin.length < 12) {
      throw new Error('Informe o número do robô com DDI (ex: 5531998600203)');
    }

    const name = this.name();
    try {
      instanceManager.get(name);
    } catch {
      instanceManager.create({ instanceName: name, number: origin });
    }

    const state = await instanceManager.connect(name, origin);
    return { ...state, robot: true };
  }

  async stop() {
    const name = this.name();
    try {
      const state = await instanceManager.logout(name);
      return { ...state, robot: true };
    } catch {
      return this.status();
    }
  }

  /**
   * Envio direto (robô precisa estar connected).
   */
  async send({ to, destinations, text, message, delayMs }) {
    const name = this.name();
    const body = text ?? message;
    if (!body?.toString().trim()) {
      throw new Error('Informe a mensagem');
    }

    const list = parseDestinationList(destinations ?? to);
    if (!list.length) {
      throw new Error('Informe o(s) destino(s)');
    }

    // Um destino → sendText síncrono (melhor para teste)
    if (list.length === 1) {
      const data = await instanceManager.sendText(name, {
        number: list[0],
        text: body,
      });
      return { mode: 'single', data, robot: true };
    }

    const state = await instanceManager.sendBulk(name, {
      destinations: list,
      message: body,
      delayMs: delayMs ?? 1500,
    });
    return { mode: 'bulk', data: state, robot: true };
  }
}

export const robot = new RobotService();
