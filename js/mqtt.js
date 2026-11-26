const mqttStatusElements = document.querySelectorAll('.mqtt-status');
const gridSelector = document.getElementById('seletor-microrrede');
const gridAreas = ['geracao', 'baterias', 'consumo', 'ambiente'];
const metrics = {
  'geracao.potencia_kw': { area: 'geracao', property: 'potencia_kw', min: 0, max: 2000, decimals: 1, unit: ' kW' },
  'geracao.potencia_solar_kw': { area: 'geracao', property: 'potencia_solar_kw', min: 0, max: 2000, decimals: 1, unit: ' kW' },
  'geracao.potencia_eolica_kw': { area: 'geracao', property: 'potencia_eolica_kw', min: 0, max: 2000, decimals: 1, unit: ' kW' },
  'geracao.eficiencia_pct': { area: 'geracao', property: 'eficiencia_pct', min: 0, max: 100, decimals: 1, unit: '%' },
  'geracao.irradiancia_w_m2': { area: 'geracao', property: 'irradiancia_w_m2', min: 0, max: 1500, decimals: 0, unit: ' W/m²' },
  'geracao.temperatura_painel_c': { area: 'geracao', property: 'temperatura_painel_c', min: -40, max: 120, decimals: 1, unit: ' °C' },
  'geracao.velocidade_vento_ms': { area: 'geracao', property: 'velocidade_vento_ms', min: 0, max: 100, decimals: 1, unit: ' m/s' },
  'baterias.soc_pct': { area: 'baterias', property: 'soc_pct', min: 0, max: 100, decimals: 0, unit: '%' },
  'baterias.soh_pct': { area: 'baterias', property: 'soh_pct', min: 0, max: 100, decimals: 1, unit: '%' },
  'baterias.tensao_v': { area: 'baterias', property: 'tensao_v', min: 0, max: 1000, decimals: 1, unit: ' V' },
  'baterias.corrente_a': { area: 'baterias', property: 'corrente_a', min: -10000, max: 10000, decimals: 1, unit: ' A', signed: true },
  'baterias.temperatura_c': { area: 'baterias', property: 'temperatura_c', min: -40, max: 150, decimals: 1, unit: ' °C' },
  'consumo.demanda_kw': { area: 'consumo', property: 'demanda_kw', min: 0, max: 10000, decimals: 1, unit: ' kW' },
  'consumo.injecao_kw': { area: 'consumo', property: 'injecao_kw', min: 0, max: 10000, decimals: 1, unit: ' kW', signed: true },
  'consumo.importacao_kw': { area: 'consumo', property: 'importacao_kw', min: 0, max: 10000, decimals: 1, unit: ' kW' },
  'consumo.fator_potencia': { area: 'consumo', property: 'fator_potencia', min: 0, max: 1, decimals: 2, unit: '' },
  'consumo.tensao_v': { area: 'consumo', property: 'tensao_v', min: 0, max: 1000, decimals: 1, unit: ' V' },
  'consumo.frequencia_hz': { area: 'consumo', property: 'frequencia_hz', min: 40, max: 70, decimals: 2, unit: ' Hz' },
  'ambiente.temperatura_c': { area: 'ambiente', property: 'temperatura_c', min: -50, max: 100, decimals: 1, unit: ' °C' },
  'ambiente.umidade_pct': { area: 'ambiente', property: 'umidade_pct', min: 0, max: 100, decimals: 1, unit: '%' },
};

const chartDefinitions = [
  { id: 'grafico-irradiancia', lines: [{ field: 'geracao.irradiancia_w_m2', color: '--cor-grafico-1' }] },
  {
    id: 'grafico-geracao',
    lines: [
      { field: 'geracao.potencia_solar_kw', color: '--cor-grafico-1' },
      { field: 'geracao.potencia_eolica_kw', color: '--cor-grafico-2' },
    ],
  },
  {
    id: 'grafico-consumo',
    lines: [
      { field: 'consumo.demanda_kw', color: '--cor-grafico-1' },
      { field: 'consumo.injecao_kw', color: '--cor-grafico-2' },
    ],
  },
  { id: 'grafico-bateria', lines: [{ field: 'baterias.soc_pct', color: '--cor-grafico-1' }] },
];

const CHART_WINDOW_MS = 24 * 60 * 60 * 1000;
const CHART_SAMPLE_INTERVAL_MS = 15 * 1000;
const CHART_MAX_GAP_MS = 2 * 60 * 1000;
const CHART_MARKER_SPACING_PX = 28;
const CHART_MAX_SAMPLES = CHART_WINDOW_MS / CHART_SAMPLE_INTERVAL_MS + 1;
const CHART_STORAGE_PREFIX = 'smmee.chartHistory.v1.';
const CHART_FIELDS = [...new Set(chartDefinitions.flatMap(({ lines }) => lines.map(({ field }) => field)))];
const chartTimeFormatter = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const chartDetailedTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});
const chartDateTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
const chartDetailedDateTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});
const mqttValues = Object.fromEntries(Object.keys(metrics).map((field) => [field, null]));
const lastAreaMessageAt = Object.fromEntries(gridAreas.map((area) => [area, 0]));
const history = [];
let activeGridId = gridSelector?.value || '01';
let lastSampleAt = 0;
let lastMessageAt = 0;
let hasReceivedData = false;
let subscribedTopics = [];

function setMqttStatus(message, state) {
  mqttStatusElements.forEach((element) => {
    element.textContent = message;
    element.dataset.status = state;
  });
}

function selectedGridLabel() {
  return gridSelector?.selectedOptions[0]?.textContent || `Microrrede ${activeGridId}`;
}

function chartHistoryStorageKey() {
  return `${CHART_STORAGE_PREFIX}${activeGridId}`;
}

function pruneChartHistory(now) {
  const oldestAllowedTimestamp = now - CHART_WINDOW_MS;
  while (history.length > 0 && history[0].at < oldestAllowedTimestamp) {
    history.shift();
  }
}

function saveChartHistory() {
  const savedHistory = history.map((sample) => ({
    at: sample.at,
    ...Object.fromEntries(CHART_FIELDS.map((field) => [field, sample[field]])),
  }));

  try {
    localStorage.setItem(chartHistoryStorageKey(), JSON.stringify(savedHistory));
  } catch (error) {
    setMqttStatus('Falha ao salvar o histórico local', 'error');
    console.error('Não foi possível salvar o histórico local dos gráficos:', error);
  }
}

function restoreChartHistory() {
  let serializedHistory;
  try {
    serializedHistory = localStorage.getItem(chartHistoryStorageKey());
  } catch (error) {
    setMqttStatus('Falha ao carregar o histórico local', 'error');
    console.error('Não foi possível ler o histórico local dos gráficos:', error);
    return;
  }
  if (serializedHistory === null) {
    return;
  }

  let savedHistory;
  try {
    savedHistory = JSON.parse(serializedHistory);
  } catch (error) {
    setMqttStatus('Histórico local inválido', 'error');
    console.error('Não foi possível interpretar o histórico local dos gráficos:', error);
    return;
  }
  if (!Array.isArray(savedHistory)) {
    const error = new TypeError('O histórico salvo precisa ser uma lista de amostras.');
    setMqttStatus('Histórico local inválido', 'error');
    console.error(error.message, error);
    return;
  }

  const now = Date.now();
  const oldestAllowedTimestamp = now - CHART_WINDOW_MS;
  const validHistory = savedHistory.filter((sample) => (
    sample !== null
    && typeof sample === 'object'
    && !Array.isArray(sample)
    && Number.isFinite(sample.at)
    && sample.at >= oldestAllowedTimestamp
    && sample.at <= now
    && CHART_FIELDS.every((field) => (
      sample[field] === null
      || (typeof sample[field] === 'number' && Number.isFinite(sample[field]))
    ))
  ));

  if (validHistory.length !== savedHistory.length) {
    console.warn('Amostras inválidas ou expiradas foram removidas do histórico salvo.');
  }
  validHistory.sort((first, second) => first.at - second.at);
  history.push(...validHistory.slice(-CHART_MAX_SAMPLES));
  pruneChartHistory(now);
  lastSampleAt = history.length > 0 ? history[history.length - 1].at : 0;
  if (history.length !== savedHistory.length) {
    saveChartHistory();
  }
  renderCharts();
}

function formatTelemetryValue(value, config) {
  const formatted = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: config.decimals,
    maximumFractionDigits: config.decimals,
  }).format(Math.abs(value));
  const sign = value < 0 ? '-' : config.signed ? '+' : '';

  return `${sign}${formatted}${config.unit}`;
}

function updateTelemetryValue(field, value, config) {
  document.querySelectorAll('[data-mqtt-value]').forEach((element) => {
    if (element.dataset.mqttValue === field) {
      element.textContent = formatTelemetryValue(value, config);
    }
  });

  document.querySelectorAll('[data-mqtt-status]').forEach((element) => {
    if (element.dataset.mqttStatus === field) {
      element.textContent = 'Dados atualizados';
    }
  });

  document.querySelectorAll('[data-mqtt-progress]').forEach((element) => {
    if (element.dataset.mqttProgress === field) {
      element.style.width = `${value}%`;
      element.setAttribute('aria-valuenow', String(value));
    }
  });
}

function resetTelemetry() {
  Object.keys(mqttValues).forEach((field) => {
    mqttValues[field] = null;
  });
  gridAreas.forEach((area) => {
    lastAreaMessageAt[area] = 0;
  });
  history.length = 0;
  lastSampleAt = 0;
  lastMessageAt = 0;
  hasReceivedData = false;

  document.querySelectorAll('[data-mqtt-value]').forEach((element) => {
    element.textContent = '—';
  });
  document.querySelectorAll('[data-mqtt-status]').forEach((element) => {
    element.textContent = 'Aguardando dados';
  });
  document.querySelectorAll('[data-mqtt-progress]').forEach((element) => {
    element.style.width = '0%';
    element.removeAttribute('aria-valuenow');
  });
  renderCharts();
}

function drawChart(canvas, lines) {
  const emptyMessage = canvas.parentElement.querySelector('.grafico-vazio');
  const now = Date.now();
  const oldestAllowedTimestamp = now - CHART_WINDOW_MS;
  const samples = history.filter((sample) => sample.at >= oldestAllowedTimestamp && sample.at <= now);
  const oldestSampleAt = samples.length > 0 ? samples[0].at : now;
  const visibleWindowMs = Math.min(
    CHART_WINDOW_MS,
    Math.max(CHART_SAMPLE_INTERVAL_MS, now - oldestSampleAt),
  );
  const sampleWindowStart = now - visibleWindowMs;
  const hasValues = lines.some((line) => samples.some((sample) => Number.isFinite(sample[line.field])));
  canvas.hidden = !hasValues;
  emptyMessage.hidden = hasValues;
  if (!hasValues) {
    return;
  }

  const bounds = canvas.getBoundingClientRect();
  if (bounds.width === 0) {
    return;
  }

  const pixelRatio = window.devicePixelRatio || 1;
  canvas.width = Math.round(bounds.width * pixelRatio);
  canvas.height = Math.round(bounds.height * pixelRatio);
  const context = canvas.getContext('2d');
  if (!context) {
    console.error(`Canvas context unavailable for ${canvas.id}.`);
    return;
  }

  context.scale(pixelRatio, pixelRatio);
  context.clearRect(0, 0, bounds.width, bounds.height);

  const padding = { top: 12, right: 12, bottom: 24, left: 48 };
  const plotWidth = bounds.width - padding.left - padding.right;
  const plotHeight = bounds.height - padding.top - padding.bottom;
  const xForSample = (sample) => (
    padding.left + ((sample.at - sampleWindowStart) / visibleWindowMs) * plotWidth
  );
  const values = lines.flatMap((line) => samples
    .map((sample) => sample[line.field])
    .filter(Number.isFinite));
  const minimum = 0;
  const maximum = Math.max(...values, 1);

  const rootStyle = getComputedStyle(document.documentElement);
  const textColor = rootStyle.getPropertyValue('--cor-texto-principal').trim();
  const gridColor = rootStyle.getPropertyValue('--cor-borda-suave').trim();
  const chartBackground = rootStyle.getPropertyValue('--cor-fundo-card').trim();
  context.font = '12px system-ui, sans-serif';
  context.textAlign = 'right';
  context.textBaseline = 'middle';

  for (let step = 0; step <= 4; step += 1) {
    const ratio = step / 4;
    const y = padding.top + plotHeight * ratio;
    const value = maximum - (maximum - minimum) * ratio;
    context.strokeStyle = gridColor;
    context.beginPath();
    context.moveTo(padding.left, y);
    context.lineTo(padding.left + plotWidth, y);
    context.stroke();
    context.fillStyle = textColor;
    context.fillText(new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(value), padding.left - 7, y);
  }

  context.textAlign = 'left';
  context.textBaseline = 'bottom';
  context.fillStyle = textColor;
  const useDetailedTime = visibleWindowMs < 60 * 60 * 1000;
  const formatDateTime = useDetailedTime ? chartDetailedDateTimeFormatter : chartDateTimeFormatter;
  const formatTime = useDetailedTime ? chartDetailedTimeFormatter : chartTimeFormatter;
  context.fillText(formatDateTime.format(new Date(sampleWindowStart)), padding.left, bounds.height - 2);
  context.textAlign = 'right';
  context.fillText(formatDateTime.format(new Date(now)), bounds.width - padding.right, bounds.height - 2);
  if (!useDetailedTime) {
    context.textAlign = 'center';
    context.fillText(
      formatTime.format(new Date(sampleWindowStart + visibleWindowMs / 2)),
      padding.left + plotWidth / 2,
      bounds.height - 2,
    );
  }

  lines.forEach((line) => {
    const points = samples
      .map((sample) => ({ sample, value: sample[line.field] }))
      .filter((point) => Number.isFinite(point.value));
    if (points.length === 0) {
      return;
    }

    const lineColor = getComputedStyle(document.documentElement)
      .getPropertyValue(line.color).trim();
    context.strokeStyle = lineColor;
    context.fillStyle = lineColor;
    context.lineWidth = 2;
    context.beginPath();
    points.forEach((point, index) => {
      const x = xForSample(point.sample);
      const y = padding.top + ((maximum - point.value) / (maximum - minimum)) * plotHeight;
      const previousPoint = points[index - 1];
      if (!previousPoint || point.sample.at - previousPoint.sample.at > CHART_MAX_GAP_MS) {
        context.moveTo(x, y);
      } else {
        context.lineTo(x, y);
      }
    });
    context.stroke();

    const maxMarkerCount = Math.max(2, Math.floor(plotWidth / CHART_MARKER_SPACING_PX));
    const markerStride = points.length > maxMarkerCount
      ? Math.ceil((points.length - 1) / (maxMarkerCount - 1))
      : 1;
    points.forEach((point, index) => {
      if (index % markerStride !== 0 && index !== points.length - 1) {
        return;
      }

      const x = xForSample(point.sample);
      const y = padding.top + ((maximum - point.value) / (maximum - minimum)) * plotHeight;
      context.beginPath();
      context.arc(x, y, 3.5, 0, Math.PI * 2);
      context.fillStyle = chartBackground;
      context.fill();
      context.strokeStyle = lineColor;
      context.lineWidth = 2;
      context.stroke();
    });
  });
}

function renderCharts() {
  chartDefinitions.forEach((definition) => {
    const canvas = document.getElementById(definition.id);
    if (canvas) {
      drawChart(canvas, definition.lines);
    }
  });
}

function captureChartSample() {
  const now = Date.now();
  const allAreasRecent = gridAreas.every((area) => now - lastAreaMessageAt[area] < 6000);
  if (!allAreasRecent || now - lastSampleAt < CHART_SAMPLE_INTERVAL_MS) {
    return;
  }

  history.push({ at: now, ...mqttValues });
  pruneChartHistory(now);
  if (history.length > CHART_MAX_SAMPLES) {
    history.shift();
  }
  lastSampleAt = now;
  saveChartHistory();
  renderCharts();
}

function getTopicsForGrid(gridId) {
  return gridAreas.map((area) => `microrrede/${gridId}/${area}`);
}

function subscribeToSelectedGrid(client) {
  const topics = getTopicsForGrid(activeGridId);
  setMqttStatus(`Conectando a ${selectedGridLabel()}…`, 'connecting');
  client.subscribe(topics, { qos: 0 }, (error) => {
    if (error) {
      setMqttStatus(`Falha ao assinar ${selectedGridLabel()}`, 'error');
      console.error(`Falha ao assinar os tópicos de ${selectedGridLabel()}:`, error);
      return;
    }
    subscribedTopics = topics;
    setMqttStatus(`Conectado · ${selectedGridLabel()} · aguardando dados`, 'connected');
  });
}

function handleMqttMessage(topic, message) {
  const topicPrefix = `microrrede/${activeGridId}/`;
  if (!topic.startsWith(topicPrefix)) {
    return;
  }

  const area = topic.slice(topicPrefix.length);
  const areaMetrics = Object.entries(metrics).filter(([, config]) => config.area === area);
  if (areaMetrics.length === 0) {
    console.warn(`Tópico não configurado: ${topic}`);
    return;
  }

  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(message));
  } catch (error) {
    setMqttStatus(`JSON inválido em ${topic}`, 'error');
    console.error(`Não foi possível interpretar a mensagem MQTT de ${topic}:`, error);
    return;
  }

  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    setMqttStatus(`Payload inválido em ${topic}`, 'error');
    console.error(`O payload de ${topic} precisa ser um objeto JSON.`);
    return;
  }

  const invalidMetric = areaMetrics.find(([, config]) => {
    const value = payload[config.property];
    return typeof value !== 'number'
      || !Number.isFinite(value)
      || value < config.min
      || value > config.max;
  });
  if (invalidMetric) {
    const [, config] = invalidMetric;
    setMqttStatus(`Valor inválido: ${config.property}`, 'error');
    console.error(`O campo "${config.property}" em ${topic} precisa ser numérico e estar dentro do intervalo esperado.`);
    return;
  }

  areaMetrics.forEach(([field, config]) => {
    const value = payload[config.property];
    mqttValues[field] = value;
    updateTelemetryValue(field, value, config);
  });

  lastAreaMessageAt[area] = Date.now();
  lastMessageAt = Date.now();
  hasReceivedData = true;
  setMqttStatus(`Recebendo dados · ${selectedGridLabel()}`, 'connected');
  captureChartSample();
}

function resetAndSubscribe(client) {
  resetTelemetry();
  restoreChartHistory();
  if (client.connected) {
    subscribedTopics.forEach((topic) => {
      client.unsubscribe(topic, (error) => {
        if (error) {
          console.error(`Falha ao cancelar assinatura de ${topic}:`, error);
        }
      });
    });
  }
  subscribedTopics = [];
  if (client.connected) {
    subscribeToSelectedGrid(client);
  } else {
    setMqttStatus(`Aguardando conexão · ${selectedGridLabel()}`, 'connecting');
  }
}

if (gridSelector) {
  const savedGridId = localStorage.getItem('smmee.microrrede');
  if ([...gridSelector.options].some((option) => option.value === savedGridId)) {
    gridSelector.value = savedGridId;
    activeGridId = savedGridId;
  }
}

restoreChartHistory();
window.addEventListener('pagehide', saveChartHistory);

if (typeof mqtt === 'undefined') {
  setMqttStatus('Biblioteca MQTT indisponível', 'error');
  console.error('Não foi possível carregar a biblioteca MQTT.js.');
} else {
  setMqttStatus(`Conectando a ${selectedGridLabel()}…`, 'connecting');

  const client = mqtt.connect('wss://broker.emqx.io:8084/mqtt', {
    clientId: `smmee_web_${Math.random().toString(16).slice(2, 10)}`,
    connectTimeout: 10000,
    keepalive: 30,
    protocolVersion: 4,
    reconnectPeriod: 5000,
  });

  let hasConnectedBefore = false;
  client.on('connect', () => {
    if (hasConnectedBefore) {
      resetTelemetry();
      saveChartHistory();
    }
    hasConnectedBefore = true;
    subscribedTopics = [];
    subscribeToSelectedGrid(client);
  });
  client.on('reconnect', () => {
    setMqttStatus(`Reconectando a ${selectedGridLabel()}…`, 'connecting');
  });
  client.on('offline', () => {
    setMqttStatus('MQTT desconectado', 'error');
  });
  client.on('error', (error) => {
    setMqttStatus('Erro na conexão MQTT', 'error');
    console.error('Erro na conexão MQTT:', error);
  });
  client.on('message', handleMqttMessage);

  if (gridSelector) {
    gridSelector.addEventListener('change', () => {
      saveChartHistory();
      activeGridId = gridSelector.value;
      localStorage.setItem('smmee.microrrede', activeGridId);
      resetAndSubscribe(client);
    });
  }

  window.addEventListener('smmee:themechange', renderCharts);
  window.addEventListener('resize', renderCharts);
  window.setInterval(() => {
    captureChartSample();
    if (hasReceivedData && Date.now() - lastMessageAt > 10000) {
      setMqttStatus(`Sem dados recentes · ${selectedGridLabel()}`, 'error');
    }
  }, 2000);
}
