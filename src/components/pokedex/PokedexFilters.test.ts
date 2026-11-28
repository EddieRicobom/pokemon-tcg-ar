import { createApp, h, nextTick } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pokedexApi } from '../../core/pokedex-api';
import { searchPokedex } from '../../core/pokedex-index';
import type { DexFilters, DexIndexEntry, DexSort } from '../../core/pokedex-index';
import PokedexFilters from './PokedexFilters.vue';

const resource = (name: string, id: number) => ({ name, url: `https://pokeapi.co/api/v2/pokemon-species/${id}/` });
const pikachu: DexIndexEntry = {
  id: 25, name: 'pikachu', speciesId: 25, isDefault: true, region: 'kanto', generation: 'generation-i',
  types: ['electric'], height: 0.4, weight: 6, stats: { speed: 90 }, abilities: ['static'],
};
const charizard: DexIndexEntry = {
  id: 6, name: 'charizard', speciesId: 6, isDefault: true, region: 'kanto', generation: 'generation-i',
  types: ['fire', 'flying'], height: 1.7, weight: 90.5, stats: { speed: 100 }, abilities: ['blaze'],
};
const demoEntries = [charizard, pikachu];
let cleanup: (() => void) | undefined;

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.restoreAllMocks();
});

function mount() {
  const host = document.createElement('div');
  document.body.append(host);
  const updateFilters = vi.fn<(filters: DexFilters | null) => void>();
  const updateSort = vi.fn<(sort: DexSort) => void>();
  const updateRandom = vi.fn();
  const app = createApp({
    render: () => h(PokedexFilters, {
      entries: demoEntries,
      advancedReady: true,
      favorites: new Set([25]),
      'onUpdate:filters': updateFilters,
      'onUpdate:sort': updateSort,
      'onUpdate:random': updateRandom,
    }),
  });
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };

  function open(summary: string) {
    const node = [...host.querySelectorAll('summary')].find((item) => item.textContent === summary);
    const details = node?.parentElement;
    if (!(details instanceof HTMLDetailsElement)) throw new Error(`Seção ausente: ${summary}`);
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    return details;
  }

  function control<T extends HTMLInputElement | HTMLSelectElement>(label: string, selector: string, scope: ParentNode = host): T {
    const node = [...scope.querySelectorAll('label')].find((item) => item.firstChild?.textContent?.trim() === label);
    const field = node?.querySelector<T>(selector);
    if (!field) throw new Error(`Campo ausente: ${label}`);
    return field;
  }

  function choose(label: string, value: string, scope?: ParentNode) {
    const field = control<HTMLSelectElement>(label, 'select', scope);
    field.value = value;
    field.dispatchEvent(new Event('change'));
  }

  function check(label: string) {
    const field = [...host.querySelectorAll('label')].find((item) => item.textContent?.trim() === label)?.querySelector('input');
    if (!field) throw new Error(`Caixa ausente: ${label}`);
    field.checked = !field.checked;
    field.dispatchEvent(new Event('change'));
  }

  function enterRange(group: string, label: string, value: string) {
    const scope = [...host.querySelectorAll('fieldset')].find((item) => item.querySelector('legend')?.textContent === group);
    const field = control<HTMLInputElement>(label, 'input', scope);
    field.value = value;
    field.dispatchEvent(new Event('input'));
  }

  return { open, choose, check, enterRange, updateFilters, updateSort, updateRandom };
}

function mockLists() {
  vi.spyOn(pokedexApi, 'regionalDexes').mockResolvedValue([resource('kanto', 2)]);
  vi.spyOn(pokedexApi, 'generations').mockResolvedValue([resource('generation-i', 1)]);
  vi.spyOn(pokedexApi, 'moves').mockResolvedValue([resource('thunderbolt', 85), resource('flamethrower', 53)]);
}

describe('controles de busca e sorteio da Pokédex', () => {
  it('combina número regional, dados de combate, medidas e favoritos', async () => {
    mockLists();
    vi.spyOn(pokedexApi, 'regionalDex').mockResolvedValue({
      id: 2, name: 'kanto', pokemon_entries: [{ entry_number: 4, pokemon_species: resource('pikachu', 25) }],
    });
    const move = vi.spyOn(pokedexApi, 'movePokemon').mockResolvedValue(new Set([25]));
    const { open, choose, check, enterRange, updateFilters, updateSort } = mount();
    expect(move).not.toHaveBeenCalled();

    open('Filtros e ordenação');
    open('Movimento aprendido');
    await vi.waitFor(() => {
      choose('Pokédex para numeração', 'kanto');
      expect(pokedexApi.regionalDex).toHaveBeenCalledWith('kanto');
    });
    choose('Tipo primário', 'electric');
    choose('Habilidade', 'static');
    choose('Movimento', 'thunderbolt');
    choose('Ordenar por', 'speed');
    check('Favoritos');
    enterRange('Altura (m)', 'Máximo', '0.5');
    enterRange('Velocidade', 'Mínimo', '90');
    await vi.waitFor(() => {
      const filters = updateFilters.mock.lastCall?.[0];
      expect(filters).toMatchObject({
        primaryType: 'electric', ability: 'static', height: { max: 0.5 }, stats: { speed: { min: 90 } },
        favorites: new Set([25]), movePokemon: new Set([25]), regionalNumbers: new Map([[25, 4]]),
      });
      expect(searchPokedex(demoEntries, '#004', filters ?? {}, updateSort.mock.lastCall?.[0])).toEqual([pikachu]);
    });
    enterRange('Altura (m)', 'Mínimo', '1');
    await nextTick();
    expect(updateFilters.mock.lastCall?.[0]).toBeNull();
  });

  it('descarta respostas de movimentos trocados e combina preferências de sorteio', async () => {
    mockLists();
    let resolveSlow: (value: Set<number>) => void = () => undefined;
    const slow = new Promise<Set<number>>((resolve) => { resolveSlow = resolve; });
    vi.spyOn(pokedexApi, 'movePokemon').mockImplementation(async (id) => id === 'thunderbolt' ? slow : new Set([6]));
    const { open, choose, check, updateFilters, updateRandom } = mount();
    open('Movimento aprendido');
    await vi.waitFor(() => {
      choose('Movimento', 'thunderbolt');
      expect(pokedexApi.movePokemon).toHaveBeenCalledWith('thunderbolt');
    });
    await nextTick();
    expect(updateFilters.mock.lastCall?.[0]).toBeNull();
    choose('Movimento', 'flamethrower');
    await vi.waitFor(() => expect(updateFilters.mock.lastCall?.[0]?.movePokemon).toEqual(new Set([6])));
    resolveSlow(new Set([25]));
    await nextTick();
    expect(updateFilters.mock.lastCall?.[0]?.movePokemon).toEqual(new Set([6]));

    const options = open('Configurar sorteio');
    choose('Geração', 'generation-i', options);
    choose('Tipo', 'fire', options);
    choose('Categoria', 'legendary', options);
    check('Respeitar os filtros atuais');
    check('Somente formas alternativas');
    check('Incluir formas especiais');
    check('Somente espécies ainda não visitadas');
    await nextTick();
    expect(updateRandom.mock.lastCall?.[0]).toMatchObject({
      filters: { generation: 'generation-i', types: ['fire'], legendary: true },
      respectFilters: true, formsOnly: true, includeSpecial: false, unvisited: true, avoidRepeats: true,
    });
  });
});
