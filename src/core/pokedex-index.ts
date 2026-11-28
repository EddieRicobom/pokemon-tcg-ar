import type { BaseStats, StatKey } from './pokemon-data';
import type { DexReference, DexRegional } from './pokedex-types';

export interface DexIndexEntry {
  id: number;
  name: string;
  speciesId: number;
  isDefault: boolean;
  /** Forma visual dentro de uma variedade; não é um ID de Pokémon nem uma espécie nova. */
  form?: string;
  names?: string[];
  genera?: string[];
  generation?: string;
  region?: string;
  types?: string[];
  isLegendary?: boolean;
  isMythical?: boolean;
  isBaby?: boolean;
  isMega?: boolean;
  isRegional?: boolean;
  isSpecial?: boolean;
  height?: number;
  weight?: number;
  stats?: Partial<BaseStats>;
  abilities?: string[];
}

export type DexSort = 'number' | 'name' | 'height' | 'weight' | 'generation' | 'total' | StatKey;
export type DexRange = { min?: number; max?: number };
export interface DexFilters {
  generation?: string;
  region?: string;
  regionalNumbers?: ReadonlyMap<number, number>;
  primaryType?: string;
  secondaryType?: string;
  types?: readonly string[];
  legendary?: boolean;
  mythical?: boolean;
  baby?: boolean;
  mega?: boolean;
  regional?: boolean;
  ability?: string;
  movePokemon?: ReadonlySet<number>;
  height?: DexRange;
  weight?: DexRange;
  stats?: Partial<Record<StatKey | 'total', DexRange>>;
  favorites?: ReadonlySet<number>;
  forms?: 'species' | 'all' | 'forms';
}

export function dexResourceId(resource: DexReference | { url: string } | null | undefined): number | undefined {
  const id = Number(resource?.url.match(/\/(\d+)\/?$/)?.[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

export function regionalNumbers(dex: DexRegional): Map<number, number> {
  const numbers = new Map<number, number>();
  for (const { entry_number, pokemon_species } of dex.pokemon_entries ?? []) {
    const id = dexResourceId(pokemon_species);
    if (id !== undefined) numbers.set(id, entry_number);
  }
  return numbers;
}

export function normalizeDexQuery(value: string): string {
  return value.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
    .replaceAll('♀', ' f ').replaceAll('♂', ' m ').replace(/['’‘]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const compact = (value: string) => value.replaceAll(' ', '');
const normalizedEntries = new WeakMap<DexIndexEntry, { names: string[]; genera: string[] }>();

function aliases(entry: DexIndexEntry) {
  const cached = normalizedEntries.get(entry);
  if (cached) return cached;
  const names = [...new Set([entry.name, ...(entry.names ?? [])].map(normalizeDexQuery))];
  const genera = [...new Set((entry.genera ?? []).map(normalizeDexQuery))];
  const values = { names, genera };
  normalizedEntries.set(entry, values);
  return values;
}

/** Edit distance with adjacent transpositions and a bounded early exit. */
function editDistance(a: string, b: string, tolerance: number): number {
  if (Math.abs(a.length - b.length) > tolerance) return tolerance + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  let beforePrevious = previous;
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(current[j - 1]! + 1, previous[j]! + 1, previous[j - 1]! + Number(a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        current[j] = Math.min(current[j]!, beforePrevious[j - 2]! + 1);
      }
    }
    if (Math.min(...current) > tolerance) return tolerance + 1;
    beforePrevious = previous;
    previous = current;
  }
  return previous[b.length]!;
}

function rank(entry: DexIndexEntry, query: string, number: number, numberQuery: boolean): number {
  if (!query) return 0;
  if (numberQuery) return Number(query) === number ? 0 : Infinity;
  const { names, genera } = aliases(entry);
  const joined = compact(query);
  if (names.some((name) => compact(name) === joined)) return 0;
  if (names.some((name) => compact(name).startsWith(joined))) return 1;
  const tokens = query.split(' ');
  if (names.some((name) => compact(name).includes(joined) || tokens.every((part) => name.split(' ').some((word) => word.startsWith(part))))) return 2;
  if (genera.some((genus) => genus.includes(query))) return 3;
  if (joined.length < 4) return Infinity;
  const tolerance = joined.length >= 8 ? 2 : 1;
  const distance = Math.min(...names.map((name) => editDistance(joined, compact(name), tolerance)));
  return distance <= tolerance ? 3 + distance : Infinity;
}

function totalStats(stats: Partial<BaseStats> | undefined): number | undefined {
  const values = Object.values(stats ?? {});
  return values.length === 6 ? values.reduce((sum, value) => sum + value, 0) : undefined;
}

function inRange(value: number | undefined, range: DexRange | undefined): boolean {
  if (range?.min === undefined && range?.max === undefined) return true;
  return value !== undefined && value >= (range.min ?? -Infinity) && value <= (range.max ?? Infinity);
}

function matchesFilters(entry: DexIndexEntry, filters: DexFilters): boolean {
  return (!filters.regionalNumbers || filters.regionalNumbers.has(entry.speciesId))
    && (!filters.generation || entry.generation === filters.generation)
    && (!filters.region || entry.region === filters.region)
    && (!filters.primaryType || entry.types?.[0] === filters.primaryType)
    && (!filters.secondaryType || entry.types?.[1] === filters.secondaryType)
    && (!filters.types || filters.types.every((type) => entry.types?.includes(type)))
    && (!filters.legendary || entry.isLegendary === true)
    && (!filters.mythical || entry.isMythical === true)
    && (!filters.baby || entry.isBaby === true)
    && (!filters.mega || entry.isMega === true)
    && (!filters.regional || entry.isRegional === true)
    && (!filters.ability || entry.abilities?.includes(filters.ability) === true)
    && (!filters.movePokemon || filters.movePokemon.has(entry.id))
    && (!filters.favorites || filters.favorites.has(entry.speciesId))
    && (filters.forms !== 'species' || entry.isDefault)
    && (filters.forms !== 'forms' || !entry.isDefault)
    && inRange(entry.height, filters.height) && inRange(entry.weight, filters.weight)
    && Object.entries(filters.stats ?? {}).every(([key, range]) => inRange(key === 'total' ? totalStats(entry.stats) : entry.stats?.[key as StatKey], range));
}

function sortValue(entry: DexIndexEntry, sort: Exclude<DexSort, 'number' | 'name' | 'generation'>): number {
  return (sort === 'height' || sort === 'weight' ? entry[sort] : sort === 'total' ? totalStats(entry.stats) : entry.stats?.[sort]) ?? Number.MAX_SAFE_INTEGER;
}

const ROMAN_VALUES: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
function generationOrder(slug: string | undefined): number {
  const numeral = slug?.match(/^generation-([ivxlcdm]+)$/)?.[1];
  if (!numeral) return Number.MAX_SAFE_INTEGER;
  const digits = [...numeral].map((symbol) => ROMAN_VALUES[symbol] ?? 0);
  return digits.reduce((sum, digit, index) => sum + (digit < (digits[index + 1] ?? 0) ? -digit : digit), 0);
}

export function searchPokedex(entries: readonly DexIndexEntry[], input: string, filters: DexFilters = {}, sort: DexSort = 'number'): DexIndexEntry[] {
  const query = normalizeDexQuery(input);
  const numberQuery = /^\s*#?\s*\d+\s*$/.test(input);
  const numberOf = (entry: DexIndexEntry) => filters.regionalNumbers?.get(entry.speciesId) ?? entry.speciesId;
  const results = entries.flatMap((entry) => {
    if (!matchesFilters(entry, filters)) return [];
    const score = rank(entry, query, numberOf(entry), numberQuery);
    return Number.isFinite(score) ? [{ entry, score }] : [];
  });
  return results.sort((a, b) => a.score - b.score
    || (sort === 'name' ? a.entry.name.localeCompare(b.entry.name, 'pt-BR')
      : sort === 'generation' ? generationOrder(a.entry.generation) - generationOrder(b.entry.generation)
      : sort === 'number' ? numberOf(a.entry) - numberOf(b.entry) : sortValue(a.entry, sort) - sortValue(b.entry, sort))
    || Number(b.entry.isDefault) - Number(a.entry.isDefault) || a.entry.id - b.entry.id).map(({ entry }) => entry);
}

export interface DexRandomOptions {
  formsOnly?: boolean;
  includeSpecial?: boolean;
  unvisited?: boolean;
  visited?: ReadonlySet<number>;
  drawn?: ReadonlySet<number | string>;
  previous?: number;
  previousForm?: string;
}

export function dexEntryKey(entry: DexIndexEntry): number | string { return entry.form ? `${entry.id}:${entry.form}` : entry.id; }

export function randomPokedexEntry(entries: readonly DexIndexEntry[], options: DexRandomOptions = {}, random = Math.random): DexIndexEntry | undefined {
  const eligible = entries.filter((entry) => (options.formsOnly ? !entry.isDefault : entry.isDefault)
    && (options.includeSpecial !== false || !entry.isSpecial)
    && (!options.unvisited || !options.visited?.has(entry.speciesId)));
  const fresh = eligible.filter((entry) => !options.drawn?.has(dexEntryKey(entry)));
  const cycle = fresh.length ? fresh : eligible;
  const pool = cycle.length > 1 ? cycle.filter((entry) => entry.id !== options.previous || entry.form !== options.previousForm) : cycle;
  if (pool.length === 0) return undefined;
  return pool[Math.floor(random() * pool.length)];
}
