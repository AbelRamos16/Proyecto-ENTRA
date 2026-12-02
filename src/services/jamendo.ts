import { env } from '../config/env.ts';

export type JamendoInstrumental = {
  id: string; title: string; artist: string; duration: number;
  audioUrl: string; trackUrl: string; license: string; licenseUrl: string; imageUrl: string;
};
type JamendoTrack = {
  id?: unknown; name?: unknown; artist_name?: unknown; duration?: unknown;
  audio?: unknown; shareurl?: unknown; license_ccurl?: unknown; image?: unknown;
  album_image?: unknown; vocalinstrumental?: unknown;
};
function safeHttps(value: unknown): string {
  if (typeof value !== 'string') return '';
  try { const url = new URL(value); return url.protocol === 'https:' ? url.href : ''; }
  catch { return ''; }
}
function safeLicense(value: unknown): string {
  if (typeof value !== 'string') return '';
  const normalized=value.replace(/^http:\/\/creativecommons\.org\//i,'https://creativecommons.org/');
  return safeHttps(normalized);
}
function mapInstrumental(track: JamendoTrack): JamendoInstrumental | undefined {
  const id = typeof track.id === 'string' || typeof track.id === 'number' ? String(track.id) : '';
  const audioUrl = safeHttps(track.audio), trackUrl = safeHttps(track.shareurl), licenseUrl = safeLicense(track.license_ccurl);
  const duration = Number(track.duration);
  if (!/^\d+$/.test(id) || !audioUrl || !trackUrl || !licenseUrl || !Number.isFinite(duration) || duration < 5) return undefined;
  // Evita licencias NoDerivatives: ENTRA permite que el colaborador cree una aportación nueva.
  if (!/creativecommons\.org\/licenses\/by(-nc)?(-sa)?\//i.test(licenseUrl)) return undefined;
  if (typeof track.vocalinstrumental === 'string' && track.vocalinstrumental !== 'instrumental') return undefined;
  return {
    id, title: typeof track.name === 'string' ? track.name.slice(0, 160) : 'Instrumental',
    artist: typeof track.artist_name === 'string' ? track.artist_name.slice(0, 120) : 'Artista Jamendo',
    duration, audioUrl, trackUrl, licenseUrl,
    license: licenseUrl.match(/licenses\/([^/]+)/i)?.[1]?.toUpperCase() ?? 'Creative Commons',
    imageUrl: safeHttps(track.album_image) || safeHttps(track.image),
  };
}
async function queryTracks(params: URLSearchParams): Promise<JamendoInstrumental[]> {
  if (!env.jamendoClientId) throw new Error('Falta configurar JAMENDO_CLIENT_ID en el servidor.');
  params.set('client_id', env.jamendoClientId);
  params.set('format', 'json'); params.set('limit', '100');
  params.set('vocalinstrumental', 'instrumental'); params.set('include', 'licenses');
  params.set('audioformat', 'mp31'); params.set('type', 'single albumtrack');
  const response = await fetch('https://api.jamendo.com/v3.0/tracks/?' + params.toString(), { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error('Jamendo no pudo completar la búsqueda ahora.');
  const body = await response.json() as { results?: JamendoTrack[] };
  return (body.results ?? []).map(mapInstrumental).filter((track): track is JamendoInstrumental => Boolean(track)).slice(0,20);
}
let featuredCache: { expires: number; tracks: JamendoInstrumental[] } | undefined;
export async function getFeaturedJamendoInstrumentals(): Promise<JamendoInstrumental[]> {
  if(featuredCache&&featuredCache.expires>Date.now())return featuredCache.tracks;
  const tracks=await queryTracks(new URLSearchParams({ order: 'popularity_total' }));
  featuredCache={tracks,expires:Date.now()+15*60*1000};
  return tracks;
}
