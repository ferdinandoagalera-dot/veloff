// Comandos de voz: fonte única das palavras que o motor reconhece e da tela VOZ, onde o usuário treina.
export const VOICE_COMMANDS = [
  {
    title: 'Foto', when: 'A qualquer momento',
    desc: 'Tira uma foto da câmera traseira e uma da frontal e guarda com o local.',
    words: ['foto', 'fotos'],
  },
  {
    title: 'Sem destino', when: 'Quando o app pede o destino',
    desc: 'Começa o trajeto na hora, sem destino. É o mesmo que tocar no botão SEM DESTINO.',
    words: ['sem destino'],
  },
  {
    title: 'Expandir', when: 'A qualquer momento',
    desc: 'Coloca o velocímetro em tela cheia. É o mesmo que tocar no botão Tela.',
    words: ['expandir', 'abrir tela'],
  },
  {
    title: 'Opções', when: 'A qualquer momento',
    desc: 'Abre o menu de opções. Se estiver em tela cheia, sai dela antes.',
    words: ['opções', 'ajustes'],
  },
  {
    title: 'Menu', when: 'Com trajeto em andamento',
    desc: 'Abre o menu por voz. Depois fale uma das opções abaixo.',
    words: ['menu'],
  },
  {
    title: 'Vídeo', when: 'Depois de MENU',
    desc: 'Liga ou desliga a transmissão ao vivo da câmera.',
    words: ['vídeo', 'câmera', 'transmissão', 'transmitir'],
  },
  {
    title: 'Pausar', when: 'Depois de MENU',
    desc: 'Pausa o trajeto: o tempo e a distância param de contar.',
    words: ['pausar', 'pausa'],
  },
  {
    title: 'Retomar', when: 'Depois de MENU, com o trajeto pausado',
    desc: 'Continua o trajeto de onde parou.',
    words: ['retomar', 'continuar', 'resumir'],
  },
  {
    title: 'Marcar ponto', when: 'Depois de MENU',
    desc: 'Marca o lugar onde você está. Em seguida, diga com suas palavras o que é o ponto.',
    words: ['ponto', 'marcar', 'anotar', 'observação'],
  },
  {
    title: 'Parar', when: 'Depois de MENU',
    desc: 'Encerra o trajeto. O app pede confirmação antes.',
    words: ['parar', 'encerrar', 'finalizar', 'terminar', 'fim'],
  },
  {
    title: 'Sim', when: 'Quando o app pede confirmação',
    desc: 'Confirma o encerramento do trajeto.',
    words: ['sim', 'confirmar', 'confirmo', 'pode', 'parar', 'encerrar', 'finalizar'],
  },
  {
    title: 'Não', when: 'Quando o app pede confirmação',
    desc: 'Desiste de encerrar e volta ao menu.',
    words: ['não', 'cancelar', 'voltar', 'nada', 'espera', 'aguarde'],
  },
  {
    title: 'Fechar', when: 'Depois de MENU',
    desc: 'Fecha o menu por voz sem fazer nada.',
    words: ['fechar', 'cancelar', 'sair', 'dispensar'],
  },
];

export const VOICE_WORDS = [...new Set(VOICE_COMMANDS.flatMap((command) => command.words))];
