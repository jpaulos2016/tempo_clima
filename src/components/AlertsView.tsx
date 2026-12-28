import { useState } from 'react';
import { Download, Send, Trash2 } from 'lucide-react';
import type {
  Capabilities,
  DeltaThresholds,
  GeminiVerdict,
  HistoryEntry,
  WeatherResponse,
} from '../types';

interface AlertsViewProps {
  thresholds: DeltaThresholds;
  onChangeThresholds: (next: DeltaThresholds) => void;
  weather: WeatherResponse | null;
  verdict: GeminiVerdict | null;
  routeName: string;
  history: HistoryEntry[];
  onClearHistory: () => void;
  capabilities: Capabilities | null;
}

function buildTelegramMessage(
  routeName: string,
  weather: WeatherResponse | null,
  verdict: GeminiVerdict | null
): string {
  const v = verdict?.veredito ?? (weather && weather.deltaEvaluation.metrics.maxCapeJkg >= 1000 ? 'Atenção' : 'Go');
  const marker = v === 'Adiar' ? '[ADIAR]' : v === 'Atenção' ? '[ATENÇÃO]' : '[GO]';
  const janela = weather?.compactPayload.rota.janela_local ?? '--:--';
  const data = weather?.compactPayload.rota.data_pedal ?? '';
  const m = weather?.deltaEvaluation.metrics;

  const lines = [
    `<b>${marker} VentoSerra — ${escapeHtml(routeName)}</b>`,
    `Data: ${escapeHtml(data)} · Janela: ${escapeHtml(janela)}`,
    '',
  ];

  if (verdict) {
    lines.push(`<b>Resumo:</b> ${escapeHtml(verdict.justificativa_curta)}`);
    lines.push(`<b>Raios/Tempestade:</b> ${escapeHtml(verdict.tempestade_e_raios.nivel_risco)} (${escapeHtml(verdict.tempestade_e_raios.horario_critico)})`);
    lines.push(`<b>Escape:</b> ${escapeHtml(verdict.tempestade_e_raios.orientacao_escape)}`);
    lines.push(`<b>Vento mais pesado:</b> ${escapeHtml(verdict.vento_ida_volta.trecho_mais_pesado)}`);
  } else if (m) {
    lines.push(`Chuva máx.: ${m.maxRainProbPct}% (${m.maxRainMm} mm)`);
    lines.push(`Rajada máx.: ${m.maxGustKmh} km/h · CAPE: ${m.maxCapeJkg} J/kg`);
    lines.push(`Alertas ativos: ${m.alertCount}`);
  } else {
    lines.push('Nenhuma coleta carregada ainda.');
  }

  lines.push('');
  lines.push('<i>Apoio de planejamento: em tempestade elétrica, radar ao vivo e avisos oficiais prevalecem.</i>');
  return lines.join('\n');
}

function escapeHtml(s: string): string {
  return s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function AlertsView({
  thresholds,
  onChangeThresholds,
  weather,
  verdict,
  routeName,
  history,
  onClearHistory,
  capabilities,
}: AlertsViewProps) {
  const [sending, setSending] = useState(false);
  const [sendFeedback, setSendFeedback] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  const previewHtml = buildTelegramMessage(routeName, weather, verdict);

  const handleDispatch = async (ignoreCooldown: boolean) => {
    setSending(true);
    setSendError(null);
    setSendFeedback(null);
    try {
      const resp = await fetch('/api/telegram/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: previewHtml,
          verdict: verdict?.veredito ?? 'Atenção',
          cooldownMinutes: thresholds.cooldownMinutes,
          ignoreCooldown,
        }),
      });
      const json = (await resp.json()) as {
        sent?: boolean;
        configured?: boolean;
        blockedByCooldown?: boolean;
        note?: string;
        error?: string;
      };
      if (!resp.ok) {
        setSendError(json.error || 'Falha ao acionar endpoint de notificação.');
        return;
      }
      if (json.sent) {
        setSendFeedback('Alerta enviado ao Telegram com sucesso.');
      } else {
        setSendFeedback(json.note || 'Mensagem preparada em modo simulação.');
      }
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Erro de rede.');
    } finally {
      setSending(false);
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(history, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ventoserra-historico-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-[#0F172A]">
          Alertas Telegram e controle de cota
        </h2>
        <p className="mt-1 text-sm text-[#475569]">
          Regras que evitam chamadas desnecessárias à API do Gemini e controlam o cooldown anti-spam no bot do Telegram.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Delta trigger thresholds */}
        <section className="rounded-xl border border-[#DFE4EA] bg-white p-5">
          <h3 className="text-base font-semibold text-[#0F172A]">Gatilhos delta (cache inteligente)</h3>
          <p className="mt-1 text-xs text-[#64748B]">
            O coletor só chama o Gemini automaticamente quando pelo menos um desses limiares for ultrapassado.
          </p>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block text-xs font-medium text-[#334155]">
              Salto na prob. de chuva (%)
              <input
                type="number"
                min={5}
                max={60}
                value={thresholds.rainProbDeltaPct}
                onChange={(e) =>
                  onChangeThresholds({ ...thresholds, rainProbDeltaPct: Math.max(5, Number(e.target.value) || 15) })
                }
                className="mt-1.5 w-full rounded-lg border border-[#CBD3DC] bg-[#F8FAFC] px-3 py-2 font-mono text-sm tabular-nums text-[#0F172A] focus:border-[#0B5CAD] focus:outline-none"
              />
            </label>

            <label className="block text-xs font-medium text-[#334155]">
              Variação de rajada (km/h)
              <input
                type="number"
                min={3}
                max={30}
                value={thresholds.gustDeltaKmh}
                onChange={(e) =>
                  onChangeThresholds({ ...thresholds, gustDeltaKmh: Math.max(3, Number(e.target.value) || 8) })
                }
                className="mt-1.5 w-full rounded-lg border border-[#CBD3DC] bg-[#F8FAFC] px-3 py-2 font-mono text-sm tabular-nums text-[#0F172A] focus:border-[#0B5CAD] focus:outline-none"
              />
            </label>

            <label className="block text-xs font-medium text-[#334155]">
              Variação acumulado (mm)
              <input
                type="number"
                step="0.5"
                min={0.5}
                max={20}
                value={thresholds.rainMmDelta}
                onChange={(e) =>
                  onChangeThresholds({ ...thresholds, rainMmDelta: Math.max(0.5, Number(e.target.value) || 2) })
                }
                className="mt-1.5 w-full rounded-lg border border-[#CBD3DC] bg-[#F8FAFC] px-3 py-2 font-mono text-sm tabular-nums text-[#0F172A] focus:border-[#0B5CAD] focus:outline-none"
              />
            </label>

            <label className="block text-xs font-medium text-[#334155]">
              Limiar CAPE (risco elétrico J/kg)
              <input
                type="number"
                step="100"
                min={300}
                max={2500}
                value={thresholds.capeThresholdJkg}
                onChange={(e) =>
                  onChangeThresholds({ ...thresholds, capeThresholdJkg: Math.max(300, Number(e.target.value) || 800) })
                }
                className="mt-1.5 w-full rounded-lg border border-[#CBD3DC] bg-[#F8FAFC] px-3 py-2 font-mono text-sm tabular-nums text-[#0F172A] focus:border-[#0B5CAD] focus:outline-none"
              />
            </label>

            <label className="block text-xs font-medium text-[#334155] sm:col-span-2">
              Cooldown anti-spam do Telegram (minutos)
              <input
                type="number"
                min={5}
                max={360}
                value={thresholds.cooldownMinutes}
                onChange={(e) =>
                  onChangeThresholds({ ...thresholds, cooldownMinutes: Math.max(5, Number(e.target.value) || 60) })
                }
                className="mt-1.5 w-full rounded-lg border border-[#CBD3DC] bg-[#F8FAFC] px-3 py-2 font-mono text-sm tabular-nums text-[#0F172A] focus:border-[#0B5CAD] focus:outline-none"
              />
              <span className="mt-1 block text-[11px] font-normal text-[#64748B]">
                Exceção: escalada de severidade (ex.: Go → Adiar) ignora o cooldown automaticamente.
              </span>
            </label>
          </div>
        </section>

        {/* Telegram preview & test dispatch */}
        <section className="rounded-xl border border-[#DFE4EA] bg-white p-5 flex flex-col">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-[#0F172A]">Prévia do alerta Telegram</h3>
              <p className="mt-1 text-xs text-[#64748B]">
                {capabilities?.telegram
                  ? 'Bot configurado no servidor via variáveis de ambiente.'
                  : 'Modo prévia: defina TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID no servidor para envio real.'}
              </p>
            </div>
          </div>

          <pre className="mt-4 flex-1 overflow-x-auto whitespace-pre-wrap rounded-lg border border-[#E2E8F0] bg-[#0F172A] p-4 font-mono text-[12px] leading-relaxed text-[#E2E8F0]">
            {previewHtml}
          </pre>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={sending}
              onClick={() => void handleDispatch(false)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white hover:bg-[#094A8C] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              {sending ? 'Enviando…' : 'Testar alerta (com cooldown)'}
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={() => void handleDispatch(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-[#CBD3DC] bg-white px-4 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F5F7F9] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              Forçar envio
            </button>
          </div>

          {sendFeedback && (
            <p className="mt-3 text-xs text-[#0F172A]">{sendFeedback}</p>
          )}
          {sendError && (
            <p className="mt-3 text-xs text-[#B91C1C]">{sendError}</p>
          )}
        </section>
      </div>

      {/* Snapshot & decision history (mirrors SQLite on Raspberry Pi) */}
      <section className="rounded-xl border border-[#DFE4EA] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6EBF0] px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-[#0F172A]">Histórico local de coletas e decisões</h3>
            <p className="text-xs text-[#64748B]">
              Espelha as tabelas <span className="font-mono">weather_snapshots</span> e <span className="font-mono">ai_decisions</span> do SQLite na Raspberry Pi.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              disabled={!history.length}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD3DC] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F5F7F9] disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Exportar JSON
            </button>
            <button
              type="button"
              onClick={onClearHistory}
              disabled={!history.length}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD3DC] bg-white px-3 py-1.5 text-xs font-medium text-[#64748B] hover:text-[#B91C1C] disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Limpar
            </button>
          </div>
        </div>

        {history.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#64748B]">
            Nenhuma coleta registrada ainda nesta sessão. Atualize o painel para gravar o primeiro snapshot.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E6EBF0] text-[#64748B]">
                  <th className="px-5 py-3 font-medium">Horário</th>
                  <th className="px-4 py-3 font-medium">Rota / janela</th>
                  <th className="px-4 py-3 font-medium">Veredito</th>
                  <th className="px-4 py-3 font-medium text-right">Chuva máx.</th>
                  <th className="px-4 py-3 font-medium text-right">Rajada</th>
                  <th className="px-4 py-3 font-medium text-right">CAPE</th>
                  <th className="px-5 py-3 font-medium">Gatilho Gemini</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF2F5] tabular-nums">
                {history.map((h) => (
                  <tr key={h.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-5 py-3 font-mono text-[#475569] whitespace-nowrap">
                      {new Date(h.timestamp).toLocaleString('pt-BR', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="px-4 py-3 text-[#0F172A]">
                      <div className="font-medium">{h.routeName}</div>
                      <div className="text-[11px] text-[#64748B]">{h.rideWindow}</div>
                    </td>
                    <td className="px-4 py-3 font-semibold whitespace-nowrap">
                      <span
                        className={
                          h.verdict === 'Adiar'
                            ? 'text-[#B91C1C]'
                            : h.verdict === 'Atenção'
                              ? 'text-[#B45309]'
                              : h.verdict === 'Go'
                                ? 'text-[#15803D]'
                                : 'text-[#64748B]'
                        }
                      >
                        {h.verdict}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#0F172A] whitespace-nowrap">
                      {h.maxRainProbPct}% · {h.maxRainMm} mm
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#0F172A] whitespace-nowrap">
                      {h.maxGustKmh} km/h
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#0F172A] whitespace-nowrap">
                      {h.maxCapeJkg}
                    </td>
                    <td className="px-5 py-3 text-[#475569] max-w-[260px] truncate" title={h.triggerReasons.join(' · ')}>
                      {h.triggeredGemini ? `Acionado: ${h.triggerReasons[0] || 'Manual'}` : 'Cache mantido'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
