type AlbumArtwork = {
  title: string;
  creator: string;
  provider: 'Deezer' | 'Openverse';
  imageUrl: string;
  sourceUrl: string;
  licenseUrl?: string;
  license?: string;
};

type DeezerAlbum = {
  title?: unknown;
  cover_xl?: unknown;
  cover_big?: unknown;
  link?: unknown;
  artist?: { name?: unknown };
};

type OpenverseImage = {
  title?: unknown;
  creator?: unknown;
  license?: unknown;
  license_url?: unknown;
  foreign_landing_url?: unknown;
  thumbnail?: unknown;
};

const resultsCache = new Map<string, { expiresAt: number; albums: AlbumArtwork[] }>();
const CACHE_TTL = 6 * 60 * 60 * 1000;

function safeHttpsUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.toString() : null;
  } catch { return null; }
}

function hash(value: string): number {
  let result = 2166136261;
  for (const character of value) result = Math.imul(result ^ character.charCodeAt(0), 16777619);
  return result >>> 0;
}

async function deezerAlbums(genre: string): Promise<AlbumArtwork[]> {
  const url = new URL('https://api.deezer.com/search/album');
  url.searchParams.set('q', genre);
  url.searchParams.set('limit', '25');
  const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(5000) });
  if (!response.ok) return [];
  const data = await response.json() as { data?: DeezerAlbum[] };
  return (data.data ?? []).flatMap((album): AlbumArtwork[] => {
    const imageUrl = safeHttpsUrl(album.cover_xl) ?? safeHttpsUrl(album.cover_big);
    const sourceUrl = safeHttpsUrl(album.link);
    if (!imageUrl || !sourceUrl) return [];
    return [{
      title: typeof album.title === 'string' ? album.title.slice(0, 120) : 'Álbum',
      creator: typeof album.artist?.name === 'string' ? album.artist.name.slice(0, 100) : 'Artista',
      provider: 'Deezer', imageUrl, sourceUrl,
    }];
  });
}

async function openverseImages(genre: string): Promise<AlbumArtwork[]> {
  const url = new URL('https://api.openverse.org/v1/images/');
  url.searchParams.set('q', `${genre} abstract music album artwork`);
  url.searchParams.set('license', 'cc0,pdm,by,by-sa');
  url.searchParams.set('license_type', 'commercial');
  url.searchParams.set('page_size', '25');
  const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(4500) });
  if (!response.ok) return [];
  const data = await response.json() as { results?: OpenverseImage[] };
  return (data.results ?? []).flatMap((image): AlbumArtwork[] => {
    const imageUrl = safeHttpsUrl(image.thumbnail);
    const sourceUrl = safeHttpsUrl(image.foreign_landing_url);
    const licenseUrl = safeHttpsUrl(image.license_url);
    if (!imageUrl || !sourceUrl || !licenseUrl) return [];
    return [{
      title: typeof image.title === 'string' ? image.title.slice(0, 120) : 'Arte musical',
      creator: typeof image.creator === 'string' ? image.creator.slice(0, 100) : 'Autoría indicada en la fuente',
      provider: 'Openverse', imageUrl, sourceUrl, licenseUrl,
      license: typeof image.license === 'string' ? image.license.toUpperCase() : 'LICENCIA ABIERTA',
    }];
  });
}

export async function getAlbumArtwork(genre: string, seed: string): Promise<AlbumArtwork | null> {
  const normalizedGenre = genre.trim().slice(0, 48);
  if (!normalizedGenre || !/^[\p{L}\p{N} .&'-]+$/u.test(normalizedGenre) || !/^\d{1,16}$/.test(seed)) return null;
  const key = normalizedGenre.toLocaleLowerCase('es');
  let cached = resultsCache.get(key);
  if (!cached || cached.expiresAt < Date.now()) {
    let albums: AlbumArtwork[] = [];
    try { albums = await deezerAlbums(normalizedGenre); } catch { /* Sigue con imágenes abiertas si Deezer no responde. */ }
    if (!albums.length) {
      try { albums = await openverseImages(normalizedGenre); } catch { return null; }
    }
    cached = { expiresAt: Date.now() + CACHE_TTL, albums };
    resultsCache.set(key, cached);
    if (resultsCache.size > 100) resultsCache.delete(resultsCache.keys().next().value!);
  }
  if (!cached.albums.length) return null;
  return cached.albums[hash(seed) % cached.albums.length] ?? null;
}
