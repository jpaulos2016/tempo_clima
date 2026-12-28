import type { HourlyPoint } from '../types';

interface TimelineChartsProps {
  points: HourlyPoint[];
  waypointLabel: string;
  hasReturn: boolean;
  highlightHours: Set<string>;
}

export function TimelineCharts({ points, waypointLabel, hasReturn, highlightHours }: TimelineChartsProps) {
  if (!points.length) {
    return (
      <div className="rounded-xl border border-[#DFE4EA] bg-white p-6 text-sm text-[#64748B]">
        Sem dados horários disponíveis para este trecho.
      </div>
    );
  }

  const width = 760;
  const height = 188;
  const padL = 38;
  const padR = 36;
  const padT = 18;
  const padB = 34;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const stepX = points.length > 1 ? innerW / (points.length - 1) : innerW;

  // Rain & storm chart scales
  const maxMm = Math.max(4, ...points.map((p) => p.precipMm * 1.25));
  const xAt = (i: number) => padL + i * stepX;
  const yPct = (pct: number) => padT + innerH - (Math.min(100, Math.max(0, pct)) / 100) * innerH;
  const yMm = (mm: number) => padT + innerH - (Math.min(maxMm, Math.max(0, mm)) / maxMm) * innerH;

  const probLine = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yPct(p.precipProbPct).toFixed(1)}`).join(' ');
  const probArea = `${probLine} L ${xAt(points.length - 1).toFixed(1)} ${(padT + innerH).toFixed(1)} L ${xAt(0).toFixed(1)} ${(padT + innerH).toFixed(1)} Z`;

  // Wind & gusts chart scales
  const maxWind = Math.max(30, ...points.map((p) => Math.max(p.gustKmh, p.windKmh) * 1.15));
  const yWind = (v: number) => padT + innerH - (Math.min(maxWind, Math.max(0, v)) / maxWind) * innerH;
  const windPath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yWind(p.windKmh).toFixed(1)}`).join(' ');
  const gustPath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yWind(p.gustKmh).toFixed(1)}`).join(' ');

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {/* Rain + Electrical risk timeline */}
      <div className="rounded-xl border border-[#DFE4EA] bg-white p-5">
        <div className="mb-3 flex items-baseline justify-between gap-4">
          <div>
            <h3 className="text-[15px] font-semibold text-[#0F172A]">Chuva e risco convectivo</h3>
            <p className="text-xs text-[#64748B]">
              {waypointLabel} · Probabilidade (%) e volume horário (mm)
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-[#64748B] whitespace-nowrap">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-sm bg-[#0B5CAD]" aria-hidden="true" />
              mm/h
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3 bg-[#0284C7]" aria-hidden="true" />
              prob %
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#B91C1C]" aria-hidden="true" />
              raio
            </span>
          </div>
        </div>

        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto" role="img" aria-label={`Linha do tempo de chuva em ${waypointLabel}`}>
          {/* Ride window band */}
          {points.map((p, i) => {
            if (!highlightHours.has(p.time)) return null;
            const bw = Math.max(12, stepX * 0.96);
            return (
              <rect
                key={`win-r-${p.time}`}
                x={Math.max(padL - 8, xAt(i) - bw / 2)}
                y={padT}
                width={bw}
                height={innerH}
                fill="#0B5CAD"
                fillOpacity={0.055}
              />
            );
          })}

          {/* Horizontal gridlines */}
          {[0, 50, 100].map((pct) => (
            <g key={pct}>
              <line x1={padL} y1={yPct(pct)} x2={width - padR} y2={yPct(pct)} stroke="#E2E8F0" strokeDasharray={pct === 0 ? undefined : '3 3'} />
              <text x={padL - 6} y={yPct(pct) + 4} textAnchor="end" className="fill-[#64748B] font-mono text-[10px]">
                {pct}%
              </text>
            </g>
          ))}
          {[0, maxMm / 2, maxMm].map((mm, idx) => (
            <text key={idx} x={width - padR + 6} y={yMm(mm) + 4} textAnchor="start" className="fill-[#0B5CAD] font-mono text-[10px]">
              {mm.toFixed(0)}mm
            </text>
          ))}

          {/* Rain mm bars */}
          {points.map((p, i) => {
            const barH = padT + innerH - yMm(p.precipMm);
            if (barH <= 0.5) return null;
            return (
              <rect
                key={`bar-${p.time}`}
                x={xAt(i) - 8}
                y={yMm(p.precipMm)}
                width={16}
                height={barH}
                rx={2}
                fill="#0B5CAD"
                fillOpacity={0.78}
              />
            );
          })}

          {/* Probability curve */}
          <path d={probArea} fill="#0284C7" fillOpacity={0.08} />
          <path d={probLine} fill="none" stroke="#0284C7" strokeWidth={2} strokeLinejoin="round" />

          {/* Storm markers & labels */}
          {points.map((p, i) => (
            <g key={`pt-r-${p.time}`}>
              {p.isStormRisk && (
                <circle cx={xAt(i)} cy={padT + 8} r={4} fill="#B91C1C" stroke="#FFFFFF" strokeWidth={1.5}>
                  <title>{`${p.hourLabel}: Risco elétrico (CAPE ${p.capeJkg} J/kg)`}</title>
                </circle>
              )}
              <circle cx={xAt(i)} cy={yPct(p.precipProbPct)} r={2.5} fill="#FFFFFF" stroke="#0284C7" strokeWidth={1.5}>
                <title>{`${p.hourLabel}: ${p.precipProbPct}% · ${p.precipMm} mm · CAPE ${p.capeJkg} J/kg`}</title>
              </circle>
              <text
                x={xAt(i)}
                y={height - 12}
                textAnchor="middle"
                className={`font-mono text-[10px] ${highlightHours.has(p.time) ? 'fill-[#0F172A] font-semibold' : 'fill-[#64748B]'}`}
              >
                {p.hourLabel.slice(0, 2)}h
              </text>
            </g>
          ))}
        </svg>
      </div>

      {/* Wind + Gusts timeline */}
      <div className="rounded-xl border border-[#DFE4EA] bg-white p-5">
        <div className="mb-3 flex items-baseline justify-between gap-4">
          <div>
            <h3 className="text-[15px] font-semibold text-[#0F172A]">Vento médio e rajadas</h3>
            <p className="text-xs text-[#64748B]">
              {waypointLabel} · {hasReturn ? 'Proa na ida vs. volta (km/h)' : 'Rota só ida (km/h)'}
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-[#64748B] whitespace-nowrap">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3 bg-[#0F172A]" aria-hidden="true" />
              médio
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3 border-t-2 border-dashed border-[#B45309]" aria-hidden="true" />
              rajada
            </span>
          </div>
        </div>

        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto" role="img" aria-label={`Linha do tempo de vento em ${waypointLabel}`}>
          {points.map((p, i) => {
            if (!highlightHours.has(p.time)) return null;
            const bw = Math.max(12, stepX * 0.96);
            return (
              <rect
                key={`win-w-${p.time}`}
                x={Math.max(padL - 8, xAt(i) - bw / 2)}
                y={padT}
                width={bw}
                height={innerH}
                fill="#0B5CAD"
                fillOpacity={0.055}
              />
            );
          })}

          {[0, maxWind / 2, maxWind].map((wVal, idx) => (
            <g key={idx}>
              <line x1={padL} y1={yWind(wVal)} x2={width - padR} y2={yWind(wVal)} stroke="#E2E8F0" strokeDasharray={idx === 0 ? undefined : '3 3'} />
              <text x={padL - 6} y={yWind(wVal) + 4} textAnchor="end" className="fill-[#64748B] font-mono text-[10px]">
                {Math.round(wVal)}
              </text>
            </g>
          ))}
          <text x={width - padR + 6} y={padT + 4} className="fill-[#64748B] font-mono text-[10px]">km/h</text>

          {/* Threshold line at 40 km/h gusts if within range */}
          {maxWind >= 40 && (
            <line x1={padL} y1={yWind(40)} x2={width - padR} y2={yWind(40)} stroke="#B91C1C" strokeOpacity={0.35} strokeDasharray="4 4" />
          )}

          <path d={gustPath} fill="none" stroke="#B45309" strokeWidth={2} strokeDasharray="5 3" strokeLinejoin="round" />
          <path d={windPath} fill="none" stroke="#0F172A" strokeWidth={2} strokeLinejoin="round" />

          {points.map((p, i) => {
            const idaStr = p.headwindIdaKmh > 0 ? `contra ${p.headwindIdaKmh}` : `favor ${Math.abs(p.headwindIdaKmh)}`;
            return (
              <g key={`pt-w-${p.time}`}>
                <circle cx={xAt(i)} cy={yWind(p.gustKmh)} r={2.5} fill="#B45309">
                  <title>{`${p.hourLabel}: Rajada ${p.gustKmh} km/h · Vento ${p.windKmh} km/h (${idaStr} km/h na ida)`}</title>
                </circle>
                <circle cx={xAt(i)} cy={yWind(p.windKmh)} r={2.5} fill="#0F172A">
                  <title>{`${p.hourLabel}: Vento ${p.windKmh} km/h (${p.windDirDeg}°)`}</title>
                </circle>
                <text
                  x={xAt(i)}
                  y={height - 12}
                  textAnchor="middle"
                  className={`font-mono text-[10px] ${highlightHours.has(p.time) ? 'fill-[#0F172A] font-semibold' : 'fill-[#64748B]'}`}
                >
                  {p.hourLabel.slice(0, 2)}h
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
