export interface Waypoint {
  id: string;
  label: string;
  role: 'Saída' | 'Intermediário' | 'Retorno';
  lat: number;
  lon: number;
  altitudeM?: number;
  kmMark: number;
}

export interface RoutePreset {
  id: string;
  name: string;
  region: string;
  distanceKm: number;
  elevationGainM: number;
  description: string;
  outboundBearing: number;
  hasReturn: boolean;
  waypoints: Waypoint[];
}

export interface HourlyPoint {
  time: string;
  hourLabel: string;
  tempC: number;
  apparentTempC: number;
  precipMm: number;
  precipProbPct: number;
  windKmh: number;
  gustKmh: number;
  windDirDeg: number;
  cloudPct: number;
  humidityPct: number;
  pressureHpa: number;
  capeJkg: number;
  weatherCode: number;
  weatherLabel: string;
  isStormRisk: boolean;
  headwindIdaKmh: number;
  crosswindIdaKmh: number;
  headwindVoltaKmh: number;
  crosswindVoltaKmh: number;
}

export interface WaypointForecast {
  waypoint: Waypoint;
  inWindow: HourlyPoint[];
  next12h: HourlyPoint[];
  summary: {
    tempMinC: number;
    tempMaxC: number;
    apparentMinC: number;
    rainTotalMm: number;
    rainProbMaxPct: number;
    windAvgKmh: number;
    gustMaxKmh: number;
    windDirDominantDeg: number;
    cloudAvgPct: number;
    pressureMinHpa: number;
    capeMaxJkg: number;
    stormHours: string[];
    headwindIdaAvgKmh: number;
    headwindVoltaAvgKmh: number;
    crosswindAvgKmh: number;
    dominantWeatherLabel: string;
  };
}

export interface OfficialAlert {
  id: string;
  source: 'INMET' | 'OpenWeather' | 'Derivado';
  severity: 'Baixa' | 'Moderada' | 'Alta' | 'Severa';
  title: string;
  description: string;
  validUntil?: string;
}

export interface SourceStatus {
  name: string;
  state: 'ok' | 'fallback' | 'unconfigured' | 'error';
  detail: string;
  latencyMs?: number;
}

export interface CompactPayload {
  rota: {
    nome: string;
    data_pedal: string;
    janela_local: string;
    rumo_ida_graus: number;
    rumo_volta_graus: number | null;
    tem_retorno: boolean;
    distancia_km: number;
  };
  trechos: Array<{
    nome: string;
    papel: string;
    km: number;
    temp_min_max_c: string;
    chuva_mm: number;
    prob_chuva_max_pct: number;
    vento_medio_kmh: number;
    rajada_max_kmh: number;
    dir_vento_graus: number;
    nuvens_pct: number;
    cape_max_jkg: number;
    horas_risco_eletrico: string[];
    vento_proa_ida_kmh: number;
    vento_proa_volta_kmh: number | null;
    vento_lateral_kmh: number;
  }>;
  alertas_oficiais: Array<{
    fonte: string;
    severidade: string;
    titulo: string;
  }>;
  fontes_ativas: string[];
  gerado_em: string;
}

export interface DeltaEvaluation {
  shouldTriggerGemini: boolean;
  reasons: string[];
  snapshotHash: string;
  metrics: {
    maxRainProbPct: number;
    maxRainMm: number;
    maxGustKmh: number;
    maxCapeJkg: number;
    alertCount: number;
    alertHash: string;
  };
}

export interface DeltaThresholds {
  rainProbDeltaPct: number;
  gustDeltaKmh: number;
  capeThresholdJkg: number;
  rainMmDelta: number;
  cooldownMinutes: number;
}

export interface GeminiVerdict {
  veredito: 'Go' | 'Atenção' | 'Adiar';
  justificativa_curta: string;
  tempestade_e_raios: {
    nivel_risco: 'Baixo' | 'Moderado' | 'Alto' | 'Crítico';
    horario_critico: string;
    orientacao_escape: string;
  };
  vento_ida_volta: {
    trecho_mais_pesado: string;
    resumo_ida: string;
    resumo_volta: string;
    rajada_max_impacto: string;
  };
  janela_sugerida: string;
  condicao_solo_trilha: string;
  checklist_seguranca: string[];
}

export interface WeatherResponse {
  waypointsData: WaypointForecast[];
  alerts: OfficialAlert[];
  sourceStatus: SourceStatus[];
  compactPayload: CompactPayload;
  deltaEvaluation: DeltaEvaluation;
  fetchedAt: string;
  timezone: string;
}

export interface HistoryEntry {
  id: string;
  timestamp: string;
  routeName: string;
  rideWindow: string;
  verdict: GeminiVerdict['veredito'] | 'Sem análise';
  maxRainProbPct: number;
  maxRainMm: number;
  maxGustKmh: number;
  maxCapeJkg: number;
  alertCount: number;
  triggeredGemini: boolean;
  triggerReasons: string[];
  justificativa?: string;
}

export interface Capabilities {
  gemini: boolean;
  openweather: boolean;
  meteoblue: boolean;
  telegram: boolean;
}

export interface RadarMeta {
  host: string;
  past: Array<{ time: number; path: string }>;
  nowcast: Array<{ time: number; path: string }>;
}

export interface MonitoredCity {
  id: string;
  name: string;
  state: string;
  group: 'SP' | 'Sul';
  isBase?: boolean;
  lat: number;
  lon: number;
  altitudeM: number;
}

export interface CityForecast {
  city: MonitoredCity;
  current: {
    tempC: number;
    apparentTempC: number;
    precipMm: number;
    precipProbPct: number;
    windKmh: number;
    gustKmh: number;
    windDirDeg: number;
    cloudPct: number;
    pressureHpa: number;
    humidityPct: number;
    capeJkg: number;
    weatherCode: number;
    weatherLabel: string;
    isStormRisk: boolean;
  };
  next6h: {
    rainTotalMm: number;
    rainProbMaxPct: number;
    gustMaxKmh: number;
    capeMaxJkg: number;
    stormHours: string[];
    tempMinC: number;
    tempMaxC: number;
  };
  statusLevel: 'Favorável' | 'Atenção' | 'Alerta';
}

export interface CitiesBatchResponse {
  cities: CityForecast[];
  fetchedAt: string;
  latencyMs: number;
  timezone: string;
}

export type AppSection = 'painel' | 'cidades' | 'radar' | 'alertas' | 'projeto';
