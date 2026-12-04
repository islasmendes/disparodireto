const statusBar = document.getElementById('statusBar');
const statusText = document.getElementById('statusText');
const pairingBox = document.getElementById('pairingBox');
const pairingCode = document.getElementById('pairingCode');
const startForm = document.getElementById('startForm');
const sendForm = document.getElementById('sendForm');
const originInput = document.getElementById('origin');
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const sendBtn = document.getElementById('sendBtn');
const jobBox = document.getElementById('jobBox');
const progressFill = document.getElementById('progressFill');
const jobSummary = document.getElementById('jobSummary');
const resultsList = document.getElementById('resultsList');
const lastSend = document.getElementById('lastSend');

const LABELS = {
  disconnected: 'Robô desligado',
  connecting: 'Ligando…',
  pairing: 'Aguardando código no celular',
  connected: 'Robô ligado — pronto para enviar',
  error: 'Erro no robô',
};

function apply(state) {
  if (!state) return;
  const status = state.status || 'disconnected';
  statusBar.dataset.status = status;
  statusText.textContent = LABELS[status] || status;

  if (state.number && !originInput.value) originInput.value = state.number;

  if (status === 'pairing' && state.pairingCode) {
    pairingBox.hidden = false;
    pairingCode.textContent = state.pairingCode;
  } else if (status === 'connected' || status === 'disconnected') {
    if (status !== 'pairing') pairingBox.hidden = true;
  }

  if (state.lastError && status === 'error') {
    statusText.textContent = `${LABELS.error}: ${state.lastError}`;
  }

  sendBtn.disabled = status !== 'connected' || Boolean(state.sendJob?.running);
  startBtn.disabled = status === 'connecting' || status === 'pairing';

  if (state.sendJob) {
    jobBox.hidden = false;
    const { total, sent, failed, running, finished, results } = state.sendJob;
    const done = sent + failed;
    progressFill.style.width = `${total ? Math.round((done / total) * 100) : 0}%`;
    jobSummary.textContent = running
      ? `Enviando ${done}/${total}…`
      : finished
        ? `Pronto: ${sent} ok, ${failed} falha(s).`
        : '—';
    resultsList.innerHTML = (results || [])
      .slice(-40)
      .map(
        (r) =>
          `<li class="${r.ok ? 'ok' : 'fail'}">${r.phone || '—'} — ${
            r.ok ? 'enviado' : r.error || 'falha'
          }</li>`
      )
      .join('');
  }
}

async function api(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    throw new Error(json.error || `HTTP ${res.status}`);
  }
  return json;
}

function wireEvents() {
  const es = new EventSource('/api/events');
  es.onmessage = (ev) => {
    try {
      const snap = JSON.parse(ev.data);
      const name = 'robo';
      const inst =
        (snap.instances || []).find((i) => i.instance === name) ||
        (snap.instances || [])[0];
      if (inst) apply(inst);
    } catch {
      // ignore
    }
  };
}

startForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  startBtn.disabled = true;
  try {
    const json = await api('/robot/start', {
      method: 'POST',
      body: JSON.stringify({ number: originInput.value.trim() }),
    });
    apply(json.data);
  } catch (err) {
    alert(err.message);
    startBtn.disabled = false;
  }
});

stopBtn.addEventListener('click', async () => {
  try {
    const json = await api('/robot/stop', { method: 'POST', body: '{}' });
    apply(json.data);
    pairingBox.hidden = true;
  } catch (err) {
    alert(err.message);
  }
});

sendForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  sendBtn.disabled = true;
  try {
    const json = await api('/robot/send', {
      method: 'POST',
      body: JSON.stringify({
        destinations: document.getElementById('destinations').value,
        text: document.getElementById('message').value,
        delayMs: Number(document.getElementById('delayMs').value) || 1500,
      }),
    });
    jobBox.hidden = false;
    if (json.data?.mode === 'single') {
      progressFill.style.width = '100%';
      jobSummary.textContent = 'Mensagem enviada.';
      lastSend.hidden = false;
      lastSend.textContent = JSON.stringify(json.data.data, null, 2);
      resultsList.innerHTML = `<li class="ok">${
        json.data.data?.to || 'destino'
      } — enviado</li>`;
    } else {
      apply(json.data?.data || json.data);
    }
  } catch (err) {
    alert(err.message);
    sendBtn.disabled = false;
  }
});

wireEvents();
api('/robot/status')
  .then((j) => apply(j.data))
  .catch(() => {});
