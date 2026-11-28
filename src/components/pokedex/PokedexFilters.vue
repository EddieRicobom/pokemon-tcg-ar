<script setup lang="ts">
import { computed, reactive, ref, shallowRef, watch } from 'vue';
import { POKEMON_TYPES, TYPE_LABELS_PT } from '../../core/pokemon-data';
import type { StatKey } from '../../core/pokemon-data';
import { pokedexApi } from '../../core/pokedex-api';
import type { DexReference } from '../../core/pokedex-api';
import { dexResourceId, regionalNumbers } from '../../core/pokedex-index';
import type { DexFilters, DexIndexEntry, DexRange, DexSort } from '../../core/pokedex-index';

const props = defineProps<{
  entries: readonly DexIndexEntry[];
  advancedReady: boolean;
  advancedLoading?: boolean;
  advancedError?: string;
  favorites?: ReadonlySet<number>;
}>();
const emit = defineEmits<{
  'load-advanced': [];
  'update:open': [value: boolean];
  'update:filters': [value: DexFilters | null];
  'update:sort': [value: DexSort];
  'update:random': [value: {
    filters: DexFilters;
    respectFilters: boolean;
    formsOnly: boolean;
    includeSpecial: boolean;
    unvisited: boolean;
    avoidRepeats: boolean;
  }];
}>();

type Category = 'legendary' | 'mythical' | 'baby' | 'mega' | 'regional' | 'favorites';
type StatField = StatKey | 'total';
type RangeField = StatField | 'height' | 'weight';
type RangeInput = { min: number | ''; max: number | '' };

const categories: { key: Category; label: string }[] = [
  { key: 'legendary', label: 'Lendários' }, { key: 'mythical', label: 'Míticos' },
  { key: 'baby', label: 'Bebês' }, { key: 'mega', label: 'Mega Evoluções' },
  { key: 'regional', label: 'Formas regionais' }, { key: 'favorites', label: 'Favoritos' },
];
const statFields: { key: StatField; label: string }[] = [
  { key: 'total', label: 'Total de atributos' }, { key: 'hp', label: 'HP' },
  { key: 'attack', label: 'Ataque' }, { key: 'defense', label: 'Defesa' },
  { key: 'spAttack', label: 'Ataque especial' }, { key: 'spDefense', label: 'Defesa especial' },
  { key: 'speed', label: 'Velocidade' },
];
const rangeFields: { key: RangeField; label: string; step: number }[] = [
  { key: 'height', label: 'Altura (m)', step: 0.1 },
  { key: 'weight', label: 'Peso (kg)', step: 0.1 },
  ...statFields.map((field) => ({ ...field, step: 1 })),
];
const sorts: { key: DexSort; label: string }[] = [
  { key: 'number', label: 'Número da Pokédex' }, { key: 'name', label: 'Nome' },
  { key: 'generation', label: 'Geração de origem' },
  { key: 'height', label: 'Altura' }, { key: 'weight', label: 'Peso' }, ...statFields,
];
const typeFields = [
  { key: 'primaryType', label: 'Tipo primário' }, { key: 'secondaryType', label: 'Tipo secundário' },
  { key: 'anyType', label: 'Tipo em qualquer posição' }, { key: 'otherType', label: 'Outro tipo em qualquer posição' },
] as const;
const allTypes = [...POKEMON_TYPES].sort((a, b) => TYPE_LABELS_PT[a].localeCompare(TYPE_LABELS_PT[b], 'pt-BR'));
const initialFields = () => ({
  generation: '', region: '', dex: '', primaryType: '', secondaryType: '', anyType: '', otherType: '',
  ability: '', move: '', forms: 'species' as NonNullable<DexFilters['forms']>,
});
const emptyFavorites = new Set<number>();
const fields = reactive(initialFields());
const flags = reactive<Record<Category, boolean>>({
  legendary: false, mythical: false, baby: false, mega: false, regional: false, favorites: false,
});
const ranges = reactive(Object.fromEntries(rangeFields.map(({ key }) => [key, { min: '', max: '' }])) as Record<RangeField, RangeInput>);
const sort = ref<DexSort>('number');
const random = reactive({
  generation: '', type: '', category: '', formsOnly: false,
  includeSpecial: true, unvisited: false, respectFilters: false, avoidRepeats: true,
});

function label(value: string): string {
  if (value.startsWith('generation-')) return `Geração ${value.slice(11).toUpperCase()}`;
  return value.replaceAll('-', ' ').replace(/(^|\s)\p{L}/gu, (initial) => initial.toUpperCase());
}

function distinct(values: readonly string[]): string[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

function useCatalog(load: () => Promise<DexReference[]>) {
  const entries = shallowRef<DexReference[]>();
  const loading = ref(false);
  const error = ref(false);

  async function show() {
    if (entries.value || loading.value) return;
    loading.value = true;
    error.value = false;
    try {
      entries.value = await load();
    } catch {
      error.value = true;
    } finally {
      loading.value = false;
    }
  }

  return reactive({ entries, loading, error, show });
}

function useFilterLookup<T>(selected: () => string, load: (selected: string) => Promise<T>) {
  const value = shallowRef<T>();
  const loading = ref(false);
  const error = ref(false);
  let request = 0;

  async function refresh() {
    const token = ++request;
    const selection = selected();
    value.value = undefined;
    loading.value = !!selection;
    error.value = false;
    if (!selection) return;
    try {
      const result = await load(selection);
      if (token === request) value.value = result;
    } catch {
      if (token === request) error.value = true;
    } finally {
      if (token === request) loading.value = false;
    }
  }

  watch(selected, refresh, { flush: 'sync' });
  return reactive({ value, loading, error, refresh });
}

const generationList = useCatalog(pokedexApi.generations);
const dexList = useCatalog(pokedexApi.regionalDexes);
const moveList = useCatalog(pokedexApi.moves);
const regional = useFilterLookup(() => fields.dex, async (dex) => {
  const result = await pokedexApi.regionalDex(dex);
  if (!result.pokemon_entries) throw new Error('Numeração regional indisponível.');
  return regionalNumbers(result);
});
const move = useFilterLookup(() => fields.move, async (name) => {
  const result = await pokedexApi.movePokemon(name);
  if (!result) throw new Error('Lista de Pokémon indisponível.');
  return result;
});
const generations = computed(() => generationList.entries
  ? [...generationList.entries].sort((a, b) => (dexResourceId(a) ?? Infinity) - (dexResourceId(b) ?? Infinity)).map(({ name }) => name)
  : [...new Set(props.entries.flatMap(({ generation }) => generation ? [generation] : []))]);
const regions = computed(() => distinct(props.entries.flatMap(({ region }) => region ? [region] : [])));
const abilities = computed(() => distinct(props.entries.flatMap((entry) => entry.abilities ?? [])));
const dexes = computed(() => distinct(dexList.entries?.map(({ name }) => name).filter((name) => name !== 'national') ?? []));
const moves = computed(() => distinct(moveList.entries?.map(({ name }) => name) ?? []));

function normalizedRange({ min, max }: RangeInput): DexRange | undefined {
  if (min === '' && max === '') return undefined;
  return {
    min: min === '' ? undefined : min,
    max: max === '' ? undefined : max,
  };
}

const rangeError = computed(() => Object.values(ranges).some(({ min, max }) =>
  (min !== '' && (!Number.isFinite(min) || min < 0))
  || (max !== '' && (!Number.isFinite(max) || max < 0))
  || (min !== '' && max !== '' && min > max)));
const filtersNeedIndex = computed(() => !!(
  fields.generation || fields.region || fields.primaryType || fields.secondaryType || fields.anyType || fields.otherType
  || fields.ability || fields.move || fields.forms !== 'species' || flags.legendary || flags.mythical
  || flags.baby || flags.mega || flags.regional || !['number', 'name'].includes(sort.value)
  || Object.values(ranges).some(({ min, max }) => min !== '' || max !== '')
));
const filters = computed<DexFilters | null>(() => {
  if (rangeError.value || (filtersNeedIndex.value && !props.advancedReady)
      || (fields.dex && !regional.value) || (fields.move && !move.value)) return null;
  const stats: DexFilters['stats'] = {};
  for (const { key } of statFields) {
    const range = normalizedRange(ranges[key]);
    if (range) stats[key] = range;
  }
  return {
    generation: fields.generation || undefined,
    region: fields.region || undefined,
    regionalNumbers: regional.value,
    primaryType: fields.primaryType || undefined,
    secondaryType: fields.secondaryType || undefined,
    types: [fields.anyType, fields.otherType].filter(Boolean),
    legendary: flags.legendary,
    mythical: flags.mythical,
    baby: flags.baby,
    mega: flags.mega,
    regional: flags.regional,
    ability: fields.ability || undefined,
    movePokemon: move.value,
    height: normalizedRange(ranges.height),
    weight: normalizedRange(ranges.weight),
    stats,
    favorites: flags.favorites ? props.favorites ?? emptyFavorites : undefined,
    forms: fields.forms,
  };
});
const randomOptions = computed(() => ({
  filters: {
    generation: random.generation || undefined,
    types: random.type ? [random.type] : undefined,
    legendary: random.category === 'legendary',
    mythical: random.category === 'mythical',
  },
  formsOnly: random.formsOnly,
  includeSpecial: random.includeSpecial,
  unvisited: random.unvisited,
  respectFilters: random.respectFilters,
  avoidRepeats: random.avoidRepeats,
}));

function requestAdvanced() {
  if (!props.advancedReady && !props.advancedLoading) emit('load-advanced');
}

function toggleFilters(event: ToggleEvent) {
  const open = (event.currentTarget as HTMLDetailsElement).open;
  emit('update:open', open);
  if (!open) return;
  requestAdvanced();
  void dexList.show();
  void generationList.show();
}

function toggleCatalog(event: ToggleEvent, show: () => Promise<void>) {
  if ((event.currentTarget as HTMLDetailsElement).open) void show();
}

function reset() {
  Object.assign(fields, initialFields());
  for (const { key } of categories) flags[key] = false;
  for (const { key } of rangeFields) Object.assign(ranges[key], { min: '', max: '' });
  sort.value = 'number';
}

watch(() => flags.mega || flags.regional, (needsForms) => {
  if (needsForms && fields.forms === 'species') fields.forms = 'all';
});
watch(filters, (value) => emit('update:filters', value), { immediate: true });
watch(sort, (value) => emit('update:sort', value), { immediate: true });
watch(randomOptions, (value) => {
  if (random.generation || random.type || random.category || random.formsOnly) requestAdvanced();
  emit('update:random', value);
}, { immediate: true });
</script>

<template>
  <details class="dex-options" @toggle="toggleFilters">
    <summary>Filtros e ordenação</summary>
    <p v-if="advancedLoading" role="status">Carregando índice de filtros…</p>
    <p v-else-if="advancedError" role="status">
      {{ advancedError }} <button type="button" @click="requestAdvanced">Tentar novamente</button>
    </p>
    <div class="option-grid">
      <label>Ordenar por
        <select v-model="sort">
          <option v-for="item in sorts" :key="item.key" :value="item.key">{{ item.label }}</option>
        </select>
      </label>
      <label>Pokédex para numeração
        <select v-model="fields.dex">
          <option value="">Nacional</option>
          <option v-for="name in dexes" :key="name" :value="name">{{ label(name) }}</option>
        </select>
      </label>
      <label>Geração de origem
        <select v-model="fields.generation">
          <option value="">Todas</option>
          <option v-for="name in generations" :key="name" :value="name">{{ label(name) }}</option>
        </select>
      </label>
      <label>Região de origem
        <select v-model="fields.region">
          <option value="">Todas</option>
          <option v-for="name in regions" :key="name" :value="name">{{ label(name) }}</option>
        </select>
      </label>
      <label v-for="field in typeFields" :key="field.key">{{ field.label }}
        <select v-model="fields[field.key]">
          <option value="">Todos</option>
          <option v-for="type in allTypes" :key="type" :value="type">{{ TYPE_LABELS_PT[type] }}</option>
        </select>
      </label>
      <label>Variedades
        <select v-model="fields.forms">
          <option value="species">Somente espécies</option>
          <option value="all">Espécies e formas</option>
          <option value="forms">Somente formas</option>
        </select>
      </label>
      <label>Habilidade
        <select v-model="fields.ability">
          <option value="">Todas</option>
          <option v-for="ability in abilities" :key="ability" :value="ability">{{ label(ability) }}</option>
        </select>
      </label>
    </div>
    <p v-if="dexList.loading || regional.loading" role="status">Carregando numeração da Pokédex…</p>
    <p v-if="dexList.error" role="status">Pokédex regionais indisponíveis. <button type="button" @click="dexList.show">Tentar novamente</button></p>
    <p v-if="regional.error" role="status">Numeração regional indisponível. <button type="button" @click="regional.refresh">Tentar novamente</button></p>
    <fieldset class="checks">
      <legend>Categorias</legend>
      <label v-for="category in categories" :key="category.key">
        <input v-model="flags[category.key]" type="checkbox" /> {{ category.label }}
      </label>
    </fieldset>
    <details class="dex-options" @toggle="toggleCatalog($event, moveList.show)">
      <summary>Movimento aprendido</summary>
      <label>Movimento
        <select v-model="fields.move">
          <option value="">Todos</option>
          <option v-for="name in moves" :key="name" :value="name">{{ label(name) }}</option>
        </select>
      </label>
      <p v-if="moveList.loading || move.loading" role="status">Carregando dados de movimentos…</p>
      <p v-if="moveList.error" role="status">Movimentos indisponíveis. <button type="button" @click="moveList.show">Tentar novamente</button></p>
      <p v-if="move.error" role="status">Dados do movimento indisponíveis. <button type="button" @click="move.refresh">Tentar novamente</button></p>
    </details>
    <details class="dex-options">
      <summary>Medidas e atributos</summary>
      <div class="range-grid">
        <fieldset v-for="field in rangeFields" :key="field.key">
          <legend>{{ field.label }}</legend>
          <label>Mínimo<input v-model.number="ranges[field.key].min" type="number" min="0" :step="field.step" /></label>
          <label>Máximo<input v-model.number="ranges[field.key].max" type="number" min="0" :step="field.step" /></label>
        </fieldset>
      </div>
      <p v-if="rangeError" role="status">Use valores a partir de zero, com mínimo até o máximo.</p>
    </details>
    <button class="reset" type="button" @click="reset">Limpar filtros</button>
  </details>

  <details class="dex-options" @toggle="toggleCatalog($event, generationList.show)">
    <summary>Configurar sorteio</summary>
    <p v-if="advancedLoading" role="status">Carregando índice de filtros…</p>
    <p v-else-if="advancedError" role="status">
      {{ advancedError }} <button type="button" @click="requestAdvanced">Tentar novamente</button>
    </p>
    <p v-if="generationList.error && !generations.length" role="status">
      Gerações indisponíveis. <button type="button" @click="generationList.show">Tentar novamente</button>
    </p>
    <div class="option-grid">
      <label>Geração
        <select v-model="random.generation">
          <option value="">Qualquer geração</option>
          <option v-for="name in generations" :key="name" :value="name">{{ label(name) }}</option>
        </select>
      </label>
      <label>Tipo
        <select v-model="random.type">
          <option value="">Qualquer tipo</option>
          <option v-for="type in allTypes" :key="type" :value="type">{{ TYPE_LABELS_PT[type] }}</option>
        </select>
      </label>
      <label>Categoria
        <select v-model="random.category">
          <option value="">Qualquer Pokémon</option>
          <option value="legendary">Somente lendários</option>
          <option value="mythical">Somente míticos</option>
        </select>
      </label>
    </div>
    <fieldset class="checks">
      <legend>Regras</legend>
      <label><input v-model="random.respectFilters" type="checkbox" /> Respeitar os filtros atuais</label>
      <label><input v-model="random.unvisited" type="checkbox" /> Somente espécies ainda não visitadas</label>
      <label><input v-model="random.formsOnly" type="checkbox" /> Somente formas alternativas</label>
      <label><input v-model="random.includeSpecial" type="checkbox" /> Incluir formas especiais</label>
      <label><input v-model="random.avoidRepeats" type="checkbox" /> Evitar repetições até esgotar o conjunto</label>
    </fieldset>
  </details>
</template>

<style scoped>
.dex-options { min-width: 0; margin-block: 8px; }
summary { cursor: pointer; font-weight: 700; }
.option-grid, .range-grid { display: grid; gap: 6px 8px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 185px), 1fr)); }
label, fieldset { min-width: 0; }
label { display: block; margin-block: 5px; }
select, input[type='number'] {
  display: block; width: 100%; min-width: 0; margin-top: 4px; padding: 6px; font: inherit;
  border: 1px solid #547452; border-radius: 4px; background: #eef6e5; color: #173a26;
}
fieldset { margin: 8px 0; padding: 4px 8px; border: 1px solid #739771; border-radius: 4px; }
.range-grid fieldset { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 4px; }
legend { padding-inline: 4px; }
.checks label { display: flex; align-items: baseline; gap: 5px; }
input[type='checkbox'] { margin: 0; accent-color: #29583e; }
button { padding: 4px 7px; border: 1px solid #547452; border-radius: 4px; background: #eef6e5; color: #173a26; font: inherit; cursor: pointer; }
:focus-visible { outline: 2px solid #0062a4; outline-offset: 2px; }
</style>
