<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { pokedexApi } from '../../core/pokedex-api';
import type { DexPokemon, DexSpecies, DexVersion } from '../../core/pokedex-types';

const props = defineProps<{ pokemon: DexPokemon; species: DexSpecies }>();

type Game = { id: string; label: string; sprite: string };
type Era = { id: string; label: string; games: Game[] };
const eras: Era[] = [
  { id: 'generation-i', label: 'I · Game Boy', games: [
    { id: 'red', label: 'Red', sprite: 'red-blue' }, { id: 'blue', label: 'Blue', sprite: 'red-blue' }, { id: 'yellow', label: 'Yellow', sprite: 'yellow' },
  ] },
  { id: 'generation-ii', label: 'II · Game Boy Color', games: [
    { id: 'gold', label: 'Gold', sprite: 'gold' }, { id: 'silver', label: 'Silver', sprite: 'silver' }, { id: 'crystal', label: 'Crystal', sprite: 'crystal' },
  ] },
  { id: 'generation-iii', label: 'III · Game Boy Advance', games: [
    { id: 'ruby', label: 'Ruby', sprite: 'ruby-sapphire' }, { id: 'sapphire', label: 'Sapphire', sprite: 'ruby-sapphire' }, { id: 'emerald', label: 'Emerald', sprite: 'emerald' }, { id: 'firered', label: 'FireRed', sprite: 'firered-leafgreen' }, { id: 'leafgreen', label: 'LeafGreen', sprite: 'firered-leafgreen' },
  ] },
  { id: 'generation-iv', label: 'IV · Nintendo DS', games: [
    { id: 'diamond', label: 'Diamond', sprite: 'diamond-pearl' }, { id: 'pearl', label: 'Pearl', sprite: 'diamond-pearl' }, { id: 'platinum', label: 'Platinum', sprite: 'platinum' }, { id: 'heartgold', label: 'HeartGold', sprite: 'heartgold-soulsilver' }, { id: 'soulsilver', label: 'SoulSilver', sprite: 'heartgold-soulsilver' },
  ] },
  { id: 'generation-v', label: 'V · Nintendo DS', games: [
    { id: 'black', label: 'Black', sprite: 'black-white' }, { id: 'white', label: 'White', sprite: 'black-white' }, { id: 'black-2', label: 'Black 2', sprite: 'black-white' }, { id: 'white-2', label: 'White 2', sprite: 'black-white' },
  ] },
  { id: 'generation-vi', label: 'VI · Nintendo 3DS', games: [
    { id: 'x', label: 'X', sprite: 'x-y' }, { id: 'y', label: 'Y', sprite: 'x-y' }, { id: 'omega-ruby', label: 'Omega Ruby', sprite: 'omegaruby-alphasapphire' }, { id: 'alpha-sapphire', label: 'Alpha Sapphire', sprite: 'omegaruby-alphasapphire' },
  ] },
  { id: 'generation-vii', label: 'VII · Nintendo 3DS', games: [
    { id: 'sun', label: 'Sun', sprite: 'ultra-sun-ultra-moon' }, { id: 'moon', label: 'Moon', sprite: 'ultra-sun-ultra-moon' }, { id: 'ultra-sun', label: 'Ultra Sun', sprite: 'ultra-sun-ultra-moon' }, { id: 'ultra-moon', label: 'Ultra Moon', sprite: 'ultra-sun-ultra-moon' }, { id: 'lets-go-pikachu', label: "Let's Go Pikachu", sprite: 'icons' }, { id: 'lets-go-eevee', label: "Let's Go Eevee", sprite: 'icons' },
  ] },
  { id: 'generation-viii', label: 'VIII · Switch', games: [
    { id: 'sword', label: 'Sword', sprite: 'icons' }, { id: 'shield', label: 'Shield', sprite: 'icons' }, { id: 'brilliant-diamond', label: 'Brilliant Diamond', sprite: 'icons' }, { id: 'shining-pearl', label: 'Shining Pearl', sprite: 'icons' }, { id: 'legends-arceus', label: 'Legends: Arceus', sprite: 'icons' },
  ] },
  { id: 'generation-ix', label: 'IX · Switch', games: [ { id: 'scarlet', label: 'Scarlet', sprite: '' }, { id: 'violet', label: 'Violet', sprite: '' } ] },
];
const versionMetadata = ref<ReadonlyMap<string, DexVersion>>(new Map());
onMounted(() => { void pokedexApi.versions().then(result => { versionMetadata.value = result; }).catch(() => { /* jogos conhecidos continuam disponíveis offline */ }); });
const allEras = computed<Era[]>(() => {
  const result = eras.map(era => ({ ...era, games: [...era.games] }));
  for (const version of [...versionMetadata.value.values()].sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity))) {
    let era = result.find(item => item.id === version.generation);
    if (!era) { era = { id: version.generation, label: `Geração ${version.generation.replace(/^generation-/, '').toUpperCase()}`, games: [] }; result.push(era); }
    if (!era.games.some(game => game.id === version.name)) era.games.push({ id: version.name, label: version.name.replaceAll('-', ' ').replace(/\b\w/g, letter => letter.toUpperCase()), sprite: version.versionGroup });
  }
  return result;
});

type Settings = { era: string; game: string; compareEra: string; compareGame: string; compare: boolean; shiny: boolean; back: boolean; lcd: boolean; crt: boolean; pixel: boolean; volume: number };
const defaults: Settings = { era: 'generation-i', game: 'red', compareEra: 'generation-v', compareGame: 'black', compare: false, shiny: false, back: false, lcd: false, crt: false, pixel: true, volume: 0.5 };
const storageKey = 'pokedex-nostalgia-v1';
function loadSettings(): Settings {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
    if (!saved || typeof saved !== 'object') return { ...defaults };
    const values = saved as Record<string, unknown>;
    const result = { ...defaults };
    for (const key of Object.keys(defaults) as (keyof Settings)[]) {
      if (typeof values[key] === typeof defaults[key]) Object.assign(result, { [key]: values[key] });
    }
    if (!result.era.startsWith('generation-') || !result.game) { result.era = defaults.era; result.game = defaults.game; }
    if (!result.compareEra.startsWith('generation-') || !result.compareGame) { result.compareEra = defaults.compareEra; result.compareGame = defaults.compareGame; }
    result.volume = Math.min(1, Math.max(0, result.volume));
    return result;
  } catch { return { ...defaults }; }
}
const settings = ref(loadSettings());
watch(settings, value => { try { localStorage.setItem(storageKey, JSON.stringify(value)); } catch { /* Armazenamento indisponível. */ } }, { deep: true });
function changeEra(comparison: boolean) {
  const key = comparison ? 'compareEra' : 'era';
  const gameKey = comparison ? 'compareGame' : 'game';
  settings.value[gameKey] = allEras.value.find(e => e.id === settings.value[key])?.games[0]?.id ?? '';
}
const games = computed(() => allEras.value.find(e => e.id === settings.value.era)?.games ?? []);
const comparisonGames = computed(() => allEras.value.find(e => e.id === settings.value.compareEra)?.games ?? []);
function object(value: unknown): Record<string, unknown> { return value && typeof value === 'object' ? value as Record<string, unknown> : {}; }
function getView(eraId: string, gameId: string) {
  const era = allEras.value.find(e => e.id === eraId);
  const game = era?.games.find(g => g.id === gameId);
  const eraIndex = allEras.value.findIndex(e => e.id === eraId);
  const originIndex = allEras.value.findIndex(e => e.id === props.species.generation?.name);
  const notYet = originIndex >= 0 && eraIndex >= 0 && originIndex > eraIndex;
  const root = object(props.pokemon.sprites);
  const version = object(object(object(root.versions)[eraId])[game?.sprite ?? '']);
  const key = `${settings.value.back ? 'back' : 'front'}_${settings.value.shiny ? 'shiny' : 'default'}`;
  const animated = object(version.animated)[key];
  let sprite = typeof animated === 'string' ? animated : version[key];
  // Modern generations frequently have no version-specific sprite. Use a clearly labelled modern representation.
  let modernFallback = false;
  if (!sprite && eraIndex >= 5 && !settings.value.back) {
    sprite = object(object(root.other)['official-artwork'])[settings.value.shiny ? 'front_shiny' : 'front_default'];
    modernFallback = typeof sprite === 'string';
  }
  const entries = (props.species.flavor_text_entries ?? []).filter(e => e.version.name === gameId);
  const preferred = entries.find(e => e.language.name === 'pt-br' || e.language.name === 'pt') ?? entries.find(e => e.language.name === 'en');
  return { era, game, notYet, sprite: !notYet && typeof sprite === 'string' ? sprite : null, modernFallback, text: preferred?.flavor_text.replace(/[\n\r\f\s]+/g, ' ').trim(), language: preferred?.language.name };
}
const views = computed(() => [getView(settings.value.era, settings.value.game), ...(settings.value.compare ? [getView(settings.value.compareEra, settings.value.compareGame)] : [])]);
const failedImages = ref<string[]>([]);
watch(() => [props.pokemon.id, settings.value.era, settings.value.game, settings.value.compareEra, settings.value.compareGame, settings.value.shiny, settings.value.back], () => { failedImages.value = []; });
function imageError(url: string) { failedImages.value.push(url); }
let cryAudio: HTMLAudioElement | null = null;
onBeforeUnmount(() => { cryAudio?.pause(); cryAudio = null; });
function playCry() {
  const index = allEras.value.findIndex(e => e.id === settings.value.era);
  const classic = index >= 0 && index <= 4;
  const url = classic ? props.pokemon.cries?.legacy ?? props.pokemon.cries?.latest : props.pokemon.cries?.latest ?? props.pokemon.cries?.legacy;
  if (!url) return;
  cryAudio?.pause();
  cryAudio = new Audio(url);
  cryAudio.volume = settings.value.volume;
  void cryAudio.play().catch(() => { /* Navegador bloqueou áudio ou arquivo indisponível. */ });
}
</script>

<template>
  <section class="nostalgia" aria-label="Modo Nostalgia">
    <div class="nostalgia-controls">
      <label>Geração <select v-model="settings.era" @change="changeEra(false)"><option v-for="era in allEras" :key="era.id" :value="era.id">{{ era.label }}</option></select></label>
      <label>Jogo <select v-model="settings.game"><option v-for="game in games" :key="game.id" :value="game.id">{{ game.label }}</option></select></label>
      <label><input v-model="settings.compare" type="checkbox"> Comparar gerações</label>
      <template v-if="settings.compare">
        <label>Comparar com <select v-model="settings.compareEra" @change="changeEra(true)"><option v-for="era in allEras" :key="era.id" :value="era.id">{{ era.label }}</option></select></label>
        <label>Jogo da comparação <select v-model="settings.compareGame"><option v-for="game in comparisonGames" :key="game.id" :value="game.id">{{ game.label }}</option></select></label>
      </template>
      <label><input v-model="settings.shiny" type="checkbox"> Shiny</label>
      <label><input v-model="settings.back" type="checkbox"> Costas</label>
      <label><input v-model="settings.pixel" type="checkbox"> Pixels nítidos</label>
      <label><input v-model="settings.lcd" type="checkbox"> LCD</label>
      <label><input v-model="settings.crt" type="checkbox"> CRT</label>
      <button type="button" :disabled="!pokemon.cries?.legacy && !pokemon.cries?.latest" @click="playCry">Ouvir cry</button>
      <label>Volume do cry <input v-model.number="settings.volume" type="range" min="0" max="1" step="0.05"></label>
    </div>
    <div class="nostalgia-views">
      <article v-for="(view, index) in views" :key="index" class="nostalgia-screen" :class="[view.era?.id, { lcd: settings.lcd, crt: settings.crt, pixel: settings.pixel }]">
        <h3>{{ view.era?.label }} — {{ view.game?.label }}</h3>
        <div class="sprite-stage">
          <img v-if="view.sprite && !failedImages.includes(view.sprite)" :src="view.sprite" :alt="`${pokemon.name} em ${view.game?.label}`" @error="imageError(view.sprite)">
          <p v-else>{{ view.notYet ? 'Esta espécie ainda não existia nesta geração.' : 'Sprite para esta opção indisponível na API.' }}</p>
        </div>
        <small v-if="view.modernFallback && view.sprite && !failedImages.includes(view.sprite)">Artwork moderno disponível na API; não é um sprite específico deste jogo.</small>
        <p v-if="view.text">{{ view.text }}</p>
        <p v-else>{{ view.notYet ? 'Sem registro histórico nesta geração.' : 'Descrição em português ou inglês indisponível para este jogo.' }}</p>
        <small v-if="view.text">Texto oficial · {{ view.language === 'en' ? 'inglês' : 'português' }} · {{ view.game?.label }}</small>
      </article>
    </div>
  </section>
</template>

<style scoped>
.nostalgia { display: grid; gap: .75rem; min-width: 0; }
.nostalgia-controls { display: flex; flex-wrap: wrap; gap: .6rem; align-items: center; }
.nostalgia-controls label { display: inline-flex; flex-wrap: wrap; gap: .3rem; align-items: center; }
.nostalgia-controls select, .nostalgia-controls button { max-width: 100%; }
.nostalgia-views { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr)); gap: .75rem; }
.nostalgia-screen { position: relative; min-width: 0; overflow: hidden; padding: .8rem; border: 3px inset #879577; border-radius: .3rem; color: #17231a; background: #c4d49c; font-family: monospace; line-height: 1.45; }
.nostalgia-screen h3 { margin: 0; font-size: 1rem; }
.nostalgia-screen p { overflow-wrap: anywhere; }
.nostalgia-screen small { display: block; }
.nostalgia-screen.generation-i { background: #a6b879; color: #263b20; }
.nostalgia-screen.generation-ii { background: #d0d8a4; color: #302b42; }
.nostalgia-screen.generation-iii, .nostalgia-screen.generation-iv, .nostalgia-screen.generation-v { background: #d4e5d0; }
.nostalgia-screen.generation-vi, .nostalgia-screen.generation-vii, .nostalgia-screen.generation-viii, .nostalgia-screen.generation-ix { background: #e0f1ef; font-family: sans-serif; }
.sprite-stage { display: grid; place-items: center; min-height: 10rem; text-align: center; }
.sprite-stage img { max-width: 100%; width: 10rem; height: 10rem; object-fit: contain; }
.pixel .sprite-stage img { image-rendering: pixelated; }
.lcd .sprite-stage { background: repeating-linear-gradient(0deg, transparent 0 3px, #283f1c18 3px 4px); }
.crt::after { content: ''; position: absolute; inset: 0; pointer-events: none; background: repeating-linear-gradient(0deg, transparent 0 2px, #0002 2px 3px); }
</style>
