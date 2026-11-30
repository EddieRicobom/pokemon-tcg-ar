<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import PokedexShell from './PokedexShell.vue';
import { pokedexApi } from '../../core/pokedex-api';
import { dexEntryKey, randomPokedexEntry, searchPokedex } from '../../core/pokedex-index';
import type { DexFilters, DexIndexEntry, DexSort } from '../../core/pokedex-index';
import PokedexFilters from './PokedexFilters.vue';
import { PokedexAudio } from '../../core/pokedex-audio';
import { groupHistoricalEntries, historicalEntries, preferredHistoricalEntries, spriteOptions as collectSpriteOptions, dexDescription } from '../../core/pokedex-records';
import type { DexForm, DexMove, DexPokemon, DexSpecies, DexVersion } from '../../core/pokedex-types';
import PokedexCombat from './PokedexCombat.vue';
import PokedexForms from './PokedexForms.vue';
import PokedexScanner from './PokedexScanner.vue';
import PokedexNostalgia from './PokedexNostalgia.vue';

type Named = { name: string; url: string };
type SpriteTree = { front_default?: string | null; front_shiny?: string | null; back_default?: string | null; back_shiny?: string | null; front_female?: string | null; other?: Record<string, { front_default?: string | null; front_shiny?: string | null }>; versions?: Record<string, Record<string, Record<string, string | null>>> };
type Pokemon = { id: number; name: string; height: number; weight: number; base_experience: number | null; sprites: SpriteTree; cries?: { latest?: string; legacy?: string }; types: { type: Named }[]; stats: { base_stat: number; stat: Named }[]; abilities: { ability: Named; is_hidden: boolean }[]; moves: { move: Named; version_group_details: { level_learned_at: number; move_learn_method: Named; version_group: Named }[] }[]; forms: Named[] };
type Species = { id: number; name: string; generation: Named; habitat: Named | null; color: Named; shape: Named | null; capture_rate: number; base_happiness: number | null; gender_rate: number; hatch_counter: number; growth_rate: Named; egg_groups: Named[]; is_legendary: boolean; is_mythical: boolean; is_baby: boolean; genera: { genus: string; language: Named }[]; flavor_text_entries: { flavor_text: string; language: Named; version: Named }[]; varieties: { is_default: boolean; pokemon: Named }[]; evolution_chain: { url: string } | null; pokedex_numbers: { entry_number: number; pokedex: Named }[] };
type ChainNode = { species: Named; evolution_details: Record<string, unknown>[]; evolves_to: ChainNode[] };
type Encounter = { location_area: Named; version_details: { version: Named; max_chance: number; encounter_details: { min_level: number; max_level: number; chance: number; method: Named }[] }[] };
const tabs = ['Registro', 'Histórico', 'Biologia', 'Combate', 'Movimentos', 'Evoluções', 'Formas', 'Localização', 'Galeria', 'Nostalgia'] as const;
type Tab = typeof tabs[number];
const tab = ref<Tab>('Registro');
const entries = ref<DexIndexEntry[]>([]);
const query = ref('');
const advanced = ref(false);
const activeFilters = ref<DexFilters | null>({ forms: 'species' });
const activeSort = ref<DexSort>('number');
const filtersOpen = ref(false);
const advancedLoading = ref(false);
const advancedError = ref('');
const randomSettings = ref<{ filters: DexFilters; respectFilters: boolean; formsOnly: boolean; includeSpecial: boolean; unvisited: boolean; avoidRepeats: boolean }>({ filters: {}, respectFilters: false, formsOnly: false, includeSpecial: true, unvisited: false, avoidRepeats: true });
const drawn = new Set<number | string>();
async function enableFilters() {
  if (advanced.value || advancedLoading.value) return;
  advancedLoading.value = true; advancedError.value = '';
  try { entries.value = await pokedexApi.advancedIndex(); advanced.value = true; }
  catch { advancedError.value = 'Não foi possível carregar o índice avançado. Verifique sua conexão.'; }
  finally { advancedLoading.value = false; }
}
const selected = ref<DexIndexEntry | null>(null);
const species = ref<Species | null>(null);
const pokemon = ref<Pokemon | null>(null);
const selectedForm = ref<DexForm | null>(null);
const loading = ref(false);
const scannerOpen = ref(false);
const error = ref('');
const reading = ref(false);
const historyVersion = ref('');
const historyLanguage = ref('auto');
const historyGeneration = ref('');
const groupHistory = ref(false);
const versionInfo = ref<ReadonlyMap<string, DexVersion>>(new Map());
const moveGroup = ref('');
const moveDetails = ref<DexMove | null>(null);
const moveDescription = computed(() => moveDetails.value ? dexDescription(moveDetails.value, moveGroup.value || undefined) : undefined);
const evolution = ref<ChainNode | null>(null);
const encounters = ref<Encounter[] | null>(null);
const extraError = ref('');
const shiny = ref(false);
const back = ref(false);
const female = ref(false);
const zoom = ref(false);
const spriteChoice = ref('');
const failedSprites = ref<string[]>([]);
const audio = new PokedexAudio();
const powered = ref(true);
function shutdown() { stopDemo(); scannerOpen.value = false; audio.stopSpeech(); audio.setAmbient(0); audio.effect('shutdown', effectVolume.value); powered.value = false; }
function powerOn() { powered.value = true; audioStarted = true; audio.effect('startup', effectVolume.value); }
let audioStarted = false;
function buttonSound() { if (!audioStarted) { audio.effect('startup', effectVolume.value); audioStarted = true; } else audio.effect('button', effectVolume.value); }
function savedNumber(key: string, fallback: number): number { try { const raw = localStorage.getItem(`encyclopedia-audio-${key}`); const n = raw === null ? fallback : Number(raw); return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback; } catch { return fallback; } }
const effectVolume = ref(savedNumber('effects', 0.3));
const cryVolume = ref(savedNumber('cry', 0.5));
const voiceVolume = ref(savedNumber('voice', 0.8));
const ambientVolume = ref(savedNumber('ambient', 0));
const voiceURI = ref('');
const voiceRate = ref(1);
const voicePitch = ref(1);
const voiceLanguage = ref('auto');
const autoNarration = ref(false);
const classicCry = ref(false);
const demoActive = ref(false);
const demoInterval = ref(20);
function loadDiscoveries(): DexIndexEntry[] { try { const value: unknown = JSON.parse(localStorage.getItem('encyclopedia-discoveries') || '[]'); return Array.isArray(value) ? value.filter((x): x is DexIndexEntry => !!x && typeof x === 'object' && Number.isInteger(x.id) && Number.isInteger(x.speciesId) && typeof x.name === 'string' && typeof x.isDefault === 'boolean').slice(-100) : []; } catch { return []; } }
const discovery = ref<DexIndexEntry[]>(loadDiscoveries());
const discoveryPosition = ref(discovery.value.length - 1);
const randomRecord = ref('');
let demoTimer: ReturnType<typeof setTimeout> | undefined;
function stopDemo() { demoActive.value = false; if (demoTimer) clearTimeout(demoTimer); demoTimer = undefined; }
function scheduleDemo() { if (demoTimer) clearTimeout(demoTimer); if (demoActive.value) demoTimer = setTimeout(() => { void random(); }, Math.max(5, Math.min(120, demoInterval.value)) * 1000); }
const voices = ref<SpeechSynthesisVoice[]>([]);
try {
  const saved = JSON.parse(localStorage.getItem('encyclopedia-voice-settings') || '{}') as Record<string, unknown>;
  if (typeof saved.voice === 'string') voiceURI.value = saved.voice;
  if (typeof saved.language === 'string') voiceLanguage.value = saved.language;
  if (typeof saved.rate === 'number') voiceRate.value = Math.max(.5, Math.min(2, saved.rate));
  if (typeof saved.pitch === 'number') voicePitch.value = Math.max(0, Math.min(2, saved.pitch));
  autoNarration.value = saved.auto === true; classicCry.value = saved.classic === true;
  if (typeof saved.interval === 'number') demoInterval.value = Math.max(5, Math.min(120, saved.interval));
} catch { /* preferências opcionais */ }
watch([voiceURI, voiceLanguage, voiceRate, voicePitch, autoNarration, classicCry, demoInterval], () => { try { localStorage.setItem('encyclopedia-voice-settings', JSON.stringify({ voice: voiceURI.value, language: voiceLanguage.value, rate: voiceRate.value, pitch: voicePitch.value, auto: autoNarration.value, classic: classicCry.value, interval: demoInterval.value })); } catch { /* sem armazenamento */ } });
function updateVoices() { if (typeof speechSynthesis !== 'undefined') voices.value = speechSynthesis.getVoices(); }
function speakRecord() { if (!pokemon.value) return; const record = records.value.find(r => r.version.name === randomRecord.value) || records.value[0]; audio.speak(`${label(pokemon.value.name)}. ${genus.value}. ${record ? clean(record.flavor_text) : ''}`, { language: voiceLanguage.value === 'auto' ? (record?.language.name === 'pt-br' ? 'pt-BR' : record?.language.name || 'en') : voiceLanguage.value, voice: voiceURI.value, rate: voiceRate.value, pitch: voicePitch.value, volume: voiceVolume.value }); }
function playCry() { audio.playCry((classicCry.value ? pokemon.value?.cries?.legacy : pokemon.value?.cries?.latest) || pokemon.value?.cries?.latest, cryVolume.value); }
watch([effectVolume, cryVolume, voiceVolume, ambientVolume], values => { try { ['effects', 'cry', 'voice', 'ambient'].forEach((key, i) => localStorage.setItem(`encyclopedia-audio-${key}`, String(values[i]))); } catch { /* armazenamento indisponível */ } });
onMounted(() => { updateVoices(); if (typeof speechSynthesis !== 'undefined') speechSynthesis.addEventListener('voiceschanged', updateVoices); });
onBeforeUnmount(() => { stopDemo(); if (typeof speechSynthesis !== 'undefined') speechSynthesis.removeEventListener('voiceschanged', updateVoices); audio.dispose(); });
const favorites = ref<number[]>(readList('favorites'));
const favoriteSet = computed(() => new Set(favorites.value));
const visited = ref<number[]>(readList('visited'));
const recent = ref<number[]>(readList('recent'));
const readHistory = ref<string[]>(readStrings('history-read'));
function readStrings(key: string): string[] { try { const value: unknown = JSON.parse(localStorage.getItem(`encyclopedia-${key}`) || '[]'); return Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : []; } catch { return []; } }
function markHistory(id: string, version: string) { randomRecord.value = version; if (!readHistory.value.includes(id)) { readHistory.value = [...readHistory.value, id]; try { localStorage.setItem('encyclopedia-history-read', JSON.stringify(readHistory.value)); } catch { /* sem armazenamento */ } } }
const cardSpecies = ref<Set<number>>(new Set());
const villageSpecies = ref<Set<number>>(new Set());
onMounted(async () => {
  try { const [{ getCache }, { loadVillage }] = await Promise.all([import('../../app/services'), import('../../app/village-store')]);
    cardSpecies.value = new Set((await (await getCache()).list()).flatMap(c => c.dexIds));
    villageSpecies.value = new Set(loadVillage().digital.instances.map(i => i.dexId));
  } catch { /* indicadores opcionais não interferem na enciclopédia */ }
});
let request = 0;
let moveRequest = 0;
function readList(key: string): number[] { try { const value: unknown = JSON.parse(localStorage.getItem(`encyclopedia-${key}`) || '[]'); return Array.isArray(value) ? value.filter((x): x is number => typeof x === 'number') : []; } catch { return []; } }
function saveList(key: string, value: number[]) { try { localStorage.setItem(`encyclopedia-${key}`, JSON.stringify(value)); } catch { /* storage unavailable */ } }
function label(value: string | null | undefined): string { return value ? value.replaceAll('-', ' ') : 'Não informado'; }
function clean(value: string): string { return value.replace(/[\n\r\f\s]+/g, ' ').trim(); }
const filtered = computed(() => activeFilters.value ? searchPokedex(entries.value, query.value, query.value && advanced.value && !filtersOpen.value && activeFilters.value.forms === 'species' ? { ...activeFilters.value, forms: 'all' } : activeFilters.value, activeSort.value) : []);
const matches = computed(() => filtered.value.slice(0, 30));
const exploration = computed(() => {
  const groups = new Map<string, { total: number; seen: number }>();
  for (const entry of entries.value) if (entry.isDefault) for (const group of [entry.generation, entry.region]) if (group) {
    const count = groups.get(group) ?? { total: 0, seen: 0 }; count.total++; if (visited.value.includes(entry.speciesId)) count.seen++; groups.set(group, count);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b));
});
const regionalProgress = computed(() => { const numbers = activeFilters.value?.regionalNumbers; return numbers ? { total: numbers.size, seen: visited.value.filter(id => numbers.has(id)).length } : null; });
const versions = computed(() => [...new Set((species.value?.flavor_text_entries || []).map(x => x.version.name))]);
const languages = computed(() => [...new Set((species.value?.flavor_text_entries || []).map(x => x.language.name))]);
const records = computed(() => { const all = species.value?.flavor_text_entries || []; const pt = new Set(all.filter(x => x.language.name === 'pt-br').map(x => x.version.name)); return all.filter(x => (historyLanguage.value === 'auto' ? x.language.name === 'pt-br' || (x.language.name === 'en' && !pt.has(x.version.name)) : x.language.name === historyLanguage.value) && (!historyVersion.value || x.version.name === historyVersion.value)); });
const featuredRecord = computed(() => records.value.find(r => r.version.name === randomRecord.value) || records.value[0]);
const historical = computed(() => { if (!species.value) return []; const all = historicalEntries(species.value as unknown as DexSpecies, versionInfo.value); return (historyLanguage.value === 'auto' ? preferredHistoricalEntries(all) : all.filter(x => x.language === historyLanguage.value)).filter(x => (!historyVersion.value || x.version === historyVersion.value) && (!historyGeneration.value || x.generation === historyGeneration.value)); });
const historyGenerations = computed(() => [...new Set([...versionInfo.value.values()].map(v => v.generation))].sort());
const historyGroups = computed(() => groupHistory.value ? groupHistoricalEntries(historical.value) : historical.value.map(entry => ({ id: entry.id, text: entry.text, language: entry.language, versions: [entry.version], entries: [entry] })));
const genus = computed(() => species.value?.genera.find(x => x.language.name === 'pt-br')?.genus || species.value?.genera.find(x => x.language.name === 'en')?.genus || 'Espécie não informada');
const groups = computed(() => [...new Set((pokemon.value?.moves || []).flatMap(x => x.version_group_details.map(d => d.version_group.name)))]);
const moves = computed(() => (pokemon.value?.moves || []).flatMap(m => m.version_group_details.filter(d => !moveGroup.value || d.version_group.name === moveGroup.value).map(d => ({ name:m.move.name, group:d.version_group.name, method:d.move_learn_method.name, level:d.level_learned_at }))).sort((a, b) => a.group.localeCompare(b.group) || a.method.localeCompare(b.method) || a.level - b.level || a.name.localeCompare(b.name)));
const spriteOptions = computed(() => {
  if (!pokemon.value) return [];
  const formSprites = selectedForm.value ? collectSpriteOptions(selectedForm.value) : [];
  const all = formSprites.length ? formSprites : collectSpriteOptions(pokemon.value as unknown as DexPokemon);
  const chosen = all.filter(item => item.shiny === shiny.value && item.back === back.value && item.female === female.value);
  const fallback = all.filter(item => !item.shiny && !item.back && !item.female && !chosen.includes(item));
  return [...chosen, ...fallback].map(item => ({ key: item.id, name: `${chosen.includes(item) ? '' : 'Imagem padrão (reserva) · '}${item.group} · ${item.label}`, url: item.url }));
});
const selectedSprite = computed(() => { const available = spriteOptions.value.filter(x => !failedSprites.value.includes(x.url)); return available.find(x => x.key === spriteChoice.value) || available[0]; });
const sprite = computed(() => selectedSprite.value?.url || '');
function spriteFailed() { if (sprite.value) failedSprites.value = [...failedSprites.value, sprite.value]; }
const evolutionNodes = computed(() => {
  const out: { name: string; conditions: string; depth: number }[] = [];
  function visit(node: ChainNode, depth: number) {
    out.push({ name: node.species.name, depth, conditions: node.evolution_details.map(detail => Object.entries(detail).filter(([, value]) => value !== null && value !== false && value !== '').map(([key, value]) => `${label(key)}: ${typeof value === 'object' && value !== null && 'name' in value ? label(String(value.name)) : String(value)}`).join(', ')).join(' ou ') });
    node.evolves_to.forEach(child => visit(child, depth + 1));
  }
  if (evolution.value) visit(evolution.value, 0);
  return out;
});
let selectSequence = 0;
async function select(entry: DexIndexEntry, identify = false) {
  ++request; ++moveRequest;
  const seq = ++selectSequence;
  if (identify) audio.effect('scan', effectVolume.value);
  selected.value = entry; loading.value = true; reading.value = true; error.value = ''; extraError.value = '';
  pokemon.value = null; species.value = null; selectedForm.value = null; evolution.value = null; encounters.value = null; moveDetails.value = null;
  randomRecord.value = ''; failedSprites.value = [];
  try {
    const [s, p, form] = await Promise.all([pokedexApi.species(entry.speciesId), pokedexApi.pokemon(entry.id), entry.form ? pokedexApi.form(entry.form).catch(() => null) : Promise.resolve(null)]);
    if (seq !== selectSequence) return;
    species.value = { ...s, genera: s.genera ?? [], flavor_text_entries: s.flavor_text_entries ?? [], varieties: s.varieties ?? [], pokedex_numbers: s.pokedex_numbers ?? [], egg_groups: s.egg_groups ?? [] } as unknown as Species;
    pokemon.value = { ...p, sprites: p.sprites ?? {}, types: p.types ?? [], stats: p.stats ?? [], abilities: p.abilities ?? [], moves: p.moves ?? [], forms: p.forms ?? [] } as unknown as Pokemon;
    selectedForm.value = form;
    if (entry.form && !form) extraError.value = 'Os detalhes desta forma estão indisponíveis; exibindo a variedade padrão.';
    historyLanguage.value = 'auto';
    historyVersion.value = ''; moveGroup.value = ''; spriteChoice.value = '';
    const candidates = records.value;
    randomRecord.value = candidates[Math.floor(Math.random() * candidates.length)]?.version.name ?? '';
    visited.value = [...new Set([...visited.value, entry.speciesId])];
    recent.value = [entry.speciesId, ...recent.value.filter(x => x !== entry.speciesId)].slice(0, 30);
    saveList('visited', visited.value); saveList('recent', recent.value);
    if (tab.value === 'Evoluções' || tab.value === 'Localização') void loadExtra(tab.value);
    if (identify) { audio.effect('found', effectVolume.value); playCry(); if (autoNarration.value || demoActive.value) speakRecord(); }
  } catch {
    if (seq === selectSequence) { error.value = 'Não foi possível carregar este registro. Verifique a conexão e tente novamente.'; if (identify) audio.effect('unknown', effectVolume.value); }
  } finally {
    if (seq === selectSequence) { loading.value = false; setTimeout(() => { if (seq === selectSequence) reading.value = false; }, 700); }
  }
}
function selectName(name: string) { const entry = entries.value.find(x => x.name === name); if(entry) { void select(entry); return; } const variety = species.value?.varieties.find(x => x.pokemon.name === name); const id = Number(variety?.pokemon.url.match(/(\d+)\/?$/)?.[1]); if (species.value && id) void select({ id, name, speciesId: species.value.id, isDefault: false }); else error.value = 'Espécie indisponível no índice.'; }
function step(delta:number) { if(!entries.value.length) return; const i = entries.value.findIndex(e => e.id === selected.value?.id); const next = entries.value[(i + delta + entries.value.length) % entries.value.length]; if(next) void select(next); }
async function discover(entry: DexIndexEntry, append = true) {
  if (append) { discovery.value = [...discovery.value.slice(0, discoveryPosition.value + 1), entry].slice(-100); discoveryPosition.value = discovery.value.length - 1; try { localStorage.setItem('encyclopedia-discoveries', JSON.stringify(discovery.value)); } catch { /* histórico apenas nesta sessão */ } }
  tab.value = 'Registro';
  await select(entry, true);
  scheduleDemo();
}
async function random() {
  const config = randomSettings.value;
  if (config.respectFilters && !activeFilters.value) { extraError.value = 'Aguarde os filtros ficarem disponíveis.'; return; }
  const pool = searchPokedex(config.respectFilters ? filtered.value : entries.value, '', { ...config.filters, forms: config.formsOnly ? 'forms' : 'species' })
    .filter(entry => (config.includeSpecial || !entry.isSpecial) && (!config.unvisited || !visited.value.includes(entry.speciesId)));
  const item = randomPokedexEntry(pool, { formsOnly: config.formsOnly, includeSpecial: config.includeSpecial, unvisited: config.unvisited, visited: new Set(visited.value), drawn: config.avoidRepeats ? drawn : undefined, previous: selected.value?.id, previousForm: selected.value?.form });
  if (!item) { extraError.value = 'Nenhum Pokémon corresponde às opções do sorteio.'; stopDemo(); return; }
  if (config.avoidRepeats) { if (pool.every(e => drawn.has(dexEntryKey(e)))) drawn.clear(); drawn.add(dexEntryKey(item)); }
  audio.effect('random', effectVolume.value);
  await discover(item);
}
function previousDiscovery() {
  if (discoveryPosition.value <= 0) return;
  discoveryPosition.value--;
  const entry = discovery.value[discoveryPosition.value];
  if (entry) void discover(entry, false);
}
function startDemo() { demoActive.value = true; void random(); }
function identifiedByCamera(id: number) {
  scannerOpen.value = false;
  const entry = entries.value.find(e => e.isDefault && e.speciesId === id);
  if (entry) void discover(entry);
  else error.value = 'A espécie identificada não está disponível no índice atual.';
}

function favorite() { if(!selected.value) return; const id = selected.value.speciesId; favorites.value = favorites.value.includes(id) ? favorites.value.filter(x => x !== id) : [...favorites.value,id]; saveList('favorites',favorites.value); }
async function loadExtra(which:Tab) { extraError.value = ''; const id = ++request; try { if(which === 'Evoluções' && !evolution.value && species.value?.evolution_chain) { const chainId = Number(species.value.evolution_chain.url.match(/(\d+)\/?$/)?.[1]); const result = await pokedexApi.evolutionChain(chainId); if(id === request) evolution.value = (result as unknown as {chain:ChainNode}).chain; } if(which === 'Localização' && !encounters.value && pokemon.value) { const result = await pokedexApi.encounters(pokemon.value.id); if(id === request) encounters.value = result as unknown as Encounter[]; } } catch { if(id === request) extraError.value = 'Dados indisponíveis no momento. Tente novamente.'; } }
async function openMove(name:string) { const sequence = ++moveRequest; try { const result = await pokedexApi.move(name); if (sequence === moveRequest) moveDetails.value = result; } catch { if (sequence === moveRequest) extraError.value = 'Detalhes do movimento indisponíveis.'; } }
function detailName(value:unknown): string { return value && typeof value === 'object' && 'name' in value ? label(String(value.name)) : 'Não informado'; }
watch(tab, t => { if (audioStarted) audio.effect('navigate', effectVolume.value); void loadExtra(t); if (t === 'Histórico' && !versionInfo.value.size) void pokedexApi.versions().then(v => { versionInfo.value = v; }).catch(() => {}); });
function fromHash() {
  if (!/^#\/pokedex(?:\?|$)/.test(location.hash) || !entries.value.length) return;
  const requested = new URLSearchParams(location.hash.split('?')[1] || '').get('pokemon');
  if (!requested) return;
  const entry = entries.value.find(x => x.isDefault && (String(x.speciesId) === requested || x.name === requested.toLowerCase()));
  if (entry && entry.id !== selected.value?.id) void select(entry);
  else if (!entry) error.value = 'Espécie não encontrada no índice da Pokédex.';
}
onMounted(async () => { window.addEventListener('hashchange', fromHash); try { entries.value = await pokedexApi.speciesIndex(); const requested = new URLSearchParams(location.hash.split('?')[1] || '').get('pokemon'); if (requested) fromHash(); else { const first = entries.value.find(x => x.speciesId === 25) || entries.value[0]; if (first) await select(first); } } catch { error.value = 'Não foi possível carregar o índice da Pokédex. Verifique sua conexão.'; } });
onBeforeUnmount(() => window.removeEventListener('hashchange', fromHash));
</script>

<template>
  <PokedexShell v-if="powered" :reading="reading" @click="buttonSound">
    <template #screen>
      <div class="display" aria-live="polite">
        <p v-if="loading" class="message">Identificando Pokémon…</p>
        <p v-else-if="error" class="message error">{{ error }} <button v-if="selected" type="button" @click="select(selected)">Tentar novamente</button></p>
        <template v-else-if="pokemon && species">
          <div class="display-heading"><span>Nº {{ String(species.id).padStart(4,'0') }}</span><button type="button" :aria-pressed="favorites.includes(species.id)" @click="favorite">{{ favorites.includes(species.id) ? '★ Favorito' : '☆ Favoritar' }}</button></div>
          <h2>{{ label(selectedForm?.name || pokemon.name) }}</h2><p>{{ genus }} <small v-if="!species.genera.some(x => x.language.name === 'pt-br')">(inglês)</small></p>
          <div class="sprite-area" :class="{ zoom, scanning: reading }"><img v-if="sprite" :key="sprite" :src="sprite" :alt="`Imagem de ${label(selectedForm?.name || pokemon.name)}`" @error="spriteFailed" /><span v-else>Imagem indisponível</span></div>
          <div class="types"><span v-for="t in (selectedForm?.types?.length ? selectedForm.types : pokemon.types)" :key="t.type.name">{{ label(t.type.name) }}</span></div>
          <p class="dimensions">{{ typeof pokemon.height === 'number' ? `${pokemon.height / 10} m` : 'Altura não informada' }} · {{ typeof pokemon.weight === 'number' ? `${pokemon.weight / 10} kg` : 'Peso não informado' }} <span v-if="species.is_legendary"> · Lendário</span><span v-if="species.is_mythical"> · Mítico</span><span v-if="species.is_baby"> · Bebê</span></p>
          <p class="dimensions">Consultado na Pokédex<span v-if="cardSpecies.has(species.id)"> · Possui carta</span><span v-if="villageSpecies.has(species.id)"> · Pokémon digital na Vila</span></p>
        </template>
        <p v-else class="message">Selecione uma espécie para iniciar.</p>
      </div>
    </template>
    <template #controls>
      <div class="controls">
        <div class="dpad" role="group" aria-label="Navegação da Pokédex"><button class="up" type="button" aria-label="Módulo anterior" @click="tab = tabs[(tabs.indexOf(tab) - 1 + tabs.length) % tabs.length]!">▲</button><button class="left" type="button" aria-label="Pokémon anterior" @click="step(-1)">◀</button><span></span><button class="right" type="button" aria-label="Próximo Pokémon" @click="step(1)">▶</button><button class="down" type="button" aria-label="Próximo módulo" @click="tab = tabs[(tabs.indexOf(tab) + 1) % tabs.length]!">▼</button></div>
        <div class="action-buttons"><button type="button" class="random" @click="random">ALEATÓRIO</button><button type="button" @click="shiny = !shiny; audio.effect('shiny', effectVolume)" :aria-pressed="shiny">{{ shiny ? 'SHINY ON' : 'SHINY' }}</button><button type="button" @click="back = !back" :aria-pressed="back">{{ back ? 'COSTAS' : 'FRENTE' }}</button><button type="button" @click.stop="shutdown">DESLIGAR</button></div>
      </div>
    </template>
    <template #secondary>
      <div class="secondary-content">
        <button v-if="!scannerOpen" type="button" @click="scannerOpen = true; audio.effect('open', effectVolume)">Identificar carta pela câmera</button>
        <PokedexScanner v-else @identified="identifiedByCamera" @close="scannerOpen = false" />
        <label class="search-label">Buscar por nome ou número<input v-model="query" type="search" placeholder="Ex.: Pikachu ou #25" autocomplete="off" @focus="enableFilters" @input="audio.effect('search', effectVolume)" /></label>
        <PokedexFilters :entries="entries" :advanced-ready="advanced" :advanced-loading="advancedLoading" :advanced-error="advancedError" :favorites="favoriteSet" @load-advanced="enableFilters" @update:open="filtersOpen = $event" @update:filters="activeFilters = $event" @update:sort="activeSort = $event" @update:random="randomSettings = $event" />
        <div v-if="query || filtersOpen" class="results" aria-label="Resultados da pesquisa"><button v-for="e in matches" :key="String(dexEntryKey(e))" type="button" @click="select(e); query = ''"><img :src="`https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${e.id}.png`" alt="" loading="lazy" /> #{{ e.speciesId }} {{ label(e.name) }}</button><p v-if="!matches.length">Nenhum resultado.</p><p v-else-if="filtered.length > matches.length">Exibindo 30 de {{ filtered.length }} resultados; refine a busca.</p></div>
        <p class="progress">{{ visited.length }} de {{ entries.filter(x => x.isDefault).length }} espécies consultadas · {{ favorites.length }} favoritos</p>
        <details><summary>Progresso da exploração</summary><p>{{ readHistory.length }} registro(s) histórico(s) marcados como lidos.</p><p v-if="regionalProgress">Pokédex regional selecionada: {{ regionalProgress.seen }}/{{ regionalProgress.total }} espécies consultadas.</p><p v-if="!advanced">Abra os filtros para carregar o progresso por geração e região de origem.</p><ul><li v-for="[name, count] in exploration" :key="name">Origem {{ label(name) }}: {{ count.seen }}/{{ count.total }}</li></ul></details>
        <details><summary>Áudio e narração</summary><div class="filters">
          <label>Efeitos <input v-model.number="effectVolume" type="range" min="0" max="1" step="0.05" /></label>
          <label>Pokémon <input v-model.number="cryVolume" type="range" min="0" max="1" step="0.05" /></label>
          <label>Narração <input v-model.number="voiceVolume" type="range" min="0" max="1" step="0.05" /></label>
          <label>Ambiente <input v-model.number="ambientVolume" type="range" min="0" max="1" step="0.05" @input="audio.setAmbient(ambientVolume)" /></label>
          <label>Idioma da voz <select v-model="voiceLanguage"><option value="auto">Idioma do registro</option><option value="pt-BR">Português brasileiro</option><option value="en">Inglês</option><option value="ja">Japonês</option></select></label>
          <label>Voz <select v-model="voiceURI"><option value="">Padrão do navegador</option><option v-for="v in voices" :key="v.voiceURI" :value="v.voiceURI">{{ v.name }} ({{ v.lang }})</option></select></label>
          <label>Velocidade <input v-model.number="voiceRate" type="range" min="0.5" max="2" step="0.1" /></label>
          <label>Tom <input v-model.number="voicePitch" type="range" min="0" max="2" step="0.1" /></label>
          <label><input v-model="classicCry" type="checkbox" /> Cry clássico quando disponível</label><label><input v-model="autoNarration" type="checkbox" /> Narrar ao identificar</label>
        </div><button type="button" @click="playCry">Ouvir Pokémon</button> <button type="button" @click="speakRecord">Ler ou repetir registro</button> <button type="button" @click="audio.stopSpeech()">Parar narração</button></details>
        <details><summary>Modo demonstração e descobertas</summary><label>Intervalo (segundos) <input v-model.number="demoInterval" type="number" min="5" max="120" /></label><div><button v-if="!demoActive" type="button" @click="startDemo">Iniciar demonstração</button><button v-else type="button" @click="stopDemo">Pausar demonstração</button> <button type="button" :disabled="discoveryPosition <= 0" @click="previousDiscovery">Anterior</button> <button type="button" @click="random">Próximo</button></div><p>{{ discovery.length }} descoberta(s) no histórico.</p><div class="recent"><button v-for="(item, index) in discovery.slice().reverse().slice(0, 10)" :key="`${dexEntryKey(item)}-${index}`" type="button" @click="discoveryPosition = discovery.length - index - 1; discover(item, false)">{{ label(item.name) }}</button></div></details>
        <div v-if="recent.length" class="recent"><span>Recentes:</span> <button v-for="id in recent.slice(0,5)" :key="id" type="button" @click="entries.find(x => x.speciesId === id && x.isDefault) && select(entries.find(x => x.speciesId === id && x.isDefault)!)">#{{ id }}</button></div>
        <nav class="tabs" aria-label="Módulos da Pokédex"><button v-for="t in tabs" :key="t" type="button" :aria-current="tab === t ? 'page' : undefined" @click="tab = t">{{ t }}</button></nav>
        <div v-if="pokemon && species" class="module">
          <template v-if="tab === 'Registro'"><h3>Registro principal</h3><dl><dt>Geração de origem</dt><dd>{{ label(species.generation?.name) }}</dd><dt>Números regionais</dt><dd>{{ species.pokedex_numbers.map(n => `${label(n.pokedex.name)} #${n.entry_number}`).join(' · ') || 'Não informado' }}</dd></dl><p v-if="featuredRecord">{{ clean(featuredRecord.flavor_text) }} <small>({{ label(featuredRecord.version.name) }}, {{ featuredRecord.language.name === 'en' ? 'inglês' : featuredRecord.language.name }})</small></p><button type="button" @click="tab = 'Histórico'">Ver registros históricos</button></template>
          <template v-else-if="tab === 'Histórico'"><h3>Registros históricos</h3><div class="filters"><label>Idioma<select v-model="historyLanguage"><option value="auto">Português / inglês</option><option v-for="l in languages" :key="l" :value="l">{{ l === 'en' ? 'Inglês' : l === 'pt-br' ? 'Português brasileiro' : l }}</option></select></label><label>Geração<select v-model="historyGeneration"><option value="">Todas</option><option v-for="g in historyGenerations" :key="g" :value="g">{{ label(g) }}</option></select></label><label>Jogo<select v-model="historyVersion"><option value="">Todos</option><option v-for="v in versions" :key="v" :value="v">{{ label(v) }}</option></select></label><label><input v-model="groupHistory" type="checkbox" /> Agrupar textos iguais</label></div><p v-if="historyLanguage === 'auto'">Português brasileiro quando disponível; caso contrário, inglês.</p><p v-else-if="historyLanguage === 'en'">Texto oficial em inglês.</p><article v-for="record in historyGroups" :key="record.id" class="record"><strong>{{ record.versions.map(label).join(' · ') }}</strong> <small>({{ record.language === 'en' ? 'inglês' : record.language === 'pt-br' ? 'português brasileiro' : record.language }})</small><small v-if="record.entries[0]?.generation"> · {{ label(record.entries[0].generation) }}<template v-if="record.entries[0].regions.length"> · {{ record.entries[0].regions.map(label).join(', ') }}</template></small><p>{{ record.text }}</p><button type="button" @click="markHistory(record.id, record.versions[0] || '')">{{ readHistory.includes(record.id) ? 'Registro lido ✓' : 'Marcar como lido e selecionar' }}</button></article><p v-if="!historyGroups.length">Nenhum registro disponível para esta seleção.</p><p v-if="!versionInfo.size">Ordem e região indisponíveis enquanto os dados dos jogos não puderem ser carregados.</p></template>
          <template v-else-if="tab === 'Biologia'"><h3>Biologia</h3><dl><dt>Habitat</dt><dd>{{ label(species.habitat?.name) }}</dd><dt>Cor</dt><dd>{{ label(species.color?.name) }}</dd><dt>Forma corporal</dt><dd>{{ label(species.shape?.name) }}</dd><dt>Fêmeas</dt><dd>{{ typeof species.gender_rate !== 'number' ? 'Não informado' : species.gender_rate < 0 ? 'Sem gênero' : `${species.gender_rate * 12.5}%` }}</dd><dt>Captura</dt><dd>{{ species.capture_rate ?? 'Não informada' }}</dd><dt>Felicidade base</dt><dd>{{ species.base_happiness ?? 'Não informada' }}</dd><dt>Grupos de ovos</dt><dd>{{ species.egg_groups.map(x => label(x.name)).join(', ') || 'Não informado' }}</dd><dt>Ciclos de eclosão</dt><dd>{{ species.hatch_counter ?? 'Não informado' }}</dd><dt>Crescimento</dt><dd>{{ label(species.growth_rate?.name) }}</dd><dt>Experiência base</dt><dd>{{ pokemon.base_experience ?? 'Não informada' }}</dd></dl></template>
          <PokedexCombat v-else-if="tab === 'Combate'" :pokemon="pokemon as unknown as DexPokemon" :form-types="selectedForm?.types" />
          <template v-else-if="tab === 'Movimentos'"><h3>Movimentos</h3><label>Grupo de versões<select v-model="moveGroup"><option value="">Todos</option><option v-for="g in groups" :key="g" :value="g">{{ label(g) }}</option></select></label><div class="move-list"><button v-for="(m,i) in moves" :key="i" type="button" @click="openMove(m.name)">{{ label(m.name) }} · {{ label(m.method) }}<template v-if="m.level"> · nível {{ m.level }}</template> <small>{{ label(m.group) }}</small></button></div><div v-if="moveDetails" class="record"><strong>{{ label(String(moveDetails.name)) }}</strong><p>Tipo: {{ detailName(moveDetails.type) }} · Categoria: {{ detailName(moveDetails.damage_class) }}</p><p>Poder: {{ moveDetails.power ?? '—' }} · Precisão: {{ moveDetails.accuracy ?? '—' }} · PP: {{ moveDetails.pp ?? '—' }} · Prioridade: {{ moveDetails.priority ?? '—' }}</p><p v-if="moveDescription">{{ moveDescription.text }} <small>({{ moveDescription.language === 'en' ? 'inglês' : moveDescription.language }})</small></p><p v-else>Descrição indisponível.</p></div></template>
          <template v-else-if="tab === 'Evoluções'"><h3>Evoluções</h3><p v-if="!evolution && !extraError">Carregando árvore evolutiva…</p><div v-for="node in evolutionNodes" :key="node.name" class="record" :style="{ marginLeft: `${Math.min(node.depth, 3) * 12}px` }"><span v-if="node.depth" aria-hidden="true">↳ </span><button type="button" @click="selectName(node.name)">{{ label(node.name) }}</button><p v-if="node.conditions">{{ node.conditions }}</p></div></template>
          <PokedexForms v-else-if="tab === 'Formas'" :pokemon="pokemon as unknown as DexPokemon" :species="species as unknown as DexSpecies" :form="selectedForm" @select-variety="selectName" @select-form="selectedForm = $event" />
          <template v-else-if="tab === 'Localização'"><h3>Encontros</h3><p v-if="!encounters && !extraError">Carregando encontros…</p><p v-else-if="encounters?.length === 0">A API não fornece encontros para este Pokémon. Isso não significa que ele esteja ausente dos jogos.</p><article v-for="e in encounters" :key="e.location_area.name" class="record"><strong>{{ label(e.location_area.name) }}</strong><p v-for="v in e.version_details" :key="v.version.name">{{ label(v.version.name) }}: <span v-for="(d,i) in v.encounter_details" :key="i">{{ label(d.method.name) }}, nível {{ d.min_level }}–{{ d.max_level }}, {{ d.chance }}%<template v-if="i < v.encounter_details.length - 1">; </template></span></p></article></template>
          <template v-else-if="tab === 'Galeria'"><h3>Galeria histórica</h3><button type="button" @click="female = !female" :aria-pressed="female">{{ female ? 'Fêmea' : 'Gênero padrão' }}</button> <button type="button" @click="zoom = !zoom" :aria-pressed="zoom">{{ zoom ? 'Tamanho normal' : 'Ampliar sprite' }}</button><label>Imagem disponível<select :value="selectedSprite?.key || ''" @change="spriteChoice = ($event.target as HTMLSelectElement).value"><option v-for="s in spriteOptions" :key="s.key" :value="s.key">{{ s.name }}</option></select></label><p>Apenas a imagem selecionada é carregada. Use os botões de frente e shiny para alternar versões disponíveis.</p></template>
          <PokedexNostalgia v-else-if="tab === 'Nostalgia'" :pokemon="pokemon as unknown as DexPokemon" :species="species as unknown as DexSpecies" />
          <p v-if="extraError" class="error">{{ extraError }} <button type="button" @click="loadExtra(tab)">Tentar novamente</button></p>
        </div>
      </div>
    </template>
  </PokedexShell>
  <section v-else class="power-off"><p>Pokédex desligada.</p><button type="button" @click="powerOn">Ligar Pokédex</button></section>
</template>

<style scoped>
.power-off { max-width:30rem; margin:2rem auto; padding:2rem; text-align:center; background:#8f1022; color:white; border:5px solid #500b17; border-radius:1rem; }
.display { min-height:300px; padding:12px; text-align:center; font-family:ui-monospace,monospace; color:#203d34; background:linear-gradient(#e6f2de,#b6d6bd); }
.display-heading { display:flex; justify-content:space-between; align-items:center; font-weight:bold; font-size:.8rem; }.display h2 { margin:.2rem 0; text-transform:capitalize; font-size:1.25rem }.display p { margin:.25rem 0 }.display small { font-size:.7rem }.message { padding:4rem 0 }.error { color:#8c1121 }
.sprite-area { height:150px;display:flex;align-items:center;justify-content:center }.sprite-area.scanning img { animation:dex-reveal .7s ease-out } @keyframes dex-reveal { from { clip-path:inset(0 0 100%);filter:brightness(2) } to { clip-path:inset(0);filter:none } } @media (prefers-reduced-motion:reduce) { .sprite-area.scanning img { animation:none } } .sprite-area.zoom { height:260px }.sprite-area.zoom img { max-height:250px;max-width:100% }.sprite-area img { max-height:140px;max-width:95%;object-fit:contain;image-rendering:pixelated }.types { display:flex;justify-content:center;gap:5px }.types span { background:#345c4c;color:#fff;border-radius:3px;padding:2px 8px;text-transform:capitalize;font-size:.75rem }.dimensions { font-size:.75rem }
button,input,select { font:inherit } button { cursor:pointer } button:focus-visible,input:focus-visible,select:focus-visible { outline:3px solid #0065ae;outline-offset:2px }
.display button,.module button,.recent button { border:1px solid #48644c;border-radius:4px;background:#deebd2;color:#203d34;padding:4px 7px }.controls { display:flex;justify-content:space-around;align-items:center;gap:12px }.dpad { display:grid;grid-template:repeat(3,35px)/repeat(3,35px);filter:drop-shadow(2px 3px #6b0716) }.dpad button,.dpad span { border:0;background:#26323a;color:white }.dpad button:active,.action-buttons button:active { transform:translateY(2px);filter:brightness(1.3) }.dpad .up { grid-area:1/2 }.dpad .left { grid-area:2/1 }.dpad span { grid-area:2/2 }.dpad .right { grid-area:2/3 }.dpad .down { grid-area:3/2 }.action-buttons { display:flex;flex-wrap:wrap;justify-content:center;gap:8px;max-width:230px }.action-buttons button { background:#26445c;color:#fff;border:3px solid #162c3a;border-radius:20px;padding:8px 10px;box-shadow:0 3px #780819;font-size:.72rem;font-weight:bold }.action-buttons .random { background:#e6cc49;color:#292b19;border-color:#8a6e24 }
.secondary-content { font-family:ui-monospace,monospace;font-size:.85rem;color:#183928;overflow-wrap:anywhere }.secondary-content h3 { margin:.8rem 0 .45rem;font-size:1rem }.search-label,.filters label,.module > label { display:block;font-weight:bold }.search-label input,.secondary-content select { display:block;width:100%;min-width:0;margin:5px 0 8px;padding:8px;border:2px solid #4c6b50;border-radius:4px;background:#eef6e5;color:#173a26 }.results { max-height:180px;overflow:auto;background:#e9f3df;border:1px solid #537256 }.results button { display:flex;align-items:center;width:100%;text-align:left;border:0;border-bottom:1px solid #b0c7aa;background:transparent;color:#173a26;text-transform:capitalize }.results img { width:35px;height:35px;object-fit:contain }.progress,.recent { font-size:.72rem }.recent button { margin:2px }.tabs { display:flex;gap:4px;overflow-x:auto;padding:7px 0;scrollbar-width:thin }.tabs button { white-space:nowrap;background:#648d66;color:white;border:0;border-radius:4px;padding:7px }.tabs button[aria-current] { background:#1d4f3c;box-shadow:inset 0 -3px #c4eb96 }.module { max-height:420px;overflow:auto;padding-right:4px }.module dl { display:grid;grid-template-columns:minmax(90px,1fr) minmax(0,1.4fr);gap:4px 10px }.module dt { font-weight:bold }.module dd { margin:0;text-transform:capitalize }.module p { line-height:1.5 }.record { border-top:1px solid #739771;padding:8px 0 }.record p { margin:.3rem 0 }.record strong,.option { text-transform:capitalize }.option { display:block;margin:4px 0 }.move-list { max-height:200px;overflow:auto }.move-list button { display:block;width:100%;text-align:left;margin:3px 0;text-transform:capitalize }.move-list small { display:block }.filters { display:grid;grid-template-columns:1fr 1fr;gap:8px }
@media(max-width:700px) { .display { min-height:250px }.sprite-area { height:120px }.sprite-area img { max-height:115px }.module { max-height:none } }
@media(max-width:340px) { .controls { gap:4px }.action-buttons { max-width:150px }.action-buttons button { padding:6px;font-size:.65rem }.filters { grid-template-columns:1fr } }
</style>
