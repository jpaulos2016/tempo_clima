import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudLightning,
  Compass,
  RefreshCw,
  ShieldAlert,
  Wind,
  XCircle,
} from 'lucide-react';
import {
  calculateBearing,
  DEFAULT_THRESHOLDS,
  degToCardinal,
  MONITORED_CITIES,
  ROUTE_PRESETS,
} from './lib/routes';
import { WaypointCard } from './components/WaypointCard';
import { TimelineCharts } from './components/TimelineCharts';
import { RadarView } from './components/RadarView';
import { AlertsView } from './components/AlertsView';
import { PiBlueprintView } from './components/PiBlueprintView';
import { CitiesView } from './components/CitiesView';
import type {
  AppSection,
  Capabilities,
  CitiesBatchResponse,
  DeltaEvaluation,
  DeltaThresholds,
  GeminiVerdict,
  HistoryEntry,
  MonitoredCity,
  Waypoint,
  WeatherResponse,
} from './types';

const LS_HISTORY_KEY = 'ventoserra_history_v1';
const LS_THRESHOLDS_KEY = 'ventoserra_thresholds_v1';
const LS_LAST_METRICS_KEY = 'ventoserra_last_metrics_v1';

const NAV_ITEMS: Array<{ id: AppSection; label: string }> = [
  { id: 'painel', label: 'Painel' },
  { id: 'cidades', label: 'Cidades' },
  { id: 'radar', label: 'Radar' },
  { id: 'alertas', label: 'Alertas' },
  { id: 'projeto', label: 'Projeto Pi' },
];

function todayLocalIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function App() {
  const [section, setSection] = useState<AppSection>('painel');
  const [selectedPresetId, setSelectedPresetId] = useState<string>(ROUTE_PRESETS[0].id);
  const [waypoints, setWaypoints] = useState<Waypoint[]>(ROUTE_PRESETS[0].waypoints);
  const [hasReturn, setHasReturn] = useState<boolean>(ROUTE_PRESETS[0].hasReturn);
  const [outboundBearing, setOutboundBearing] = useState<number>(ROUTE_PRESETS[0].outboundBearing);
  const [rideDate, setRideDate] = useState<string>(todayLocalIso);
  const [startHour, setStartHour] = useState<number>(6);
  const [durationHours, setDurationHours] = useState<number>(4);
  const [editingWaypoints, setEditingWaypoints] = useState<boolean>(false);
  const [selectedWpIdx, setSelectedWpIdx] = useState<number>(1);
  const [showPayload, setShowPayload] = useState<boolean>(false);

  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [weather, setWeather] = useState<WeatherResponse | null>(null);
  const [verdict, setVerdict] = useState<GeminiVerdict | null>(null);
  const [verdictMeta, setVerdictMeta] = useState<{ model: string; analyzedAt: string; payloadBytes: number; reason: string } | null>(null);
  const [loadingWeather, setLoadingWeather] = useState<boolean>(false);
  const [loadingGemini, setLoadingGemini] = useState<boolean>(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [geminiError, setGeminiError] = useState<string | null>(null);
  const [citiesData, setCitiesData] = useState<CitiesBatchResponse | null>(null);
  const [loadingCities, setLoadingCities] = useState<boolean>(false);
  const [citiesError, setCitiesError] = useState<string | null>(null);
  const [radarFocus, setRadarFocus] = useState<{ label: string; lat: number; lon: number } | null>(null);

  const [thresholds, setThresholds] = useState<DeltaThresholds>(() => {
    try {
      const saved = localStorage.getItem(LS_THRESHOLDS_KEY);
      return saved ? { ...DEFAULT_THRESHOLDS, ...(JSON.parse(saved) as Partial<DeltaThresholds>) } : DEFAULT_THRESHOLDS;
    } catch {
      return DEFAULT_THRESHOLDS;
    }
  });

  const [history, setHistory] = useState<HistoryEntry[]>(() => {
    try {
      const saved = localStorage.getItem(LS_HISTORY_KEY);
      return saved ? (JSON.parse(saved) as HistoryEntry[]) : [];
    } catch {
      return [];
    }
  });

  const lastMetricsRef = useRef<DeltaEvaluation['metrics'] | null>(null);
  if (lastMetricsRef.current === null) {
    try {
      const saved = localStorage.getItem(LS_LAST_METRICS_KEY);
      if (saved) lastMetricsRef.current = JSON.parse(saved) as DeltaEvaluation['metrics'];
    } catch {
      lastMetricsRef.current = null;
    }
  }

  const activePreset = useMemo(
    () => ROUTE_PRESETS.find((p) => p.id === selectedPresetId) || ROUTE_PRESETS[0],
    [selectedPresetId]
  );

  useEffect(() => {
    try {
      localStorage.setItem(LS_THRESHOLDS_KEY, JSON.stringify(thresholds));
    } catch {
      // ignore quota errors
    }
  }, [thresholds]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_HISTORY_KEY, JSON.stringify(history.slice(0, 40)));
    } catch {
      // ignore quota errors
    }
  }, [history]);

  useEffect(() => {
    fetch('/api/config/capabilities')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Capabilities | null) => {
        if (d) setCapabilities(d);
      })
      .catch(() => null);
  }, []);

  const appendHistory = (
    w: WeatherResponse,
    triggered: boolean,
    reasons: string[],
    v?: GeminiVerdict | null
  ) => {
    const entry: HistoryEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: w.fetchedAt,
      routeName: w.compactPayload.rota.nome,
      rideWindow: `${w.compactPayload.rota.data_pedal} · ${w.compactPayload.rota.janela_local}`,
      verdict: v?.veredito ?? verdict?.veredito ?? 'Sem análise',
      maxRainProbPct: w.deltaEvaluation.metrics.maxRainProbPct,
      maxRainMm: w.deltaEvaluation.metrics.maxRainMm,
      maxGustKmh: w.deltaEvaluation.metrics.maxGustKmh,
      maxCapeJkg: w.deltaEvaluation.metrics.maxCapeJkg,
      alertCount: w.deltaEvaluation.metrics.alertCount,
      triggeredGemini: triggered,
      triggerReasons: reasons,
      justificativa: v?.justificativa_curta,
    };
    setHistory((prev) => [entry, ...prev].slice(0, 40));
  };

  const runGemini = async (w: WeatherResponse, reasonLabel: string) => {
    setLoadingGemini(true);
    setGeminiError(null);
    try {
      const resp = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ compactPayload: w.compactPayload }),
      });
      const data = (await resp.json()) as {
        verdict?: GeminiVerdict;
        model?: string;
        analyzedAt?: string;
        payloadBytes?: number;
        error?: string;
      };
      if (!resp.ok || !data.verdict) {
        setGeminiError(data.error || 'Falha ao gerar parecer executivo.');
        appendHistory(w, false, [data.error || 'Erro Gemini'], null);
        return;
      }
      setVerdict(data.verdict);
      setVerdictMeta({
        model: data.model || 'gemini-helium',
        analyzedAt: data.analyzedAt || new Date().toISOString(),
        payloadBytes: data.payloadBytes || 0,
        reason: reasonLabel,
      });
      lastMetricsRef.current = w.deltaEvaluation.metrics;
      try {
        localStorage.setItem(LS_LAST_METRICS_KEY, JSON.stringify(w.deltaEvaluation.metrics));
      } catch {
        // ignore
      }
      appendHistory(w, true, [reasonLabel], data.verdict);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro de rede ao consultar o Gemini.';
      setGeminiError(msg);
      appendHistory(w, false, [msg], null);
    } finally {
      setLoadingGemini(false);
    }
  };

  const refreshAll = async (forceGemini = false) => {
    setLoadingWeather(true);
    setWeatherError(null);
    setGeminiError(null);
    try {
      const resp = await fetch('/api/weather', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          routeName: activePreset.name,
          distanceKm: activePreset.distanceKm,
          waypoints,
          rideDate,
          startHour,
          durationHours,
          outboundBearing,
          hasReturn,
          thresholds,
          previousMetrics: forceGemini ? null : lastMetricsRef.current,
        }),
      });
      const data = (await resp.json()) as WeatherResponse & { error?: string };
      if (!resp.ok) {
        throw new Error(data.error || 'Falha ao consultar APIs meteorológicas.');
      }
      setWeather(data);

      const shouldCall = forceGemini || data.deltaEvaluation.shouldTriggerGemini || !verdict;
      if (shouldCall) {
        const reason = forceGemini
          ? 'Acionamento manual no painel'
          : data.deltaEvaluation.reasons.join(' · ') || 'Análise inicial';
        await runGemini(data, reason);
      } else {
        appendHistory(data, false, ['Sem delta relevante — cache mantido'], verdict);
      }
    } catch (err) {
      setWeatherError(err instanceof Error ? err.message : 'Erro ao atualizar dados meteorológicos.');
    } finally {
      setLoadingWeather(false);
    }
  };

  const fetchCities = async () => {
    setLoadingCities(true);
    setCitiesError(null);
    try {
      const resp = await fetch('/api/cities/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cities: MONITORED_CITIES,
          capeThresholdJkg: thresholds.capeThresholdJkg,
        }),
      });
      const data = (await resp.json()) as CitiesBatchResponse & { error?: string };
      if (!resp.ok) throw new Error(data.error || 'Falha ao consultar cidades.');
      setCitiesData(data);
    } catch (err) {
      setCitiesError(err instanceof Error ? err.message : 'Erro ao atualizar cidades.');
    } finally {
      setLoadingCities(false);
    }
  };

  useEffect(() => {
    void refreshAll(false);
    void fetchCities();
  }, []);

  const handleSelectPreset = (presetId: string) => {
    const preset = ROUTE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(preset.id);
    setWaypoints(preset.waypoints);
    setHasReturn(preset.hasReturn);
    setOutboundBearing(preset.outboundBearing);
    setSelectedWpIdx(Math.min(1, preset.waypoints.length - 1));
    lastMetricsRef.current = null;
    setVerdict(null);
    setVerdictMeta(null);
    // Fetch fresh telemetry for the new route immediately
    window.setTimeout(() => {
      void (async () => {
        setLoadingWeather(true);
        setWeatherError(null);
        try {
          const resp = await fetch('/api/weather', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              routeName: preset.name,
              distanceKm: preset.distanceKm,
              waypoints: preset.waypoints,
              rideDate,
              startHour,
              durationHours,
              outboundBearing: preset.outboundBearing,
              hasReturn: preset.hasReturn,
              thresholds,
              previousMetrics: null,
            }),
          });
          const data = (await resp.json()) as WeatherResponse & { error?: string };
          if (!resp.ok) throw new Error(data.error || 'Falha ao consultar APIs meteorológicas.');
          setWeather(data);
          await runGemini(data, `Troca de rota: ${preset.name}`);
        } catch (err) {
          setWeatherError(err instanceof Error ? err.message : 'Erro ao carregar rota.');
        } finally {
          setLoadingWeather(false);
        }
      })();
    }, 0);
  };

  const handleUpdateWaypoint = (idx: number, field: keyof Waypoint, raw: string) => {
    const next = waypoints.map((wp, i) => {
      if (i !== idx) return wp;
      if (field === 'lat' || field === 'lon' || field === 'kmMark') {
        const num = Number(raw);
        return { ...wp, [field]: Number.isFinite(num) ? num : wp[field] };
      }
      return { ...wp, [field]: raw };
    });
    setWaypoints(next);
    if (next.length >= 2) {
      const start = next[0];
      const end = next[next.length - 1];
      setOutboundBearing(calculateBearing(start.lat, start.lon, end.lat, end.lon));
    }
  };

  const selectedWpData = weather?.waypointsData[selectedWpIdx] || weather?.waypointsData[0];
  const windowHoursSet = useMemo(
    () => new Set((selectedWpData?.inWindow || []).map((p) => p.time)),
    [selectedWpData]
  );

  const verdictStyle =
    verdict?.veredito === 'Adiar'
      ? {
          text: 'text-[#B91C1C]',
          border: 'border-[#F2C6C6]',
          bg: 'bg-[#FEF7F7]',
          Icon: XCircle,
        }
      : verdict?.veredito === 'Atenção'
        ? {
            text: 'text-[#B45309]',
            border: 'border-[#F3D9B1]',
            bg: 'bg-[#FFFBF4]',
            Icon: AlertTriangle,
          }
        : {
            text: 'text-[#15803D]',
            border: 'border-[#BFE3C9]',
            bg: 'bg-[#F5FBF7]',
            Icon: CheckCircle2,
          };

  const compactJsonBytes = weather
    ? new TextEncoder().encode(JSON.stringify(weather.compactPayload)).length
    : 0;

  return (
    <div className="min-h-screen bg-[#F5F7F9] text-[#0F172A]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-[#DFE4EA] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
          <button
            type="button"
            onClick={() => setSection('painel')}
            className="font-display text-lg font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0 focus-visible:outline-none"
          >
            VentoSerra
          </button>

          <nav className="flex items-center gap-5 overflow-x-auto text-sm font-medium">
            {NAV_ITEMS.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none ${
                    active ? 'text-[#0F172A]' : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      className="absolute inset-x-0 -bottom-[13px] h-[2px] bg-[#0B5CAD]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              disabled={loadingWeather || loadingGemini}
              onClick={() => {
                setSection('painel');
                void refreshAll(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white hover:bg-[#094A8C] disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingWeather || loadingGemini ? 'animate-spin' : ''}`} />
              Atualizar análise
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 space-y-6">
        {/* Mandatory explicit safety disclaimer (flat surface, zero thick left stripe) */}
        <div className="flex items-start gap-3 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-4 py-2.5 text-xs text-[#475569]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong className="font-semibold text-[#0F172A]">Aviso de segurança:</strong> a análise com IA é apoio de planejamento. Em tempestade elétrica, rajadas severas ou chuva forte isolada, o radar ao vivo e os avisos oficiais (INMET / Defesa Civil) sempre prevalecem.
          </p>
        </div>

        {section === 'painel' && (
          <div className="space-y-6">
            {/* Route & ride window configuration bar */}
            <section className="rounded-xl border border-[#DFE4EA] bg-white p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="block text-xs font-medium text-[#475569] sm:col-span-2 lg:col-span-2">
                    Rota / pontos de controle
                    <select
                      value={selectedPresetId}
                      onChange={(e) => handleSelectPreset(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-[#CBD3DC] bg-[#F8FAFC] px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#0B5CAD] focus:outline-none"
                    >
                      {ROUTE_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.distanceKm} km)
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-xs font-medium text-[#475569]">
                    Data do pedal
                    <input
                      type="date"
                      value={rideDate}
                      onChange={(e) => setRideDate(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-[#CBD3DC] bg-[#F8FAFC] px-3 py-2 font-mono text-sm tabular-nums text-[#0F172A] focus:border-[#0B5CAD] focus:outline-none"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block text-xs font-medium text-[#475569]">
                      Saída
                      <select
                        value={startHour}
                        onChange={(e) => setStartHour(Number(e.target.value))}
                        className="mt-1.5 w-full rounded-lg border border-[#CBD3DC] bg-[#F8FAFC] px-2.5 py-2 font-mono text-sm tabular-nums text-[#0F172A] focus:border-[#0B5CAD] focus:outline-none"
                      >
                        {Array.from({ length: 24 }, (_, h) => (
                          <option key={h} value={h}>
                            {String(h).padStart(2, '0')}:00
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block text-xs font-medium text-[#475569]">
                      Duração
                      <select
                        value={durationHours}
                        onChange={(e) => setDurationHours(Number(e.target.value))}
                        className="mt-1.5 w-full rounded-lg border border-[#CBD3DC] bg-[#F8FAFC] px-2.5 py-2 font-mono text-sm tabular-nums text-[#0F172A] focus:border-[#0B5CAD] focus:outline-none"
                      >
                        {[2, 3, 4, 5, 6, 8].map((d) => (
                          <option key={d} value={d}>
                            {d} h
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setEditingWaypoints((v) => !v)}
                    className="rounded-lg border border-[#CBD3DC] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F5F7F9] whitespace-nowrap shrink-0"
                  >
                    {editingWaypoints ? 'Ocultar pontos' : 'Editar coordenadas'}
                  </button>
                  <button
                    type="button"
                    disabled={loadingWeather}
                    onClick={() => void refreshAll(false)}
                    className="rounded-lg border border-[#0B5CAD] bg-[#F0F7FF] px-3.5 py-2 text-xs font-medium text-[#0B5CAD] hover:bg-[#E1EFFE] disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    Coletar (delta)
                  </button>
                </div>
              </div>

              {/* Clean unboxed route metadata strip */}
              <div className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#64748B] tabular-nums">
                <span>{activePreset.region}</span>
                <span aria-hidden="true">·</span>
                <span>+{activePreset.elevationGainM} m altimetria</span>
                <span aria-hidden="true">·</span>
                <span>
                  Rumo ida {outboundBearing}° ({degToCardinal(outboundBearing)})
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {hasReturn
                    ? `Volta ${(outboundBearing + 180) % 360}° (${degToCardinal((outboundBearing + 180) % 360)})`
                    : 'Travessia só ida'}
                </span>
                {weather && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      Coleta {new Date(weather.fetchedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </>
                )}
              </div>

              {editingWaypoints && (
                <div className="mt-4 border-t border-[#E6EBF0] pt-4 space-y-3">
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    {waypoints.map((wp, idx) => (
                      <div key={wp.id} className="rounded-lg bg-[#F5F7F9] p-3 space-y-2">
                        <div className="flex items-center justify-between text-xs text-[#64748B]">
                          <span>{wp.role}</span>
                          <span className="font-mono">km {wp.kmMark}</span>
                        </div>
                        <input
                          type="text"
                          value={wp.label}
                          onChange={(e) => handleUpdateWaypoint(idx, 'label', e.target.value)}
                          className="w-full rounded border border-[#CBD3DC] bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                          aria-label={`Nome do trecho ${idx + 1}`}
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="number"
                            step="0.0001"
                            value={wp.lat}
                            onChange={(e) => handleUpdateWaypoint(idx, 'lat', e.target.value)}
                            className="w-full rounded border border-[#CBD3DC] bg-white px-2 py-1 font-mono text-[11px] tabular-nums"
                            aria-label={`Latitude ${wp.label}`}
                          />
                          <input
                            type="number"
                            step="0.0001"
                            value={wp.lon}
                            onChange={(e) => handleUpdateWaypoint(idx, 'lon', e.target.value)}
                            className="w-full rounded border border-[#CBD3DC] bg-white px-2 py-1 font-mono text-[11px] tabular-nums"
                            aria-label={`Longitude ${wp.label}`}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                    <label className="inline-flex items-center gap-2 text-[#334155]">
                      <input
                        type="checkbox"
                        checked={hasReturn}
                        onChange={(e) => setHasReturn(e.target.checked)}
                        className="accent-[#0B5CAD]"
                      />
                      Rota possui trecho de retorno de bike (desmarque para travessia só ida)
                    </label>
                    <label className="inline-flex items-center gap-2 text-[#334155]">
                      Rumo ida (°)
                      <input
                        type="number"
                        min={0}
                        max={359}
                        value={outboundBearing}
                        onChange={(e) => setOutboundBearing(((Number(e.target.value) || 0) % 360 + 360) % 360)}
                        className="w-20 rounded border border-[#CBD3DC] bg-white px-2 py-1 font-mono text-xs tabular-nums"
                      />
                    </label>
                  </div>
                </div>
              )}
            </section>

            {weatherError && (
              <div className="rounded-xl border border-[#F2C6C6] bg-[#FEF7F7] px-5 py-4 text-sm text-[#B91C1C]">
                Erro na coleta meteorológica: {weatherError}
              </div>
            )}

            {/* Dominant focal anchor: Gemini Executive Verdict */}
            <section
              className={`rounded-xl border p-6 transition-colors ${
                verdict ? `${verdictStyle.border} ${verdictStyle.bg}` : 'border-[#DFE4EA] bg-white'
              }`}
            >
              <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0 flex-1 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#64748B]">
                    <span>Parecer executivo pré-pedal</span>
                    {verdictMeta && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{verdictMeta.model}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{verdictMeta.payloadBytes} bytes</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {new Date(verdictMeta.analyzedAt).toLocaleTimeString('pt-BR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </>
                    )}
                  </div>

                  {loadingGemini ? (
                    <div className="space-y-2 py-1">
                      <div className="h-9 w-48 animate-pulse rounded bg-[#E2E8F0]" />
                      <div className="h-4 w-3/4 animate-pulse rounded bg-[#E2E8F0]" />
                    </div>
                  ) : verdict ? (
                    <>
                      <div className="flex items-center gap-3">
                        <verdictStyle.Icon className={`h-8 w-8 shrink-0 ${verdictStyle.text}`} aria-hidden="true" />
                        <h1 className={`text-3xl font-bold tracking-tight ${verdictStyle.text}`}>
                          {verdict.veredito}
                        </h1>
                      </div>
                      <p className="max-w-3xl text-[15px] leading-relaxed text-[#0F172A]">
                        {verdict.justificativa_curta}
                      </p>
                    </>
                  ) : geminiError ? (
                    <div className="space-y-1">
                      <h1 className="text-xl font-semibold text-[#B91C1C]">Parecer indisponível</h1>
                      <p className="text-sm text-[#475569]">{geminiError}</p>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <h1 className="text-xl font-semibold text-[#0F172A]">
                        {capabilities?.gemini === false
                          ? 'Gemini não configurado neste ambiente'
                          : 'Aguardando primeira análise'}
                      </h1>
                      <p className="text-sm text-[#475569]">
                        Os dados meteorológicos ao vivo continuam sendo coletados normalmente. Acione a análise quando desejar gerar o parecer.
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowPayload((s) => !s)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD3DC] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F5F7F9] whitespace-nowrap"
                  >
                    {showPayload ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    Payload compacto ({compactJsonBytes} B)
                  </button>
                </div>
              </div>

              {verdict && !loadingGemini && (
                <div className="mt-5 grid grid-cols-1 gap-5 border-t border-[#E2E8F0]/80 pt-5 md:grid-cols-2 lg:grid-cols-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                      <CloudLightning className="h-4 w-4 text-[#B91C1C]" aria-hidden="true" />
                      Tempestade e raios · {verdict.tempestade_e_raios.nivel_risco}
                    </div>
                    <p className="text-xs font-mono text-[#475569]">
                      Horário crítico: {verdict.tempestade_e_raios.horario_critico}
                    </p>
                    <p className="text-xs leading-relaxed text-[#334155]">
                      {verdict.tempestade_e_raios.orientacao_escape}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                      <Wind className="h-4 w-4 text-[#0B5CAD]" aria-hidden="true" />
                      Vento ida vs. volta
                    </div>
                    <p className="text-xs text-[#334155]">
                      <span className="font-medium">Mais pesado:</span> {verdict.vento_ida_volta.trecho_mais_pesado}
                    </p>
                    <p className="text-xs text-[#475569]">Ida: {verdict.vento_ida_volta.resumo_ida}</p>
                    <p className="text-xs text-[#475569]">Volta: {verdict.vento_ida_volta.resumo_volta}</p>
                    <p className="text-xs text-[#475569]">Rajadas: {verdict.vento_ida_volta.rajada_max_impacto}</p>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                      <Compass className="h-4 w-4 text-[#475569]" aria-hidden="true" />
                      Janela e solo
                    </div>
                    <p className="text-xs text-[#334155]">
                      <span className="font-medium">Janela sugerida:</span> {verdict.janela_sugerida}
                    </p>
                    <p className="text-xs text-[#475569]">{verdict.condicao_solo_trilha}</p>
                    <ul className="pt-1 space-y-1 text-xs text-[#334155]">
                      {verdict.checklist_seguranca.slice(0, 3).map((item, i) => (
                        <li key={i} className="leading-snug">
                          · {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {showPayload && weather && (
                <div className="mt-5 border-t border-[#E2E8F0] pt-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
                    <span>
                      Resumo compacto enviado ao Gemini (nunca JSON bruto) · Hash{' '}
                      <span className="font-mono">{weather.deltaEvaluation.snapshotHash}</span>
                    </span>
                    <span className="font-medium text-[#0F172A]">
                      Gatilho: {verdictMeta?.reason || weather.deltaEvaluation.reasons[0] || 'Cache mantido'}
                    </span>
                  </div>
                  <pre className="code-scroll max-h-64 overflow-auto rounded-lg bg-[#0F172A] p-4 font-mono text-[11px] leading-relaxed text-[#E2E8F0]">
                    {JSON.stringify(weather.compactPayload, null, 2)}
                  </pre>
                </div>
              )}
            </section>

            {/* Quiet data sources & active alerts strip */}
            {weather && (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-[#E2E8F0] py-2.5 text-xs text-[#475569]">
                {weather.sourceStatus.map((s) => (
                  <span key={s.name} className="inline-flex items-center gap-1.5" title={s.detail}>
                    <span className="font-medium text-[#0F172A]">{s.name}:</span>
                    <span
                      className={
                        s.state === 'ok'
                          ? 'text-[#15803D]'
                          : s.state === 'fallback'
                            ? 'text-[#B45309]'
                            : s.state === 'error'
                              ? 'text-[#B91C1C]'
                              : 'text-[#64748B]'
                      }
                    >
                      {s.state === 'ok'
                        ? `OK${s.latencyMs ? ` (${s.latencyMs}ms)` : ''}`
                        : s.state === 'fallback'
                          ? 'fallback'
                          : s.state === 'unconfigured'
                            ? 'opcional'
                            : 'erro'}
                    </span>
                  </span>
                ))}
              </div>
            )}

            {/* Official & derived storm/wind alerts */}
            {weather && weather.alerts.length > 0 && (
              <section className="rounded-xl border border-[#F3D9B1] bg-[#FFFBF4] p-4 space-y-2">
                <div className="text-xs font-semibold text-[#B45309]">
                  Alertas ativos na área ({weather.alerts.length})
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {weather.alerts.map((alert) => (
                    <div key={alert.id} className="text-xs leading-relaxed">
                      <div className="font-semibold text-[#0F172A]">
                        {alert.title}
                        <span className="font-normal text-[#64748B]"> · {alert.source} · {alert.severity}</span>
                      </div>
                      <p className="text-[#475569]">{alert.description}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Waypoint cards grid */}
            <section className="space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold text-[#0F172A]">Trechos da rota</h2>
                <span className="text-xs text-[#64748B]">
                  Selecione um trecho para inspecionar a linha do tempo horária
                </span>
              </div>

              {loadingWeather && !weather ? (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-56 animate-pulse rounded-xl border border-[#DFE4EA] bg-white p-5" />
                  ))}
                </div>
              ) : weather ? (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  {weather.waypointsData.map((wd, idx) => (
                    <WaypointCard
                      key={wd.waypoint.id}
                      data={wd}
                      outboundBearing={outboundBearing}
                      hasReturn={hasReturn}
                      isSelected={idx === selectedWpIdx}
                      onSelect={() => setSelectedWpIdx(idx)}
                    />
                  ))}
                </div>
              ) : null}
            </section>

            {/* Hourly timeline charts */}
            {selectedWpData && (
              <section className="space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-lg font-semibold text-[#0F172A]">
                    Linha do tempo — {selectedWpData.waypoint.label}
                  </h2>
                  <span className="text-xs text-[#64748B]">
                    Faixa sombreada indica a janela planejada ({weather?.compactPayload.rota.janela_local})
                  </span>
                </div>

                <TimelineCharts
                  points={selectedWpData.next12h}
                  waypointLabel={selectedWpData.waypoint.label}
                  hasReturn={hasReturn}
                  highlightHours={windowHoursSet}
                />
              </section>
            )}
            {/* Compact overview of Hortolândia neighbors + Sul capitals */}
            {citiesData && citiesData.cities.length > 0 && (
              <section className="rounded-xl border border-[#DFE4EA] bg-white p-5 space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-[#0F172A]">
                      Cidades monitoradas — Hortolândia, Campinas e Sul
                    </h2>
                    <p className="text-xs text-[#64748B]">
                      Resumo das próximas 6 horas em consulta única em lote ({citiesData.latencyMs} ms)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection('cidades')}
                    className="text-xs font-medium text-[#0B5CAD] hover:underline whitespace-nowrap"
                  >
                    Ver tabela completa (10)
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 tabular-nums">
                  {citiesData.cities.map((item) => {
                    const tone =
                      item.statusLevel === 'Alerta'
                        ? 'text-[#B91C1C]'
                        : item.statusLevel === 'Atenção'
                          ? 'text-[#B45309]'
                          : 'text-[#15803D]';
                    return (
                      <button
                        key={item.city.id}
                        type="button"
                        onClick={() => {
                          setRadarFocus({
                            label: `${item.city.name}, ${item.city.state}`,
                            lat: item.city.lat,
                            lon: item.city.lon,
                          });
                          setSection('radar');
                        }}
                        className={`rounded-lg border p-3 text-left transition-colors hover:border-[#0B5CAD] ${
                          item.city.isBase
                            ? 'border-[#BBD4F0] bg-[#F5F9FF]'
                            : 'border-[#E6EBF0] bg-[#FAFBFD]'
                        }`}
                      >
                        <div className="flex items-baseline justify-between gap-1">
                          <span className="text-xs font-semibold text-[#0F172A] truncate">
                            {item.city.name}
                          </span>
                          <span className="font-mono text-[10px] text-[#64748B] shrink-0">
                            {item.city.state}
                          </span>
                        </div>
                        <div className="mt-1 font-mono text-sm font-medium text-[#0F172A]">
                          {item.current.tempC.toFixed(0)}°C · {item.next6h.rainProbMaxPct}%
                        </div>
                        <div className="mt-0.5 flex items-center justify-between text-[11px] text-[#64748B]">
                          <span>raj. {item.next6h.gustMaxKmh.toFixed(0)} km/h</span>
                          <span className={`font-medium ${tone}`}>{item.statusLevel}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}

        {section === 'cidades' && (
          <CitiesView
            data={citiesData}
            loading={loadingCities}
            error={citiesError}
            onRefresh={() => void fetchCities()}
            onFocusRadar={(city: MonitoredCity) => {
              setRadarFocus({
                label: `${city.name}, ${city.state}`,
                lat: city.lat,
                lon: city.lon,
              });
              setSection('radar');
            }}
          />
        )}

        {section === 'radar' && (
          <RadarView
            waypoints={waypoints}
            routeName={activePreset.name}
            focusCenter={radarFocus}
            onClearFocus={() => setRadarFocus(null)}
          />
        )}

        {section === 'alertas' && (
          <AlertsView
            thresholds={thresholds}
            onChangeThresholds={setThresholds}
            weather={weather}
            verdict={verdict}
            routeName={activePreset.name}
            history={history}
            onClearHistory={() => setHistory([])}
            capabilities={capabilities}
          />
        )}

        {section === 'projeto' && <PiBlueprintView />}
      </main>

      <footer className="mx-auto mt-10 max-w-[1280px] border-t border-[#E2E8F0] px-4 py-5 text-xs text-[#64748B] sm:px-6 flex flex-wrap items-center justify-between gap-2">
        <span>VentoSerra · Dados meteorológicos ao vivo via Open-Meteo e avisos oficiais com fallback.</span>
        <span>Arquitetura de referência para Raspberry Pi 3B+ (1 GB RAM)</span>
      </footer>
    </div>
  );
}
