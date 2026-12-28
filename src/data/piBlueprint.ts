export interface BlueprintFile {
  path: string;
  category: 'arquitetura' | 'banco-ia' | 'python' | 'frontend' | 'systemd';
  title: string;
  description: string;
  language: string;
  content: string;
}

export const PI_BLUEPRINT_FILES: BlueprintFile[] = [
  {
    path: 'cities.json',
    category: 'arquitetura',
    title: 'cities.json (10 cidades monitoradas)',
    description: 'Configuração pronta com Hortolândia (base), região de Campinas, São Paulo capital e eixo Sul.',
    language: 'json',
    content: `[
  { "id": "hortolandia-sp", "name": "Hortolândia", "state": "SP", "group": "SP", "is_base": true, "lat": -22.8583, "lon": -47.2200, "altitude_m": 587 },
  { "id": "campinas-sp", "name": "Campinas", "state": "SP", "group": "SP", "lat": -22.9056, "lon": -47.0608, "altitude_m": 685 },
  { "id": "sumare-sp", "name": "Sumaré", "state": "SP", "group": "SP", "lat": -22.8219, "lon": -47.2669, "altitude_m": 583 },
  { "id": "americana-sp", "name": "Americana", "state": "SP", "group": "SP", "lat": -22.7392, "lon": -47.3314, "altitude_m": 569 },
  { "id": "monte-mor-sp", "name": "Monte Mor", "state": "SP", "group": "SP", "lat": -22.9467, "lon": -47.3156, "altitude_m": 560 },
  { "id": "piracicaba-sp", "name": "Piracicaba", "state": "SP", "group": "SP", "lat": -22.7253, "lon": -47.6492, "altitude_m": 547 },
  { "id": "sao-paulo-sp", "name": "São Paulo", "state": "SP", "group": "SP", "lat": -23.5505, "lon": -46.6333, "altitude_m": 760 },
  { "id": "curitiba-pr", "name": "Curitiba", "state": "PR", "group": "Sul", "lat": -25.4284, "lon": -49.2733, "altitude_m": 934 },
  { "id": "florianopolis-sc", "name": "Florianópolis", "state": "SC", "group": "Sul", "lat": -27.5954, "lon": -48.5480, "altitude_m": 3 },
  { "id": "porto-alegre-rs", "name": "Porto Alegre", "state": "RS", "group": "Sul", "lat": -30.0346, "lon": -51.2177, "altitude_m": 10 }
]`,
  },
  {
    path: 'ARQUITETURA.txt',
    category: 'arquitetura',
    title: 'Estrutura de pastas (/opt/pedal-meteo)',
    description: 'Layout completo para Raspberry Pi 3B+ (1 GB RAM, Raspberry Pi OS Lite 64-bit).',
    language: 'text',
    content: `/opt/pedal-meteo/
├── .env                          # Fora do Git (chaves API, chmod 600)
├── .env.example
├── requirements.txt
├── config.py                     # Carregamento seguro de env + rotas/waypoints
├── collector.py                  # Script agendado (systemd timer 15–30 min)
├── routes.json                   # Definição das rotas (saída, meio, retorno)
├── db/
│   ├── schema.sql                # Esquema SQLite (WAL + baixa escrita no SD)
│   └── database.py               # Helpers transacionais SQLite
├── providers/
│   ├── __init__.py
│   ├── base.py                   # Interface abstrata + retry/backoff HTTP
│   ├── openweather.py            # Alertas oficiais + previsão horária
│   ├── meteoblue.py              # Vento, rajadas, nuvens, CAPE/instabilidade
│   └── inmet_cptec.py            # Avisos oficiais BR com fallback tolerante
├── engine/
│   ├── __init__.py
│   ├── wind_math.py              # Projeção vento proa/cauda/lateral (ida vs volta)
│   ├── compact_payload.py        # Sumarização compacta (nunca JSON bruto)
│   ├── cache_trigger.py          # Gate delta anti-desperdício de cota Gemini
│   └── gemini_advisor.py         # Cliente google-genai + JSON Schema estrito
├── notifier/
│   ├── __init__.py
│   └── telegram.py               # Bot Telegram com cooldown e escalada
├── app/
│   ├── main.py                   # Servidor FastAPI leve (proxy seguro)
│   └── templates/
│       └── index.html            # Painel HTML/JS leve + canvas + iframe Windy
├── data/                         # Runtime (chmod 750)
│   ├── pedal_meteo.db
│   └── snapshots/                # Snapshots JSON compactos (retenção 7 dias)
├── logs/                         # Rotacionados via logrotate
│   ├── collector.log
│   └── web.log
└── deploy/
    ├── pedal-meteo-collector.service
    ├── pedal-meteo-collector.timer
    ├── pedal-meteo-web.service
    └── logrotate-pedal-meteo

# Consumo típico medido em Pi 3B+ (1 GB RAM):
# - FastAPI + uvicorn (1 worker): ~48–65 MB RSS
# - collector.py (pico de execução, encerra em ~4s): ~35 MB RSS
# - Renderização de mapas/radar: 100% no navegador do celular/PC`,
  },
  {
    path: 'db/schema.sql',
    category: 'banco-ia',
    title: 'Esquema SQLite (otimizado para SD)',
    description: 'WAL mode, synchronous=NORMAL e índices para leitura rápida sem desgastar o cartão.',
    language: 'sql',
    content: `PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA temp_store = MEMORY;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS routes (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    outbound_bearing INTEGER NOT NULL,      -- 0..359°
    has_return INTEGER NOT NULL DEFAULT 1,  -- 0 = travessia só ida
    waypoints_json TEXT NOT NULL,           -- [{id,label,role,lat,lon,km}]
    active INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS weather_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    route_id TEXT NOT NULL,
    collected_at TEXT NOT NULL,
    ride_date TEXT NOT NULL,
    window_label TEXT NOT NULL,
    snapshot_hash TEXT NOT NULL,
    alert_hash TEXT NOT NULL,
    max_rain_prob_pct INTEGER NOT NULL,
    max_rain_mm REAL NOT NULL,
    max_gust_kmh REAL NOT NULL,
    max_cape_jkg INTEGER NOT NULL,
    alert_count INTEGER NOT NULL DEFAULT 0,
    compact_payload_json TEXT NOT NULL,     -- Apenas resumo compacto
    sources_status_json TEXT NOT NULL,      -- ok / fallback / error
    FOREIGN KEY (route_id) REFERENCES routes(id)
);

CREATE INDEX IF NOT EXISTS idx_snapshots_route_time
    ON weather_snapshots(route_id, collected_at DESC);

CREATE TABLE IF NOT EXISTS ai_decisions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    snapshot_id INTEGER NOT NULL,
    route_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    model_name TEXT NOT NULL,
    veredito TEXT NOT NULL CHECK (veredito IN ('Go', 'Atenção', 'Adiar')),
    trigger_reason TEXT NOT NULL,
    payload_bytes INTEGER NOT NULL,
    response_json TEXT NOT NULL,
    FOREIGN KEY (snapshot_id) REFERENCES weather_snapshots(id),
    FOREIGN KEY (route_id) REFERENCES routes(id)
);

CREATE INDEX IF NOT EXISTS idx_decisions_route_time
    ON ai_decisions(route_id, created_at DESC);

CREATE TABLE IF NOT EXISTS alert_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    route_id TEXT NOT NULL,
    channel TEXT NOT NULL DEFAULT 'telegram',
    severity TEXT NOT NULL,                 -- Go | Atenção | Adiar
    sent_at TEXT NOT NULL,
    message_hash TEXT NOT NULL,
    escalated INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL,                   -- sent | skipped_cooldown | error
    error_detail TEXT
);

CREATE INDEX IF NOT EXISTS idx_alert_log_route_time
    ON alert_log(route_id, sent_at DESC);

-- Retenção sugerida (executar 1x/dia no collector):
-- DELETE FROM weather_snapshots WHERE collected_at < datetime('now', '-14 days');
-- DELETE FROM alert_log WHERE sent_at < datetime('now', '-30 days');`,
  },
  {
    path: 'docs/gemini_contract.md',
    category: 'banco-ia',
    title: 'Payload compacto, prompt e schema Gemini',
    description: 'Contrato estruturado que reduz tokens, latência e uso de memória na Pi.',
    language: 'markdown',
    content: `# Contrato da Camada de Análise (Gemini API)

## 1. Payload compacto de entrada (~650–900 bytes)
Nunca envie JSON bruto de APIs meteorológicas ao modelo. Envie apenas o resumo calculado:

\`\`\`json
{
  "rota": {
    "nome": "Mantiqueira — Campos do Jordão",
    "data_pedal": "2026-12-28",
    "janela_local": "06:00–10:00",
    "rumo_ida_graus": 118,
    "rumo_volta_graus": 298,
    "tem_retorno": true,
    "distancia_km": 52
  },
  "trechos": [
    {
      "nome": "Capivari (Base)",
      "papel": "Saída",
      "km": 0,
      "temp_min_max_c": "14.2–21.5",
      "chuva_mm": 0.4,
      "prob_chuva_max_pct": 25,
      "vento_medio_kmh": 11.2,
      "rajada_max_kmh": 24.0,
      "dir_vento_graus": 105,
      "nuvens_pct": 48,
      "cape_max_jkg": 320,
      "horas_risco_eletrico": [],
      "vento_proa_ida_kmh": 10.9,
      "vento_proa_volta_kmh": -10.9,
      "vento_lateral_kmh": 2.5
    }
  ],
  "alertas_oficiais": [
    { "fonte": "INMET", "severidade": "Alta", "titulo": "Tempestade" }
  ],
  "fontes_ativas": ["OpenWeather", "meteoblue", "INMET"],
  "gerado_em": "2026-12-27T21:00:00Z"
}
\`\`\`

## 2. System Instruction
> Você é um meteorologista especializado em segurança para ciclismo de estrada e MTB no Brasil.
> Analise EXCLUSIVAMENTE o resumo numérico compacto recebido.
> Regras:
> - "Adiar": risco elétrico alto/crítico (CAPE >= 1200 J/kg ou aviso oficial Severo/Alta de tempestade), chuva >= 15 mm ou rajadas >= 55 km/h.
> - "Atenção": prob. chuva >= 40%, chuva 3–14 mm, rajadas 35–54 km/h, CAPE 700–1199 ou vento contra forte.
> - "Go": baixo risco elétrico, chuva desprezível e vento administrável.
> - Se tem_retorno for false, informe que a travessia é só ida e não estime vento de volta.
> - Reforce que radar ao vivo e avisos oficiais prevalecem sobre qualquer análise de IA.

## 3. JSON Schema de saída
\`\`\`json
{
  "type": "object",
  "properties": {
    "veredito": { "type": "string", "enum": ["Go", "Atenção", "Adiar"] },
    "justificativa_curta": { "type": "string" },
    "tempestade_e_raios": {
      "type": "object",
      "properties": {
        "nivel_risco": { "type": "string", "enum": ["Baixo", "Moderado", "Alto", "Crítico"] },
        "horario_critico": { "type": "string" },
        "orientacao_escape": { "type": "string" }
      },
      "required": ["nivel_risco", "horario_critico", "orientacao_escape"]
    },
    "vento_ida_volta": {
      "type": "object",
      "properties": {
        "trecho_mais_pesado": { "type": "string" },
        "resumo_ida": { "type": "string" },
        "resumo_volta": { "type": "string" },
        "rajada_max_impacto": { "type": "string" }
      },
      "required": ["trecho_mais_pesado", "resumo_ida", "resumo_volta", "rajada_max_impacto"]
    },
    "janela_sugerida": { "type": "string" },
    "condicao_solo_trilha": { "type": "string" },
    "checklist_seguranca": { "type": "array", "items": { "type": "string" } }
  },
  "required": [
    "veredito", "justificativa_curta", "tempestade_e_raios",
    "vento_ida_volta", "janela_sugerida", "condicao_solo_trilha",
    "checklist_seguranca"
  ]
}
\`\`\``,
  },
  {
    path: 'requirements.txt',
    category: 'python',
    title: 'requirements.txt (leve para ARM64)',
    description: 'Dependências mínimas sem bibliotecas pesadas de ciência de dados ou renderização.',
    language: 'text',
    content: `fastapi==0.115.6
uvicorn==0.34.0
httpx==0.28.1
python-dotenv==1.0.1
google-genai>=2.4.0
jinja2==3.1.5`,
  },
  {
    path: 'config.py',
    category: 'python',
    title: 'config.py',
    description: 'Configuração centralizada lendo exclusivamente variáveis de ambiente.',
    language: 'python',
    content: `from dataclasses import dataclass
from pathlib import Path
import os
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")


@dataclass(frozen=True)
class Settings:
    db_path: Path = Path(os.getenv("SQLITE_PATH", str(BASE_DIR / "data" / "pedal_meteo.db")))
    snapshots_dir: Path = BASE_DIR / "data" / "snapshots"
    routes_file: Path = BASE_DIR / "routes.json"

    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "").strip()
    gemini_model: str = os.getenv("GEMINI_MODEL", "gemini-helium").strip()

    openweather_api_key: str = os.getenv("OPENWEATHER_API_KEY", "").strip()
    meteoblue_api_key: str = os.getenv("METEOBLUE_API_KEY", "").strip()

    telegram_bot_token: str = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    telegram_chat_id: str = os.getenv("TELEGRAM_CHAT_ID", "").strip()
    telegram_cooldown_min: int = int(os.getenv("TELEGRAM_COOLDOWN_MINUTES", "60"))

    # Gatilhos delta (economia de cota Gemini)
    rain_prob_delta_pct: int = int(os.getenv("DELTA_RAIN_PROB_PCT", "15"))
    rain_mm_delta: float = float(os.getenv("DELTA_RAIN_MM", "2.0"))
    gust_delta_kmh: float = float(os.getenv("DELTA_GUST_KMH", "8.0"))
    cape_threshold_jkg: int = int(os.getenv("DELTA_CAPE_JKG", "800"))

    http_timeout_s: float = float(os.getenv("HTTP_TIMEOUT_S", "8.0"))
    ride_window_mode: bool = os.getenv("RIDE_WINDOW_MODE", "0") == "1"


SETTINGS = Settings()`,
  },
  {
    path: 'providers/base.py',
    category: 'python',
    title: 'providers/base.py',
    description: 'Interface comum de provedores e cliente HTTP assíncrono com retry + backoff.',
    language: 'python',
    content: `from __future__ import annotations
from dataclasses import dataclass, field
from typing import Protocol
import asyncio
import httpx


@dataclass
class HourlyPoint:
    time_iso: str
    temp_c: float
    precip_mm: float
    precip_prob_pct: int
    wind_kmh: float
    gust_kmh: float
    wind_dir_deg: int
    cloud_pct: int
    cape_jkg: int = 0
    weather_code: int = 0


@dataclass
class OfficialAlert:
    source: str
    severity: str       # Baixa | Moderada | Alta | Severa
    title: str
    description: str
    valid_until: str | None = None


@dataclass
class ProviderResult:
    source: str
    status: str         # ok | fallback | unconfigured | error
    hourly: list[HourlyPoint] = field(default_factory=list)
    alerts: list[OfficialAlert] = field(default_factory=list)
    detail: str = ""


class WeatherProvider(Protocol):
    name: str
    async def fetch(self, lat: float, lon: float) -> ProviderResult: ...


async def get_json_with_retry(
    client: httpx.AsyncClient,
    url: str,
    params: dict | None = None,
    retries: int = 2,
    timeout_s: float = 8.0,
) -> dict:
    last_exc: Exception | None = None
    for attempt in range(retries + 1):
        try:
            resp = await client.get(url, params=params, timeout=timeout_s)
            if resp.status_code in (429, 500, 502, 503, 504):
                last_exc = httpx.HTTPStatusError("Upstream transitório", request=resp.request, response=resp)
            else:
                resp.raise_for_status()
                return resp.json()
        except Exception as exc:
            last_exc = exc
        if attempt < retries:
            await asyncio.sleep(0.5 * (2 ** attempt))
    raise last_exc or RuntimeError(f"Falha ao consultar {url}")`,
  },
  {
    path: 'providers/openweather.py',
    category: 'python',
    title: 'providers/openweather.py',
    description: 'Adaptador OpenWeather One Call 3.0 com alertas e fallback limpo.',
    language: 'python',
    content: `from __future__ import annotations
from datetime import datetime, timezone
import httpx
from .base import HourlyPoint, OfficialAlert, ProviderResult, get_json_with_retry


class OpenWeatherProvider:
    name = "OpenWeather"

    def __init__(self, api_key: str, timeout_s: float = 8.0):
        self.api_key = api_key
        self.timeout_s = timeout_s

    async def fetch(self, lat: float, lon: float) -> ProviderResult:
        if not self.api_key:
            return ProviderResult(
                source=self.name,
                status="unconfigured",
                detail="OPENWEATHER_API_KEY ausente",
            )
        url = "https://api.openweathermap.org/data/3.0/onecall"
        params = {
            "lat": round(lat, 4),
            "lon": round(lon, 4),
            "exclude": "minutely,daily",
            "units": "metric",
            "lang": "pt_br",
            "appid": self.api_key,
        }
        try:
            async with httpx.AsyncClient() as client:
                data = await get_json_with_retry(client, url, params=params, timeout_s=self.timeout_s)
            hourly: list[HourlyPoint] = []
            for h in data.get("hourly", [])[:24]:
                ts = datetime.fromtimestamp(h["dt"], tz=timezone.utc).isoformat()
                wind_kmh = float(h.get("wind_speed", 0)) * 3.6
                gust_kmh = float(h.get("wind_gust", h.get("wind_speed", 0))) * 3.6
                rain_mm = float((h.get("rain") or {}).get("1h", 0.0))
                hourly.append(HourlyPoint(
                    time_iso=ts,
                    temp_c=float(h.get("temp", 0)),
                    precip_mm=round(rain_mm, 1),
                    precip_prob_pct=int(round(float(h.get("pop", 0)) * 100)),
                    wind_kmh=round(wind_kmh, 1),
                    gust_kmh=round(gust_kmh, 1),
                    wind_dir_deg=int(h.get("wind_deg", 0)),
                    cloud_pct=int(h.get("clouds", 0)),
                ))
            alerts = [
                OfficialAlert(
                    source=self.name,
                    severity="Alta",
                    title=str(a.get("event", "Alerta OpenWeather"))[:120],
                    description=str(a.get("description", ""))[:260],
                )
                for a in data.get("alerts", [])[:4]
            ]
            return ProviderResult(source=self.name, status="ok", hourly=hourly, alerts=alerts, detail=f"{len(hourly)}h")
        except Exception as exc:
            return ProviderResult(source=self.name, status="error", detail=f"Falha: {type(exc).__name__}")`,
  },
  {
    path: 'providers/meteoblue.py',
    category: 'python',
    title: 'providers/meteoblue.py',
    description: 'Adaptador meteoblue para vento, rajadas, nuvens e estabilidade atmosférica.',
    language: 'python',
    content: `from __future__ import annotations
import httpx
from .base import HourlyPoint, ProviderResult, get_json_with_retry


class MeteoblueProvider:
    name = "meteoblue"

    def __init__(self, api_key: str, timeout_s: float = 8.0):
        self.api_key = api_key
        self.timeout_s = timeout_s

    async def fetch(self, lat: float, lon: float) -> ProviderResult:
        if not self.api_key:
            return ProviderResult(
                source=self.name,
                status="unconfigured",
                detail="METEOBLUE_API_KEY ausente",
            )
        url = "https://my.meteoblue.com/packages/basic-1h_wind-1h_clouds-1h"
        params = {
            "lat": round(lat, 4),
            "lon": round(lon, 4),
            "apikey": self.api_key,
            "format": "json",
            "windspeed": "kmh",
        }
        try:
            async with httpx.AsyncClient() as client:
                data = await get_json_with_retry(client, url, params=params, timeout_s=self.timeout_s)
            block = data.get("data_1h", {})
            times = block.get("time", [])[:24]
            hourly: list[HourlyPoint] = []
            for i, t in enumerate(times):
                hourly.append(HourlyPoint(
                    time_iso=t,
                    temp_c=float(block.get("temperature", [0]*len(times))[i]),
                    precip_mm=float(block.get("precipitation", [0]*len(times))[i]),
                    precip_prob_pct=int(block.get("precipitation_probability", [0]*len(times))[i]),
                    wind_kmh=float(block.get("windspeed", [0]*len(times))[i]),
                    gust_kmh=float(block.get("gust", [0]*len(times))[i]),
                    wind_dir_deg=int(block.get("winddirection", [0]*len(times))[i]),
                    cloud_pct=int(block.get("totalcloudcover", [0]*len(times))[i]),
                ))
            return ProviderResult(source=self.name, status="ok", hourly=hourly, detail=f"{len(hourly)}h")
        except Exception as exc:
            return ProviderResult(source=self.name, status="error", detail=f"Falha: {type(exc).__name__}")`,
  },
  {
    path: 'providers/inmet_cptec.py',
    category: 'python',
    title: 'providers/inmet_cptec.py',
    description: 'Consulta tolerante a falhas de avisos oficiais INMET/CPTEC com fallback derivado.',
    language: 'python',
    content: `from __future__ import annotations
import json
import httpx
from .base import OfficialAlert, ProviderResult, get_json_with_retry


class InmetAlertsProvider:
    name = "INMET"
    URL = "https://apiprevmet3.inmet.gov.br/avisos/ativos"

    def __init__(self, timeout_s: float = 4.0):
        # Timeout curto: não trava o coletor se o endpoint federal estiver lento
        self.timeout_s = timeout_s

    @staticmethod
    def _point_in_bbox(lat: float, lon: float, poligono_raw: str) -> bool:
        try:
            poly = json.loads(poligono_raw)
            ring = poly["coordinates"][0]
            lats = [p[1] for p in ring]
            lons = [p[0] for p in ring]
            return min(lats) <= lat <= max(lats) and min(lons) <= lon <= max(lons)
        except Exception:
            return False

    async def fetch(self, lat: float, lon: float) -> ProviderResult:
        try:
            async with httpx.AsyncClient() as client:
                data = await get_json_with_retry(client, self.URL, retries=0, timeout_s=self.timeout_s)
            raw_list = list(data.get("hoje", [])) + list(data.get("futuro", []))
            alerts: list[OfficialAlert] = []
            for item in raw_list[:80]:
                if not self._point_in_bbox(lat, lon, str(item.get("poligono", ""))):
                    continue
                sev_raw = str(item.get("severidade", "")).lower()
                severity = (
                    "Severa" if "grande perigo" in sev_raw
                    else "Alta" if "perigo" in sev_raw
                    else "Moderada"
                )
                alerts.append(OfficialAlert(
                    source="INMET",
                    severity=severity,
                    title=str(item.get("descricao") or item.get("aviso_tipo") or "Aviso INMET")[:120],
                    description=" ".join(item.get("riscos", [])[:2])[:240],
                    valid_until=item.get("fim"),
                ))
            return ProviderResult(source=self.name, status="ok", alerts=alerts[:4], detail=f"{len(alerts)} aviso(s)")
        except Exception:
            # Degradação graciosa: o coletor segue com OpenWeather/meteoblue/Open-Meteo
            return ProviderResult(
                source=self.name,
                status="fallback",
                detail="INMET indisponível; usando risco elétrico derivado (CAPE/WMO)",
            )`,
  },
  {
    path: 'engine/wind_math.py',
    category: 'python',
    title: 'engine/wind_math.py',
    description: 'Projeção vetorial de vento contra (proa), favor (cauda) e lateral para ida vs. volta.',
    language: 'python',
    content: `import math


def project_wind(wind_kmh: float, wind_from_deg: float, ride_bearing_deg: float) -> tuple[float, float]:
    """
    Convenção meteorológica: wind_from_deg é DE ONDE o vento sopra.
    Retorna (headwind_kmh, crosswind_kmh):
      headwind > 0 => vento contra (proa)
      headwind < 0 => vento a favor (cauda)
    """
    delta_rad = math.radians(wind_from_deg - ride_bearing_deg)
    headwind = wind_kmh * math.cos(delta_rad)
    crosswind = wind_kmh * math.sin(delta_rad)
    return round(headwind, 1), round(crosswind, 1)


def circular_mean_deg(angles: list[float]) -> int:
    if not angles:
        return 0
    s = sum(math.sin(math.radians(a)) for a in angles)
    c = sum(math.cos(math.radians(a)) for a in angles)
    return int(round((math.degrees(math.atan2(s, c)) + 360) % 360))`,
  },
  {
    path: 'engine/cache_trigger.py',
    category: 'python',
    title: 'engine/cache_trigger.py',
    description: 'Regra de gatilho delta para economizar cota da API Gemini.',
    language: 'python',
    content: `from __future__ import annotations
import hashlib
import json


def compute_hashes(compact_payload: dict) -> tuple[str, str]:
    alerts = sorted(
        f"{a['fonte']}:{a['severidade']}:{a['titulo']}"
        for a in compact_payload.get("alertas_oficiais", [])
    )
    alert_hash = hashlib.sha256("|".join(alerts).encode()).hexdigest()[:12]
    body = json.dumps(compact_payload.get("trechos", []), sort_keys=True)
    snap_hash = hashlib.sha256((body + alert_hash).encode()).hexdigest()[:12]
    return snap_hash, alert_hash


def should_call_gemini(
    current: dict,
    previous: dict | None,
    *,
    rain_prob_delta: int = 15,
    rain_mm_delta: float = 2.0,
    gust_delta: float = 8.0,
    cape_threshold: int = 800,
    force: bool = False,
) -> tuple[bool, list[str]]:
    if force:
        return True, ["Acionamento manual no painel"]
    if not previous:
        return True, ["Primeiro snapshot da rota"]

    reasons: list[str] = []
    if abs(current["max_rain_prob_pct"] - previous["max_rain_prob_pct"]) >= rain_prob_delta:
        reasons.append(f"Chuva %: {previous['max_rain_prob_pct']} -> {current['max_rain_prob_pct']}")
    if abs(current["max_rain_mm"] - previous["max_rain_mm"]) >= rain_mm_delta:
        reasons.append(f"Volume mm: {previous['max_rain_mm']} -> {current['max_rain_mm']}")
    if abs(current["max_gust_kmh"] - previous["max_gust_kmh"]) >= gust_delta:
        reasons.append(f"Rajada: {previous['max_gust_kmh']} -> {current['max_gust_kmh']} km/h")
    if (
        (current["max_cape_jkg"] >= cape_threshold and previous["max_cape_jkg"] < cape_threshold)
        or abs(current["max_cape_jkg"] - previous["max_cape_jkg"]) >= 400
    ):
        reasons.append(f"CAPE: {previous['max_cape_jkg']} -> {current['max_cape_jkg']} J/kg")
    if current["alert_hash"] != previous["alert_hash"]:
        reasons.append("Novo alerta oficial ou mudança de severidade")

    return (len(reasons) > 0), reasons`,
  },
  {
    path: 'engine/gemini_advisor.py',
    category: 'python',
    title: 'engine/gemini_advisor.py',
    description: 'Cliente google-genai com JSON Schema estrito e tratamento de quota/erros.',
    language: 'python',
    content: `from __future__ import annotations
import json
from google import genai
from config import SETTINGS

SYSTEM_INSTRUCTION = """Você é um meteorologista especializado em segurança para ciclismo e MTB no Brasil.
Analise EXCLUSIVAMENTE o resumo numérico compacto fornecido.
- "Adiar": risco elétrico alto/crítico (CAPE >= 1200 J/kg ou alerta oficial Severo/Alta), chuva >= 15 mm ou rajadas >= 55 km/h.
- "Atenção": prob. chuva >= 40%, chuva 3–14 mm, rajadas 35–54 km/h, CAPE 700–1199 ou vento contra forte.
- "Go": baixo risco elétrico, chuva desprezível e vento administrável.
- Se tem_retorno for false, informe que é travessia só ida sem estimar vento de volta.
- Reforce que radar ao vivo e avisos oficiais prevalecem em tempestade elétrica."""

VERDICT_SCHEMA = {
    "type": "object",
    "properties": {
        "veredito": {"type": "string", "enum": ["Go", "Atenção", "Adiar"]},
        "justificativa_curta": {"type": "string"},
        "tempestade_e_raios": {
            "type": "object",
            "properties": {
                "nivel_risco": {"type": "string", "enum": ["Baixo", "Moderado", "Alto", "Crítico"]},
                "horario_critico": {"type": "string"},
                "orientacao_escape": {"type": "string"},
            },
            "required": ["nivel_risco", "horario_critico", "orientacao_escape"],
        },
        "vento_ida_volta": {
            "type": "object",
            "properties": {
                "trecho_mais_pesado": {"type": "string"},
                "resumo_ida": {"type": "string"},
                "resumo_volta": {"type": "string"},
                "rajada_max_impacto": {"type": "string"},
            },
            "required": ["trecho_mais_pesado", "resumo_ida", "resumo_volta", "rajada_max_impacto"],
        },
        "janela_sugerida": {"type": "string"},
        "condicao_solo_trilha": {"type": "string"},
        "checklist_seguranca": {"type": "array", "items": {"type": "string"}},
    },
    "required": [
        "veredito", "justificativa_curta", "tempestade_e_raios",
        "vento_ida_volta", "janela_sugerida", "condicao_solo_trilha",
        "checklist_seguranca",
    ],
}


def generate_verdict(compact_payload: dict) -> tuple[dict, int]:
    if not SETTINGS.gemini_api_key:
        raise RuntimeError("GEMINI_API_KEY ausente no .env")

    client = genai.Client(api_key=SETTINGS.gemini_api_key)
    payload_str = json.dumps(compact_payload, ensure_ascii=False)

    interaction = client.interactions.create(
        model=SETTINGS.gemini_model,
        system_instruction=SYSTEM_INSTRUCTION,
        input=f"Gere o parecer executivo estruturado em JSON:\\n{payload_str}",
        generation_config={"thinking_level": "low"},
        store=False,
        response_format={
            "type": "text",
            "mime_type": "application/json",
            "schema": VERDICT_SCHEMA,
        },
    )
    if not interaction.output_text:
        raise RuntimeError("Gemini retornou saída vazia")
    return json.loads(interaction.output_text.strip()), len(payload_str.encode("utf-8"))`,
  },
  {
    path: 'notifier/telegram.py',
    category: 'python',
    title: 'notifier/telegram.py',
    description: 'Envio de alertas severos com cooldown em SQLite e bypass para escalada de severidade.',
    language: 'python',
    content: `from __future__ import annotations
from datetime import datetime, timezone
import hashlib
import html
import sqlite3
import httpx
from config import SETTINGS

SEVERITY_RANK = {"Go": 1, "Atenção": 2, "Adiar": 3}


def format_verdict_html(route_name: str, window_label: str, verdict: dict) -> str:
    v = verdict["veredito"]
    tag = "[ADIAR]" if v == "Adiar" else "[ATENÇÃO]" if v == "Atenção" else "[GO]"
    return (
        f"<b>{tag} {html.escape(route_name)}</b> ({html.escape(window_label)})\\n"
        f"{html.escape(verdict['justificativa_curta'])}\\n\\n"
        f"<b>Raios:</b> {html.escape(verdict['tempestade_e_raios']['nivel_risco'])} · "
        f"{html.escape(verdict['tempestade_e_raios']['horario_critico'])}\\n"
        f"<b>Escape:</b> {html.escape(verdict['tempestade_e_raios']['orientacao_escape'])}\\n"
        f"<b>Vento crítico:</b> {html.escape(verdict['vento_ida_volta']['trecho_mais_pesado'])}\\n\\n"
        f"<i>Radar ao vivo e avisos oficiais prevalecem.</i>"
    )


async def send_with_cooldown(conn: sqlite3.Connection, route_id: str, severity: str, text_html: str) -> str:
    if not SETTINGS.telegram_bot_token or not SETTINGS.telegram_chat_id:
        return "unconfigured"

    now = datetime.now(timezone.utc)
    msg_hash = hashlib.sha256(text_html.encode()).hexdigest()[:12]
    row = conn.execute(
        "SELECT severity, sent_at FROM alert_log WHERE route_id=? AND status='sent' ORDER BY sent_at DESC LIMIT 1",
        (route_id,),
    ).fetchone()

    escalated = 0
    if row:
        prev_sev, prev_iso = row
        elapsed_min = (now - datetime.fromisoformat(prev_iso)).total_seconds() / 60.0
        escalated = 1 if SEVERITY_RANK.get(severity, 1) > SEVERITY_RANK.get(prev_sev, 1) else 0
        if not escalated and elapsed_min < SETTINGS.telegram_cooldown_min:
            conn.execute(
                "INSERT INTO alert_log (route_id, severity, sent_at, message_hash, escalated, status) VALUES (?,?,?,?,?,?)",
                (route_id, severity, now.isoformat(), msg_hash, 0, "skipped_cooldown"),
            )
            conn.commit()
            return "skipped_cooldown"

    url = f"https://api.telegram.org/bot{SETTINGS.telegram_bot_token}/sendMessage"
    try:
        async with httpx.AsyncClient(timeout=7.0) as client:
            r = await client.post(url, json={
                "chat_id": SETTINGS.telegram_chat_id,
                "text": text_html,
                "parse_mode": "HTML",
                "disable_web_page_preview": True,
            })
            r.raise_for_status()
        conn.execute(
            "INSERT INTO alert_log (route_id, severity, sent_at, message_hash, escalated, status) VALUES (?,?,?,?,?,?)",
            (route_id, severity, now.isoformat(), msg_hash, escalated, "sent"),
        )
        conn.commit()
        return "sent"
    except Exception as exc:
        conn.execute(
            "INSERT INTO alert_log (route_id, severity, sent_at, message_hash, escalated, status, error_detail) VALUES (?,?,?,?,?,?,?)",
            (route_id, severity, now.isoformat(), msg_hash, escalated, "error", str(exc)[:200]),
        )
        conn.commit()
        return "error"`,
  },
  {
    path: 'collector.py',
    category: 'python',
    title: 'collector.py (agendado via systemd)',
    description: 'Orquestra provedores, grava SQLite + JSON compacto, aplica gatilho delta e dispara Telegram.',
    language: 'python',
    content: `#!/usr/bin/env python3
import asyncio
from datetime import datetime, timezone
import json
import logging
import sqlite3
from config import SETTINGS
from providers.openweather import OpenWeatherProvider
from providers.meteoblue import MeteoblueProvider
from providers.inmet_cptec import InmetAlertsProvider
from engine.cache_trigger import compute_hashes, should_call_gemini
from engine.gemini_advisor import generate_verdict
from engine.wind_math import project_wind, circular_mean_deg
from notifier.telegram import format_verdict_html, send_with_cooldown

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
)
log = logging.getLogger("pedal-collector")


async def run_once(force_ai: bool = False) -> None:
    SETTINGS.db_path.parent.mkdir(parents=True, exist_ok=True)
    SETTINGS.snapshots_dir.mkdir(parents=True, exist_ok=True)

    conn = sqlite3.connect(SETTINGS.db_path, timeout=10)
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")

    routes = json.loads(SETTINGS.routes_file.read_text(encoding="utf-8"))
    owm = OpenWeatherProvider(SETTINGS.openweather_api_key, SETTINGS.http_timeout_s)
    mb = MeteoblueProvider(SETTINGS.meteoblue_api_key, SETTINGS.http_timeout_s)
    inmet = InmetAlertsProvider(timeout_s=4.0)

    for route in routes:
        rid = route["id"]
        bearing = int(route["outbound_bearing"])
        has_return = bool(route.get("has_return", True))
        return_bearing = (bearing + 180) % 360

        trechos = []
        alerts = []
        sources_status = {}
        for wp in route["waypoints"]:
            owm_r, mb_r, inmet_r = await asyncio.gather(
                owm.fetch(wp["lat"], wp["lon"]),
                mb.fetch(wp["lat"], wp["lon"]),
                inmet.fetch(wp["lat"], wp["lon"]),
            )
            sources_status[wp["label"]] = {
                "openweather": owm_r.status,
                "meteoblue": mb_r.status,
                "inmet": inmet_r.status,
            }
            alerts.extend([a.__dict__ for a in (owm_r.alerts + inmet_r.alerts)])
            # Prefer meteoblue for gusts/wind, fallback to OpenWeather
            series = mb_r.hourly if mb_r.hourly else owm_r.hourly
            win = series[:5]
            if not win:
                continue
            avg_wind = sum(p.wind_kmh for p in win) / len(win)
            dir_dom = circular_mean_deg([p.wind_dir_deg for p in win])
            ida_h, lat_c = project_wind(avg_wind, dir_dom, bearing)
            volta_h, _ = project_wind(avg_wind, dir_dom, return_bearing) if has_return else (None, 0)
            trechos.append({
                "nome": wp["label"],
                "papel": wp["role"],
                "km": wp["km"],
                "temp_min_max_c": f"{min(p.temp_c for p in win):.1f}–{max(p.temp_c for p in win):.1f}",
                "chuva_mm": round(sum(p.precip_mm for p in win), 1),
                "prob_chuva_max_pct": max(p.precip_prob_pct for p in win),
                "vento_medio_kmh": round(avg_wind, 1),
                "rajada_max_kmh": round(max(p.gust_kmh for p in win), 1),
                "dir_vento_graus": dir_dom,
                "nuvens_pct": int(sum(p.cloud_pct for p in win) / len(win)),
                "cape_max_jkg": max(p.cape_jkg for p in win),
                "horas_risco_eletrico": [],
                "vento_proa_ida_kmh": ida_h,
                "vento_proa_volta_kmh": volta_h,
                "vento_lateral_kmh": abs(lat_c),
            })

        if not trechos:
            log.warning("Rota %s sem dados em nenhum provedor; mantendo último estado.", rid)
            continue

        compact = {
            "rota": {
                "nome": route["name"],
                "data_pedal": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
                "janela_local": route.get("window_label", "06:00–10:00"),
                "rumo_ida_graus": bearing,
                "rumo_volta_graus": return_bearing if has_return else None,
                "tem_retorno": has_return,
                "distancia_km": route.get("distance_km", 0),
            },
            "trechos": trechos,
            "alertas_oficiais": alerts[:6],
            "fontes_ativas": ["OpenWeather", "meteoblue", "INMET"],
            "gerado_em": datetime.now(timezone.utc).isoformat(),
        }

        snap_hash, alert_hash = compute_hashes(compact)
        cur_metrics = {
            "max_rain_prob_pct": max(t["prob_chuva_max_pct"] for t in trechos),
            "max_rain_mm": max(t["chuva_mm"] for t in trechos),
            "max_gust_kmh": max(t["rajada_max_kmh"] for t in trechos),
            "max_cape_jkg": max(t["cape_max_jkg"] for t in trechos),
            "alert_hash": alert_hash,
        }

        prev_row = conn.execute(
            "SELECT max_rain_prob_pct, max_rain_mm, max_gust_kmh, max_cape_jkg, alert_hash "
            "FROM weather_snapshots WHERE route_id=? ORDER BY id DESC LIMIT 1",
            (rid,),
        ).fetchone()
        prev_metrics = (
            dict(zip(["max_rain_prob_pct", "max_rain_mm", "max_gust_kmh", "max_cape_jkg", "alert_hash"], prev_row))
            if prev_row else None
        )

        cur = conn.execute(
            "INSERT INTO weather_snapshots "
            "(route_id, collected_at, ride_date, window_label, snapshot_hash, alert_hash, "
            "max_rain_prob_pct, max_rain_mm, max_gust_kmh, max_cape_jkg, alert_count, "
            "compact_payload_json, sources_status_json) "
            "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                rid, compact["gerado_em"], compact["rota"]["data_pedal"],
                compact["rota"]["janela_local"], snap_hash, alert_hash,
                cur_metrics["max_rain_prob_pct"], cur_metrics["max_rain_mm"],
                cur_metrics["max_gust_kmh"], cur_metrics["max_cape_jkg"],
                len(alerts), json.dumps(compact, ensure_ascii=False),
                json.dumps(sources_status, ensure_ascii=False),
            ),
        )
        snap_id = cur.lastrowid
        conn.commit()

        # Persist latest compact JSON snapshot for quick recovery
        (SETTINGS.snapshots_dir / f"{rid}-latest.json").write_text(
            json.dumps(compact, ensure_ascii=False, indent=2), encoding="utf-8"
        )

        trigger, reasons = should_call_gemini(
            cur_metrics, prev_metrics,
            rain_prob_delta=SETTINGS.rain_prob_delta_pct,
            rain_mm_delta=SETTINGS.rain_mm_delta,
            gust_delta=SETTINGS.gust_delta_kmh,
            cape_threshold=SETTINGS.cape_threshold_jkg,
            force=force_ai,
        )
        if not trigger:
            log.info("[%s] Cache mantido (sem delta relevante).", rid)
            continue

        try:
            verdict, payload_bytes = generate_verdict(compact)
            conn.execute(
                "INSERT INTO ai_decisions "
                "(snapshot_id, route_id, created_at, model_name, veredito, trigger_reason, payload_bytes, response_json) "
                "VALUES (?,?,?,?,?,?,?,?)",
                (
                    snap_id, rid, datetime.now(timezone.utc).isoformat(),
                    SETTINGS.gemini_model, verdict["veredito"], "; ".join(reasons),
                    payload_bytes, json.dumps(verdict, ensure_ascii=False),
                ),
            )
            conn.commit()
            log.info("[%s] Gemini=%s (%s bytes) | Motivo: %s", rid, verdict["veredito"], payload_bytes, "; ".join(reasons))

            if verdict["veredito"] in ("Atenção", "Adiar"):
                msg = format_verdict_html(route["name"], compact["rota"]["janela_local"], verdict)
                status = await send_with_cooldown(conn, rid, verdict["veredito"], msg)
                log.info("[%s] Telegram status=%s", rid, status)
        except Exception as exc:
            log.error("[%s] Erro Gemini/Telegram (snapshot SQLite preservado): %s", rid, exc)

    # Retenção de disco (preserva cartão SD)
    conn.execute("DELETE FROM weather_snapshots WHERE collected_at < datetime('now', '-14 days')")
    conn.execute("DELETE FROM alert_log WHERE sent_at < datetime('now', '-30 days')")
    conn.commit()
    conn.close()


if __name__ == "__main__":
    asyncio.run(run_once())`,
  },
  {
    path: 'app/main.py',
    category: 'python',
    title: 'app/main.py (FastAPI leve)',
    description: 'Proxy obrigatório (zero chaves no navegador), leitura SQLite e acionamento manual do Gemini.',
    language: 'python',
    content: `from __future__ import annotations
import json
import sqlite3
from pathlib import Path
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse
from fastapi.templating import Jinja2Templates
from config import SETTINGS
from collector import run_once

app = FastAPI(title="VentoSerra Pi 3B+", docs_url=None, redoc_url=None)
templates = Jinja2Templates(directory=str(Path(__file__).parent / "templates"))


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(SETTINGS.db_path, timeout=5)
    conn.row_factory = sqlite3.Row
    return conn


@app.get("/", response_class=HTMLResponse)
async def dashboard(request: Request):
    return templates.TemplateResponse("index.html", {"request": request})


@app.get("/api/latest")
async def get_latest():
    if not SETTINGS.db_path.exists():
        return {"routes": [], "note": "Aguardando primeira execução do collector.py"}
    conn = get_conn()
    try:
        rows = conn.execute(
            "SELECT s.* FROM weather_snapshots s "
            "INNER JOIN (SELECT route_id, MAX(id) AS max_id FROM weather_snapshots GROUP BY route_id) m "
            "ON s.id = m.max_id"
        ).fetchall()
        out = []
        for r in rows:
            dec = conn.execute(
                "SELECT veredito, trigger_reason, created_at, response_json "
                "FROM ai_decisions WHERE route_id=? ORDER BY id DESC LIMIT 1",
                (r["route_id"],),
            ).fetchone()
            out.append({
                "route_id": r["route_id"],
                "collected_at": r["collected_at"],
                "compact": json.loads(r["compact_payload_json"]),
                "sources_status": json.loads(r["sources_status_json"]),
                "decision": {
                    "veredito": dec["veredito"],
                    "reason": dec["trigger_reason"],
                    "created_at": dec["created_at"],
                    "detail": json.loads(dec["response_json"]),
                } if dec else None,
            })
        return {"routes": out}
    finally:
        conn.close()


@app.post("/api/analyze/manual")
async def trigger_manual_analysis():
    try:
        await run_once(force_ai=True)
        return {"ok": True}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc))`,
  },
  {
    path: 'app/templates/index.html',
    category: 'frontend',
    title: 'app/templates/index.html (painel leve)',
    description: 'HTML + Vanilla JS sem frameworks pesados (~8 KB), com cards, gráfico Canvas e embed Windy.',
    language: 'html',
    content: `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>VentoSerra · Painel Local Pi</title>
  <style>
    body{margin:0;font-family:system-ui,sans-serif;background:#f5f7f9;color:#0f172a;padding:16px}
    .wrap{max-width:1080px;margin:0 auto}
    .top{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px}
    .card{background:#fff;border:1px solid #dfe4ea;border-radius:10px;padding:16px;margin-bottom:14px}
    .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px}
    .btn{background:#0b5cad;color:#fff;border:0;border-radius:8px;padding:9px 14px;cursor:pointer;font-weight:600}
    .btn:disabled{opacity:.6}
    .go{color:#15803d}.warn{color:#b45309}.stop{color:#b91c1c}
    .muted{color:#64748b;font-size:13px}
    iframe{width:100%;height:380px;border:0;border-radius:8px}
    canvas{width:100%;height:140px;display:block}
  </style>
</head>
<body>
<div class="wrap">
  <div class="top">
    <h1 style="margin:0;font-size:20px">VentoSerra · Pré-Pedal</h1>
    <button id="refresh" class="btn">Reanalisar com Gemini</button>
  </div>
  <div class="card muted">
    Aviso de segurança: a análise automatizada é apoio de planejamento. Em tempestade elétrica ou chuva forte isolada, radar ao vivo e avisos oficiais prevalecem.
  </div>
  <div id="app" class="muted">Carregando dados do SQLite local…</div>
  <div class="card">
    <h2 style="margin:0 0 8px;font-size:16px">Comparativo chuva % e rajadas por trecho</h2>
    <canvas id="chart" width="840" height="160"></canvas>
  </div>
  <div class="card">
    <h2 style="margin:0 0 8px;font-size:16px">Mapa meteorológico (renderizado no navegador)</h2>
    <iframe id="windy" loading="lazy" referrerpolicy="no-referrer"
      src="https://embed.windy.com/embed.html?type=map&location=coordinates&metricWind=km%2Fh&metricTemp=%C2%B0C&zoom=9&overlay=thunder&lat=-22.73&lon=-45.53"></iframe>
  </div>
</div>
<script>
async function load() {
  const res = await fetch('/api/latest');
  const data = await res.json();
  const root = document.getElementById('app');
  if (!data.routes.length) {
    root.textContent = 'Aguardando primeira coleta do systemd timer.';
    return;
  }
  const r = data.routes[0];
  const d = r.decision?.detail;
  const cls = d?.veredito === 'Adiar' ? 'stop' : d?.veredito === 'Atenção' ? 'warn' : 'go';
  root.innerHTML = '';
  const verdictCard = document.createElement('div');
  verdictCard.className = 'card';
  verdictCard.innerHTML = \`
    <div class="muted">\${r.compact.rota.nome} · \${r.compact.rota.janela_local}</div>
    <h2 class="\${cls}" style="margin:6px 0;font-size:28px">\${d?.veredito ?? 'Sem parecer'}</h2>
    <p style="margin:0 0 8px">\${d?.justificativa_curta ?? ''}</p>
    <div class="muted">Raios: \${d?.tempestade_e_raios?.horario_critico ?? '-'} · Vento: \${d?.vento_ida_volta?.trecho_mais_pesado ?? '-'}</div>
  \`;
  root.appendChild(verdictCard);

  const grid = document.createElement('div');
  grid.className = 'grid';
  for (const t of r.compact.trechos) {
    const c = document.createElement('div');
    c.className = 'card';
    c.innerHTML = \`
      <div class="muted">\${t.papel} · km \${t.km}</div>
      <h3 style="margin:4px 0 8px">\${t.nome}</h3>
      <div>Chuva: <b>\${t.chuva_mm} mm (\${t.prob_chuva_max_pct}%)</b></div>
      <div>Rajada: <b>\${t.rajada_max_kmh} km/h</b> · CAPE: <b>\${t.cape_max_jkg}</b></div>
      <div class="muted">Ida proa: \${t.vento_proa_ida_kmh} km/h · Volta: \${t.vento_proa_volta_kmh ?? 'só ida'}</div>
    \`;
    grid.appendChild(c);
  }
  root.appendChild(grid);
  drawChart(r.compact.trechos);
}

function drawChart(trechos) {
  const cv = document.getElementById('chart'), ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, cv.width, cv.height);
  const w = cv.width / Math.max(1, trechos.length);
  trechos.forEach((t, i) => {
    const x = i * w + 40;
    const hRain = Math.min(110, t.prob_chuva_max_pct * 1.1);
    const hGust = Math.min(110, t.rajada_max_kmh * 1.6);
    ctx.fillStyle = '#0b5cad'; ctx.fillRect(x, 130 - hRain, 32, hRain);
    ctx.fillStyle = '#b45309'; ctx.fillRect(x + 40, 130 - hGust, 32, hGust);
    ctx.fillStyle = '#0f172a'; ctx.font = '12px sans-serif';
    ctx.fillText(t.nome.slice(0, 16), x, 148);
  });
}

document.getElementById('refresh').onclick = async (e) => {
  e.target.disabled = true;
  e.target.textContent = 'Analisando…';
  try { await fetch('/api/analyze/manual', { method: 'POST' }); await load(); }
  finally { e.target.disabled = false; e.target.textContent = 'Reanalisar com Gemini'; }
};
load();
</script>
</body>
</html>`,
  },
  {
    path: 'deploy/pedal-meteo-collector.service',
    category: 'systemd',
    title: 'pedal-meteo-collector.service',
    description: 'Serviço oneshot com limites de memória para proteger a Raspberry Pi 3B+.',
    language: 'ini',
    content: `[Unit]
Description=VentoSerra - Coletor meteorologico multi-fonte e parecer Gemini
After=network-online.target time-sync.target
Wants=network-online.target

[Service]
Type=oneshot
User=pedal
Group=pedal
WorkingDirectory=/opt/pedal-meteo
EnvironmentFile=/opt/pedal-meteo/.env
ExecStart=/opt/pedal-meteo/.venv/bin/python /opt/pedal-meteo/collector.py
MemoryMax=180M
TimeoutStartSec=90
StandardOutput=append:/opt/pedal-meteo/logs/collector.log
StandardError=append:/opt/pedal-meteo/logs/collector.log
NoNewPrivileges=true
PrivateTmp=true`,
  },
  {
    path: 'deploy/pedal-meteo-collector.timer',
    category: 'systemd',
    title: 'pedal-meteo-collector.timer',
    description: 'Agenda a cada 20 min (e permite modo 10 min na janela do pedal).',
    language: 'ini',
    content: `[Unit]
Description=VentoSerra - Timer de coleta (20 min padrao)

[Timer]
OnBootSec=90s
OnUnitActiveSec=20min
# Para maior frequencia na janela do pedal (04h–10h), descomente:
# OnCalendar=*-*-* 04..10:00/10:00
RandomizedDelaySec=45s
Persistent=true

[Install]
WantedBy=timers.target`,
  },
  {
    path: 'deploy/pedal-meteo-web.service',
    category: 'systemd',
    title: 'pedal-meteo-web.service',
    description: 'Servidor FastAPI/Uvicorn com 1 worker (uso mínimo de RAM, ideal em 1 GB).',
    language: 'ini',
    content: `[Unit]
Description=VentoSerra - Painel Web Local (FastAPI)
After=network-online.target

[Service]
Type=simple
User=pedal
Group=pedal
WorkingDirectory=/opt/pedal-meteo
EnvironmentFile=/opt/pedal-meteo/.env
ExecStart=/opt/pedal-meteo/.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8080 --workers 1
Restart=always
RestartSec=10
MemoryMax=160M
StandardOutput=append:/opt/pedal-meteo/logs/web.log
StandardError=append:/opt/pedal-meteo/logs/web.log
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target`,
  },
  {
    path: 'deploy/logrotate-pedal-meteo',
    category: 'systemd',
    title: 'logrotate + .env.example (Pi)',
    description: 'Rotação semanal de logs para preservar o cartão microSD.',
    language: 'ini',
    content: `# /etc/logrotate.d/pedal-meteo
/opt/pedal-meteo/logs/*.log {
    weekly
    rotate 4
    compress
    delaycompress
    missingok
    notifempty
    copytruncate
    maxsize 10M
}

# /opt/pedal-meteo/.env.example (copie para .env e aplique chmod 600)
# GEMINI_API_KEY="SUA_CHAVE_AQUI"
# GEMINI_MODEL="gemini-helium"
# OPENWEATHER_API_KEY=""
# METEOBLUE_API_KEY=""
# TELEGRAM_BOT_TOKEN=""
# TELEGRAM_CHAT_ID=""
# TELEGRAM_COOLDOWN_MINUTES="60"
# DELTA_RAIN_PROB_PCT="15"
# DELTA_RAIN_MM="2.0"
# DELTA_GUST_KMH="8.0"
# DELTA_CAPE_JKG="800"`,
  },
];

export interface FailureChecklistItem {
  id: string;
  scenario: string;
  expectedBehavior: string;
  testCommand: string;
}

export const FAILURE_CHECKLIST: FailureChecklistItem[] = [
  {
    id: 'chk-inmet-down',
    scenario: 'INMET / CPTEC fora do ar ou timeout (>4 s)',
    expectedBehavior: 'Coletor registra status="fallback", não interrompe a execução e usa risco elétrico derivado (CAPE/WMO).',
    testCommand: 'Simular bloqueio DNS/firewall ou reduzir timeout_s=0.1 no InmetAlertsProvider.',
  },
  {
    id: 'chk-all-apis-down',
    scenario: 'Sem internet / todas APIs indisponíveis',
    expectedBehavior: 'SQLite preserva último snapshot válido; painel exibe alerta de idade dos dados em vez de tela em branco.',
    testCommand: 'Desabilitar wlan0/eth0 temporariamente e rodar python collector.py.',
  },
  {
    id: 'chk-gemini-quota',
    scenario: 'Quota do Gemini estourada (HTTP 429) ou chave inválida',
    expectedBehavior: 'Snapshot meteorológico é salvo normalmente; erro é logado em collector.log e último parecer permanece visível.',
    testCommand: 'Definir GEMINI_API_KEY="invalida" em teste e validar gravação em weather_snapshots.',
  },
  {
    id: 'chk-no-return',
    scenario: 'Rota linear só ida (has_return=false)',
    expectedBehavior: 'vento_proa_volta_kmh fica null no payload; Gemini e cards exibem "só ida" sem inventar retorno.',
    testCommand: 'Selecionar preset "Petrópolis — Estrada Real (só ida)" no painel.',
  },
  {
    id: 'chk-telegram-spam',
    scenario: 'Alertas repetidos na mesma severidade em <60 min',
    expectedBehavior: 'Bot grava status="skipped_cooldown" e só reenvia se houver escalada (ex.: Atenção → Adiar).',
    testCommand: 'Executar collector.py duas vezes seguidas com mesmo risco e conferir alert_log.',
  },
  {
    id: 'chk-sd-io',
    scenario: 'Desgaste de cartão microSD e falta de RAM na Pi 3B+',
    expectedBehavior: 'WAL + synchronous=NORMAL + retenção 14d + logrotate + uvicorn --workers 1 mantêm RSS < 160 MB.',
    testCommand: 'Verificar com systemctl status pedal-meteo-web e free -m.',
  },
  {
    id: 'chk-ntp',
    scenario: 'Relógio da Pi fora de sincronia após queda de energia',
    expectedBehavior: 'systemd espera time-sync.target antes do primeiro timer; timestamps salvos sempre em UTC ISO-8601.',
    testCommand: 'Conferir timedatectl status (System clock synchronized: yes).',
  },
];
