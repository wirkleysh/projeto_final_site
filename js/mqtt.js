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
  document.querySelectorAll('[data-mqtt-progress]').forEach((element) => {
    element.style.width = '0%';
    element.removeAttribute('aria-valuenow');
  });
  renderCharts();
}

function drawChart(canvas, lines) {
  const emptyMessage = canvas.parentElement.querySelector('.grafico-vazio');
  const hasValues = lines.some((line) => history.some((sample) => Number.isFinite(sample[line.field])));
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
  const samples = history.slice(-60);
  const values = lines.flatMap((line) => samples
    .map((sample) => sample[line.field])
    .filter(Number.isFinite));
  let minimum = Math.min(...values);
  let maximum = Math.max(...values);
  if (minimum === maximum) {
    const margin = Math.max(Math.abs(minimum) * 0.1, 1);
    minimum -= margin;
    maximum += margin;
  }

  const textColor = getComputedStyle(document.body).color;
  const gridColor = getComputedStyle(document.documentElement)
    .getPropertyValue('--cor-borda-suave').trim();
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
  context.fillText('−2 min', padding.left, bounds.height - 2);
  context.textAlign = 'right';
  context.fillText('agora', bounds.width - padding.right, bounds.height - 2);

  lines.forEach((line) => {
    const points = samples
      .map((sample, index) => ({ index, value: sample[line.field] }))
      .filter((point) => Number.isFinite(point.value));
    if (points.length === 0) {
      return;
    }

    context.strokeStyle = getComputedStyle(document.documentElement)
      .getPropertyValue(line.color).trim();
    context.fillStyle = context.strokeStyle;
    context.lineWidth = 2;
    context.beginPath();
    points.forEach((point, index) => {
      const x = padding.left + (samples.length < 2 ? 0 : (point.index / (samples.length - 1)) * plotWidth);
      const y = padding.top + ((maximum - point.value) / (maximum - minimum)) * plotHeight;
      if (index === 0) {
        context.moveTo(x, y);
      } else {
        context.lineTo(x, y);
      }
    });
    context.stroke();

    if (points.length === 1) {
      const point = points[0];
      const x = padding.left + (samples.length < 2 ? 0 : (point.index / (samples.length - 1)) * plotWidth);
      const y = padding.top + ((maximum - point.value) / (maximum - minimum)) * plotHeight;
      context.beginPath();
      context.arc(x, y, 3, 0, Math.PI * 2);
      context.fill();
    }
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
  if (!allAreasRecent || now - lastSampleAt < 1000) {
    return;
  }

  history.push({ at: now, ...mqttValues });
  if (history.length > 60) {
    history.shift();
  }
  lastSampleAt = now;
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

  client.on('connect', () => {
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
      activeGridId = gridSelector.value;
      localStorage.setItem('smmee.microrrede', activeGridId);
      resetAndSubscribe(client);
    });
  }

  window.addEventListener('resize', renderCharts);
  window.setInterval(() => {
    captureChartSample();
    if (hasReceivedData && Date.now() - lastMessageAt > 10000) {
      setMqttStatus(`Sem dados recentes · ${selectedGridLabel()}`, 'error');
    }
  }, 2000);
}
