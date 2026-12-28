import type { MonitoredCity, RoutePreset, DeltaThresholds } from '../types';

export const DEFAULT_THRESHOLDS: DeltaThresholds = {
  rainProbDeltaPct: 15,
  gustDeltaKmh: 8,
  capeThresholdJkg: 800,
  rainMmDelta: 2.0,
  cooldownMinutes: 60,
};

export const MONITORED_CITIES: MonitoredCity[] = [
  { id: 'hortolandia-sp', name: 'Hortolândia', state: 'SP', group: 'SP', isBase: true, lat: -22.8583, lon: -47.2200, altitudeM: 587 },
  { id: 'campinas-sp', name: 'Campinas', state: 'SP', group: 'SP', lat: -22.9056, lon: -47.0608, altitudeM: 685 },
  { id: 'sumare-sp', name: 'Sumaré', state: 'SP', group: 'SP', lat: -22.8219, lon: -47.2669, altitudeM: 583 },
  { id: 'americana-sp', name: 'Americana', state: 'SP', group: 'SP', lat: -22.7392, lon: -47.3314, altitudeM: 569 },
  { id: 'monte-mor-sp', name: 'Monte Mor', state: 'SP', group: 'SP', lat: -22.9467, lon: -47.3156, altitudeM: 560 },
  { id: 'piracicaba-sp', name: 'Piracicaba', state: 'SP', group: 'SP', lat: -22.7253, lon: -47.6492, altitudeM: 547 },
  { id: 'sao-paulo-sp', name: 'São Paulo', state: 'SP', group: 'SP', lat: -23.5505, lon: -46.6333, altitudeM: 760 },
  { id: 'curitiba-pr', name: 'Curitiba', state: 'PR', group: 'Sul', lat: -25.4284, lon: -49.2733, altitudeM: 934 },
  { id: 'florianopolis-sc', name: 'Florianópolis', state: 'SC', group: 'Sul', lat: -27.5954, lon: -48.5480, altitudeM: 3 },
  { id: 'porto-alegre-rs', name: 'Porto Alegre', state: 'RS', group: 'Sul', lat: -30.0346, lon: -51.2177, altitudeM: 10 },
];

export const ROUTE_PRESETS: RoutePreset[] = [
  {
    id: 'hortolandia-sumare-americana',
    name: 'Hortolândia → Sumaré → Americana',
    region: 'Região de Campinas, SP',
    distanceKm: 42,
    elevationGainM: 480,
    description: 'Corredor principal saindo de Hortolândia em direção a Sumaré e Americana, ótimo para monitorar vento norte/sul e células vindas de Piracicaba.',
    outboundBearing: 318,
    hasReturn: true,
    waypoints: [
      { id: 'wp-1', label: 'Hortolândia (Base)', role: 'Saída', lat: -22.8583, lon: -47.2200, altitudeM: 587, kmMark: 0 },
      { id: 'wp-2', label: 'Sumaré', role: 'Intermediário', lat: -22.8219, lon: -47.2669, altitudeM: 583, kmMark: 11 },
      { id: 'wp-3', label: 'Americana', role: 'Retorno', lat: -22.7392, lon: -47.3314, altitudeM: 569, kmMark: 21 },
    ],
  },
  {
    id: 'hortolandia-campinas',
    name: 'Hortolândia → Campinas (Sousas / Leste)',
    region: 'Região Metropolitana de Campinas, SP',
    distanceKm: 46,
    elevationGainM: 610,
    description: 'Saída de Hortolândia cruzando Campinas até a região leste, sujeita a variação térmica e pancadas isoladas de verão.',
    outboundBearing: 106,
    hasReturn: true,
    waypoints: [
      { id: 'wp-1', label: 'Hortolândia (Base)', role: 'Saída', lat: -22.8583, lon: -47.2200, altitudeM: 587, kmMark: 0 },
      { id: 'wp-2', label: 'Campinas (Centro)', role: 'Intermediário', lat: -22.9056, lon: -47.0608, altitudeM: 685, kmMark: 17 },
      { id: 'wp-3', label: 'Sousas (Retorno)', role: 'Retorno', lat: -22.8808, lon: -46.9682, altitudeM: 645, kmMark: 25 },
    ],
  },
  {
    id: 'hortolandia-montemor-piracicaba',
    name: 'Hortolândia → Monte Mor → Piracicaba',
    region: 'Interior Paulista, SP',
    distanceKm: 58,
    elevationGainM: 690,
    description: 'Rota longa a oeste cruzando Monte Mor até Piracicaba, exposta a rajadas abertas e aproximação de frentes frias.',
    outboundBearing: 289,
    hasReturn: false,
    waypoints: [
      { id: 'wp-1', label: 'Hortolândia (Base)', role: 'Saída', lat: -22.8583, lon: -47.2200, altitudeM: 587, kmMark: 0 },
      { id: 'wp-2', label: 'Monte Mor', role: 'Intermediário', lat: -22.9467, lon: -47.3156, altitudeM: 560, kmMark: 15 },
      { id: 'wp-3', label: 'Piracicaba (Fim)', role: 'Retorno', lat: -22.7253, lon: -47.6492, altitudeM: 547, kmMark: 58 },
    ],
  },
  {
    id: 'sp-capital-jaragua',
    name: 'São Paulo Capital — Circuito Jaraguá',
    region: 'São Paulo, SP',
    distanceKm: 38,
    elevationGainM: 890,
    description: 'Rota metropolitana na capital com topo exposto a descargas elétricas e vento cruzado.',
    outboundBearing: 312,
    hasReturn: true,
    waypoints: [
      { id: 'wp-1', label: 'São Paulo (Villa-Lobos)', role: 'Saída', lat: -23.5469, lon: -46.7244, altitudeM: 730, kmMark: 0 },
      { id: 'wp-2', label: 'Base Jaraguá', role: 'Intermediário', lat: -23.4622, lon: -46.7629, altitudeM: 840, kmMark: 16 },
      { id: 'wp-3', label: 'Cume Jaraguá', role: 'Retorno', lat: -23.4573, lon: -46.7662, altitudeM: 1135, kmMark: 21 },
    ],
  },
  {
    id: 'mantiqueira-campos',
    name: 'Mantiqueira — Campos do Jordão',
    region: 'Serra da Mantiqueira, SP',
    distanceKm: 52,
    elevationGainM: 1280,
    description: 'Subida exposta até o Pico do Itapeva com retorno em crista sujeita a rajadas e formação convectiva à tarde.',
    outboundBearing: 118,
    hasReturn: true,
    waypoints: [
      { id: 'wp-1', label: 'Capivari (Base)', role: 'Saída', lat: -22.7219, lon: -45.5681, altitudeM: 1620, kmMark: 0 },
      { id: 'wp-2', label: 'Pico do Itapeva', role: 'Intermediário', lat: -22.7568, lon: -45.5245, altitudeM: 2035, kmMark: 24 },
      { id: 'wp-3', label: 'Horto Florestal', role: 'Retorno', lat: -22.6879, lon: -45.4754, altitudeM: 1510, kmMark: 52 },
    ],
  },
  {
    id: 'sul-capitais',
    name: 'Eixo Sul — Curitiba / Florianópolis / Porto Alegre',
    region: 'PR · SC · RS',
    distanceKm: 0,
    elevationGainM: 0,
    description: 'Comparativo direto entre as três capitais monitoradas fora de São Paulo.',
    outboundBearing: 195,
    hasReturn: false,
    waypoints: [
      { id: 'wp-1', label: 'Curitiba (PR)', role: 'Saída', lat: -25.4284, lon: -49.2733, altitudeM: 934, kmMark: 0 },
      { id: 'wp-2', label: 'Florianópolis (SC)', role: 'Intermediário', lat: -27.5954, lon: -48.5480, altitudeM: 3, kmMark: 300 },
      { id: 'wp-3', label: 'Porto Alegre (RS)', role: 'Retorno', lat: -30.0346, lon: -51.2177, altitudeM: 10, kmMark: 710 },
    ],
  },
];

/**
 * Calcula rumo inicial (0–360°) entre dois pontos geográficos.
 */
export function calculateBearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLambda = toRad(lon2 - lon1);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return Math.round((toDeg(Math.atan2(y, x)) + 360) % 360);
}

export function degToCardinal(deg: number): string {
  const dirs = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
  return dirs[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
}

export function describeHeadwind(headwindKmh: number): {
  label: string;
  tone: 'favor' | 'neutro' | 'contra';
} {
  if (headwindKmh >= 12) return { label: `Contra forte (${headwindKmh.toFixed(0)} km/h)`, tone: 'contra' };
  if (headwindKmh >= 4) return { label: `Contra (${headwindKmh.toFixed(0)} km/h)`, tone: 'contra' };
  if (headwindKmh <= -12) return { label: `Favor forte (${Math.abs(headwindKmh).toFixed(0)} km/h)`, tone: 'favor' };
  if (headwindKmh <= -4) return { label: `A favor (${Math.abs(headwindKmh).toFixed(0)} km/h)`, tone: 'favor' };
  return { label: `Neutro / lateral`, tone: 'neutro' };
}
