const API_BASE = "";

async function request(path, options = {}) {
  const resp = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const text = await resp.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { detail: text };
  }
  if (!resp.ok) {
    throw new Error(data?.detail || `Request failed (${resp.status})`);
  }
  return data;
}

export const api = {
  getStatus: () => request("/api/status"),
  getPlans: () => request("/api/plans"),
  selectVoice: (body) => request("/api/voice/select", { method: "POST", body: JSON.stringify(body) }),
  previewVoice: (body) => request("/api/voice/preview", { method: "POST", body: JSON.stringify(body) }),
  calculateOffer: (body) =>
    request("/api/plans/calculate", { method: "POST", body: JSON.stringify(body) }),
  getLeads: () => request("/api/leads"),
  createLead: (body) => request("/api/leads", { method: "POST", body: JSON.stringify(body) }),
  getBookings: () => request("/api/bookings"),
  getCalls: () => request("/api/calls"),
  clearCalls: () => request("/api/calls", { method: "DELETE" }),
  deleteCall: (callId) => request(`/api/calls/${encodeURIComponent(callId)}`, { method: "DELETE" }),
  getCallDetail: (callId) => request(`/api/calls/${encodeURIComponent(callId)}`),
  launchOutboundCall: (body) =>
    request("/api/calls/outbound", { method: "POST", body: JSON.stringify(body) }),
  startSimulator: (body) =>
    request("/api/simulator/start", { method: "POST", body: JSON.stringify(body) }),
  updateSimulatorContext: (callId, body) =>
    request(`/api/simulator/${encodeURIComponent(callId)}/context`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  sendSimulatorMessage: (callId, body) =>
    request(`/api/simulator/${encodeURIComponent(callId)}/message`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  sendSimulatorVoice: async (callId, audioBlob, languageCode = "auto", includeAudio = true) => {
    const form = new FormData();
    const isWav = (audioBlob?.type || "").includes("wav");
    form.append("file", audioBlob, isWav ? "voice.wav" : "voice.webm");
    form.append("language_code", languageCode);
    form.append("include_audio", String(includeAudio));
    const resp = await fetch(`/api/simulator/${encodeURIComponent(callId)}/voice`, {
      method: "POST",
      body: form,
    });
    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data?.detail || `Voice request failed (${resp.status})`);
    }
    return data;
  },
};

export function createDashboardSocket(onEvent, onConnectionChange) {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const wsUrl = `${protocol}//${window.location.host}/ws/dashboard`;
  let socket = null;
  let reconnectTimer = null;
  let closedByClient = false;

  const connect = () => {
    socket = new WebSocket(wsUrl);
    socket.onopen = () => {
      onConnectionChange?.(true);
    };
    socket.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data);
        onEvent?.(parsed);
      } catch {
        // Ignore malformed packets
      }
    };
    socket.onclose = () => {
      onConnectionChange?.(false);
      if (!closedByClient) {
        reconnectTimer = setTimeout(connect, 2500);
      }
    };
    socket.onerror = () => {
      socket?.close();
    };
  };

  connect();

  return () => {
    closedByClient = true;
    clearTimeout(reconnectTimer);
    socket?.close();
  };
}
