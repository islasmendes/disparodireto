import { Router } from 'express';
import { instanceManager } from '../services/instanceManager.js';
import { robot } from '../services/robot.js';
import { parseDestinationList } from '../utils/phone.js';

const router = Router();

/* ========== ROBÔ (API principal) ========== */

router.get('/robot/status', (_req, res) => {
  res.json({ success: true, data: robot.status() });
});

/** Liga o robô no número origem */
router.post('/robot/start', async (req, res) => {
  try {
    const { number, phoneNumber, origin } = req.body || {};
    const data = await robot.start(number || phoneNumber || origin);
    res.json({
      success: true,
      message:
        data.status === 'pairing'
          ? 'Robô gerou o código. Digite no WhatsApp do número origem (1ª vez).'
          : data.status === 'connected'
            ? 'Robô ligado — pode enviar.'
            : 'Ligando robô…',
      data,
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

/** Desliga / limpa sessão */
router.post('/robot/stop', async (_req, res) => {
  try {
    const data = await robot.stop();
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

/**
 * Envio do robô
 * Body: { to | destinations, text | message, delayMs? }
 */
router.post('/robot/send', async (req, res) => {
  try {
    const body = req.body || {};
    const data = await robot.send({
      to: body.to ?? body.number ?? body.destino,
      destinations: body.destinations ?? body.numbers,
      text: body.text ?? body.message ?? body.mensagem,
      message: body.message ?? body.text,
      delayMs: body.delayMs ?? body.delay,
    });
    res.json({ success: true, message: 'Enviado / disparo iniciado', data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

/* ========== Instâncias (Evolution-like) ========== */

/** Lista instâncias */
router.get('/instance/fetchInstances', (_req, res) => {
  res.json({ success: true, data: instanceManager.list() });
});

/** Cria instância (Evolution-like) */
router.post('/instance/create', (req, res) => {
  try {
    const { instanceName, instance, name, number, phoneNumber, origin } =
      req.body || {};
    const data = instanceManager.create({
      instanceName: instanceName || instance || name,
      number: number || phoneNumber || origin,
    });
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

/** Conecta / gera pairing da instância */
router.get('/instance/connect/:instance', async (req, res) => {
  try {
    const number = req.query.number || req.query.phone;
    const data = await instanceManager.connect(req.params.instance, number);
    res.json({
      success: true,
      message:
        data.status === 'pairing'
          ? 'Digite o código no WhatsApp: Aparelhos conectados → Conectar com número'
          : data.status === 'connected'
            ? 'Instância já conectada — pode disparar'
            : 'Conectando…',
      data,
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.post('/instance/connect/:instance', async (req, res) => {
  try {
    const { number, phoneNumber, origin } = req.body || {};
    const data = await instanceManager.connect(
      req.params.instance,
      number || phoneNumber || origin
    );
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

/** Estado da conexão */
router.get('/instance/connectionState/:instance', (req, res) => {
  try {
    const data = instanceManager.get(req.params.instance).getState();
    res.json({ success: true, data });
  } catch (err) {
    res.status(404).json({ success: false, error: err.message });
  }
});

/** Logout (mantém registro da instância, limpa sessão) */
router.delete('/instance/logout/:instance', async (req, res) => {
  try {
    const data = await instanceManager.logout(req.params.instance);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

/** Remove instância */
router.delete('/instance/delete/:instance', async (req, res) => {
  try {
    const data = await instanceManager.delete(req.params.instance);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

/**
 * Envio texto — Evolution-like
 * POST /message/sendText/:instance  { number, text }
 */
router.post('/message/sendText/:instance', async (req, res) => {
  try {
    const { number, text, message } = req.body || {};
    const data = await instanceManager.sendText(req.params.instance, {
      number,
      text: text ?? message,
    });
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

/** Disparo em lista */
router.post('/message/sendBulk/:instance', async (req, res) => {
  try {
    const body = req.body || {};
    const destinations = parseDestinationList(
      body.destinations ?? body.numbers ?? body.to
    );
    const data = await instanceManager.sendBulk(req.params.instance, {
      destinations,
      message: body.message ?? body.text,
      delayMs: body.delayMs ?? body.delay ?? 1500,
    });
    res.json({ success: true, message: 'Disparo iniciado', data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

/** Snapshot geral (landpage) */
router.get('/status', (_req, res) => {
  res.json({ success: true, data: instanceManager.snapshot() });
});

/** SSE */
router.get('/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const send = (state) => {
    res.write(`data: ${JSON.stringify(state)}\n\n`);
  };

  const unsubscribe = instanceManager.subscribe(send);
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
});

export default router;
