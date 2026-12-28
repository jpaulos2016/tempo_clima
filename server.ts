import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

const app = express();
app.use(express.json({ limit: '512kb' }));

// Shared server-side Gemini client (never exposed to browser)
const geminiApiKey = process.env.GEMINI_API_KEY?.trim();
const ai = geminiApiKey
  ? new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

// In-memory cooldown tracker for Telegram (mirrors SQLite on Raspberry Pi 3B+)
let lastTelegramSentAt = 0;
let lastTelegramSeverityRank = 0;

interface WaypointInput {
  id: string;
  label: string;
  role: 'Saída' | 'Intermediário' | 'Retorno';
  lat: number;
  lon: number;
  altitudeM?: number;
  kmMark: number;
}

interface DeltaThresholdsInput {
  rainProbDeltaPct?: number;
  gustDeltaKmh?: number;
  capeThresholdJkg?: number;
  rainMmDelta?: number;
  cooldownMinutes?: number;
}

interface PreviousMetricsInput {
  maxRainProbPct: number;
  maxRainMm: number;
  maxGustKmh: number;
  maxCapeJkg: number;
  alertCount: number;
  alertHash: string;
}

const WMO_LABELS: Record<number, string> = {
  0: 'Céu limpo',
  1: 'Predominantemente limpo',
  2: 'Parcialmente nublado',
  3: 'Encoberto',
  45: 'Neblina / nevoeiro',
  48: 'Neblina úmida',
  51: 'Garoa leve',
  53: 'Garoa moderada',
  55: 'Garoa intensa',
  61: 'Chuva leve',
  63: 'Chuva moderada',
  65: 'Chuva forte',
  71: 'Neve leve',
  80: 'Pancadas leves',
  81: 'Pancadas moderadas',
  82: 'Pancadas violentas',
  95: 'Tempestade com raios',
  96: 'Tempestade com granizo leve',
  99: 'Tempestade severa com granizo',
};

const STORM_CODES = new Set([95, 96, 99, 82]);

async function fetchWithRetry(url: string, options: RequestInit = {}, timeoutMs = 8000, retries = 2): Promise<globalThis.Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timer);
      if (resp.ok || (resp.status >= 400 && resp.status < 500 && resp.status !== 429)) {
        return resp;
      }
      lastError = new Error(`HTTP ${resp.status}`);
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
    }
    if (attempt < retries) {
      await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt)));
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Falha de rede');
}

/**
 * Calcula projeção do vento sobre o rumo do ciclista.
 * Convenção meteorológica: windDirFromDeg é de ONDE o vento vem.
 * headwind > 0 => vento contra (proa); headwind < 0 => vento a favor (cauda).
 */
function projectWind(windKmh: number, windDirFromDeg: number, bearingDeg: number) {
  const deltaRad = ((windDirFromDeg - bearingDeg) * Math.PI) / 180;
  return {
    headwind: Number((windKmh * Math.cos(deltaRad)).toFixed(1)),
    crosswind: Number((windKmh * Math.sin(deltaRad)).toFixed(1)),
  };
}

function circularMeanDeg(degrees: number[]): number {
  if (!degrees.length) return 0;
  let sinSum = 0;
  let cosSum = 0;
  for (const d of degrees) {
    const r = (d * Math.PI) / 180;
    sinSum += Math.sin(r);
    cosSum += Math.cos(r);
  }
  return Math.round(((Math.atan2(sinSum, cosSum) * 180) / Math.PI + 360) % 360);
}

function validateWaypoints(raw: unknown): WaypointInput[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 6) return null;
  const cleaned: WaypointInput[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') return null;
    const w = item as Record<string, unknown>;
    const lat = Number(w.lat);
    const lon = Number(w.lon);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) return null;
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) return null;
    cleaned.push({
      id: String(w.id || `wp-${cleaned.length + 1}`).slice(0, 32),
      label: String(w.label || `Ponto ${cleaned.length + 1}`).slice(0, 64),
      role: w.role === 'Intermediário' || w.role === 'Retorno' ? w.role : 'Saída',
      lat,
      lon,
      altitudeM: Number.isFinite(Number(w.altitudeM)) ? Number(w.altitudeM) : undefined,
      kmMark: Number.isFinite(Number(w.kmMark)) ? Number(w.kmMark) : 0,
    });
  }
  return cleaned;
}

async function fetchInmetAlertsSafe(lat: number, lon: number): Promise<{ alerts: Array<{ id: string; source: 'INMET'; severity: 'Baixa' | 'Moderada' | 'Alta' | 'Severa'; title: string; description: string; validUntil?: string }>; status: { name: string; state: 'ok' | 'fallback' | 'error'; detail: string; latencyMs: number } }> {
  const started = Date.now();
  try {
    const resp = await fetchWithRetry('https://apiprevmet3.inmet.gov.br/avisos/ativos', { headers: { Accept: 'application/json' } }, 3500, 0);
    if (!resp.ok) {
      throw new Error(`Status ${resp.status}`);
    }
    const data = (await resp.json()) as Record<string, unknown>;
    const buckets = [data.hoje, data.futuro].flatMap((b) => (Array.isArray(b) ? b : []));
    const matched: Array<{ id: string; source: 'INMET'; severity: 'Baixa' | 'Moderada' | 'Alta' | 'Severa'; title: string; description: string; validUntil?: string }> = [];

    for (const rawAlert of buckets.slice(0, 60)) {
      if (!rawAlert || typeof rawAlert !== 'object') continue;
      const a = rawAlert as Record<string, unknown>;
      // Attempt bounding-box check if poligono is present
      const polyStr = typeof a.poligono === 'string' ? a.poligono : '';
      let insideRough = true;
      if (polyStr) {
        try {
          const poly = JSON.parse(polyStr) as { coordinates?: number[][][] };
          const ring = poly?.coordinates?.[0];
          if (Array.isArray(ring) && ring.length >= 3) {
            const lats = ring.map((p) => p[1]);
            const lons = ring.map((p) => p[0]);
            const minLat = Math.min(...lats);
            const maxLat = Math.max(...lats);
            const minLon = Math.min(...lons);
            const maxLon = Math.max(...lons);
            insideRough = lat >= minLat && lat <= maxLat && lon >= minLon && lon <= maxLon;
          }
        } catch {
          insideRough = false;
        }
      } else {
        insideRough = false;
      }

      if (!insideRough) continue;
      const sevText = String(a.severidade || '').toLowerCase();
      let severity: 'Baixa' | 'Moderada' | 'Alta' | 'Severa' = 'Moderada';
      if (sevText.includes('grande perigo')) severity = 'Severa';
      else if (sevText.includes('perigo')) severity = 'Alta';
      else if (sevText.includes('potencial')) severity = 'Moderada';

      matched.push({
        id: `inmet-${String(a.id || matched.length)}`,
        source: 'INMET',
        severity,
        title: String(a.descricao || a.aviso_tipo || 'Aviso oficial INMET').slice(0, 120),
        description: Array.isArray(a.riscos) ? a.riscos.slice(0, 2).join(' ') : String(a.severidade || 'Atenção a mudanças bruscas na região.'),
        validUntil: typeof a.fim === 'string' ? a.fim : undefined,
      });
    }

    return {
      alerts: matched.slice(0, 4),
      status: {
        name: 'INMET (Avisos Oficiais)',
        state: 'ok',
        detail: matched.length > 0 ? `${matched.length} aviso(s) na área` : 'Sem aviso ativo no polígono',
        latencyMs: Date.now() - started,
      },
    };
  } catch {
    return {
      alerts: [],
      status: {
        name: 'INMET (Avisos Oficiais)',
        state: 'fallback',
        detail: 'Endpoint indisponível — usando risco derivado (CAPE/WMO)',
        latencyMs: Date.now() - started,
      },
    };
  }
}

async function fetchOpenWeatherAlertsSafe(lat: number, lon: number) {
  const key = process.env.OPENWEATHER_API_KEY?.trim();
  if (!key) {
    return {
      alerts: [],
      status: { name: 'OpenWeather', state: 'unconfigured' as const, detail: 'Chave opcional não definida (usando Open-Meteo)' },
    };
  }
  const started = Date.now();
  try {
    const url = `https://api.openweathermap.org/data/3.0/onecall?lat=${lat}&lon=${lon}&exclude=minutely,daily&units=metric&lang=pt_br&appid=${encodeURIComponent(key)}`;
    const resp = await fetchWithRetry(url, {}, 5000, 1);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = (await resp.json()) as { alerts?: Array<{ event?: string; sender_name?: string; description?: string; end?: number }> };
    const alerts = (data.alerts || []).slice(0, 3).map((a, i) => ({
      id: `owm-${i}-${Date.now()}`,
      source: 'OpenWeather' as const,
      severity: 'Alta' as const,
      title: String(a.event || 'Alerta OpenWeather').slice(0, 100),
      description: String(a.description || a.sender_name || '').slice(0, 220),
      validUntil: a.end ? new Date(a.end * 1000).toISOString() : undefined,
    }));
    return {
      alerts,
      status: {
        name: 'OpenWeather',
        state: 'ok' as const,
        detail: alerts.length > 0 ? `${alerts.length} alerta(s) ativo(s)` : 'Conectado (sem alertas)',
        latencyMs: Date.now() - started,
      },
    };
  } catch {
    return {
      alerts: [],
      status: {
        name: 'OpenWeather',
        state: 'fallback' as const,
        detail: 'Falha temporária — fallback ativo via Open-Meteo',
        latencyMs: Date.now() - started,
      },
    };
  }
}

app.get('/api/config/capabilities', (_req: Request, res: Response) => {
  res.json({
    gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
    openweather: Boolean(process.env.OPENWEATHER_API_KEY?.trim()),
    meteoblue: Boolean(process.env.METEOBLUE_API_KEY?.trim()),
    telegram: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim() && process.env.TELEGRAM_CHAT_ID?.trim()),
  });
});

app.get('/api/radar/meta', async (_req: Request, res: Response) => {
  try {
    const resp = await fetchWithRetry('https://api.rainviewer.com/public/weather-maps.json', {}, 5000, 1);
    if (!resp.ok) {
      res.status(502).json({ error: 'RainViewer indisponível no momento.' });
      return;
    }
    const data = (await resp.json()) as {
      host?: string;
      radar?: {
        past?: Array<{ time: number; path: string }>;
        nowcast?: Array<{ time: number; path: string }>;
      };
    };
    res.json({
      host: data.host || 'https://tilecache.rainviewer.com',
      past: (data.radar?.past || []).slice(-6),
      nowcast: (data.radar?.nowcast || []).slice(0, 3),
    });
  } catch {
    res.status(502).json({ error: 'Não foi possível consultar metadados do radar.' });
  }
});

// Single-request batch weather check for all monitored cities (ultra-light for Raspberry Pi 3B+)
app.post('/api/cities/batch', async (req: Request, res: Response) => {
  const rawCities = req.body?.cities;
  if (!Array.isArray(rawCities) || rawCities.length === 0 || rawCities.length > 20) {
    res.status(400).json({ error: 'Lista de cidades inválida.' });
    return;
  }

  const capeThreshold = Number(req.body?.capeThresholdJkg ?? 800);
  const cities = rawCities
    .map((c) => {
      if (!c || typeof c !== 'object') return null;
      const obj = c as Record<string, unknown>;
      const lat = Number(obj.lat);
      const lon = Number(obj.lon);
      if (!Number.isFinite(lat) || lat < -90 || lat > 90) return null;
      if (!Number.isFinite(lon) || lon < -180 || lon > 180) return null;
      return {
        id: String(obj.id || '').slice(0, 40),
        name: String(obj.name || '').slice(0, 60),
        state: String(obj.state || '').slice(0, 4),
        group: obj.group === 'Sul' ? ('Sul' as const) : ('SP' as const),
        isBase: Boolean(obj.isBase),
        lat,
        lon,
        altitudeM: Number.isFinite(Number(obj.altitudeM)) ? Number(obj.altitudeM) : 0,
      };
    })
    .filter((c): c is NonNullable<typeof c> => c !== null);

  if (cities.length === 0) {
    res.status(400).json({ error: 'Nenhuma coordenada válida.' });
    return;
  }

  const started = Date.now();
  try {
    const params = new URLSearchParams({
      latitude: cities.map((c) => c.lat.toFixed(4)).join(','),
      longitude: cities.map((c) => c.lon.toFixed(4)).join(','),
      hourly:
        'temperature_2m,apparent_temperature,precipitation_probability,precipitation,wind_speed_10m,wind_gusts_10m,wind_direction_10m,cloud_cover,weather_code,cape,relative_humidity_2m,surface_pressure',
      wind_speed_unit: 'kmh',
      timezone: 'America/Sao_Paulo',
      forecast_days: '2',
    });
    const url = `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
    const resp = await fetchWithRetry(url, {}, 9000, 2);
    if (!resp.ok) {
      throw new Error(`Open-Meteo HTTP ${resp.status}`);
    }
    const rawJson = (await resp.json()) as unknown;
    const resultsArray = Array.isArray(rawJson) ? rawJson : [rawJson];

    // Match current local hour in America/Sao_Paulo
    const spNow = new Date(
      new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' })
    );
    const pad = (n: number) => String(n).padStart(2, '0');
    const nowKey = `${spNow.getFullYear()}-${pad(spNow.getMonth() + 1)}-${pad(spNow.getDate())}T${pad(spNow.getHours())}:00`;

    const formatted = cities.map((city, idx) => {
      const payload = (resultsArray[idx] || resultsArray[0]) as {
        hourly: Record<string, Array<number | string | null>>;
        elevation?: number;
      };
      const h = payload.hourly;
      const times = (h.time || []) as string[];
      let curIdx = times.findIndex((t) => t === nowKey);
      if (curIdx < 0) curIdx = 0;

      const curTemp = Number(h.temperature_2m?.[curIdx] ?? 0);
      const curApparent = Number(h.apparent_temperature?.[curIdx] ?? curTemp);
      const curPrecip = Number(h.precipitation?.[curIdx] ?? 0);
      const curProb = Number(h.precipitation_probability?.[curIdx] ?? 0);
      const curWind = Number(h.wind_speed_10m?.[curIdx] ?? 0);
      const curGust = Number(h.wind_gusts_10m?.[curIdx] ?? curWind);
      const curDir = Number(h.wind_direction_10m?.[curIdx] ?? 0);
      const curCloud = Number(h.cloud_cover?.[curIdx] ?? 0);
      const curPress = Number(h.surface_pressure?.[curIdx] ?? 1013);
      const curHum = Number(h.relative_humidity_2m?.[curIdx] ?? 0);
      const curCape = Number(h.cape?.[curIdx] ?? 0);
      const curCode = Number(h.weather_code?.[curIdx] ?? 0);
      const curStorm = STORM_CODES.has(curCode) || curCape >= capeThreshold;

      // Next 6 hours slice
      const sliceIdxs: number[] = [];
      for (let i = curIdx; i < Math.min(times.length, curIdx + 6); i++) {
        sliceIdxs.push(i);
      }
      const rainTotalMm = Number(
        sliceIdxs.reduce((s, i) => s + Number(h.precipitation?.[i] ?? 0), 0).toFixed(1)
      );
      const rainProbMaxPct = Math.max(
        ...sliceIdxs.map((i) => Math.round(Number(h.precipitation_probability?.[i] ?? 0)))
      );
      const gustMaxKmh = Number(
        Math.max(...sliceIdxs.map((i) => Number(h.wind_gusts_10m?.[i] ?? 0))).toFixed(1)
      );
      const capeMaxJkg = Math.max(
        ...sliceIdxs.map((i) => Math.round(Number(h.cape?.[i] ?? 0)))
      );
      const stormHours = sliceIdxs
        .filter(
          (i) =>
            STORM_CODES.has(Number(h.weather_code?.[i] ?? 0)) ||
            Number(h.cape?.[i] ?? 0) >= capeThreshold
        )
        .map((i) => String(times[i]).slice(11, 16));
      const tempMinC = Number(
        Math.min(...sliceIdxs.map((i) => Number(h.temperature_2m?.[i] ?? curTemp))).toFixed(1)
      );
      const tempMaxC = Number(
        Math.max(...sliceIdxs.map((i) => Number(h.temperature_2m?.[i] ?? curTemp))).toFixed(1)
      );

      let statusLevel: 'Favorável' | 'Atenção' | 'Alerta' = 'Favorável';
      if (stormHours.length > 0 || capeMaxJkg >= 1200 || rainTotalMm >= 12 || gustMaxKmh >= 50) {
        statusLevel = 'Alerta';
      } else if (rainProbMaxPct >= 40 || rainTotalMm >= 2.5 || gustMaxKmh >= 35 || capeMaxJkg >= capeThreshold) {
        statusLevel = 'Atenção';
      }

      return {
        city: {
          ...city,
          altitudeM: city.altitudeM || (payload.elevation ? Math.round(payload.elevation) : 0),
        },
        current: {
          tempC: Number(curTemp.toFixed(1)),
          apparentTempC: Number(curApparent.toFixed(1)),
          precipMm: Number(curPrecip.toFixed(1)),
          precipProbPct: Math.round(curProb),
          windKmh: Number(curWind.toFixed(1)),
          gustKmh: Number(curGust.toFixed(1)),
          windDirDeg: Math.round(curDir),
          cloudPct: Math.round(curCloud),
          pressureHpa: Math.round(curPress),
          humidityPct: Math.round(curHum),
          capeJkg: Math.round(curCape),
          weatherCode: curCode,
          weatherLabel: WMO_LABELS[curCode] || `Condição WMO ${curCode}`,
          isStormRisk: curStorm,
        },
        next6h: {
          rainTotalMm,
          rainProbMaxPct,
          gustMaxKmh,
          capeMaxJkg,
          stormHours,
          tempMinC,
          tempMaxC,
        },
        statusLevel,
      };
    });

    res.json({
      cities: formatted,
      fetchedAt: new Date().toISOString(),
      latencyMs: Date.now() - started,
      timezone: 'America/Sao_Paulo',
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Falha ao consultar cidades em lote.',
    });
  }
});

app.post('/api/weather', async (req: Request, res: Response) => {
  try {
    const waypoints = validateWaypoints(req.body?.waypoints);
    if (!waypoints) {
      res.status(400).json({ error: 'Lista de waypoints inválida.' });
      return;
    }
    const routeName = String(req.body?.routeName || 'Rota Personalizada').slice(0, 80);
    const distanceKm = Number.isFinite(Number(req.body?.distanceKm)) ? Number(req.body.distanceKm) : 0;
    const rideDate = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.rideDate || ''))
      ? String(req.body.rideDate)
      : new Date().toISOString().slice(0, 10);
    const startHour = Math.max(0, Math.min(23, Math.floor(Number(req.body?.startHour ?? 6))));
    const durationHours = Math.max(1, Math.min(12, Math.floor(Number(req.body?.durationHours ?? 4))));
    const outboundBearing = ((Number(req.body?.outboundBearing ?? 0) % 360) + 360) % 360;
    const hasReturn = req.body?.hasReturn !== false;
    const returnBearing = (outboundBearing + 180) % 360;
    const thresholds: Required<DeltaThresholdsInput> = {
      rainProbDeltaPct: Number(req.body?.thresholds?.rainProbDeltaPct ?? 15),
      gustDeltaKmh: Number(req.body?.thresholds?.gustDeltaKmh ?? 8),
      capeThresholdJkg: Number(req.body?.thresholds?.capeThresholdJkg ?? 800),
      rainMmDelta: Number(req.body?.thresholds?.rainMmDelta ?? 2.0),
      cooldownMinutes: Number(req.body?.thresholds?.cooldownMinutes ?? 60),
    };
    const previousMetrics: PreviousMetricsInput | null =
      req.body?.previousMetrics && typeof req.body.previousMetrics === 'object'
        ? req.body.previousMetrics
        : null;

    const omStarted = Date.now();
    const waypointsData = await Promise.all(
      waypoints.map(async (wp) => {
        const params = new URLSearchParams({
          latitude: wp.lat.toFixed(4),
          longitude: wp.lon.toFixed(4),
          hourly:
            'temperature_2m,apparent_temperature,precipitation_probability,precipitation,wind_speed_10m,wind_gusts_10m,wind_direction_10m,cloud_cover,weather_code,cape,relative_humidity_2m,surface_pressure',
          wind_speed_unit: 'kmh',
          timezone: 'America/Sao_Paulo',
          forecast_days: '3',
        });
        const url = `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
        const resp = await fetchWithRetry(url, {}, 8000, 2);
        if (!resp.ok) {
          throw new Error(`Open-Meteo HTTP ${resp.status} para ${wp.label}`);
        }
        const json = (await resp.json()) as {
          hourly: Record<string, Array<number | string | null>>;
          elevation?: number;
        };
        const h = json.hourly;
        const times = (h.time || []) as string[];

        const allPoints = times.map((t, idx) => {
          const tempC = Number(h.temperature_2m?.[idx] ?? 0);
          const apparentTempC = Number(h.apparent_temperature?.[idx] ?? tempC);
          const precipMm = Number(h.precipitation?.[idx] ?? 0);
          const precipProbPct = Number(h.precipitation_probability?.[idx] ?? 0);
          const windKmh = Number(h.wind_speed_10m?.[idx] ?? 0);
          const gustKmh = Number(h.wind_gusts_10m?.[idx] ?? windKmh);
          const windDirDeg = Number(h.wind_direction_10m?.[idx] ?? 0);
          const cloudPct = Number(h.cloud_cover?.[idx] ?? 0);
          const humidityPct = Number(h.relative_humidity_2m?.[idx] ?? 0);
          const pressureHpa = Number(h.surface_pressure?.[idx] ?? 1013);
          const capeJkg = Number(h.cape?.[idx] ?? 0);
          const weatherCode = Number(h.weather_code?.[idx] ?? 0);
          const ida = projectWind(windKmh, windDirDeg, outboundBearing);
          const volta = projectWind(windKmh, windDirDeg, returnBearing);
          const isStormRisk = STORM_CODES.has(weatherCode) || capeJkg >= thresholds.capeThresholdJkg;

          return {
            time: t,
            hourLabel: t.slice(11, 16),
            tempC: Number(tempC.toFixed(1)),
            apparentTempC: Number(apparentTempC.toFixed(1)),
            precipMm: Number(precipMm.toFixed(1)),
            precipProbPct: Math.round(precipProbPct),
            windKmh: Number(windKmh.toFixed(1)),
            gustKmh: Number(gustKmh.toFixed(1)),
            windDirDeg: Math.round(windDirDeg),
            cloudPct: Math.round(cloudPct),
            humidityPct: Math.round(humidityPct),
            pressureHpa: Math.round(pressureHpa),
            capeJkg: Math.round(capeJkg),
            weatherCode,
            weatherLabel: WMO_LABELS[weatherCode] || `Condição WMO ${weatherCode}`,
            isStormRisk,
            headwindIdaKmh: ida.headwind,
            crosswindIdaKmh: ida.crosswind,
            headwindVoltaKmh: volta.headwind,
            crosswindVoltaKmh: volta.crosswind,
          };
        });

        // Build target ride window matching rideDate + startHour..startHour+durationHours
        const windowKeys = new Set<string>();
        const startAnchor = new Date(`${rideDate}T${String(startHour).padStart(2, '0')}:00:00`);
        for (let offset = 0; offset <= durationHours; offset++) {
          const d = new Date(startAnchor.getTime() + offset * 3600_000);
          const yyyy = d.getFullYear();
          const mm = String(d.getMonth() + 1).padStart(2, '0');
          const dd = String(d.getDate()).padStart(2, '0');
          const hh = String(d.getHours()).padStart(2, '0');
          windowKeys.add(`${yyyy}-${mm}-${dd}T${hh}:00`);
        }

        let inWindow = allPoints.filter((p) => windowKeys.has(p.time));
        if (inWindow.length === 0) {
          inWindow = allPoints.slice(0, durationHours + 1);
        }

        // Next 12h context centered around ride window
        const startIdx = Math.max(0, allPoints.findIndex((p) => p.time === inWindow[0]?.time) - 2);
        const next12h = allPoints.slice(startIdx, startIdx + 12);

        const avg = (vals: number[]) => (vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0);
        const stormHours = inWindow.filter((p) => p.isStormRisk).map((p) => p.hourLabel);
        const maxWeatherEntry = inWindow.reduce((prev, cur) => (cur.weatherCode > prev.weatherCode ? cur : prev), inWindow[0]);

        return {
          waypoint: {
            ...wp,
            altitudeM: wp.altitudeM ?? (json.elevation ? Math.round(json.elevation) : undefined),
          },
          inWindow,
          next12h,
          summary: {
            tempMinC: Number(Math.min(...inWindow.map((p) => p.tempC)).toFixed(1)),
            tempMaxC: Number(Math.max(...inWindow.map((p) => p.tempC)).toFixed(1)),
            apparentMinC: Number(Math.min(...inWindow.map((p) => p.apparentTempC)).toFixed(1)),
            rainTotalMm: Number(inWindow.reduce((s, p) => s + p.precipMm, 0).toFixed(1)),
            rainProbMaxPct: Math.max(...inWindow.map((p) => p.precipProbPct)),
            windAvgKmh: Number(avg(inWindow.map((p) => p.windKmh)).toFixed(1)),
            gustMaxKmh: Number(Math.max(...inWindow.map((p) => p.gustKmh)).toFixed(1)),
            windDirDominantDeg: circularMeanDeg(inWindow.map((p) => p.windDirDeg)),
            cloudAvgPct: Math.round(avg(inWindow.map((p) => p.cloudPct))),
            pressureMinHpa: Math.min(...inWindow.map((p) => p.pressureHpa)),
            capeMaxJkg: Math.max(...inWindow.map((p) => p.capeJkg)),
            stormHours,
            headwindIdaAvgKmh: Number(avg(inWindow.map((p) => p.headwindIdaKmh)).toFixed(1)),
            headwindVoltaAvgKmh: Number(avg(inWindow.map((p) => p.headwindVoltaKmh)).toFixed(1)),
            crosswindAvgKmh: Number(avg(inWindow.map((p) => Math.abs(p.crosswindIdaKmh))).toFixed(1)),
            dominantWeatherLabel: maxWeatherEntry?.weatherLabel || 'Estável',
          },
        };
      })
    );
    const omLatencyMs = Date.now() - omStarted;

    // Secondary official / complementary alerts with graceful fallback
    const centerWp = waypointsData[Math.floor(waypointsData.length / 2)]?.waypoint || waypoints[0];
    const [inmetRes, owmRes] = await Promise.all([
      fetchInmetAlertsSafe(centerWp.lat, centerWp.lon),
      fetchOpenWeatherAlertsSafe(centerWp.lat, centerWp.lon),
    ]);

    const derivedAlerts: Array<{ id: string; source: 'INMET' | 'OpenWeather' | 'Derivado'; severity: 'Baixa' | 'Moderada' | 'Alta' | 'Severa'; title: string; description: string }> = [];
    const maxCapeAll = Math.max(...waypointsData.map((w) => w.summary.capeMaxJkg));
    const maxGustAll = Math.max(...waypointsData.map((w) => w.summary.gustMaxKmh));
    const maxRainMmAll = Math.max(...waypointsData.map((w) => w.summary.rainTotalMm));
    const maxRainProbAll = Math.max(...waypointsData.map((w) => w.summary.rainProbMaxPct));
    const allStormHours = Array.from(new Set(waypointsData.flatMap((w) => w.summary.stormHours))).sort();

    if (allStormHours.length > 0 || maxCapeAll >= thresholds.capeThresholdJkg) {
      derivedAlerts.push({
        id: 'drv-storm',
        source: 'Derivado',
        severity: maxCapeAll >= 1500 ? 'Severa' : 'Alta',
        title: `Potencial convectivo / raios (CAPE ${maxCapeAll} J/kg)`,
        description: allStormHours.length > 0
          ? `Sinal elétrico ou pancada intensa previsto em: ${allStormHours.join(', ')}. Confirme no radar ao vivo antes de expor-se em cristas.`
          : `Energia atmosférica elevada (${maxCapeAll} J/kg) favorece células isoladas de tempestade na janela do pedal.`,
      });
    }
    if (maxGustAll >= 40) {
      derivedAlerts.push({
        id: 'drv-gust',
        source: 'Derivado',
        severity: maxGustAll >= 55 ? 'Alta' : 'Moderada',
        title: `Rajadas relevantes de até ${maxGustAll} km/h`,
        description: 'Atenção a galhos em trilhas fechadas e vento lateral repentino em descidas rápidas ou estradas abertas.',
      });
    }

    const alerts = [...inmetRes.alerts, ...owmRes.alerts, ...derivedAlerts];
    const sourceStatus = [
      {
        name: 'Open-Meteo (Multi-ponto)',
        state: 'ok' as const,
        detail: `${waypointsData.length} trechos consultados · grade horária`,
        latencyMs: omLatencyMs,
      },
      owmRes.status,
      {
        name: 'meteoblue (Rajadas / Nuvens)',
        state: process.env.METEOBLUE_API_KEY?.trim() ? ('fallback' as const) : ('unconfigured' as const),
        detail: process.env.METEOBLUE_API_KEY?.trim()
          ? 'Adaptador pronto no código Pi 3B+'
          : 'Chave opcional não definida (ativo via Python Pi)',
      },
      inmetRes.status,
    ];

    const endHour = (startHour + durationHours) % 24;
    const windowLabel = `${String(startHour).padStart(2, '0')}:00–${String(endHour).padStart(2, '0')}:00`;

    // Strictly compact payload — never raw JSON — designed for low-RAM Pi 3B+ and low Gemini token cost
    const compactPayload = {
      rota: {
        nome: routeName,
        data_pedal: rideDate,
        janela_local: windowLabel,
        rumo_ida_graus: Math.round(outboundBearing),
        rumo_volta_graus: hasReturn ? Math.round(returnBearing) : null,
        tem_retorno: hasReturn,
        distancia_km: distanceKm,
      },
      trechos: waypointsData.map((w) => ({
        nome: w.waypoint.label,
        papel: w.waypoint.role,
        km: w.waypoint.kmMark,
        temp_min_max_c: `${w.summary.tempMinC}–${w.summary.tempMaxC}`,
        chuva_mm: w.summary.rainTotalMm,
        prob_chuva_max_pct: w.summary.rainProbMaxPct,
        vento_medio_kmh: w.summary.windAvgKmh,
        rajada_max_kmh: w.summary.gustMaxKmh,
        dir_vento_graus: w.summary.windDirDominantDeg,
        nuvens_pct: w.summary.cloudAvgPct,
        cape_max_jkg: w.summary.capeMaxJkg,
        horas_risco_eletrico: w.summary.stormHours,
        vento_proa_ida_kmh: w.summary.headwindIdaAvgKmh,
        vento_proa_volta_kmh: hasReturn ? w.summary.headwindVoltaAvgKmh : null,
        vento_lateral_kmh: w.summary.crosswindAvgKmh,
      })),
      alertas_oficiais: alerts.map((a) => ({
        fonte: a.source,
        severidade: a.severity,
        titulo: a.title,
      })),
      fontes_ativas: sourceStatus.filter((s) => s.state === 'ok').map((s) => s.name),
      gerado_em: new Date().toISOString(),
    };

    const alertHash = crypto
      .createHash('sha256')
      .update(alerts.map((a) => `${a.source}:${a.severity}:${a.title}`).sort().join('|'))
      .digest('hex')
      .slice(0, 12);

    const snapshotHash = crypto
      .createHash('sha256')
      .update(JSON.stringify(compactPayload.trechos) + alertHash)
      .digest('hex')
      .slice(0, 12);

    const reasons: string[] = [];
    if (!previousMetrics) {
      reasons.push('Primeira coleta da rota nesta sessão');
    } else {
      if (Math.abs(maxRainProbAll - previousMetrics.maxRainProbPct) >= thresholds.rainProbDeltaPct) {
        reasons.push(`Salto na prob. de chuva (${previousMetrics.maxRainProbPct}% → ${maxRainProbAll}%)`);
      }
      if (Math.abs(maxRainMmAll - previousMetrics.maxRainMm) >= thresholds.rainMmDelta) {
        reasons.push(`Variação no acumulado (${previousMetrics.maxRainMm} → ${maxRainMmAll} mm)`);
      }
      if (Math.abs(maxGustAll - previousMetrics.maxGustKmh) >= thresholds.gustDeltaKmh) {
        reasons.push(`Mudança em rajadas (${previousMetrics.maxGustKmh} → ${maxGustAll} km/h)`);
      }
      if (
        (maxCapeAll >= thresholds.capeThresholdJkg && previousMetrics.maxCapeJkg < thresholds.capeThresholdJkg) ||
        Math.abs(maxCapeAll - previousMetrics.maxCapeJkg) >= 400
      ) {
        reasons.push(`Variação de energia convectiva CAPE (${previousMetrics.maxCapeJkg} → ${maxCapeAll} J/kg)`);
      }
      if (alertHash !== previousMetrics.alertHash) {
        reasons.push('Novo alerta ou alteração de severidade');
      }
    }

    res.json({
      waypointsData,
      alerts,
      sourceStatus,
      compactPayload,
      deltaEvaluation: {
        shouldTriggerGemini: reasons.length > 0,
        reasons,
        snapshotHash,
        metrics: {
          maxRainProbPct: maxRainProbAll,
          maxRainMm: maxRainMmAll,
          maxGustKmh: maxGustAll,
          maxCapeJkg: maxCapeAll,
          alertCount: alerts.length,
          alertHash,
        },
      },
      fetchedAt: new Date().toISOString(),
      timezone: 'America/Sao_Paulo',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao consultar provedores meteorológicos.';
    res.status(502).json({ error: msg });
  }
});

app.post('/api/analyze', async (req: Request, res: Response) => {
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY não configurada no ambiente do servidor. Configure em Settings > Secrets para gerar o parecer executivo.',
    });
    return;
  }

  const compactPayload = req.body?.compactPayload;
  if (!compactPayload || typeof compactPayload !== 'object') {
    res.status(400).json({ error: 'Payload compacto ausente ou inválido.' });
    return;
  }

  const systemInstruction = `Você é um meteorologista especializado em segurança para ciclismo de estrada e mountain bike em serra no Brasil.
Analise EXCLUSIVAMENTE o resumo numérico compacto fornecido (nunca invente medições ausentes).
Regras de decisão:
- "Adiar" quando houver risco alto/crítico de raios (CAPE >= 1200 J/kg ou horas_risco_eletrico com tempestade), alerta oficial Severo/Alta para tempestade, chuva acumulada >= 15 mm na janela ou rajadas >= 55 km/h em trecho exposto.
- "Atenção" quando houver prob. de chuva >= 40%, chuva 3–14 mm, rajadas 35–54 km/h, CAPE 700–1199 J/kg ou vento contra forte.
- "Go" apenas quando baixo risco elétrico, chuva desprezível e vento administrável.
- Se tem_retorno for false, deixe claro em resumo_volta que a rota é só ida (travessia sem retorno de bike) e não invente impacto de volta.
- Seja direto, técnico, objetivo e prático em português do Brasil. Não use jargões vazios.
- Reforce na orientação de escape que radar ao vivo e avisos oficiais prevalecem sobre qualquer análise automatizada.`;

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: `Avalie o resumo compacto desta rota e retorne o parecer executivo estruturado em JSON:\n${JSON.stringify(compactPayload)}`,
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            veredito: { type: 'string', enum: ['Go', 'Atenção', 'Adiar'] },
            justificativa_curta: {
              type: 'string',
              description: 'Resumo executivo objetivo em 1 ou 2 frases.',
            },
            tempestade_e_raios: {
              type: 'object',
              properties: {
                nivel_risco: { type: 'string', enum: ['Baixo', 'Moderado', 'Alto', 'Crítico'] },
                horario_critico: { type: 'string' },
                orientacao_escape: { type: 'string' },
              },
              required: ['nivel_risco', 'horario_critico', 'orientacao_escape'],
            },
            vento_ida_volta: {
              type: 'object',
              properties: {
                trecho_mais_pesado: { type: 'string' },
                resumo_ida: { type: 'string' },
                resumo_volta: { type: 'string' },
                rajada_max_impacto: { type: 'string' },
              },
              required: ['trecho_mais_pesado', 'resumo_ida', 'resumo_volta', 'rajada_max_impacto'],
            },
            janela_sugerida: { type: 'string' },
            condicao_solo_trilha: { type: 'string' },
            checklist_seguranca: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: [
            'veredito',
            'justificativa_curta',
            'tempestade_e_raios',
            'vento_ida_volta',
            'janela_sugerida',
            'condicao_solo_trilha',
            'checklist_seguranca',
          ],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Gemini retornou resposta vazia.' });
      return;
    }

    const verdict = JSON.parse(rawText);
    res.json({
      verdict,
      model: 'gemini-helium',
      analyzedAt: new Date().toISOString(),
      payloadBytes: Buffer.byteLength(JSON.stringify(compactPayload), 'utf8'),
    });
  } catch (err) {
    const status = (err as { status?: number })?.status || 502;
    const message = err instanceof Error ? err.message : 'Falha na chamada à API do Gemini.';
    res.status(status >= 400 && status < 600 ? status : 502).json({
      error: `Erro Gemini: ${message}`,
    });
  }
});

app.post('/api/telegram/send', async (req: Request, res: Response) => {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  const message = String(req.body?.message || '').slice(0, 3500);
  const verdict = String(req.body?.verdict || 'Atenção');
  const cooldownMinutes = Math.max(5, Math.min(360, Number(req.body?.cooldownMinutes ?? process.env.TELEGRAM_COOLDOWN_MINUTES ?? 60)));
  const ignoreCooldown = Boolean(req.body?.ignoreCooldown);

  if (!message) {
    res.status(400).json({ error: 'Mensagem vazia.' });
    return;
  }

  const severityRank = verdict === 'Adiar' ? 3 : verdict === 'Atenção' ? 2 : 1;
  const elapsedMs = Date.now() - lastTelegramSentAt;
  const cooldownMs = cooldownMinutes * 60_000;
  const escalated = severityRank > lastTelegramSeverityRank && lastTelegramSentAt > 0;
  const blockedByCooldown = !ignoreCooldown && !escalated && lastTelegramSentAt > 0 && elapsedMs < cooldownMs;
  const remainingMin = blockedByCooldown ? Math.ceil((cooldownMs - elapsedMs) / 60_000) : 0;

  if (!token || !chatId) {
    res.json({
      configured: false,
      sent: false,
      blockedByCooldown,
      escalated,
      remainingMin,
      preview: message,
      note: 'TELEGRAM_BOT_TOKEN ou TELEGRAM_CHAT_ID não definidos no servidor. Visualização gerada em modo simulação.',
    });
    return;
  }

  if (blockedByCooldown) {
    res.json({
      configured: true,
      sent: false,
      blockedByCooldown: true,
      escalated: false,
      remainingMin,
      preview: message,
      note: `Envio contido pelo cooldown anti-spam (${remainingMin} min restantes).`,
    });
    return;
  }

  try {
    const resp = await fetchWithRetry(
      `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        }),
      },
      7000,
      1
    );
    if (!resp.ok) {
      const txt = await resp.text();
      res.status(502).json({ configured: true, sent: false, error: `Telegram HTTP ${resp.status}: ${txt.slice(0, 180)}` });
      return;
    }
    lastTelegramSentAt = Date.now();
    lastTelegramSeverityRank = severityRank;
    res.json({
      configured: true,
      sent: true,
      blockedByCooldown: false,
      escalated,
      remainingMin: cooldownMinutes,
      preview: message,
    });
  } catch (err) {
    res.status(502).json({
      configured: true,
      sent: false,
      error: err instanceof Error ? err.message : 'Falha ao enviar mensagem ao Telegram.',
    });
  }
});

async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VentoSerra server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
