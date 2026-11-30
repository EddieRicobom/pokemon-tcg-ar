<script setup lang="ts">
import { computed, reactive } from 'vue';
import { isPokemonType, prettyMoveName, STAT_LABELS_PT, TYPE_LABELS_PT } from '../../core/pokemon-data';
import { pokedexApi } from '../../core/pokedex-api';
import { defensiveMatchups, dexDescription, localizedDexName } from '../../core/pokedex-records';
import type { DexAbility, DexPokemon, DexPokemonType } from '../../core/pokedex-types';

const props = defineProps<{ pokemon: DexPokemon; formTypes?: DexPokemonType[] }>();

const statLabels: Record<string, string> = {
  hp: STAT_LABELS_PT.hp,
  attack: STAT_LABELS_PT.attack,
  defense: STAT_LABELS_PT.defense,
  'special-attack': 'Ataque especial',
  'special-defense': 'Defesa especial',
  speed: STAT_LABELS_PT.speed,
  special: 'Especial',
};
const labelStat = (name: string) => statLabels[name] ?? prettyMoveName(name);
const generationLabel = (name: string) => `Geração ${name.replace(/^generation-/, '').toUpperCase()}`;
const typeLabel = (name: string) => isPokemonType(name) ? TYPE_LABELS_PT[name] : prettyMoveName(name);
const numberFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

const stats = computed(() => props.pokemon.stats ?? []);
const commonStats = ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed'];
const total = computed(() => {
  const values = commonStats.map((name) => stats.value.find(({ stat }) => stat.name === name)?.base_stat);
  return values.every((value) => value !== undefined) ? values.reduce((sum, value) => sum + value, 0) : undefined;
});
const types = computed(() => props.formTypes?.length ? props.formTypes : props.pokemon.types ?? []);
const knownTypes = computed(() => types.value.length > 0 && types.value.every(({ type }) => isPokemonType(type.name)));
const matchups = computed(() => defensiveMatchups(types.value));
const categories = computed(() => [
  { label: 'Fraquezas', values: matchups.value.filter(({ multiplier }) => multiplier > 1) },
  { label: 'Resistências', values: matchups.value.filter(({ multiplier }) => multiplier > 0 && multiplier < 1) },
  { label: 'Imunidades', values: matchups.value.filter(({ multiplier }) => multiplier === 0) },
]);

type AbilityState = { status: 'loading' | 'error' } | { status: 'ready'; ability: DexAbility; description: ReturnType<typeof dexDescription> };
const details = reactive<Record<string, AbilityState | undefined>>({});
const abilities = computed(() => [...props.pokemon.abilities ?? []].filter(({ ability }) => ability)
  .sort((a, b) => a.slot - b.slot).map((ability) => ({ ...ability, detail: details[ability.ability.name] })));

async function loadAbility(name: string) {
  const state = details[name];
  if (state && state.status !== 'error') return;
  details[name] = { status: 'loading' };
  try {
    const ability = await pokedexApi.ability(name);
    details[name] = { status: 'ready', ability, description: dexDescription(ability) };
  } catch {
    details[name] = { status: 'error' };
  }
}

function abilityLabel(name: string) {
  const detail = details[name];
  return localizedDexName(detail?.status === 'ready' ? detail.ability.names : undefined, name);
}

function openAbility(event: Event, name: string) {
  if ((event.currentTarget as HTMLDetailsElement).open && !details[name]) void loadAbility(name);
}
</script>

<template>
  <div class="combat">
    <h3>Atributos base</h3>
    <dl v-if="stats.length" class="stat-list">
      <template v-for="item in stats" :key="item.stat.name">
        <dt>{{ labelStat(item.stat.name) }}</dt>
        <dd>{{ item.base_stat }}</dd>
      </template>
      <dt>Total</dt>
      <dd>{{ total ?? 'Indisponível' }}</dd>
    </dl>
    <p v-else>Atributos indisponíveis.</p>

    <h3>Habilidades</h3>
    <p v-if="!abilities.length">Nenhuma habilidade informada.</p>
    <details v-for="{ ability, is_hidden, slot, detail } in abilities" :key="`${pokemon.id}:${slot}:${ability.name}`" class="ability" @toggle="openAbility($event, ability.name)">
      <summary>{{ abilityLabel(ability.name) }} <small>{{ is_hidden ? 'Oculta' : 'Normal' }}</small></summary>
      <template v-if="detail?.status === 'ready'">
        <p v-if="detail.description?.text" :lang="detail.description.language">{{ detail.description.text }}</p>
        <p v-else>Descrição indisponível.</p>
        <small v-if="detail.description?.text && detail.description.language === 'en'">Texto oficial em inglês</small>
      </template>
      <p v-else-if="detail?.status === 'error'">Descrição indisponível no momento. <button type="button" @click="loadAbility(ability.name)">Tentar novamente</button></p>
      <p v-else role="status">Carregando descrição…</p>
    </details>

    <h3>Efetividade recebida por tipo</h3>
    <p v-if="!knownTypes">Tipos insuficientes para calcular a efetividade.</p>
    <dl v-else class="matchup-list">
      <template v-for="category in categories" :key="category.label">
        <dt>{{ category.label }}</dt>
        <dd>
          <ul v-if="category.values.length" class="type-tags">
            <li v-for="{ type, multiplier } in category.values" :key="type">{{ TYPE_LABELS_PT[type] }} {{ numberFormat.format(multiplier) }}×</li>
          </ul>
          <span v-else>Nenhuma</span>
        </dd>
      </template>
    </dl>

    <h3>Dados de combate históricos</h3>
    <p v-if="!pokemon.past_types?.length && !pokemon.past_stats?.length && !pokemon.past_abilities?.length">A PokéAPI não disponibiliza variações históricas para esta variedade.</p>
    <dl v-else class="matchup-list">
      <template v-for="{ generation, types: previousTypes } in pokemon.past_types" :key="`type:${generation.name}`">
        <dt>Tipos até a {{ generationLabel(generation.name) }}</dt>
        <dd>{{ previousTypes.map(({ type }) => typeLabel(type.name)).join(' · ') || 'Indisponíveis' }}</dd>
      </template>
      <template v-for="{ generation, stats: previousStats } in pokemon.past_stats" :key="`stat:${generation.name}`">
        <dt>Atributos até a {{ generationLabel(generation.name) }}</dt>
        <dd>{{ previousStats.map(({ stat, base_stat }) => `${labelStat(stat.name)} ${base_stat}`).join(' · ') || 'Indisponíveis' }}</dd>
      </template>
      <template v-for="{ generation, abilities: previousAbilities } in pokemon.past_abilities" :key="`ability:${generation.name}`">
        <dt>Habilidades até a {{ generationLabel(generation.name) }}</dt>
        <dd>{{ previousAbilities.map(({ ability, is_hidden, slot }) => `${is_hidden ? 'Oculta' : `Posição ${slot}`} · ${ability ? abilityLabel(ability.name) : 'Sem habilidade'}`).join(' / ') || 'Indisponíveis' }}</dd>
      </template>
    </dl>
  </div>
</template>

<style scoped>
.combat { overflow-wrap: anywhere; }
h3 { margin: .8rem 0 .4rem; font-size: 1rem; }
p { margin: .35rem 0; line-height: 1.5; }
.stat-list, .matchup-list { display: grid; gap: .25rem .55rem; margin: .35rem 0; }
.stat-list { grid-template-columns: minmax(0, 1fr) auto; }
.matchup-list { grid-template-columns: minmax(0, 1fr); }
dt { font-weight: bold; }
dd { margin: 0; }
.stat-list dd { text-align: right; font-variant-numeric: tabular-nums; }
.ability { border-top: 1px solid #739771; padding: .5rem 0; }
.ability summary { cursor: pointer; font-weight: bold; }
.ability small { font-weight: normal; }
.type-tags { list-style: none; padding: 0; margin: 0 0 .25rem; display: flex; gap: .25rem; flex-wrap: wrap; }
.type-tags li { border: 1px solid #739771; border-radius: .25rem; padding: .15rem .35rem; }
button { color: inherit; font: inherit; cursor: pointer; }
button:focus-visible, summary:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
</style>
