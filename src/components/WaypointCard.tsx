import { degToCardinal, describeHeadwind } from '../lib/routes';
import type { WaypointForecast } from '../types';

interface WaypointCardProps {
  data: WaypointForecast;
  outboundBearing: number;
  hasReturn: boolean;
  isSelected: boolean;
  onSelect: () => void;
}

export function WaypointCard({ data, outboundBearing, hasReturn, isSelected, onSelect }: WaypointCardProps) {
  const { waypoint, summary } = data;
  const idaDesc = describeHeadwind(summary.headwindIdaAvgKmh);
  const voltaDesc = describeHeadwind(summary.headwindVoltaAvgKmh);
  const hasStorm = summary.stormHours.length > 0 || summary.capeMaxJkg >= 800;

  // Arrow points in the direction wind flows TO (windDirDominantDeg + 180)
  const windBlowingToDeg = (summary.windDirDominantDeg + 180) % 360;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`group flex w-full flex-col rounded-xl border bg-white p-5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B5CAD] ${
        isSelected
          ? 'border-[#0B5CAD] bg-[#F8FBFF]'
          : 'border-[#DFE4EA] hover:border-[#B6C2CF]'
      }`}
    >
      {/* Clean unboxed metadata kicker */}
      <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-[#64748B]">
        <span className="truncate">
          {waypoint.role}
          <span aria-hidden="true"> · </span>
          km {waypoint.kmMark}
          {waypoint.altitudeM ? (
            <>
              <span aria-hidden="true"> · </span>
              {waypoint.altitudeM} m
            </>
          ) : null}
        </span>
        {hasStorm && (
          <span className="font-medium text-[#B91C1C] whitespace-nowrap shrink-0">
            Risco elétrico
          </span>
        )}
      </div>

      {/* Primary title */}
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[17px] font-semibold leading-tight text-[#0F172A]">
            {waypoint.label}
          </h3>
          <p className="mt-0.5 text-xs text-[#475569]">{summary.dominantWeatherLabel}</p>
        </div>

        {/* Compact vector compass: route bearing (blue) vs wind flow (slate) */}
        <svg
          width={48}
          height={48}
          viewBox="0 0 48 48"
          className="shrink-0"
          aria-label={`Rumo da rota ${outboundBearing}°, vento vindo de ${degToCardinal(summary.windDirDominantDeg)}`}
        >
          <circle cx="24" cy="24" r="21" fill="#F5F7F9" stroke="#CBD3DC" strokeWidth="1" />
          <text x="24" y="9" textAnchor="middle" className="fill-[#64748B] font-mono text-[7px]">N</text>
          {/* Outbound bearing axis */}
          <g transform={`rotate(${outboundBearing} 24 24)`}>
            <line x1="24" y1="36" x2="24" y2="12" stroke="#0B5CAD" strokeWidth="1.5" strokeDasharray="2 2" />
            <polygon points="24,10 21,15 27,15" fill="#0B5CAD" />
          </g>
          {/* Wind blowing direction arrow */}
          <g transform={`rotate(${windBlowingToDeg} 24 24)`}>
            <line x1="24" y1="35" x2="24" y2="15" stroke="#0F172A" strokeWidth="2.2" strokeLinecap="round" />
            <polygon points="24,11 20.5,17 27.5,17" fill="#0F172A" />
          </g>
        </svg>
      </div>

      {/* Dense tabular telemetry grid separated by hairline */}
      <div className="grid grid-cols-3 gap-x-3 gap-y-2.5 border-t border-[#E6EBF0] pt-3.5 text-xs tabular-nums">
        <div>
          <div className="text-[#64748B]">Temp.</div>
          <div className="mt-0.5 font-mono text-[13px] font-medium text-[#0F172A]">
            {summary.tempMinC.toFixed(0)}–{summary.tempMaxC.toFixed(0)}°C
          </div>
        </div>
        <div>
          <div className="text-[#64748B]">Chuva</div>
          <div className="mt-0.5 font-mono text-[13px] font-medium text-[#0F172A]">
            {summary.rainTotalMm.toFixed(1)} mm · {summary.rainProbMaxPct}%
          </div>
        </div>
        <div>
          <div className="text-[#64748B]">Rajada</div>
          <div
            className={`mt-0.5 font-mono text-[13px] font-medium ${
              summary.gustMaxKmh >= 45
                ? 'text-[#B91C1C]'
                : summary.gustMaxKmh >= 35
                  ? 'text-[#B45309]'
                  : 'text-[#0F172A]'
            }`}
          >
            {summary.gustMaxKmh.toFixed(0)} km/h
          </div>
        </div>
        <div>
          <div className="text-[#64748B]">Vento ({degToCardinal(summary.windDirDominantDeg)})</div>
          <div className="mt-0.5 font-mono text-[13px] font-medium text-[#0F172A]">
            {summary.windAvgKmh.toFixed(0)} km/h
          </div>
        </div>
        <div>
          <div className="text-[#64748B]">CAPE máx.</div>
          <div
            className={`mt-0.5 font-mono text-[13px] font-medium ${
              summary.capeMaxJkg >= 1200
                ? 'text-[#B91C1C]'
                : summary.capeMaxJkg >= 800
                  ? 'text-[#B45309]'
                  : 'text-[#0F172A]'
            }`}
          >
            {summary.capeMaxJkg} J/kg
          </div>
        </div>
        <div>
          <div className="text-[#64748B]">Nuvens / hPa</div>
          <div className="mt-0.5 font-mono text-[13px] font-medium text-[#0F172A]">
            {summary.cloudAvgPct}% · {summary.pressureMinHpa}
          </div>
        </div>
      </div>

      {/* Outbound vs Return wind impact */}
      <div className="mt-3.5 border-t border-[#E6EBF0] pt-3 text-xs space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#64748B]">Ida ({outboundBearing}°)</span>
          <span
            className={`font-medium tabular-nums ${
              idaDesc.tone === 'contra'
                ? 'text-[#B45309]'
                : idaDesc.tone === 'favor'
                  ? 'text-[#15803D]'
                  : 'text-[#475569]'
            }`}
          >
            {idaDesc.label}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#64748B]">
            {hasReturn ? `Volta (${(outboundBearing + 180) % 360}°)` : 'Retorno'}
          </span>
          <span
            className={`font-medium tabular-nums ${
              !hasReturn
                ? 'text-[#64748B]'
                : voltaDesc.tone === 'contra'
                  ? 'text-[#B45309]'
                  : voltaDesc.tone === 'favor'
                    ? 'text-[#15803D]'
                    : 'text-[#475569]'
            }`}
          >
            {hasReturn ? voltaDesc.label : 'Rota só ida (sem retorno)'}
          </span>
        </div>
      </div>
    </button>
  );
}
