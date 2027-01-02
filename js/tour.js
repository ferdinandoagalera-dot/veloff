// Tour guiado da tela principal: escurece e desfoca o app, destaca um componente por vez e explica.
// Pula componentes que não estão visíveis agora (ex.: câmera só aparece com trajeto).

const SEEN_KEY = 'veloff.tour.seen';

export const TOUR_STEPS = [
  { sel: '#speedTap', title: 'Velocímetro', text: 'Mostra a velocidade atual. Toque nele para ditar o destino e iniciar um trajeto, ou para abrir os controles de um trajeto em andamento.' },
  { sel: '#dataPanelBtn', title: 'Dados', text: 'Painel com os números do trajeto: distância, tempo, destino e progresso.' },
  { sel: '#camBtn', title: 'Câmera', text: 'Aparece só com um trajeto em andamento. Mostra a prévia e permite transmitir ao vivo.' },
  { sel: '#historyBtn', title: 'Trajetos', text: 'Lista os trajetos anteriores, com o resumo e o traçado de cada um.' },
  { sel: '#brightnessToggle', title: 'Brilho', text: 'O ☀ mostra ou esconde a barra de brilho da tela.' },
  { sel: '#syncPill', title: 'Internet', text: 'Verde: com internet. Vermelho: sem internet. Sem internet tudo fica salvo no celular e é enviado depois. Toque para ver os detalhes.' },
  { sel: '#micPill', title: 'Voz', text: 'Verde: o app está ouvindo os comandos de voz. Vermelho: a voz está parada, desligada ou ainda sendo preparada. Toque para ver o motivo e a lista de palavras.' },
  { sel: '#kmPill', title: 'Quilômetros', text: 'Quantos quilômetros você percorreu hoje, com ou sem trajeto. Fica verde quando faltam 10% para chegar ao destino. Parado e sem trajeto, o número some.' },
  { sel: '#carStatus', title: 'Placa do veículo', text: 'Verde: a placa está cadastrada no sistema. Vermelho: não cadastrada. Os ajustes têm o campo da placa.' },
  { sel: '#brandMark', title: 'Emergência', text: 'Toque duas vezes na logo para transmitir ao vivo na hora, sem abrir a câmera. Se você definiu um PIN, ele será pedido.' },
];

const WELCOME_KEY = 'veloff.welcome.seen';
// Aumente quando o texto mudar: quem já usa o app vê as boas-vindas de novo, uma vez.
const WELCOME_VERSION = '5';

// Modal de boas-vindas (primeira abertura): explica o que o sistema faz. Ao fechar, chama onDone.
export function showWelcome(onDone) {
  document.getElementById('welcomeRoot')?.remove();
  const root = document.createElement('div');
  root.id = 'welcomeRoot';
  root.className = 'welcome-root';
  root.innerHTML = `
    <div class="welcome-card" role="dialog" aria-modal="true" aria-labelledby="welcomeTitle">
      <div class="welcome-scroll">
        <div class="welcome-kicker">BEM-VINDO</div>
        <h2 id="welcomeTitle" class="welcome-title">VELOFF</h2>
        <p class="welcome-lead">Um velocímetro GPS para o motorista, com registro dos trajetos, comandos de voz, fotos e transmissão de emergência.</p>
        <div class="welcome-gps">
          <span class="welcome-dot" aria-hidden="true"></span>
          <div><b>Ligue o GPS do celular.</b> Quando o botão <b>GPS</b> da barra fica <b style="color:#8bffd9">verde</b>, o sinal está bom e a velocidade é confiável.</div>
        </div>
        <ul class="welcome-list">
          <li><b>Diga FOTO.</b> A qualquer momento, com ou sem trajeto, o app tira uma foto da câmera traseira e uma da frontal e guarda com o local. O velocímetro não para.</li>
          <li><b>Diga ONDE ESTOU.</b> O app fala e mostra em letras grandes a rua, o bairro e a cidade.</li>
          <li><b>Diga MARCAR PONTO.</b> No trajeto, o app guarda o lugar e pergunta o que é. Descreva, diga FOTO se quiser, e termine com SALVAR ou CANCELAR.</li>
          <li><b>Controle o trajeto falando.</b> Diga PAUSAR, RETOMAR, TRANSMITIR ou ENCERRAR. Encerrou por engano? Diga RETOMAR TRAJETO.</li>
          <li><b>Diga FECHAR ou CANCELAR.</b> FECHAR fecha qualquer janela. CANCELAR desfaz a última coisa, depois de perguntar: responda SIM ou NÃO.</li>
          <li><b>Diga EXPANDIR ou OPÇÕES.</b> EXPANDIR coloca o velocímetro em tela cheia; OPÇÕES abre o menu do app.</li>
          <li><b>Diga SEM DESTINO.</b> Quando o app pedir o destino, fale o lugar ou diga SEM DESTINO para começar o trajeto na hora.</li>
          <li><b>Treine a voz.</b> Quase todos os botões têm um nome para falar. Diga TREINAR VOZ e veja todas as palavras e o que cada uma faz. Fale em qualquer ordem: a palavra reconhecida fica verde.</li>
          <li><b>Microfone e câmera.</b> Ao tocar em Começar, o celular pede o microfone. Os comandos são ouvidos só com o app aberto na tela. O microfone do rodapé fica verde quando a voz está funcionando.</li>
          <li><b>Velocidade e quilômetros.</b> Andando, com ou sem trajeto, o rodapé mostra os quilômetros percorridos hoje. O número fica verde quando faltam 10% para chegar ao destino. Parado e sem trajeto, fica só o velocímetro. Na tela cheia a contagem continua.</li>
          <li><b>Destino e progresso.</b> Ao iniciar um trajeto, você pode informar o destino e acompanhar quanto falta. A busca do endereço precisa de internet.</li>
          <li><b>Funciona offline.</b> Sem internet, o velocímetro, o trajeto, as fotos e os comandos de voz continuam funcionando. O registro do trajeto é enviado ao portal quando a internet voltar.</li>
          <li><b>Histórico e galerias.</b> Em Trajetos ficam o traçado e o resumo de cada um. A Galeria do trajeto mostra no mapa as fotos e os pontos marcados; a Galeria de fotos mostra cada foto com o trajeto e o local. As fotos ficam só neste aparelho.</li>
          <li><b>Avisos por voz.</b> Avisa a velocidade e os marcos do trajeto (pode ser desligado nos ajustes).</li>
          <li><b>Transmissão ao vivo.</b> Com a placa cadastrada, a câmera transmite para o painel de monitoramento. A transmissão para quando você toca em parar.</li>
        </ul>
        <p class="welcome-note">Dica: toque duas vezes na logo para transmitir na hora, em caso de emergência.</p>
      </div>
      <div class="welcome-actions">
        <div class="voice-load hidden" data-voice-load><span></span><progress max="100" aria-label="Atualização da voz"></progress></div>
        <button type="button" class="welcome-go btn-primary">Começar</button>
      </div>
    </div>`;
  document.body.appendChild(root);
  const close = () => {
    try { localStorage.setItem(WELCOME_KEY, WELCOME_VERSION); } catch { /* modo privado */ }
    root.remove();
    onDone?.();
  };
  root.querySelector('.welcome-go').addEventListener('click', close);
}

export function welcomeSeen() {
  try { return localStorage.getItem(WELCOME_KEY) === WELCOME_VERSION; } catch { return false; }
}

export function tourSeen() {
  try { return localStorage.getItem(SEEN_KEY) === '1'; } catch { return false; }
}

function markSeen() {
  try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* modo privado */ }
}

function visibleTarget(sel) {
  const node = document.querySelector(sel);
  if (!node) return null;
  const r = node.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return null;
  return node;
}

// Guia em andamento (se houver): quem chama pode encerrá-lo, p. ex. ao entrar em tela cheia.
let activeTourClose = null;

export function endTour() {
  activeTourClose?.(true);
  activeTourClose = null;
}

export function startTour(steps = TOUR_STEPS) {
  const list = steps.filter((s) => visibleTarget(s.sel));
  if (!list.length) return;
  document.getElementById('tourRoot')?.remove();

  const root = document.createElement('div');
  root.id = 'tourRoot';
  root.className = 'tour-root';
  root.innerHTML = `
    <div class="tour-shade"></div>
    <div class="tour-ring"></div>
    <div class="tour-card" role="dialog" aria-modal="true" aria-live="polite">
      <div class="tour-count"></div>
      <h3 class="tour-title"></h3>
      <p class="tour-text"></p>
      <div class="tour-actions">
        <button type="button" class="tour-skip">Pular</button>
        <span class="tour-spacer"></span>
        <button type="button" class="tour-prev">Voltar</button>
        <button type="button" class="tour-next btn-primary">Próximo</button>
      </div>
    </div>`;
  document.body.appendChild(root);

  activeTourClose = close;
  const shade = root.querySelector('.tour-shade');
  const ring = root.querySelector('.tour-ring');
  const card = root.querySelector('.tour-card');
  let index = 0;

  function close(markAsSeen = true) {
    if (markAsSeen) markSeen();
    if (activeTourClose === close) activeTourClose = null;
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', place);
    root.remove();
  }

  function place() {
    const step = list[index];
    const node = visibleTarget(step.sel);
    if (!node) return next(true);
    const pad = 8;
    const r = node.getBoundingClientRect();
    const x1 = Math.max(0, r.left - pad);
    const y1 = Math.max(0, r.top - pad);
    const x2 = Math.min(window.innerWidth, r.right + pad);
    const y2 = Math.min(window.innerHeight, r.bottom + pad);
    // Recorte: a camada escura e o desfoque ficam fora do retângulo do componente.
    const hole = `${x1}px ${y1}px, ${x1}px ${y2}px, ${x2}px ${y2}px, ${x2}px ${y1}px, ${x1}px ${y1}px`;
    shade.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${hole})`;
    ring.style.left = `${x1}px`;
    ring.style.top = `${y1}px`;
    ring.style.width = `${x2 - x1}px`;
    ring.style.height = `${y2 - y1}px`;

    root.querySelector('.tour-count').textContent = `${index + 1} de ${list.length}`;
    root.querySelector('.tour-title').textContent = step.title;
    root.querySelector('.tour-text').textContent = step.text;
    root.querySelector('.tour-prev').disabled = index === 0;
    root.querySelector('.tour-next').textContent = index === list.length - 1 ? 'Concluir' : 'Próximo';

    // Card abaixo do componente se houver espaço; senão acima.
    const cardH = card.offsetHeight || 180;
    const below = r.bottom + 16;
    const top = below + cardH < window.innerHeight ? below : Math.max(12, r.top - cardH - 16);
    card.style.top = `${top}px`;
  }

  function next(skipMissing = false) {
    if (index >= list.length - 1) return close(true);
    index += 1;
    place();
  }

  function prev() {
    if (index > 0) { index -= 1; place(); }
  }

  function onKey(e) {
    if (e.key === 'Escape') close(true);
    else if (e.key === 'ArrowRight') next();
    else if (e.key === 'ArrowLeft') prev();
  }

  root.querySelector('.tour-next').addEventListener('click', () => next());
  root.querySelector('.tour-prev').addEventListener('click', prev);
  root.querySelector('.tour-skip').addEventListener('click', () => close(true));
  window.addEventListener('keydown', onKey);
  window.addEventListener('resize', place);
  place();
}
