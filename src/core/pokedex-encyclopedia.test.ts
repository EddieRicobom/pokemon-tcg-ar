import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { openCacheDb } from '../cache/db';
import { createPokedexApi } from './pokedex-api';
import { randomPokedexEntry, regionalNumbers, searchPokedex } from './pokedex-index';
import type { DexIndexEntry } from './pokedex-index';
import { defensiveMatchups, groupHistoricalEntries, historicalEntries, preferredHistoricalEntries, primaryDexSprites, spriteOptions } from './pokedex-records';
import type { DexReference, DexSpecies, DexVersion } from './pokedex-types';
import { loadAdvancedDex } from './pokedex-csv';

const ref = (name: string, id = 1): DexReference => ({ name, url: `https://pokeapi.co/api/v2/pokemon-species/${id}/` });
const pikachu: DexIndexEntry = { id: 25, name: 'pikachu', speciesId: 25, isDefault: true, types: ['electric'], height: 0.4, stats: { speed: 90 } };
const charizard: DexIndexEntry = { id: 6, name: 'charizard', speciesId: 6, isDefault: true, types: ['fire', 'flying'] };
const mega: DexIndexEntry = { id: 10034, name: 'charizard-mega-x', speciesId: 6, isDefault: false, types: ['fire', 'dragon'], isMega: true, isSpecial: true };
const entries: DexIndexEntry[] = [
  pikachu, charizard, mega, { id: 29, name: 'nidoran-f', speciesId: 29, isDefault: true, names: ['Nidoran♀'] },
  { id: 32, name: 'nidoran-m', speciesId: 32, isDefault: true, names: ['Nidoran♂'] },
  { id: 83, name: 'farfetchd', speciesId: 83, isDefault: true, names: ['Farfetch’d'] },
  { id: 122, name: 'mr-mime', speciesId: 122, isDefault: true, names: ['Mr. Mime'] },
  { id: 10168, name: 'mr-mime-galar', speciesId: 122, isDefault: false, isRegional: true },
];

describe('índice da Pokédex', () => {
  it('indexa formas visuais sem confundi-las com novas espécies ou variedades', async () => {
    const rows: Record<string, string> = {
      pokemon: 'header\n201,unown,201,5,50,0,1,1',
      pokemon_species: 'header\n201,unown,2,,,,,,,,0,,,,,0,0',
      pokemon_forms: 'header\n201,unown-a,a,201,1,1,0,0\n10027,unown-question,question,201,1,0,0,0',
      pokemon_form_names: 'header\n10027,9,Question Mark,Unown Question',
      generations: 'header\n2,2,generation-ii', regions: 'header\n2,johto',
    };
    const index = await loadAdvancedDex(async file => rows[file] ?? 'header');
    const found = searchPokedex(index, 'unown question');
    expect(found[0]).toMatchObject({ id: 201, speciesId: 201, form: 'unown-question', isDefault: false });
    expect(index.filter(x => x.isDefault)).toHaveLength(1);
    expect(randomPokedexEntry(found, { formsOnly: true, drawn: new Set(['201:unown-question']) }, () => 0)?.form).toBe('unown-question');
  });
  it('combina nome parcial, número com zeros, erro de digitação, pontuação e formas', () => {
    expect(searchPokedex(entries, 'pik')).toEqual([pikachu]);
    expect(searchPokedex(entries, '#0025')).toEqual([pikachu]);
    expect(searchPokedex(entries, 'pikcahu')).toEqual([pikachu]);
    expect(searchPokedex(entries, 'mega charizard')).toEqual([mega]);
    expect(searchPokedex(entries, 'Mr. Mime').map((entry) => entry.id)).toEqual([122, 10168]);
    expect(searchPokedex(entries, 'farfetchd').map((entry) => entry.id)).toEqual([83]);
    expect(searchPokedex(entries, 'nidoran').map((entry) => entry.id)).toEqual([29, 32]);
    expect(searchPokedex(entries, 'Nidoran♀')[0]?.id).toBe(29);
  });

  it('aplica filtros combinados e interpreta números no contexto regional', () => {
    const numbers = regionalNumbers({ id: 2, name: 'kanto', pokemon_entries: [{ entry_number: 4, pokemon_species: ref('pikachu', 25) }] });
    expect(searchPokedex(entries, '4', { primaryType: 'electric', regionalNumbers: numbers, height: { max: 0.5 }, stats: { speed: { min: 90 } } })).toEqual([pikachu]);
    expect(searchPokedex(entries, '4', { primaryType: 'electric', regionalNumbers: numbers, stats: { speed: { min: 91 } } })).toEqual([]);
    expect(searchPokedex(entries, '', { types: ['dragon'], primaryType: 'fire', mega: true, favorites: new Set([6]) })).toEqual([mega]);
    expect(searchPokedex(entries, '', { movePokemon: new Set([mega.id]), forms: 'species' })).toEqual([]);
  });

  it('sorteia espécies sem ponderar variedades e utiliza um novo ciclo quando necessário', () => {
    const pool = [charizard, mega, pikachu];
    expect(randomPokedexEntry(pool, {}, () => 0.49)).toBe(charizard);
    expect(randomPokedexEntry(pool, {}, () => 0.5)).toBe(pikachu);
    expect(randomPokedexEntry(pool, { formsOnly: true }, () => 0)).toBe(mega);
    expect(randomPokedexEntry(pool, { formsOnly: true, includeSpecial: false }, () => 0)).toBeUndefined();
    expect(randomPokedexEntry(pool, { drawn: new Set([6]), previous: 6 }, () => 0)).toBe(pikachu);
    expect(randomPokedexEntry(pool, { drawn: new Set([6, 25]), previous: 25 }, () => 0)).toBe(charizard);
    expect(randomPokedexEntry(pool, { unvisited: true, visited: new Set([6, 25]) }, () => 0)).toBeUndefined();
  });
});

describe('registros históricos e sprites', () => {
  it('preserva cada registro e agrupa apenas textos idênticos no mesmo idioma', () => {
    const species: DexSpecies = { id: 25, name: 'pikachu', flavor_text_entries: [
      { flavor_text: 'Same\fentry', version: ref('silver'), language: ref('en') },
      { flavor_text: 'Same\nentry', version: ref('red'), language: ref('en') },
      { flavor_text: 'Entrada\u00a0oficial', version: ref('silver'), language: ref('pt-br') },
      { flavor_text: 'Même texte', version: ref('red'), language: ref('fr') },
    ] };
    const versions = new Map<string, DexVersion>([
      ['red', { name: 'red', generation: 'generation-i', versionGroup: 'red-blue', regions: ['kanto'], order: 1 }],
      ['silver', { name: 'silver', generation: 'generation-ii', versionGroup: 'gold-silver', regions: ['johto', 'kanto'], order: 2 }],
    ]);
    const records = historicalEntries(species, versions);
    expect(records.map(({ version, language }) => [version, language])).toEqual([['red', 'en'], ['red', 'fr'], ['silver', 'en'], ['silver', 'pt-br']]);
    expect(groupHistoricalEntries(records)[0]).toMatchObject({ text: 'Same entry', versions: ['red', 'silver'] });
    expect(preferredHistoricalEntries(records).map(({ text }) => text)).toEqual(['Same entry', 'Entrada oficial']);
  });

  it('expõe apenas sprites disponíveis e mantém fallbacks quando falta a animação', () => {
    const art = 'https://example.com/official.png';
    const historical = 'https://example.com/back.gif';
    const pokemon = { sprites: { front_default: null, other: { showdown: { front_default: null }, 'official-artwork': { front_default: art } },
      versions: { 'generation-v': { 'black-white': { animated: { back_shiny_female: historical } } } } } };
    expect(primaryDexSprites(pokemon).map(({ url }) => url)).toEqual([art]);
    expect(spriteOptions(pokemon)[1]).toMatchObject({ url: historical, back: true, shiny: true, female: true, animated: true });
    expect(spriteOptions({})).toEqual([]);
    expect(defensiveMatchups(['steel', 'ground'])).toContainEqual({ type: 'electric', multiplier: 0 });
  });
});

describe('cache e paginação da PokéAPI', () => {
  it('carrega páginas do catálogo sob demanda, deduplica e serve dados consultados em outra instância offline', async () => {
    let clock = 0;
    const db = await openCacheDb('pokedex-test-offline');
    const fetchImpl = vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url));
      if (path.pathname.endsWith('/25/')) return Response.json({ id: 25, name: 'pikachu' });
      if (path.searchParams.get('offset') === '1') return Response.json({ count: 2, next: null, results: [ref('future', 21000)] });
      return Response.json({ count: 2, next: 'https://pokeapi.co/api/v2/pokemon-species/?offset=1', results: [ref('pikachu', 25)] });
    });
    const api = createPokedexApi({ fetchImpl, cache: async () => db, now: () => clock });
    const [first, second] = await Promise.all([api.speciesIndex(), api.speciesIndex()]);
    expect(first.map(({ id }) => id)).toEqual([25, 21000]);
    expect(second).toEqual(first);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    await api.pokemon(25);
    const offline = createPokedexApi({ fetchImpl: async () => { throw new Error('sem rede'); }, cache: async () => db, now: () => clock });
    clock = 31 * 24 * 60 * 60 * 1000;
    expect(await offline.speciesIndex()).toEqual(first);
    expect(await offline.pokemon(25)).toEqual({ id: 25, name: 'pikachu' });
    await expect(offline.pokemon(6)).rejects.toThrow('sem rede');
    db.close();
  });
});
