import { createApp, h, nextTick } from 'vue';
import type { App } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pokedexApi } from '../../core/pokedex-api';
import type { DexReference } from '../../core/pokedex-types';
import PokedexCombat from './PokedexCombat.vue';
import PokedexForms from './PokedexForms.vue';

const reference = (name: string): DexReference => ({ name, url: `https://pokeapi.co/api/v2/example/${name}/` });
const settle = async () => {
  await Promise.resolve();
  await nextTick();
};
let app: App | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  vi.restoreAllMocks();
});

describe('combate na Pokédex', () => {
  it('exibe os atributos antigos, aplica a imunidade ao tipo duplo e busca o texto da habilidade ao abri-la', async () => {
    const ability = vi.spyOn(pokedexApi, 'ability').mockResolvedValue({ id: 125, name: 'sheer-force', effect_entries: [
      { language: reference('en'), short_effect: 'Increases move power.', effect: 'Increases move power.' },
    ] });
    const host = document.createElement('div');
    app = createApp(PokedexCombat, { pokemon: {
      id: 208, name: 'steelix',
      types: [{ slot: 1, type: reference('steel') }, { slot: 2, type: reference('ground') }],
      abilities: [{ slot: 3, is_hidden: true, ability: reference('sheer-force') }],
      past_stats: [{ generation: reference('generation-ii'), stats: [{ base_stat: 65, effort: 0, stat: reference('special-defense') }] }],
    } });
    app.mount(host);
    expect(host.textContent).toContain('Elétrico 0×');
    expect(host.textContent).toContain('Atributos até a Geração II');
    expect(host.textContent).toContain('Defesa especial 65');
    expect(ability).not.toHaveBeenCalled();

    const panel = host.querySelector('details')!;
    expect(panel.querySelector('summary')?.textContent).toContain('Oculta');
    panel.open = true;
    panel.dispatchEvent(new Event('toggle'));
    await settle();
    expect(ability).toHaveBeenCalledWith('sheer-force');
    expect(panel.querySelector('[lang="en"]')?.textContent).toBe('Increases move power.');
    expect(panel.textContent).toContain('Texto oficial em inglês');
  });
});

describe('formas na Pokédex', () => {
  it('abre um Pokémon-form de Unown sem emitir a seleção de outra variedade', async () => {
    const form = { id: 10027, name: 'unown-question', sprites: { front_default: 'https://example.com/question.png' } };
    const loadForm = vi.spyOn(pokedexApi, 'form').mockResolvedValue(form);
    const selectVariety = vi.fn();
    const selectForm = vi.fn();
    const host = document.createElement('div');
    app = createApp({ render: () => h(PokedexForms, {
      pokemon: { id: 201, name: 'unown', forms: [reference('unown-a'), reference('unown-question')] },
      species: { id: 201, name: 'unown', varieties: [{ is_default: true, pokemon: reference('unown') }] },
      onSelectVariety: selectVariety,
      onSelectForm: selectForm,
    }) });
    app.mount(host);
    expect(host.querySelectorAll('option')).toHaveLength(3);
    expect(loadForm).not.toHaveBeenCalled();

    const picker = host.querySelector('select')!;
    picker.value = 'unown-question';
    picker.dispatchEvent(new Event('change'));
    await settle();
    expect(loadForm).toHaveBeenCalledWith('unown-question');
    expect(selectForm).toHaveBeenLastCalledWith(form);
    expect(selectVariety).not.toHaveBeenCalled();
    expect(host.querySelector('img')?.src).toBe(form.sprites.front_default);
  });
});
