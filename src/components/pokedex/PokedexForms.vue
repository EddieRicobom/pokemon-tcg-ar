<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { isPokemonType, prettyMoveName, TYPE_LABELS_PT } from '../../core/pokemon-data';
import { pokedexApi } from '../../core/pokedex-api';
import { localizedDexName, normalizeDexText, preferredDexLanguage, spriteOptions } from '../../core/pokedex-records';
import type { DexForm, DexPokemon, DexSpecies } from '../../core/pokedex-types';

const props = defineProps<{ species: DexSpecies; pokemon: DexPokemon; form?: DexForm | null }>();
const emit = defineEmits<{
  'select-variety': [name: string];
  'select-form': [form: DexForm | null];
}>();

const varieties = computed(() => props.species.varieties ?? []);
const forms = computed(() => props.pokemon.forms ?? []);
const selectedName = ref(props.form?.name ?? '');
const selected = ref<DexForm | null>(props.form ?? null);
const state = ref<'idle' | 'loading' | 'error'>('idle');
let sequence = 0;

watch(() => props.pokemon.id, () => {
  ++sequence;
  selectedName.value = '';
  selected.value = null;
  state.value = 'idle';
  emit('select-form', null);
});
onBeforeUnmount(() => { ++sequence; });

async function selectForm(name: string) {
  const request = ++sequence;
  selectedName.value = name;
  selected.value = null;
  emit('select-form', null);
  state.value = name ? 'loading' : 'idle';
  if (!name) return;
  try {
    const result = await pokedexApi.form(name);
    if (request !== sequence) return;
    selected.value = result;
    state.value = 'idle';
    emit('select-form', result);
  } catch {
    if (request === sequence) state.value = 'error';
  }
}

const formLabel = computed(() => selected.value ? localizedDexName(
  selected.value.names?.length ? selected.value.names : selected.value.form_names,
  selected.value.name,
) : '');
const formDescription = computed(() => preferredDexLanguage(props.species.form_descriptions));
const typeLabel = (name: string) => isPokemonType(name) ? TYPE_LABELS_PT[name] : prettyMoveName(name);
const failedImages = ref<string[]>([]);
const availableImages = (record: Pick<DexPokemon, 'sprites'>) => spriteOptions(record)
  .filter((sprite) => !failedImages.value.includes(sprite.url));
const formPreview = computed(() => selected.value ? availableImages(selected.value).find(({ back, shiny }) => !back && !shiny) : undefined);
const genderPreview = computed(() => availableImages(props.pokemon).find(({ female, back, shiny }) => female && !back && !shiny));
const defaultPreview = computed(() => availableImages(props.pokemon).find(({ female, back, shiny }) => !female && !back && !shiny));

function selectVariety(name: string) {
  if (name !== props.pokemon.name) emit('select-variety', name);
}
</script>

<template>
  <div class="forms">
    <h3>Variedades da espécie</h3>
    <div v-if="varieties.length" class="varieties">
      <button v-for="{ pokemon: variety, is_default } in varieties" :key="variety.name" type="button" :aria-pressed="variety.name === pokemon.name" @click="selectVariety(variety.name)">
        {{ prettyMoveName(variety.name) }}<small v-if="is_default"> · Padrão</small>
      </button>
    </div>
    <p v-else>Nenhuma variedade informada.</p>

    <h3>Formas da variedade selecionada</h3>
    <label v-if="forms.length">
      Forma disponível
      <select :value="selectedName" @change="selectForm(($event.target as HTMLSelectElement).value)">
        <option value="">Selecione uma forma</option>
        <option v-for="formOption in forms" :key="formOption.name" :value="formOption.name">{{ prettyMoveName(formOption.name) }}</option>
      </select>
    </label>
    <p v-else>Nenhuma forma informada para esta variedade.</p>
    <p v-if="state === 'loading'" role="status">Carregando forma…</p>
    <p v-else-if="state === 'error'" role="status">Dados da forma indisponíveis no momento. <button type="button" @click="selectForm(selectedName)">Tentar novamente</button></p>
    <article v-if="selected" class="form-card">
      <img v-if="formPreview" :src="formPreview.url" :alt="formLabel" @error="failedImages.push(formPreview.url)" />
      <div>
        <strong>{{ formLabel }}</strong>
        <p v-if="!formPreview">Sprite indisponível.</p>
        <ul class="form-metadata">
          <li v-if="selected.is_mega">Mega Evolução</li>
          <li v-if="selected.is_battle_only">Forma de batalha</li>
          <li v-if="selected.is_default">Forma padrão da variedade</li>
          <li v-if="selected.types?.length">{{ selected.types.map(({ type }) => typeLabel(type.name)).join(' · ') }}</li>
          <li v-if="selected.version_group">Introduzida em {{ prettyMoveName(selected.version_group.name) }}</li>
        </ul>
      </div>
    </article>
    <p v-if="formDescription"><span :lang="formDescription.language.name">{{ normalizeDexText(formDescription.description) }}</span> <small v-if="formDescription.language.name === 'en'">(Texto oficial em inglês)</small></p>

    <details v-if="species.has_gender_differences || genderPreview" class="gender-differences">
      <summary>Diferenças visuais de gênero</summary>
      <div v-if="genderPreview" class="gender-previews">
        <figure v-if="defaultPreview">
          <img :src="defaultPreview.url" alt="" loading="lazy" @error="failedImages.push(defaultPreview.url)" />
          <figcaption>Padrão</figcaption>
        </figure>
        <figure>
          <img :src="genderPreview.url" alt="" loading="lazy" @error="failedImages.push(genderPreview.url)" />
          <figcaption>Fêmea</figcaption>
        </figure>
      </div>
      <p v-else>Sprite alternativo indisponível para esta variedade.</p>
    </details>
  </div>
</template>

<style scoped>
.forms { overflow-wrap: anywhere; }
h3 { margin: .8rem 0 .4rem; font-size: 1rem; }
p { margin: .35rem 0; line-height: 1.5; }
.varieties { display: flex; flex-wrap: wrap; gap: .3rem; }
button, select { max-width: 100%; border: 1px solid #48644c; border-radius: .25rem; padding: .4rem .5rem; background: #deebd2; color: #203d34; font: inherit; }
button, select, summary { cursor: pointer; }
button[aria-pressed="true"] { color: #fff; background: #1d4f3c; }
button:focus-visible, select:focus-visible, summary:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
label { display: block; font-weight: bold; }
select { display: block; width: 100%; margin-top: .3rem; }
.form-card { display: flex; align-items: center; gap: .4rem; margin-top: .5rem; padding: .4rem; border: 1px solid #739771; border-radius: .25rem; }
.form-card div { min-width: 0; }
img { width: 64px; height: 64px; object-fit: contain; image-rendering: pixelated; }
.form-metadata { list-style: none; margin: .2rem 0; padding: 0; }
.gender-differences { border-top: 1px solid #739771; margin-top: .6rem; padding: .45rem 0; }
.gender-previews { display: flex; flex-wrap: wrap; gap: .5rem; }
figure { margin: .3rem 0; text-align: center; }
figcaption { font-size: .8em; }
</style>
