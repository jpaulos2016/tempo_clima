import { useEffect, useState } from 'react';
import { Play, Pause, RefreshCw } from 'lucide-react';
import type { RadarMeta, Waypoint } from '../types';

interface RadarViewProps {
  waypoints: Waypoint[];
  routeName: string;
  focusCenter?: { label: string; lat: number; lon: number } | null;
  onClearFocus?: () => void;
}

type WindyLayer = 'rain' | 'wind' | 'gust' | 'thunder' | 'clouds' | 'cape';

const WINDY_LAYERS: Array<{ id: WindyLayer; label: string }> = [
  { id: 'thunder', label: 'Tempestades' },
  { id: 'rain', label: 'Chuva' },
  { id: 'wind', label: 'Vento' },
  { id: 'gust', label: 'Rajadas' },
  { id: 'clouds', label: 'Nuvens' },
  { id: 'cape', label: 'CAPE' },
];

// Mercator helpers to place OSM + RainViewer tiles purely in browser (zero load on Pi 3B+)
function latLonToTile(lat: number, lon: number, zoom: number) {
  const n = Math.pow(2, zoom);
  const x = ((lon + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return { x, y };
}

export function RadarView({ waypoints, routeName, focusCenter, onClearFocus }: RadarViewProps) {
  const [mapMode, setMapMode] = useState<'windy' | 'rainviewer'>('windy');
  const [layer, setLayer] = useState<WindyLayer>('thunder');
  const [radarMeta, setRadarMeta] = useState<RadarMeta | null>(null);
  const [radarError, setRadarError] = useState<string | null>(null);
  const [loadingRadar, setLoadingRadar] = useState(false);
  const [frameIdx, setFrameIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [zoom, setZoom] = useState(8);

  const centerLat = focusCenter
    ? focusCenter.lat
    : waypoints.reduce((s, w) => s + w.lat, 0) / Math.max(1, waypoints.length);
  const centerLon = focusCenter
    ? focusCenter.lon
    : waypoints.reduce((s, w) => s + w.lon, 0) / Math.max(1, waypoints.length);
  const activeMapTitle = focusCenter ? focusCenter.label : routeName;

  const loadRadarMeta = async () => {
    setLoadingRadar(true);
    setRadarError(null);
    try {
      const resp = await fetch('/api/radar/meta');
      if (!resp.ok) throw new Error('Falha ao obter quadros do RainViewer.');
      const data = (await resp.json()) as RadarMeta;
      setRadarMeta(data);
      const total = data.past.length + data.nowcast.length;
      setFrameIdx(Math.max(0, total - 1));
    } catch (err) {
      setRadarError(err instanceof Error ? err.message : 'Radar indisponível.');
    } finally {
      setLoadingRadar(false);
    }
  };

  useEffect(() => {
    if (mapMode === 'rainviewer' && !radarMeta && !loadingRadar) {
      void loadRadarMeta();
    }
  }, [mapMode]);

  const allFrames = radarMeta ? [...radarMeta.past, ...radarMeta.nowcast] : [];

  useEffect(() => {
    if (!playing || allFrames.length < 2) return;
    const id = window.setInterval(() => {
      setFrameIdx((prev) => (prev + 1) % allFrames.length);
    }, 850);
    return () => window.clearInterval(id);
  }, [playing, allFrames.length]);

  const windyUrl = `https://embed.windy.com/embed.html?type=map&location=coordinates&metricRain=mm&metricTemp=%C2%B0C&metricWind=km%2Fh&zoom=10&overlay=${layer}&product=ecmwf&level=surface&lat=${centerLat.toFixed(4)}&lon=${centerLon.toFixed(4)}&message=true`;

  // Lightweight 3x2 OSM + RainViewer tile grid rendered in browser
  const centerTile = latLonToTile(centerLat, centerLon, zoom);
  const baseTileX = Math.floor(centerTile.x) - 1;
  const baseTileY = Math.floor(centerTile.y) - 1;
  const tiles: Array<{ tx: number; ty: number; col: number; row: number }> = [];
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      tiles.push({ tx: baseTileX + col, ty: baseTileY + row, col, row });
    }
  }
  const activeFrame = allFrames[frameIdx];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-[#0F172A]">
            Mapas e radar meteorológico
          </h2>
          <p className="mt-1 text-sm text-[#475569]">
            Camadas renderizadas diretamente no navegador para manter o uso de RAM e CPU da Raspberry Pi 3B+ próximo de zero.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-[#DFE4EA] bg-white p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setMapMode('windy')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              mapMode === 'windy' ? 'bg-[#0F172A] text-white' : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Windy (Camadas)
          </button>
          <button
            type="button"
            onClick={() => setMapMode('rainviewer')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              mapMode === 'rainviewer' ? 'bg-[#0F172A] text-white' : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            RainViewer (Tiles)
          </button>
        </div>
      </div>

      {mapMode === 'windy' ? (
        <div className="rounded-xl border border-[#DFE4EA] bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6EBF0] px-4 py-3">
            <div className="flex flex-wrap items-center gap-1">
              {WINDY_LAYERS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setLayer(l.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    layer === l.id
                      ? 'bg-[#0B5CAD] text-white'
                      : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-[#64748B]">
              <span>
                {activeMapTitle} · {centerLat.toFixed(3)}, {centerLon.toFixed(3)}
              </span>
              {focusCenter && onClearFocus && (
                <button
                  type="button"
                  onClick={onClearFocus}
                  className="font-sans font-medium text-[#0B5CAD] hover:underline whitespace-nowrap"
                >
                  Voltar à rota
                </button>
              )}
            </div>
          </div>

          <div className="relative h-[520px] w-full bg-[#E2E8F0]">
            <iframe
              key={`${layer}-${centerLat.toFixed(3)}-${centerLon.toFixed(3)}`}
              title={`Mapa Windy — ${layer}`}
              src={windyUrl}
              className="h-full w-full border-0"
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-[#DFE4EA] bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6EBF0] px-4 py-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                disabled={allFrames.length < 2}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0B5CAD] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#094A8C] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {playing ? 'Pausar' : 'Animar'}
              </button>
              <button
                type="button"
                onClick={() => void loadRadarMeta()}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD3DC] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F5F7F9] whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingRadar ? 'animate-spin' : ''}`} />
                Atualizar
              </button>
              <div className="flex items-center gap-1 ml-2">
                {[7, 8, 9].map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => setZoom(z)}
                    className={`rounded px-2 py-1 text-xs font-mono ${
                      zoom === z ? 'bg-[#0F172A] text-white' : 'text-[#475569] hover:bg-[#EFF2F5]'
                    }`}
                  >
                    Z{z}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-[#475569]">
              <span>
                {activeFrame
                  ? `${new Date(activeFrame.time * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} ${
                      frameIdx >= (radarMeta?.past.length ?? 0) ? '(projeção)' : '(radar real)'
                    }`
                  : loadingRadar
                    ? 'Carregando quadros…'
                    : 'Sem quadros'}
              </span>
              {focusCenter && onClearFocus && (
                <button
                  type="button"
                  onClick={onClearFocus}
                  className="font-sans font-medium text-[#0B5CAD] hover:underline whitespace-nowrap"
                >
                  Voltar à rota
                </button>
              )}
            </div>
          </div>

          {radarError ? (
            <div className="p-8 text-center text-sm text-[#B91C1C]">
              {radarError}
            </div>
          ) : (
            <div className="relative mx-auto w-full overflow-hidden bg-[#DCE4EC]" style={{ maxWidth: 768, aspectRatio: '3 / 2' }}>
              <div className="grid h-full w-full grid-cols-3 grid-rows-2">
                {tiles.map((tile) => (
                  <div key={`${tile.tx}-${tile.ty}`} className="relative overflow-hidden">
                    <img
                      src={`https://tile.openstreetmap.org/${zoom}/${tile.tx}/${tile.ty}.png`}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover select-none"
                    />
                    {radarMeta && activeFrame && (
                      <img
                        src={`${radarMeta.host}${activeFrame.path}/256/${zoom}/${tile.tx}/${tile.ty}/2/1_1.png`}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-70"
                      />
                    )}
                  </div>
                ))}
              </div>

              {/* SVG overlay plotting route waypoints or focused city */}
              <svg viewBox="0 0 768 512" className="pointer-events-none absolute inset-0 h-full w-full">
                {focusCenter && (() => {
                  const pt = latLonToTile(focusCenter.lat, focusCenter.lon, zoom);
                  const px = (pt.x - baseTileX) * 256;
                  const py = (pt.y - baseTileY) * 256;
                  return (
                    <g>
                      <circle cx={px} cy={py} r={7} fill="#B91C1C" stroke="#FFFFFF" strokeWidth={2} />
                      <rect x={px + 10} y={py - 11} width={Math.min(200, focusCenter.label.length * 7 + 14)} height={20} rx={4} fill="#0F172A" fillOpacity={0.9} />
                      <text x={px + 17} y={py + 3} className="fill-white text-[11px] font-medium">
                        {focusCenter.label}
                      </text>
                    </g>
                  );
                })()}
                {waypoints.map((wp, idx) => {
                  const pt = latLonToTile(wp.lat, wp.lon, zoom);
                  const px = (pt.x - baseTileX) * 256;
                  const py = (pt.y - baseTileY) * 256;
                  const next = waypoints[idx + 1];
                  const nextPt = next ? latLonToTile(next.lat, next.lon, zoom) : null;
                  return (
                    <g key={wp.id}>
                      {nextPt && (
                        <line
                          x1={px}
                          y1={py}
                          x2={(nextPt.x - baseTileX) * 256}
                          y2={(nextPt.y - baseTileY) * 256}
                          stroke="#0F172A"
                          strokeWidth={2.5}
                          strokeDasharray="6 4"
                        />
                      )}
                      <circle cx={px} cy={py} r={6} fill="#0B5CAD" stroke="#FFFFFF" strokeWidth={2} />
                      <rect x={px + 9} y={py - 11} width={Math.min(180, wp.label.length * 7 + 14)} height={20} rx={4} fill="#0F172A" fillOpacity={0.86} />
                      <text x={px + 16} y={py + 3} className="fill-white text-[11px] font-medium">
                        {wp.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}

          {allFrames.length > 0 && (
            <div className="flex items-center gap-3 border-t border-[#E6EBF0] px-4 py-3">
              <span className="text-xs text-[#64748B] whitespace-nowrap">Quadro</span>
              <input
                type="range"
                min={0}
                max={allFrames.length - 1}
                value={frameIdx}
                onChange={(e) => {
                  setPlaying(false);
                  setFrameIdx(Number(e.target.value));
                }}
                className="w-full accent-[#0B5CAD]"
              />
              <span className="font-mono text-xs tabular-nums text-[#475569] whitespace-nowrap">
                {frameIdx + 1}/{allFrames.length}
              </span>
            </div>
          )}
        </div>
      )}

      <p className="text-xs text-[#64748B]">
        Dica de campo: em caso de nuvem escura, trovões próximos ou ausência de sinal, abandone trechos de crista imediatamente. Camadas de radar podem ter atraso de 5 a 15 minutos em relação à célula real.
      </p>
    </div>
  );
}
