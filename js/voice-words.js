// Comandos de voz: fonte única das palavras que o motor reconhece e da tela VOZ, onde o usuário treina.
// O que cada `id` faz, e em que tela vale, está em VOICE_ACTIONS (app.js). Sem `id`: palavra usada só no MENU por voz.
// Toda palavra precisa existir no vocabulário do modelo ("gps", "bipe" e "velocímetros", por exemplo, não existem).
export const VOICE_COMMANDS = [
  {
    id: 'photo', group: 'A qualquer momento', title: 'Foto', when: 'Em qualquer tela',
    desc: 'Tira uma foto da câmera traseira e uma da frontal e guarda com o local.',
    words: ['foto', 'fotos', 'tirar foto'],
  },
  {
    id: 'where', group: 'A qualquer momento', title: 'Onde estou', when: 'Em qualquer tela',
    desc: 'Mostra em letras grandes e fala a rua, o bairro e a cidade. Sem internet, mostra a última cidade e as coordenadas.',
    words: ['onde estou', 'minha localização'],
  },
  {
    id: 'close', group: 'A qualquer momento', title: 'Fechar', when: 'Com uma janela aberta',
    desc: 'Fecha a janela que estiver aberta, qualquer uma.',
    words: ['fechar', 'fechar janela', 'sair', 'dispensar'],
  },
  {
    id: 'cancel', group: 'A qualquer momento', title: 'Cancelar', when: 'Em qualquer tela',
    desc: 'Cancela a última coisa: destino, novo trajeto, transmissão, ponto, foto, pausa ou encerramento. O app pergunta antes: diga sim ou não.',
    words: ['cancelar', 'desfazer'],
  },
  {
    id: 'confirm', group: 'A qualquer momento', title: 'Confirmar', when: 'Com uma janela aberta',
    desc: 'Aciona o botão principal da janela: localizar, iniciar, salvar, pode seguir ou entendi.',
    words: ['confirmar'],
  },
  {
    id: 'back', group: 'A qualquer momento', title: 'Voltar', when: 'Com uma janela aberta',
    desc: 'Volta para a tela anterior.',
    words: ['voltar'],
  },
  {
    id: 'scroll', group: 'A qualquer momento', title: 'Rolar a tela', when: 'Com uma janela aberta',
    desc: 'Desce ou sobe o conteúdo da janela.',
    words: ['descer', 'subir'],
  },
  {
    id: 'expand', group: 'A qualquer momento', title: 'Expandir', when: 'Em qualquer tela',
    desc: 'Coloca o velocímetro em tela cheia. É o mesmo que tocar no botão Tela.',
    words: ['expandir', 'abrir tela', 'tela cheia'],
  },
  {
    id: 'reduce', group: 'A qualquer momento', title: 'Reduzir', when: 'Em tela cheia',
    desc: 'Sai da tela cheia.',
    words: ['reduzir', 'fechar tela'],
  },
  {
    id: 'volume', group: 'A qualquer momento', title: 'Volume', when: 'Em qualquer tela',
    desc: 'Aumenta ou diminui o volume dos avisos do app.',
    words: ['aumentar volume', 'diminuir volume'],
  },
  {
    id: 'sound', group: 'A qualquer momento', title: 'Sons de alerta', when: 'Em qualquer tela',
    desc: 'Liga ou desliga os sons de alerta.',
    words: ['ligar som', 'desligar som'],
  },

  {
    id: 'options', group: 'Tela principal', title: 'Opções', when: 'Em qualquer tela',
    desc: 'Abre o menu de opções. Se estiver em tela cheia, sai dela antes.',
    words: ['opções', 'abrir opções'],
  },
  {
    id: 'settings', group: 'Tela principal', title: 'Ajustes', when: 'Sem trajeto',
    desc: 'Abre a tela de ajustes.',
    words: ['ajustes', 'configuração', 'configurações'],
  },
  {
    id: 'trips', group: 'Tela principal', title: 'Trajetos', when: 'Sem trajeto',
    desc: 'Abre a lista dos trajetos registrados.',
    words: ['trajetos', 'meus trajetos', 'histórico'],
  },
  {
    id: 'look', group: 'Tela principal', title: 'Fontes e velocímetros', when: 'Sem trajeto',
    desc: 'Abre a escolha de letras, velocímetros e cenários.',
    words: ['letras', 'aparência'],
  },
  {
    id: 'speakSpeed', group: 'Tela principal', title: 'Falar velocidade', when: 'Na tela principal',
    desc: 'Liga ou desliga o aviso falado da velocidade.',
    words: ['falar velocidade'],
  },
  {
    id: 'training', group: 'Tela principal', title: 'Treinar voz', when: 'Na tela principal ou no menu',
    desc: 'Abre esta lista de palavras.',
    words: ['treinar voz', 'comandos'],
  },

  {
    id: 'home', group: 'Menu de opções', title: 'Início', when: 'Com o menu de opções aberto, sem trajeto',
    desc: 'Vai para a página inicial do site.',
    words: ['início', 'página inicial'],
  },
  {
    id: 'data', group: 'Menu de opções', title: 'Dados', when: 'Com o menu de opções aberto, no trajeto',
    desc: 'Abre o painel de dados do trajeto.',
    words: ['dados', 'painel'],
  },
  {
    id: 'about', group: 'Menu de opções', title: 'Sobre', when: 'Com o menu de opções aberto, sem trajeto',
    desc: 'Mostra as informações do app.',
    words: ['sobre'],
  },
  {
    id: 'signal', group: 'Menu de opções', title: 'GPS', when: 'Com o menu de opções aberto',
    desc: 'Mostra o estado do sinal de GPS.',
    words: ['sinal', 'satélite'],
  },
  {
    id: 'internet', group: 'Menu de opções', title: 'Internet', when: 'Com o menu de opções aberto',
    desc: 'Mostra a conexão e o que falta enviar.',
    words: ['internet', 'conexão'],
  },
  {
    id: 'help', group: 'Menu de opções', title: 'Guia', when: 'Com o menu de opções aberto',
    desc: 'Abre o guia que explica a tela.',
    words: ['ajuda', 'guia'],
  },
  {
    id: 'brightness', group: 'Menu de opções', title: 'Brilho', when: 'Com o menu de opções aberto',
    desc: 'Mostra ou esconde a barra de brilho.',
    words: ['brilho'],
  },
  {
    id: 'version', group: 'Menu de opções', title: 'Versão', when: 'Com o menu de opções ou Sobre aberto',
    desc: 'Mostra o que mudou em cada versão.',
    words: ['versão'],
  },

  {
    id: 'newTrip', group: 'Começar o trajeto', title: 'Novo trajeto', when: 'Na tela principal, sem trajeto',
    desc: 'O app pergunta o destino. É o mesmo que tocar no velocímetro.',
    words: ['novo trajeto', 'iniciar trajeto'],
  },
  {
    id: 'skipDest', group: 'Começar o trajeto', title: 'Sem destino', when: 'Quando o app pede o destino',
    desc: 'Começa o trajeto na hora, sem destino. É o mesmo que tocar no botão SEM DESTINO.',
    words: ['sem destino'],
  },
  {
    id: 'dictate', group: 'Começar o trajeto', title: 'Destino', when: 'Na tela Iniciar trajeto',
    desc: 'Abre o microfone para você falar o destino. Precisa de internet.',
    words: ['destino'],
  },
  {
    id: 'retry', group: 'Começar o trajeto', title: 'Repetir', when: 'No destino, no ponto ou na tela do GPS',
    desc: 'Tenta de novo: fala o destino ou o ponto outra vez, ou procura o sinal de GPS.',
    words: ['repetir', 'falar novamente', 'tentar novamente'],
  },
  {
    id: 'locate', group: 'Começar o trajeto', title: 'Localizar', when: 'Depois de falar o destino',
    desc: 'Procura o lugar que você falou.',
    words: ['localizar', 'buscar'],
  },
  {
    id: 'pick', group: 'Começar o trajeto', title: 'Escolher o lugar', when: 'Com a lista de lugares na tela',
    desc: 'Escolhe o primeiro, o segundo ou o terceiro lugar da lista.',
    words: ['primeiro', 'segundo', 'terceiro'],
  },
  {
    id: 'clear', group: 'Começar o trajeto', title: 'Limpar', when: 'Na tela Iniciar trajeto',
    desc: 'Apaga o destino escolhido.',
    words: ['limpar'],
  },
  {
    id: 'destHelp', group: 'Começar o trajeto', title: 'O que é o destino?', when: 'Na tela Iniciar trajeto',
    desc: 'Explica para que serve o destino. Para sair, diga entendi.',
    words: ['ajuda destino', 'entendi'],
  },
  {
    id: 'start', group: 'Começar o trajeto', title: 'Iniciar', when: 'Na tela Iniciar trajeto, com destino',
    desc: 'Começa o trajeto.',
    words: ['iniciar', 'começar'],
  },
  {
    id: 'startVideo', group: 'Começar o trajeto', title: 'Iniciar com vídeo', when: 'Na tela Iniciar trajeto, com destino',
    desc: 'Começa o trajeto e a transmissão ao vivo.',
    words: ['iniciar vídeo'],
  },
  {
    id: 'ready', group: 'Começar o trajeto', title: 'Pode seguir', when: 'No fim da lista Atenção, motorista!',
    desc: 'Fecha o aviso e segue viagem.',
    words: ['pode seguir', 'seguir'],
  },

  {
    id: 'pause', group: 'Durante o trajeto', title: 'Pausar', when: 'Com trajeto em andamento',
    desc: 'Pausa o trajeto: o tempo e a distância param de contar.',
    words: ['pausar', 'pausar trajeto'],
  },
  {
    id: 'resume', group: 'Durante o trajeto', title: 'Retomar', when: 'Com o trajeto pausado ou encerrado há pouco',
    desc: 'Continua o trajeto de onde parou. Encerrou por engano? Reabre o último trajeto, até 2 horas depois.',
    words: ['retomar', 'retomar trajeto', 'continuar trajeto', 'reabrir trajeto'],
  },
  {
    id: 'mark', group: 'Durante o trajeto', title: 'Marcar ponto', when: 'Com trajeto em andamento',
    desc: 'Guarda o lugar na hora e pergunta o que é o ponto. Descreva com suas palavras, diga FOTO se quiser juntar fotos, e termine com SALVAR ou CANCELAR.',
    words: ['marcar ponto', 'marcar local'],
  },
  {
    id: 'finish', group: 'Durante o trajeto', title: 'Encerrar', when: 'Com trajeto em andamento',
    desc: 'Encerra o trajeto. O app pede confirmação antes: diga sim ou não.',
    words: ['encerrar', 'encerrar trajeto', 'finalizar trajeto'],
  },
  {
    id: 'newStage', group: 'Durante o trajeto', title: 'Nova etapa', when: 'No aviso de parada longa',
    desc: 'Continua o trajeto em uma nova etapa.',
    words: ['nova etapa'],
  },
  {
    id: 'live', group: 'Durante o trajeto', title: 'Transmitir', when: 'Com trajeto em andamento',
    desc: 'Começa a transmissão ao vivo da câmera.',
    words: ['transmitir', 'iniciar transmissão'],
  },
  {
    id: 'stopLive', group: 'Durante o trajeto', title: 'Parar vídeo', when: 'Durante a transmissão',
    desc: 'Encerra a transmissão ao vivo. O trajeto continua.',
    words: ['parar vídeo', 'parar transmissão'],
  },
  {
    id: 'camera', group: 'Durante o trajeto', title: 'Câmera', when: 'Com trajeto em andamento',
    desc: 'Abre ou fecha a janela da câmera, ou troca entre a traseira e a frontal.',
    words: ['abrir câmera', 'fechar câmera', 'virar câmera'],
  },
  {
    id: 'controls', group: 'Durante o trajeto', title: 'Controles do trajeto', when: 'Com trajeto em andamento',
    desc: 'Abre a janela com os números e os botões do trajeto.',
    words: ['abrir trajeto', 'controles'],
  },
  {
    group: 'Durante o trajeto', title: 'Menu por voz', when: 'Com trajeto em andamento',
    desc: 'Abre o menu por voz, com os botões do trajeto.',
    words: ['menu'],
  },
  {
    group: 'Durante o trajeto', title: 'Dentro do menu por voz', when: 'Depois de MENU',
    desc: 'Atalhos: vídeo liga ou desliga a transmissão; parar encerra o trajeto; ponto marca o lugar; continuar retoma.',
    words: ['vídeo', 'câmera', 'transmissão', 'pausa', 'continuar', 'resumir', 'ponto', 'marcar', 'anotar', 'observação', 'parar', 'finalizar', 'terminar', 'fim'],
  },
  {
    group: 'Durante o trajeto', title: 'Sim', when: 'Quando o app faz uma pergunta',
    desc: 'Confirma o que o app perguntou.',
    words: ['sim', 'confirmar', 'confirmo', 'pode'],
  },
  {
    group: 'Durante o trajeto', title: 'Não', when: 'Quando o app faz uma pergunta',
    desc: 'Deixa tudo como estava.',
    words: ['não', 'nada', 'espera', 'aguarde'],
  },

  {
    id: 'lastTrip', group: 'Trajetos e fotos', title: 'Último trajeto', when: 'Na lista de trajetos',
    desc: 'Abre o trajeto mais recente.',
    words: ['último trajeto'],
  },
  {
    id: 'details', group: 'Trajetos e fotos', title: 'Detalhes', when: 'Nos controles ou no resumo do trajeto',
    desc: 'Abre o trajeto com mapa, paradas e números.',
    words: ['detalhes', 'ver detalhes', 'ver trajeto'],
  },
  {
    id: 'tripGallery', group: 'Trajetos e fotos', title: 'Galeria do trajeto', when: 'Em Trajetos ou com uma foto aberta',
    desc: 'Mostra o mapa com as fotos e os pontos marcados.',
    words: ['galeria', 'galeria do trajeto'],
  },
  {
    id: 'photoGallery', group: 'Trajetos e fotos', title: 'Galeria de fotos', when: 'Em Trajetos',
    desc: 'Mostra todas as fotos.',
    words: ['galeria de fotos', 'galeria fotos'],
  },
  {
    id: 'lastPhoto', group: 'Trajetos e fotos', title: 'Última foto', when: 'Na galeria de fotos',
    desc: 'Abre a foto mais recente com o trajeto e o local.',
    words: ['última foto'],
  },
  {
    id: 'wholeTrip', group: 'Trajetos e fotos', title: 'Trajeto todo', when: 'Com o mapa aproximado',
    desc: 'Volta o mapa para mostrar o caminho inteiro.',
    words: ['trajeto todo', 'trajeto completo'],
  },
  {
    id: 'csv', group: 'Trajetos e fotos', title: 'Exportar planilha', when: 'No trajeto aberto ou no resumo',
    desc: 'Baixa o trajeto em CSV, para abrir como planilha.',
    words: ['planilha', 'exportar planilha'],
  },
  {
    id: 'txt', group: 'Trajetos e fotos', title: 'Exportar texto', when: 'No trajeto aberto ou no resumo',
    desc: 'Baixa o trajeto em TXT.',
    words: ['exportar texto'],
  },
  {
    id: 'share', group: 'Trajetos e fotos', title: 'Compartilhar', when: 'No trajeto aberto ou nos controles',
    desc: 'Gera o link para acompanhar o trajeto ao vivo.',
    words: ['compartilhar', 'gerar link'],
  },
  {
    id: 'copy', group: 'Trajetos e fotos', title: 'Copiar', when: 'Com um link na tela ou no painel de dados',
    desc: 'Copia o link do trajeto ou as coordenadas do recorde.',
    words: ['copiar', 'copiar link'],
  },
  {
    id: 'download', group: 'Trajetos e fotos', title: 'Baixar', when: 'Com uma foto aberta',
    desc: 'Salva a foto no celular.',
    words: ['baixar', 'baixar foto'],
  },
  {
    id: 'refresh', group: 'Trajetos e fotos', title: 'Atualizar', when: 'Em Trajetos',
    desc: 'Atualiza a lista e envia o que estiver pendente.',
    words: ['atualizar'],
  },
  {
    id: 'send', group: 'Trajetos e fotos', title: 'Enviar', when: 'Na tela Internet',
    desc: 'Tenta enviar agora os trajetos que estão só no aparelho.',
    words: ['enviar', 'enviar agora'],
  },

  {
    id: 'nextLook', group: 'Aparência, ajustes e guia', title: 'Trocar a aparência', when: 'Em Fontes e velocímetros',
    desc: 'Passa para o próximo modelo, sem tocar na tela.',
    words: ['próximo velocímetro', 'próxima fonte', 'próximo cenário', 'cenário anterior'],
  },
  {
    id: 'save', group: 'Aparência, ajustes e guia', title: 'Salvar', when: 'Em Ajustes ou ao marcar um ponto',
    desc: 'Salva a configuração ou o ponto.',
    words: ['salvar', 'salvar configuração'],
  },
  {
    id: 'testSound', group: 'Aparência, ajustes e guia', title: 'Testar som', when: 'Em Ajustes',
    desc: 'Toca o som e a voz para conferir o volume.',
    words: ['testar som', 'testar voz'],
  },
  {
    id: 'addRow', group: 'Aparência, ajustes e guia', title: 'Adicionar', when: 'Em Ajustes',
    desc: 'Cria uma linha nova na lista de itens ou de lembretes.',
    words: ['adicionar item', 'adicionar lembrete'],
  },
  {
    id: 'tourStep', group: 'Aparência, ajustes e guia', title: 'Guia da tela', when: 'Com o guia aberto',
    desc: 'Passa para a próxima explicação ou pula o guia.',
    words: ['próximo', 'pular'],
  },
];

export const VOICE_WORDS = [...new Set(VOICE_COMMANDS.flatMap((command) => command.words))];
