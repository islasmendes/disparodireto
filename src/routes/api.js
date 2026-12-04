import { Router } from 'express';
import { whatsappService } from '../services/whatsapp.js';
import { parseDestinationList } from '../utils/phone.js';

const router = Router();

/** GET /api/instance/status — estado da conexão (padrão Evolution-like) */
router.get('/instance/status', (_req, res) => {
  res.json({ success: true, data: whatsappService.getState() });
});

/** POST /api/instance/connect — conecta número origem via pairing code (sem QR) */
router.post('/instance/connect', async (req, res) => {
  try {
    const { phoneNumber, number, origin } = req.body || {};
    const phone = phoneNumber || number || origin;
    const data = await whatsappService.connect(phone);
    res.json({
      success: true,
      message:
        data.status === 'pairing'
          ? 'Código de pareamento gerado. Digite no WhatsApp: Aparelhos conectados → Conectar com número.'
          : 'Conectando…',
      data,
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

/** POST /api/instance/logout — desconecta e limpa sessão */
router.post('/instance/logout', async (_req, res) => {
  try {
    const data = await whatsappService.logout();
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/message/send
 * Body: { destinations | numbers | to, message | text, delayMs? }
 */
router.post('/message/send', async (req, res) => {
  try {
    const body = req.body || {};
    const destinations = parseDestinationList(
      body.destinations ?? body.numbers ?? body.to ?? body.destination
    );
    const message = body.message ?? body.text ?? body.mensagem;
    const delayMs = body.delayMs ?? body.delay ?? 1500;

    const data = await whatsappService.sendBulk({ destinations, message, delayMs });
    res.json({
      success: true,
      message: 'Disparo iniciado',
      data,
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

/** GET /api/events — SSE com status em tempo real */
router.get('/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const send = (state) => {
    res.write(`data: ${JSON.stringify(state)}\n\n`);
  };

  const unsubscribe = whatsappService.subscribe(send);
  const heartbeat = setInterval(() => {
    res.write(': ping\n\n');
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
});

export default router;
