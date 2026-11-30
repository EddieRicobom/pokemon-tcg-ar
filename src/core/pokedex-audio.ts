/** Sons originais sintetizados: o contexto só é criado após uma ação do usuário. */
export type PokedexSound = 'startup' | 'open' | 'close' | 'button' | 'navigate' | 'search' | 'select' | 'scan' | 'processing' | 'found' | 'unknown' | 'random' | 'generation' | 'shiny' | 'shutdown';

const NOTES: Record<PokedexSound, readonly number[]> = {
  startup: [440, 660, 880], open: [360, 540], close: [540, 360], button: [650], navigate: [500],
  search: [720], select: [520, 780], scan: [330, 440, 550], processing: [400, 500, 400],
  found: [600, 800, 1000], unknown: [380, 260], random: [380, 570, 760], generation: [470, 620],
  shiny: [700, 1050, 1400], shutdown: [650, 430, 260],
};

export class PokedexAudio {
  private context: AudioContext | null = null;
  private cry: HTMLAudioElement | null = null;
  private ambient: { oscillator: OscillatorNode; gain: GainNode } | null = null;

  /** O usuário deve ativar o ambiente com um gesto, conforme a política de áudio do navegador. */
  setAmbient(volume: number): void {
    if (typeof AudioContext === 'undefined') return;
    try {
      if (volume <= 0) { if (this.ambient) this.ambient.gain.gain.value = 0; return; }
      const context = this.context ??= new AudioContext();
      void context.resume().catch(() => {});
      if (!this.ambient) {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = 'sine'; oscillator.frequency.value = 110;
        oscillator.connect(gain).connect(context.destination); oscillator.start();
        this.ambient = { oscillator, gain };
      }
      this.ambient.gain.gain.value = Math.min(1, Math.max(0, volume)) * 0.012;
    } catch { /* Áudio indisponível. */ }
  }

  effect(sound: PokedexSound, volume: number, retro = false): void {
    if (volume <= 0 || typeof AudioContext === 'undefined') return;
    try {
      const context = this.context ??= new AudioContext();
      void context.resume().catch(() => {});
      NOTES[sound].forEach((frequency, index) => {
        const start = context.currentTime + index * 0.075;
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = retro ? 'square' : 'sine';
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(Math.min(1, Math.max(0, volume)) * 0.08, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.07);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.075);
      });
    } catch { /* Áudio indisponível não impede a consulta. */ }
  }

  playCry(url: string | null | undefined, volume: number): void {
    this.cry?.pause();
    if (!url || volume <= 0) return;
    try {
      this.cry = new Audio(url);
      this.cry.volume = Math.min(1, Math.max(0, volume));
      void this.cry.play().catch(() => {});
    } catch { /* Browser ou arquivo sem suporte. */ }
  }

  speak(text: string, options: { language: string; voice?: string; rate: number; pitch: number; volume: number }): boolean {
    if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined' || !text) return false;
    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = options.language;
    utterance.rate = Math.min(2, Math.max(0.5, options.rate));
    utterance.pitch = Math.min(2, Math.max(0, options.pitch));
    utterance.volume = Math.min(1, Math.max(0, options.volume));
    const voice = speechSynthesis.getVoices().find((candidate) => candidate.voiceURI === options.voice);
    if (voice) utterance.voice = voice;
    speechSynthesis.speak(utterance);
    return true;
  }

  stopSpeech(): void {
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  }

  dispose(): void {
    this.cry?.pause();
    this.stopSpeech();
    this.ambient?.oscillator.stop();
    this.ambient = null;
    if (this.context) void this.context.close().catch(() => {});
    this.context = null;
  }
}
