import { POKEAPI, getJson } from '../app/pokemon-data-service';
import { openCacheDb } from '../cache/db';
import type { CacheDb } from '../cache/db';
import { DEX_CSV_BASE, loadAdvancedDex, loadDexVersions } from './pokedex-csv';
import { dexResourceId } from './pokedex-index';
import type { DexIndexEntry } from './pokedex-index';
import type {
  DexAbility, DexCharacteristic, DexEggGroup, DexEncounter, DexEvolutionChain, DexForm, DexGeneration, DexGrowthRate,
  DexMove, DexPage, DexPokemon, DexReference, DexRegion, DexRegional, DexSpecies, DexType, DexVersion, DexVersionGroup, DexVersionResource,
} from './pokedex-types';

export type * from './pokedex-types';

type DexId = string | number;
type DexCacheStore = Pick<CacheDb, 'get' | 'put'>;
interface DexApiOptions { fetchImpl?: typeof fetch; cache?: () => Promise<DexCacheStore>; now?: () => number; timeoutMs?: number }
interface CacheEntry<T> { value: T; updated: number }

const DAY = 24 * 60 * 60 * 1000;
const PREFIX = 'pokedex:v1:';

export function createPokedexApi(options: DexApiOptions = {}) {
  let storage: Promise<DexCacheStore | undefined> | undefined;
  const running = new Map<string, Promise<unknown>>();
  const now = options.now ?? Date.now;
  function db() {
    storage ??= Promise.resolve().then(() => options.cache ? options.cache() : openCacheDb()).catch(() => undefined);
    return storage;
  }

  function cached<T>(key: string, read: () => Promise<T>, maxAge = 30 * DAY): Promise<T> {
    const pending = running.get(key);
    if (pending) return pending as Promise<T>;
    const request = (async () => {
      const store = await db();
      const cacheKey = PREFIX + key;
      const saved = await store?.get('meta', cacheKey).catch(() => undefined) as CacheEntry<T> | undefined;
      if (saved && now() - saved.updated < maxAge) return saved.value;
      try {
        const value = await read();
        await store?.put('meta', { value, updated: now() } satisfies CacheEntry<T>, cacheKey).catch(() => undefined);
        return value;
      } catch (error) {
        if (saved) return saved.value;
        throw error;
      }
    })().finally(() => running.delete(key));
    running.set(key, request);
    return request;
  }

  function endpoint<T>(path: string): Promise<T> {
    return cached(`api:${path}`, () => getJson(`${POKEAPI}/${path}`, options) as Promise<T>);
  }

  function resource<T>(kind: string, id: DexId): Promise<T> {
    return endpoint(`${kind}/${encodeURIComponent(String(id).trim().toLowerCase())}/`);
  }

  function list(kind: string): Promise<DexReference[]> {
    return cached(`list:${kind}`, async () => {
      const results: DexReference[] = [];
      let next: string | null = `${POKEAPI}/${kind}/?limit=2000`;
      const visited = new Set<string>();
      while (next && !visited.has(next)) {
        visited.add(next);
        const page = await getJson(next, options) as DexPage;
        results.push(...page.results);
        next = page.next;
      }
      return results;
    }, DAY);
  }

  const csvRequests = new Map<string, Promise<string>>();
  function csv(file: string): Promise<string> {
    const pending = csvRequests.get(file);
    if (pending) return pending;
    const fetcher = options.fetchImpl ?? fetch;
    const url = `${DEX_CSV_BASE}/${file}.csv`;
    const request = (async () => {
      for (let attempt = 0; ; attempt++) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 10000);
        try {
          const response = await fetcher(url, { signal: controller.signal });
          if (!response.ok) throw new Error(`HTTP ${response.status} (${file})`);
          return await response.text();
        } catch (error) {
          if (attempt >= 1 || (error instanceof Error && error.message.startsWith('HTTP 404'))) throw error;
        } finally {
          clearTimeout(timeout);
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    })().finally(() => csvRequests.delete(file));
    csvRequests.set(file, request);
    return request;
  }

  async function speciesIndex(): Promise<DexIndexEntry[]> {
    return (await list('pokemon-species')).flatMap((item) => {
      const id = dexResourceId(item);
      return id === undefined ? [] : [{ id, name: item.name, speciesId: id, isDefault: true }];
    });
  }

  async function advancedIndex(): Promise<DexIndexEntry[]> {
    const [advanced, essential] = await Promise.all([cached('advanced-v2-forms', () => loadAdvancedDex(csv), DAY), speciesIndex()]);
    const covered = new Set(advanced.filter((entry) => entry.isDefault).map((entry) => entry.speciesId));
    return [...advanced, ...essential.filter((entry) => !covered.has(entry.speciesId))];
  }

  const move = (id: DexId) => resource<DexMove>('move', id);
  async function movePokemon(id: DexId): Promise<Set<number> | undefined> {
    const { learned_by_pokemon } = await move(id);
    if (!learned_by_pokemon) return undefined;
    return new Set(learned_by_pokemon.flatMap((item) => dexResourceId(item) ?? []));
  }

  return {
    speciesIndex,
    advancedIndex,
    species: (id: DexId) => resource<DexSpecies>('pokemon-species', id),
    pokemon: (id: DexId) => resource<DexPokemon>('pokemon', id),
    evolutionChain: (id: DexId) => resource<DexEvolutionChain>('evolution-chain', id),
    form: (id: DexId) => resource<DexForm>('pokemon-form', id),
    move,
    movePokemon,
    ability: (id: DexId) => resource<DexAbility>('ability', id),
    encounters: (id: DexId) => endpoint<DexEncounter[]>(`pokemon/${encodeURIComponent(String(id).trim().toLowerCase())}/encounters/`),
    generation: (id: DexId) => resource<DexGeneration>('generation', id),
    generations: () => list('generation'),
    regionalDex: (id: DexId) => resource<DexRegional>('pokedex', id),
    regionalDexes: () => list('pokedex'),
    region: (id: DexId) => resource<DexRegion>('region', id),
    regions: () => list('region'),
    version: (id: DexId) => resource<DexVersionResource>('version', id),
    versions: () => cached<Map<string, DexVersion>>('versions', () => loadDexVersions(csv), DAY),
    versionGroup: (id: DexId) => resource<DexVersionGroup>('version-group', id),
    type: (id: DexId) => resource<DexType>('type', id),
    eggGroup: (id: DexId) => resource<DexEggGroup>('egg-group', id),
    growthRate: (id: DexId) => resource<DexGrowthRate>('growth-rate', id),
    characteristic: (id: DexId) => resource<DexCharacteristic>('characteristic', id),
    moves: () => list('move'),
    abilities: () => list('ability'),
  };
}

export const pokedexApi = createPokedexApi();
