import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick, type App as VueApp } from 'vue';
import App from './App.vue';

describe('App', () => {
  let host: HTMLElement | null = null;
  let app: VueApp | null = null;

  afterEach(() => {
    app?.unmount();
    host?.remove();
    app = null;
    host = null;
    window.location.hash = '';
  });

  async function mount(hash = ''): Promise<string> {
    window.location.hash = hash;
    host = document.createElement('div');
    document.body.append(host);
    app = createApp(App);
    app.mount(host);
    await nextTick();
    await vi.waitFor(() => expect(host?.querySelector('[data-route-pending]')).toBeNull(), { timeout: 5000 });
    return host.textContent ?? '';
  }

  it('abre em "Escanear" com a câmera desligada e a navegação em português', async () => {
    const text = await mount();
    expect(text).toContain('Digital Holo');
    expect(text).toContain('Escanear carta');
    const tabs = [...(host?.querySelectorAll('nav.tabs a') ?? [])].map((a) => [a.textContent?.trim(), a.getAttribute('href')]);
    expect(tabs).toEqual([['Escanear', '#/'], ['Vila', '#/vila'], ['Cartas', '#/cartas'], ['Treinador', '#/treinador'], ['Pokédex', '#/pokedex']]);
    expect(host?.querySelectorAll('nav.modes a')).toHaveLength(2);
    expect(host?.querySelector('a.header-gear')?.getAttribute('href')).toBe('#/diagnostico');
    expect(host?.querySelector('video')).not.toBeNull();
    expect(host?.querySelector('canvas')).not.toBeNull();
    expect(host?.querySelector('button.primary')?.textContent?.trim()).toBe('Abrir câmera');
  });

  it('o convite de instalar no iPhone some com «Agora não» e continua fechado na próxima abertura', async () => {
    const userAgent = vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)');
    localStorage.removeItem('tcg-ar-install-hint-dismissed-v1');
    try {
      await mount();
      const hint = () => host?.querySelector('[aria-label="Instalar no iPhone"]') ?? null;
      expect(hint()).not.toBeNull();
      hint()?.querySelector('button')?.click();
      await nextTick();
      expect(hint()).toBeNull();
      expect(localStorage.getItem('tcg-ar-install-hint-dismissed-v1')).toBe('1');
      app?.unmount();
      host?.remove();
      await mount();
      expect(hint()).toBeNull();
    } finally {
      userAgent.mockRestore();
      localStorage.removeItem('tcg-ar-install-hint-dismissed-v1');
    }
  });

  it('não promete reconhecimento sem câmera: nenhuma carta aparece como reconhecida ao abrir', async () => {
    const text = await mount();
    expect(text).not.toContain('Reconhecida automaticamente');
    expect(text).not.toContain('Escolhida por você');
  });

  it('o Coliseu abre fechado e aponta para as lutas no menu da Arena', async () => {
    const text = await mount('#/caixa');
    expect(text).toContain('Coliseu fechado');
    expect(text).toContain('menu da Arena');
    expect(text).not.toContain('Batalhar');
    expect(host?.querySelector('button.primary')?.textContent?.trim()).toBe('Entrar no Coliseu');
    // A Vila tem aba própria: a Caixa não esconde mais um "Modo vida" dentro dela.
    expect(text).not.toContain('Modo vida');
    // A escolha da turma mora em Minhas cartas; a Caixa só aponta para lá.
    expect(text).not.toContain('Escolher a equipe');
    expect([...(host?.querySelectorAll('a') ?? [])].some((a) => a.getAttribute('href') === '#/cartas')).toBe(true);
  });

  it('um endereço antigo de batalha leva ao menu da Arena', async () => {
    await mount('#/caixa?batalha=1');
    await nextTick();
    expect(window.location.hash).toContain('/arena');
  });

  it('a tela Várias cartas abre com a câmera desligada e explica o limite de cartas', async () => {
    const text = await mount('#/varias');
    expect(text).toContain('Várias cartas');
    expect(text).toContain('Câmera desligada');
    expect(text).toContain('nada é lido do texto');
  });

  it('a Arena é um menu único em passos: escolher, equipe e opções antes de entrar', async () => {
    const text = await mount('#/arena');
    expect(host?.querySelector('#arena-title')?.textContent).toBe('Arena');
    expect(text).not.toContain('Arena 3D');
    expect(text).not.toContain('Arena Digital');
    for (const title of ['Luta 6×6', 'Liga e desafios', 'Corridas 6×6', 'PvP com um amigo']) expect(text).toContain(title);
    // Sem escolha, o botão principal existe mas está desligado e a tela diz o que fazer.
    const go = host?.querySelector<HTMLButtonElement>('button.arena-go');
    expect(go?.disabled).toBe(true);
    expect(text).toContain('Escolha o que quer fazer na Arena');
    // Escolher uma opção abre os passos seguintes (equipe e opções) na mesma tela.
    [...host!.querySelectorAll<HTMLButtonElement>('button.arena-choice')].find((b) => b.textContent?.includes('Corridas'))!.click();
    await nextTick();
    expect(host?.textContent).toContain('Sua equipe');
    expect(host?.textContent).toContain('Formatação digital');
    expect(host?.textContent).toContain('Restauração digital');
  });

  it('vindo da Liga ou do Fliperama, o menu abre já na opção certa', async () => {
    // (O PvP abre o lobby, que fala com a rede; ele é visto no e2e e em PvpLobby.)
    await mount('#/arena?restauracao=1');
    expect(host?.querySelector('button.arena-choice.on')?.textContent).toContain('Corridas 6×6');
    expect(host?.querySelector('button.arena-mode.on')?.textContent).toContain('Restauração digital');
    app?.unmount();
    host?.remove();
    await mount('#/arena?batalha=1&vila=1');
    expect(host?.querySelector('button.arena-choice.on')?.textContent).toContain('Luta 6×6');
    expect(host?.textContent).toContain('Fliperama');
    expect(host?.querySelector('.arena-view a[href="#/vila"]')?.textContent).toContain('Voltar à Vila');
  });

  it('a tela Treinador mostra nível, missões e conquistas, sem inventar progresso', async () => {
    localStorage.removeItem('tcg-ar-trainer-v1');
    const text = await mount('#/treinador');
    expect(text).toContain('Missões de hoje');
    expect(text).toContain('Novato');
    expect(text).toContain('Sem sequência');
    expect(text).toContain('0 XP');
    // Uma seção por vez: as conquistas ficam em "Coleção".
    const sections = [...(host?.querySelectorAll('.trainer-sections button') ?? [])].map((b) => b.textContent?.trim());
    expect(sections).toEqual(['Resumo', 'Liga', 'Jogos', 'Pokédex', 'Coleção', 'Dados']);
    expect(host?.textContent).not.toContain('Conquistas');
    [...host!.querySelectorAll<HTMLButtonElement>('.trainer-sections button')].find((b) => b.textContent?.includes('Coleção'))!.click();
    await nextTick();
    expect(host?.textContent).toContain('Conquistas');
  });

  it('a Pokédex começa vazia e só mostra o que foi encontrado', async () => {
    localStorage.removeItem('tcg-ar-pokedex-v1');
    await mount('#/treinador');
    [...host!.querySelectorAll<HTMLButtonElement>('.trainer-sections button')].find((b) => b.textContent?.includes('Pokédex'))!.click();
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 50));
    await nextTick();
    expect(host?.textContent).toContain('0 de 1025');
    expect(host?.textContent).toContain('Nenhuma espécie ainda');
    expect(host?.querySelectorAll('.dex-grid button.seen').length).toBe(0);
  });

  it('o Treinador abre direto nos minigames com ?jogos=1', async () => {
    const text = await mount('#/treinador?jogos=1');
    expect(text).toContain('Como ganhar XP');
    expect(text).not.toContain('Missões de hoje');
  });

  it('a tela Pins explica o jogo, a energia e pede cartas guardadas', async () => {
    localStorage.removeItem('tcg-ar-trainer-v1');
    const text = await mount('#/pins');
    expect(text).toContain('Pins');
    expect(text).toContain('sem câmera');
    expect(text).toContain('energia');
    expect(text).toContain('Escolha os pins');
    expect(text).toContain('Como funciona o chão');
    expect(host?.querySelector('nav.tabs a[href="#/vila"]')?.getAttribute('aria-current')).toBe('page');
    expect(host?.querySelector('nav.tabs a[href="#/pins"]')).toBeNull();
  });

  it('Várias é modo do Escanear; Cartas não tem sub-abas; a Arena e a Caixa acendem a aba da Vila; o Diagnóstico vai para a engrenagem', async () => {
    await mount('#/varias');
    expect(host?.querySelector('nav.tabs a.active')?.textContent).toContain('Escanear');
    expect(host?.querySelector('nav.modes a.active')?.textContent).toContain('Várias');
    expect([...(host?.querySelectorAll('nav.modes a') ?? [])].map((a) => a.textContent?.trim())).toEqual(['Uma carta', 'Várias']);
    app?.unmount();
    host?.remove();
    await mount('#/cartas');
    expect(host?.querySelector('nav.tabs a.active')?.textContent).toContain('Cartas');
    expect(host?.querySelector('nav.modes')).toBeNull();
    app?.unmount();
    host?.remove();
    for (const route of ['#/caixa', '#/caixa?virtual=1', '#/arena']) {
      await mount(route);
      // As lutas moram no Coliseu da Vila: a aba da Vila fica acesa e não há aba nem sub-aba delas.
      expect([...(host?.querySelectorAll('nav.tabs a.active') ?? [])].map((a) => a.textContent?.trim())).toEqual(['Vila']);
      expect(host?.querySelector('nav.modes')).toBeNull();
      expect(host?.textContent).not.toContain('Minhas cartasArena');
      app?.unmount();
      host?.remove();
    }
    await mount('#/diagnostico');
    expect(host?.querySelector('nav.modes')).toBeNull();
    expect(host?.querySelector('nav.tabs a.active')).toBeNull();
    expect(host?.querySelector('a.header-gear')?.getAttribute('aria-current')).toBe('page');
  });

  it('o endereço antigo #/carregar abre Minhas cartas e troca o endereço para #/cartas', async () => {
    const text = await mount('#/carregar');
    expect(window.location.hash).toBe('#/cartas');
    expect(text).toContain('As cartas que o app já reconheceu');
    expect(host?.querySelector('nav.tabs a.active')?.textContent).toContain('Cartas');
  });

  it('a tela Cartas não deixa "apagar tudo" entre os botões do dia a dia', async () => {
    const text = await mount('#/cartas');
    expect(text).toContain('As cartas que o app já reconheceu');
    // Sem cartas, não aparece botão de carregar.
    expect(text).not.toContain('Completar as cartas que faltam');
    // Apagar todas as cartas mora numa zona de perigo (só aparece com cartas, e só apaga com APAGAR digitado).
    expect(text).not.toContain('Limpar cache');
    expect(host?.querySelector('.danger-zone')).toBeNull();
  });

  it('a tela Diagnóstico não esconde o que ainda falta validar', async () => {
    const text = await mount('#/diagnostico');
    expect(text).toContain('Estado do projeto');
    expect(text).toContain('AR físico ainda não foi validado em aparelho');
    expect(text).toContain('Teste do renderizador (GIF fixo na tela)');
  });
});
