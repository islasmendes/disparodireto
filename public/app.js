const statusBar = document.getElementById('statusBar');
const statusText = document.getElementById('statusText');
const pairingBox = document.getElementById('pairingBox');
const pairingCode = document.getElementById('pairingCode');
const connectForm = document.getElementById('connectForm');
const sendForm = document.getElementById('sendForm');
const originInput = document.getElementById('origin');
const connectBtn = document.getElementById('connectBtn');
const logoutBtn = document.getElementById('logoutBtn');
const sendBtn = document.getElementById('sendBtn');
const jobBox = document.getElementById('jobBox');
const progressFill = document.getElementById('progressFill');
const jobSummary = document.getElementById('jobSummary');
const resultsList = document.getElementById('resultsList');

const STATUS_LABELS = {
  disconnected: 'Desconectado',
  connecting: 'Conectando…',
  pairing: 'Aguardando pareamento',
  connected: 'Conectado',
  error: 'Erro',
};

function applyState(state) {
  if (!state) return;

  const status = state.status || 'disconnected';
  statusBar.dataset.status = status;
  statusText.textContent = STATUS_LABELS[status] || status;

  if (state.originNumber && !originInput.value) {
    originInput.value = state.originNumber;
  }

  if (status === 'pairing' && state.pairingCode) {
    pairingBox.hidden = false;
    pairingCode.textContent = state.pairingCode;
  } else if (status === 'connected') {
    pairingBox.hidden = true;
  } else if (status === 'disconnected' || status === 'error') {
    if (!state.pairingCode) pairingBox.hidden = true;
  }

  if (state.lastError && status === 'error') {
    statusText.textContent = `${STATUS_LABELS.error}: ${state.lastError}`;
  }

  const connected = status === 'connected';
  sendBtn.disabled = !connected || Boolean(state.sendJob?.running);
  connectBtn.disabled = status === 'connecting' || status === 'pairing';

  if (state.sendJob) {
    jobBox.hidden = false;
    const { total, sent, failed, running, finished, results } = state.sendJob;
    const done = sent + failed;
    const pct = total ? Math.round((done / total) * 100) : 0;
    progressFill.style.width = `${pct}%`;

    if (running) {
      jobSummary.textContent = `Enviando ${done}/${total}… (${sent} ok, ${failed} falha)`;
    } else if (finished) {
      jobSummary.textContent = `Concluído: ${sent} enviadas, ${failed} falhas de ${total}.`;
    }

    resultsList.innerHTML = (results || [])
      .map((r) => {
        const cls = r.ok ? 'ok' : 'fail';
        const label = r.ok ? 'enviado' : r.error || 'falha';
        return `<li class="${cls}">${r.phone || '—'} — ${label}</li>`;
      })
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
    throw new Error(json.error || `Erro HTTP ${res.status}`);
  }
  return json;
}

function connectEvents() {
  const es = new EventSource('/api/events');
  es.onmessage = (ev) => {
    try {
      applyState(JSON.parse(ev.data));
    } catch {
      // ignore
    }
  };
  es.onerror = () => {
    // Browser reconecta automaticamente
  };
}

connectForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  connectBtn.disabled = true;
  try {
    const json = await api('/instance/connect', {
      method: 'POST',
      body: JSON.stringify({ phoneNumber: originInput.value.trim() }),
    });
    applyState(json.data);
  } catch (err) {
    alert(err.message);
    connectBtn.disabled = false;
  }
});

logoutBtn.addEventListener('click', async () => {
  try {
    const json = await api('/instance/logout', { method: 'POST', body: '{}' });
    applyState(json.data);
    pairingBox.hidden = true;
  } catch (err) {
    alert(err.message);
  }
});

sendForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  sendBtn.disabled = true;
  try {
    const json = await api('/message/send', {
      method: 'POST',
      body: JSON.stringify({
        destinations: document.getElementById('destinations').value,
        message: document.getElementById('message').value,
        delayMs: Number(document.getElementById('delayMs').value) || 1500,
      }),
    });
    applyState(json.data);
  } catch (err) {
    alert(err.message);
    sendBtn.disabled = false;
  }
});

connectEvents();
api('/instance/status')
  .then((json) => applyState(json.data))
  .catch(() => {});
