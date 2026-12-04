const statusBar = document.getElementById('statusBar');
const statusText = document.getElementById('statusText');
const pairingBox = document.getElementById('pairingBox');
const pairingCode = document.getElementById('pairingCode');
const createForm = document.getElementById('createForm');
const sendForm = document.getElementById('sendForm');
const instanceNameInput = document.getElementById('instanceName');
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
  pairing: 'Aguardando pairing (1x)',
  connected: 'Conectado — pode disparar',
  error: 'Erro',
};

let currentInstance = instanceNameInput.value.trim() || 'origem';

function applyInstance(state) {
  if (!state) {
    statusBar.dataset.status = 'disconnected';
    statusText.textContent = 'Nenhuma instância';
    sendBtn.disabled = true;
    pairingBox.hidden = true;
    return;
  }

  currentInstance = state.instance || currentInstance;
  instanceNameInput.value = currentInstance;
  if (state.number) originInput.value = state.number;

  const status = state.status || 'disconnected';
  statusBar.dataset.status = status;
  statusText.textContent = `${currentInstance}: ${STATUS_LABELS[status] || status}`;

  if (status === 'pairing' && state.pairingCode) {
    pairingBox.hidden = false;
    pairingCode.textContent = state.pairingCode;
  } else if (status === 'connected') {
    pairingBox.hidden = true;
  } else if (!state.pairingCode) {
    pairingBox.hidden = true;
  }

  if (state.lastError && status === 'error') {
    statusText.textContent = `${currentInstance}: ${state.lastError}`;
  }

  sendBtn.disabled = status !== 'connected' || Boolean(state.sendJob?.running);

  if (state.sendJob) {
    jobBox.hidden = false;
    const { total, sent, failed, running, finished, results } = state.sendJob;
    const done = sent + failed;
    const pct = total ? Math.round((done / total) * 100) : 0;
    progressFill.style.width = `${pct}%`;
    jobSummary.textContent = running
      ? `Enviando ${done}/${total}…`
      : finished
        ? `Concluído: ${sent} ok, ${failed} falha(s).`
        : 'Aguardando…';

    const list = results || [];
    const last = list.slice(-30);
    resultsList.innerHTML = last
      .map((r) => {
        const cls = r.ok ? 'ok' : 'fail';
        return `<li class="${cls}">${r.phone || '—'} — ${r.ok ? 'enviado' : r.error || 'falha'}</li>`;
      })
      .join('');
  }
}

function pickInstance(snap) {
  const list = snap?.instances || [];
  const name = instanceNameInput.value.trim() || currentInstance;
  return list.find((i) => i.instance === name) || list[0] || null;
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
      applyInstance(pickInstance(JSON.parse(ev.data)));
    } catch {
      // ignore
    }
  };
}

createForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  currentInstance = instanceNameInput.value.trim();
  try {
    const json = await api('/instance/create', {
      method: 'POST',
      body: JSON.stringify({
        instanceName: currentInstance,
        number: originInput.value.trim(),
      }),
    });
    applyInstance(json.data);
  } catch (err) {
    // se já existe, só seleciona
    try {
      const st = await api(`/instance/connectionState/${currentInstance}`);
      applyInstance(st.data);
    } catch {
      alert(err.message);
    }
  }
});

connectBtn.addEventListener('click', async () => {
  currentInstance = instanceNameInput.value.trim();
  try {
    // garante criação
    try {
      await api('/instance/create', {
        method: 'POST',
        body: JSON.stringify({
          instanceName: currentInstance,
          number: originInput.value.trim(),
        }),
      });
    } catch {
      // já existe
    }
    const json = await api(`/instance/connect/${currentInstance}`, {
      method: 'POST',
      body: JSON.stringify({ number: originInput.value.trim() }),
    });
    applyInstance(json.data);
  } catch (err) {
    alert(err.message);
  }
});

logoutBtn.addEventListener('click', async () => {
  currentInstance = instanceNameInput.value.trim();
  try {
    const json = await api(`/instance/logout/${currentInstance}`, {
      method: 'DELETE',
    });
    applyInstance(json.data);
  } catch (err) {
    alert(err.message);
  }
});

sendForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  currentInstance = instanceNameInput.value.trim();
  sendBtn.disabled = true;
  try {
    const json = await api(`/message/sendBulk/${currentInstance}`, {
      method: 'POST',
      body: JSON.stringify({
        destinations: document.getElementById('destinations').value,
        message: document.getElementById('message').value,
        delayMs: Number(document.getElementById('delayMs').value) || 1500,
      }),
    });
    applyInstance(json.data);
  } catch (err) {
    alert(err.message);
    sendBtn.disabled = false;
  }
});

connectEvents();
api('/status')
  .then((json) => applyInstance(pickInstance(json.data)))
  .catch(() => {});
