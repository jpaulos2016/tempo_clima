import { useState } from 'react';
import { RefreshCw, MapPin } from 'lucide-react';
import { degToCardinal } from '../lib/routes';
import type { CitiesBatchResponse, CityForecast, MonitoredCity } from '../types';

interface CitiesViewProps {
  data: CitiesBatchResponse | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onFocusRadar: (city: MonitoredCity) => void;
}

type GroupFilter = 'todos' | 'SP' | 'Sul';

export function CitiesView({ data, loading, error, onRefresh, onFocusRadar }: CitiesViewProps) {
  const [filter, setFilter] = useState<GroupFilter>('todos');

  const cities = data?.cities || [];
  const filtered = filter === 'todos' ? cities : cities.filter((c) => c.city.group === filter);
  const spCities = cities.filter((c) => c.city.group === 'SP');
  const sulCities = cities.filter((c) => c.city.group === 'Sul');
  const baseCity = cities.find((c) => c.city.isBase);

  const renderGroupSection = (title: string, subtitle: string, list: CityForecast[]) => {
    if (list.length === 0) return null;
    return (
      <section className="rounded-xl border border-[#DFE4EA] bg-white overflow-hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#E6EBF0] px-5 py-3.5">
          <div>
            <h3 className="text-base font-semibold text-[#0F172A]">{title}</h3>
            <p className="text-xs text-[#64748B]">{subtitle}</p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#64748B]">
            {list.length} {list.length === 1 ? 'cidade' : 'cidades'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6EBF0] bg-[#FAFBFD] text-[#64748B]">
                <th className="px-5 py-3 font-medium">Cidade</th>
                <th className="px-4 py-3 font-medium">Condição atual</th>
                <th className="px-4 py-3 font-medium text-right">Temp. / sens.</th>
                <th className="px-4 py-3 font-medium text-right">Chuva (6 h)</th>
                <th className="px-4 py-3 font-medium text-right">Vento / rajada</th>
                <th className="px-4 py-3 font-medium text-right">CAPE máx.</th>
                <th className="px-4 py-3 font-medium text-right">Pressão</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium text-right">Mapa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFF2F5] tabular-nums">
              {list.map((item) => {
                const { city, current, next6h, statusLevel } = item;
                const statusClass =
                  statusLevel === 'Alerta'
                    ? 'text-[#B91C1C]'
                    : statusLevel === 'Atenção'
                      ? 'text-[#B45309]'
                      : 'text-[#15803D]';
                return (
                  <tr
                    key={city.id}
                    className={`transition-colors hover:bg-[#F8FAFC] ${city.isBase ? 'bg-[#F5F9FF]' : ''}`}
                  >
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <div className="font-semibold text-[#0F172A]">
                        {city.name}, {city.state}
                      </div>
                      <div className="text-[11px] text-[#64748B]">
                        {city.isBase ? 'Cidade base · ' : ''}
                        <span className="font-mono">{city.altitudeM} m</span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-[#334155]">
                      <div>{current.weatherLabel}</div>
                      {next6h.stormHours.length > 0 && (
                        <div className="text-[11px] text-[#B91C1C]">
                          Risco elétrico: {next6h.stormHours.join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-[#0F172A] whitespace-nowrap">
                      <div>{current.tempC.toFixed(1)}°C</div>
                      <div className="text-[11px] text-[#64748B]">sens. {current.apparentTempC.toFixed(1)}°</div>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono whitespace-nowrap">
                      <div className={next6h.rainTotalMm >= 10 ? 'font-semibold text-[#B91C1C]' : 'text-[#0F172A]'}>
                        {next6h.rainTotalMm.toFixed(1)} mm
                      </div>
                      <div className="text-[11px] text-[#64748B]">máx. {next6h.rainProbMaxPct}%</div>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono whitespace-nowrap">
                      <div className={next6h.gustMaxKmh >= 40 ? 'font-semibold text-[#B45309]' : 'text-[#0F172A]'}>
                        {current.windKmh.toFixed(0)} · raj. {next6h.gustMaxKmh.toFixed(0)} km/h
                      </div>
                      <div className="text-[11px] text-[#64748B]">
                        {degToCardinal(current.windDirDeg)} ({current.windDirDeg}°)
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono whitespace-nowrap">
                      <span
                        className={
                          next6h.capeMaxJkg >= 1200
                            ? 'font-semibold text-[#B91C1C]'
                            : next6h.capeMaxJkg >= 800
                              ? 'font-semibold text-[#B45309]'
                              : 'text-[#0F172A]'
                        }
                      >
                        {next6h.capeMaxJkg} J/kg
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-[#475569] whitespace-nowrap">
                      {current.pressureHpa} hPa
                    </td>
                    <td className="px-4 py-3.5 font-semibold whitespace-nowrap">
                      <span className={statusClass}>{statusLevel}</span>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onFocusRadar(city)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#CBD3DC] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0F172A] hover:border-[#0B5CAD] hover:text-[#0B5CAD] transition-colors"
                      >
                        <MapPin className="h-3 w-3" />
                        Ver radar
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-[#0F172A]">
            Monitoramento regional e capitais
          </h2>
          <p className="mt-1 text-sm text-[#475569]">
            Base em Hortolândia (SP) com cidades vizinhas da região de Campinas, São Paulo capital e comparativo com Curitiba, Florianópolis e Porto Alegre em uma única consulta em lote.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={onRefresh}
          className="inline-flex items-center gap-2 rounded-lg border border-[#CBD3DC] bg-white px-4 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F5F7F9] disabled:opacity-60 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Atualizar cidades
        </button>
      </div>

      {/* Base highlight & summary metadata */}
      {baseCity && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-[#DFE4EA] bg-white px-5 py-3.5 text-xs text-[#475569] tabular-nums">
          <span className="font-semibold text-[#0F172A]">
            Hortolândia (SP): {baseCity.current.tempC.toFixed(1)}°C · {baseCity.current.weatherLabel}
          </span>
          <span aria-hidden="true">·</span>
          <span>Rajada máx. 6 h: {baseCity.next6h.gustMaxKmh.toFixed(0)} km/h</span>
          <span aria-hidden="true">·</span>
          <span>Chuva 6 h: {baseCity.next6h.rainTotalMm.toFixed(1)} mm ({baseCity.next6h.rainProbMaxPct}%)</span>
          {data && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[#64748B]">
                Coleta em lote ({data.latencyMs} ms) · {new Date(data.fetchedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
              </span>
            </>
          )}
        </div>
      )}

      {/* Filter control */}
      <div className="flex items-center gap-1 rounded-lg border border-[#DFE4EA] bg-white p-1 w-fit">
        <button
          type="button"
          onClick={() => setFilter('todos')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
            filter === 'todos' ? 'bg-[#0F172A] text-white' : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          Todas ({cities.length || 10})
        </button>
        <button
          type="button"
          onClick={() => setFilter('SP')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
            filter === 'SP' ? 'bg-[#0F172A] text-white' : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          Campinas e SP ({spCities.length || 7})
        </button>
        <button
          type="button"
          onClick={() => setFilter('Sul')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
            filter === 'Sul' ? 'bg-[#0F172A] text-white' : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          Fora de SP — Sul ({sulCities.length || 3})
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-[#F2C6C6] bg-[#FEF7F7] px-5 py-4 text-sm text-[#B91C1C]">
          Erro ao consultar cidades: {error}
        </div>
      )}

      {loading && cities.length === 0 ? (
        <div className="h-72 animate-pulse rounded-xl border border-[#DFE4EA] bg-white" />
      ) : (
        <div className="space-y-5">
          {(filter === 'todos' || filter === 'SP') &&
            renderGroupSection(
              'Região de Campinas e São Paulo (SP)',
              'Hortolândia (base), Campinas, Sumaré, Americana, Monte Mor, Piracicaba e São Paulo capital',
              filtered.filter((c) => c.city.group === 'SP')
            )}

          {(filter === 'todos' || filter === 'Sul') &&
            renderGroupSection(
              'Outras capitais monitoradas (Sul)',
              'Curitiba (PR), Florianópolis (SC) e Porto Alegre (RS)',
              filtered.filter((c) => c.city.group === 'Sul')
            )}
        </div>
      )}

      <p className="text-xs text-[#64748B]">
        Dica de arquitetura: na Raspberry Pi 3B+, todas as 10 cidades são consultadas em uma única requisição HTTP em lote para economizar banda, memória e chamadas ao provedor.
      </p>
    </div>
  );
}
