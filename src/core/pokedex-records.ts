import { typeEffectiveness } from './battle';
import { isPokemonType, POKEMON_TYPES, prettyMoveName } from './pokemon-data';
import type { PokemonType } from './pokemon-data';
import type { DexDescription, DexName, DexPokemon, DexReference, DexSpecies, DexVersion } from './pokedex-types';

export function normalizeDexText(text: string): string {
  return text.normalize('NFC').replace(/[\u00ad\u200b\ufeff]/g, '').replace(/\s+/gu, ' ').trim();
}

export function isBrazilianPortuguese(language: string): boolean {
  return language.toLowerCase().replace('_', '-') === 'pt-br';
}

export function preferredDexLanguage<T extends { language: DexReference }>(values: readonly T[] | undefined): T | undefined {
  return values?.find(({ language }) => isBrazilianPortuguese(language.name))
    ?? values?.find(({ language }) => language.name === 'en');
}

export function localizedDexName(names: readonly DexName[] | undefined, fallback: string): string {
  return preferredDexLanguage(names)?.name ?? prettyMoveName(fallback);
}

export function dexDescription(source: DexDescription, versionGroup?: string): { text: string; language: string } | undefined {
  const entries = source.flavor_text_entries;
  const flavor = preferredDexLanguage(entries?.filter((entry) => !versionGroup || entry.version_group.name === versionGroup));
  if (flavor) return { text: normalizeDexText(flavor.flavor_text), language: flavor.language.name };
  const effect = preferredDexLanguage(source.effect_entries);
  if (effect) return { text: normalizeDexText(effect.short_effect || effect.effect), language: effect.language.name };
  const fallback = preferredDexLanguage(entries);
  return fallback ? { text: normalizeDexText(fallback.flavor_text), language: fallback.language.name } : undefined;
}

export interface DexHistoricalEntry {
  id: string;
  text: string;
  language: string;
  version: string;
  versionGroup?: string;
  generation?: string;
  regions: string[];
  order: number | null;
}

export function historicalEntries(species: DexSpecies, versions?: ReadonlyMap<string, DexVersion>): DexHistoricalEntry[] {
  const byVersion = new Map([...versions?.keys() ?? []].map((name, index) => [name, index]));
  const entries = (species.flavor_text_entries ?? []).flatMap(({ flavor_text, version, language }, index) => {
    const text = normalizeDexText(flavor_text);
    if (!text) return [];
    const metadata = versions?.get(version.name);
    return [{ id: `${species.id}:${version.name}:${language.name}:${index}`, text, language: language.name, version: version.name,
      versionGroup: metadata?.versionGroup, generation: metadata?.generation, regions: metadata?.regions ?? [], order: metadata?.order ?? null }];
  });
  return entries.sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity)
    || (byVersion.get(a.version) ?? Infinity) - (byVersion.get(b.version) ?? Infinity));
}

export function preferredHistoricalEntries(entries: readonly DexHistoricalEntry[]): DexHistoricalEntry[] {
  const ptVersions = new Set(entries.filter((entry) => isBrazilianPortuguese(entry.language)).map((entry) => entry.version));
  return entries.filter((entry) => isBrazilianPortuguese(entry.language) || (entry.language === 'en' && !ptVersions.has(entry.version)));
}

export interface DexHistoricalGroup {
  id: string;
  text: string;
  language: string;
  versions: string[];
  entries: DexHistoricalEntry[];
}

export function groupHistoricalEntries(entries: readonly DexHistoricalEntry[]): DexHistoricalGroup[] {
  const groups = new Map<string, DexHistoricalGroup>();
  for (const entry of entries) {
    const key = `${entry.language}:${entry.text}`;
    const group = groups.get(key);
    if (group) {
      group.entries.push(entry);
      if (!group.versions.includes(entry.version)) group.versions.push(entry.version);
    } else {
      groups.set(key, { id: entry.id, text: entry.text, language: entry.language, versions: [entry.version], entries: [entry] });
    }
  }
  return [...groups.values()];
}

export interface DexSpriteOption {
  id: string;
  url: string;
  group: string;
  label: string;
  animated: boolean;
  shiny: boolean;
  back: boolean;
  female: boolean;
  pixelated: boolean;
}

type SpriteTree = Record<string, unknown>;
const asTree = (value: unknown): SpriteTree => value && typeof value === 'object' && !Array.isArray(value) ? value as SpriteTree : {};
const spriteSources = [
  ['showdown', 'Showdown', true], ['', 'Sprite padrão', true], ['official-artwork', 'Arte oficial', false],
  ['home', 'Pokémon HOME', false], ['dream_world', 'Dream World', false],
] as const;

function spriteGroup(value: unknown, source: string, group: string, pixelated: boolean, animated = false): DexSpriteOption[] {
  return Object.entries(asTree(value)).flatMap(([key, url]) => {
    if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return [];
    const flags = key.split('_');
    if (!flags.includes('front') && !flags.includes('back')) return [];
    const shiny = flags.includes('shiny');
    const female = flags.includes('female');
    const back = flags.includes('back');
    const variants = [back ? 'Costas' : 'Frente', shiny && 'Shiny', female && 'Fêmea',
      flags.includes('gray') && 'Cinza', flags.includes('transparent') && 'Transparente', flags.includes('gbc') && 'Game Boy Color'].filter(Boolean);
    return [{ id: `${source}:${key}`, url, group, animated: animated || /\.gif(?:$|\?)/i.test(url),
      label: variants.join(' · '), shiny, back, female, pixelated }];
  }).sort((a, b) => Number(a.back) - Number(b.back) || Number(a.shiny) - Number(b.shiny)
    || Number(a.female) - Number(b.female) || a.label.length - b.label.length);
}

export function spriteOptions(pokemon: Pick<DexPokemon, 'sprites'>): DexSpriteOption[] {
  const root = asTree(pokemon.sprites);
  const other = asTree(root.other);
  const options = spriteSources.flatMap(([source, name, pixels]) => spriteGroup(source ? other[source] : root, source || 'default', name, pixels));
  for (const [generation, versions] of Object.entries(asTree(root.versions))) {
    for (const [version, sprites] of Object.entries(asTree(versions))) {
      const group = `${prettyMoveName(generation).replace(/^Generation /, 'Geração ').replace(/\b[ivxlcdm]+\b/gi, (part) => part.toUpperCase())} · ${prettyMoveName(version)}`;
      options.push(...spriteGroup(sprites, `${generation}:${version}`, group, true));
      options.push(...spriteGroup(asTree(sprites).animated, `${generation}:${version}:animated`, `${group} animado`, true, true));
    }
  }
  return options;
}

export function primaryDexSprites(pokemon: Pick<DexPokemon, 'sprites'>): DexSpriteOption[] {
  return spriteOptions(pokemon).filter((sprite) => ['showdown:front_default', 'default:front_default', 'official-artwork:front_default', 'home:front_default', 'dream_world:front_default'].includes(sprite.id));
}

export interface DexDefensiveMatchup { type: PokemonType; multiplier: number }
export function defensiveMatchups(types: readonly (string | { type: DexReference })[]): DexDefensiveMatchup[] {
  const defenders = types.map((type) => typeof type === 'string' ? type : type.type.name);
  if (defenders.length === 0 || !defenders.every(isPokemonType)) return [];
  return POKEMON_TYPES.map((type) => ({ type, multiplier: typeEffectiveness(type, defenders) }))
    .filter(({ multiplier }) => multiplier !== 1).sort((a, b) => b.multiplier - a.multiplier);
}
