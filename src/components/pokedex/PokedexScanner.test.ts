import { createApp, h, nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getCache, getPipeline } from '../../app/services';
import { startRearCamera } from '../../core/camera';
import { frameFromVideo } from '../../recognition/browser-image';
import type { IdentifiedCard, RecognitionResult, RecognizeOptions } from '../../recognition/pipeline';
import type { RgbaImage } from '../../recognition/types';
import PokedexScanner from './PokedexScanner.vue';

const { recognize, recordRecognition } = vi.hoisted(() => ({
  recognize: vi.fn<(frame: RgbaImage, options: RecognizeOptions) => Promise<Pick<RecognitionResult,
    'status' | 'card' | 'confidence' | 'alternatives' | 'message'>>>(),
  recordRecognition: vi.fn(),
}));
vi.mock('../../app/services', () => ({
  getPipeline: vi.fn(async () => ({ recognize })),
  getCache: vi.fn(async () => ({ recordRecognition })),
}));
vi.mock('../../core/camera', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../core/camera')>(),
  startRearCamera: vi.fn(),
}));
vi.mock('../../recognition/browser-image', () => ({ frameFromVideo: vi.fn() }));

const frame: RgbaImage = { width: 1, height: 1, data: new Uint8ClampedArray([0, 0, 0, 255]) };
const card = (localId: string, name: string, dexIds: number[], dexId?: number): IdentifiedCard => ({
  id: `test-${localId}`, setId: 'test', setName: 'Edição de teste', localId, name, dexIds, dexId,
  setOfficial: 100, setTotal: 100,
});
const pikachu = card('25', 'Pikachu', [25], 25);
const eevee = card('33', 'Eevee', [133, 133, 0], 133);
const trainer = card('60', 'Treinador', []);
const ambiguousResult = {
  status: 'ambiguous', card: pikachu, confidence: 0.72, message: 'Mais de uma carta possível.',
  alternatives: [
    { card: pikachu, confidence: 0.72, reasons: [] },
    { card: eevee, confidence: 0.68, reasons: [] },
    { card: trainer, confidence: 0.64, reasons: [] },
  ],
} satisfies Pick<RecognitionResult, 'status' | 'card' | 'confidence' | 'alternatives' | 'message'>;

let cleanup: (() => void) | undefined;

function mockStream() {
  const stop = vi.fn();
  const stream = new MediaStream();
  stream.getTracks = () => [{ stop } as unknown as MediaStreamTrack];
  vi.mocked(startRearCamera).mockImplementation(async (video) => {
    video.srcObject = stream;
    return stream;
  });
  return { stream, stop };
}

function mount() {
  const host = document.createElement('div');
  document.body.append(host);
  const identified = vi.fn<(id: number) => void>();
  const close = vi.fn();
  const app = createApp({ render: () => h(PokedexScanner, { onIdentified: identified, onClose: close }) });
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  const buttons = (name: string) => [...host.querySelectorAll('button')].filter((button) => button.textContent === name);
  function click(name: string) {
    const button = buttons(name)[0];
    if (!button || button.disabled) throw new Error(`Botão indisponível: ${name}`);
    button.click();
  }
  async function openCamera() {
    click('Abrir câmera');
    await vi.waitFor(() => expect(buttons('Identificar carta'), host.querySelector('[role="status"]')?.textContent ?? '').toHaveLength(1));
  }
  return { host, buttons, click, openCamera, close, identified };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(frameFromVideo).mockReturnValue(frame);
});
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe('identificação da Pokédex pela câmera', () => {
  it('usa o quadro da câmera, lista candidatas distintas e abre apenas a espécie confirmada', async () => {
    const { stream, stop } = mockStream();
    recognize.mockResolvedValueOnce(ambiguousResult);
    const { host, openCamera, click, buttons, identified } = mount();
    expect(getPipeline).not.toHaveBeenCalled();
    await openCamera();

    const video = host.querySelector('video');
    expect(video?.srcObject).toBe(stream);
    click('Identificar carta');
    await vi.waitFor(() => expect(buttons('Abrir Pokémon #133')).toHaveLength(1));
    expect(frameFromVideo).toHaveBeenCalledWith(video);
    expect(recognize).toHaveBeenCalledWith(frame, { isCurrent: expect.any(Function) });
    expect(buttons('Abrir Pokémon #25')).toHaveLength(1);
    expect(buttons('Abrir Pokémon #0')).toHaveLength(0);
    expect(host.textContent).toContain('Esta carta não informa uma espécie identificável.');
    expect(identified).not.toHaveBeenCalled();

    click('Abrir Pokémon #133');
    expect(identified).toHaveBeenCalledExactlyOnceWith(133);
    expect(stop).toHaveBeenCalledOnce();
    expect(video?.srcObject).toBeNull();
    expect(getCache).not.toHaveBeenCalled();
    expect(recordRecognition).not.toHaveBeenCalled();
  });

  it('fecha a câmera e invalida o reconhecimento em andamento', async () => {
    const { stop } = mockStream();
    let finish: (result: typeof ambiguousResult) => void = () => undefined;
    const waiting = new Promise<typeof ambiguousResult>((resolve) => { finish = resolve; });
    recognize.mockReturnValueOnce(waiting);
    const { host, openCamera, click, close, buttons, identified } = mount();
    await openCamera();
    click('Identificar carta');
    await vi.waitFor(() => expect(recognize).toHaveBeenCalledOnce());
    const isCurrent = recognize.mock.lastCall?.[1].isCurrent;
    expect(isCurrent?.()).toBe(true);

    click('Fechar câmera');
    expect(close).toHaveBeenCalledOnce();
    expect(stop).toHaveBeenCalledOnce();
    expect(host.querySelector('video')?.srcObject).toBeNull();
    expect(vi.mocked(startRearCamera).mock.lastCall?.[2]?.aborted).toBe(true);
    expect(isCurrent?.()).toBe(false);
    finish(ambiguousResult);
    await waiting;
    await nextTick();
    expect(buttons('Abrir Pokémon #25')).toHaveLength(0);
    expect(identified).not.toHaveBeenCalled();
    expect(recordRecognition).not.toHaveBeenCalled();
  });

  it('libera um fluxo que chega depois do fechamento', async () => {
    const { stream, stop } = mockStream();
    let finish: (value: MediaStream) => void = () => undefined;
    const waiting = new Promise<MediaStream>((resolve) => { finish = resolve; });
    vi.mocked(startRearCamera).mockReturnValueOnce(waiting);
    const { click, close, buttons, identified } = mount();
    click('Abrir câmera');
    click('Fechar câmera');
    finish(stream);
    await waiting;
    await nextTick();
    expect(close).toHaveBeenCalledOnce();
    expect(stop).toHaveBeenCalledOnce();
    expect(buttons('Identificar carta')).toHaveLength(0);
    expect(identified).not.toHaveBeenCalled();
    expect(getPipeline).not.toHaveBeenCalled();
  });

  it('pede nova tentativa quando a câmera ainda não entregou um quadro', async () => {
    mockStream();
    vi.mocked(frameFromVideo).mockReturnValueOnce(null);
    const { host, openCamera, click, buttons, identified } = mount();
    await openCamera();
    click('Identificar carta');
    await vi.waitFor(() => expect(host.textContent).toContain('A câmera ainda não forneceu um quadro.'));
    expect(buttons('Identificar carta')[0]?.disabled).toBe(false);
    expect(recognize).not.toHaveBeenCalled();
    expect(identified).not.toHaveBeenCalled();
  });
});
