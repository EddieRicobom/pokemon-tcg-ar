<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import type { IdentifiedCard } from '../../recognition/pipeline';
import { startRearCamera, stopCamera } from '../../core/camera';

const emit = defineEmits<{ identified: [dexId: number]; close: [] }>();
const video = ref<HTMLVideoElement | null>(null);
const message = ref('Abra a câmera e enquadre uma carta Pokémon inteira.');
const busy = ref(false);
const cameraOn = ref(false);
const choices = ref<{ card: IdentifiedCard; confidence: number }[]>([]);
let stream: MediaStream | null = null;
let abort: AbortController | null = null;
let run = 0;

function cleanup() {
  run++;
  abort?.abort();
  abort = null;
  stopCamera(video.value, stream);
  stream = null;
  cameraOn.value = false;
  busy.value = false;
}
onBeforeUnmount(cleanup);
async function openCamera() {
  if (!video.value || busy.value) return;
  const current = ++run;
  abort = new AbortController();
  busy.value = true;
  message.value = 'Abrindo câmera…';
  try {
    const opened = await startRearCamera(video.value, undefined, abort.signal);
    if (current !== run) { stopCamera(null, opened); return; }
    stream = opened;
    cameraOn.value = true;
    message.value = 'Enquadre a carta inteira, mantenha-a parada e toque em Identificar.';
  } catch (error) {
    if (current === run) message.value = error instanceof Error ? error.message : 'Não foi possível abrir a câmera.';
  } finally { if (current === run) busy.value = false; }
}
async function scan() {
  if (!video.value || !cameraOn.value || busy.value) return;
  const current = ++run;
  busy.value = true;
  choices.value = [];
  message.value = 'Analisando a carta; o leitor pode demorar para carregar na primeira vez…';
  try {
    const [{ getPipeline }, { frameFromVideo }] = await Promise.all([import('../../app/services'), import('../../recognition/browser-image')]);
    if (current !== run || !video.value) return;
    const frame = frameFromVideo(video.value);
    if (!frame) { message.value = 'A câmera ainda não forneceu um quadro. Tente novamente.'; return; }
    const result = await (await getPipeline()).recognize(frame, { isCurrent: () => current === run });
    if (current !== run) return;
    if (result.status === 'identified' || result.status === 'ambiguous') {
      const options = result.card ? [{ card: result.card, confidence: result.confidence }, ...result.alternatives] : result.alternatives;
      const seen = new Set<string>();
      choices.value = options.filter(({ card }) => {
        if (seen.has(card.id)) return false;
        seen.add(card.id);
        return true;
      });
    }
    message.value = choices.value.length ? 'Confira a carta e escolha o Pokémon correspondente.' : result.message;
  } catch (error) {
    if (current === run) message.value = `Não foi possível analisar a carta: ${error instanceof Error ? error.message : String(error)}`;
  } finally { if (current === run) busy.value = false; }
}
function select(id: number) { cleanup(); emit('identified', id); }
function close() { cleanup(); emit('close'); }
function dexIds(card: IdentifiedCard): number[] { return [...new Set([...(card.dexIds ?? []), ...(card.dexId ? [card.dexId] : [])])].filter(id => Number.isInteger(id) && id > 0); }
</script>

<template>
  <section class="scanner" aria-label="Identificação por carta">
    <video ref="video" autoplay muted playsinline aria-label="Imagem da câmera" />
    <p role="status">{{ message }}</p>
    <div class="actions">
      <button v-if="!cameraOn" type="button" :disabled="busy" @click="openCamera">Abrir câmera</button>
      <button v-else type="button" :disabled="busy" @click="scan">Identificar carta</button>
      <button type="button" @click="close">Fechar câmera</button>
    </div>
    <ul v-if="choices.length" class="choices">
      <li v-for="choice in choices" :key="choice.card.id">
        <strong>{{ choice.card.name }}</strong> · {{ choice.card.setName }} {{ choice.card.localId }} · {{ Math.round(choice.confidence * 100) }}%
        <div v-if="dexIds(choice.card).length" class="actions">
          <button v-for="id in dexIds(choice.card)" :key="id" type="button" @click="select(id)">Abrir Pokémon #{{ id }}</button>
        </div>
        <p v-else>Esta carta não informa uma espécie identificável.</p>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.scanner { display: grid; gap: .6rem; min-width: 0; }
video { display: block; width: 100%; max-height: 45vh; background: #111; object-fit: contain; }
.actions { display: flex; flex-wrap: wrap; gap: .4rem; }
.choices { display: grid; gap: .7rem; padding-left: 1.3rem; }
.choices li { overflow-wrap: anywhere; }
</style>
