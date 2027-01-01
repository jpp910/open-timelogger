# JORNAL: open-timelogger

Diário das alterações deste projeto, escrito pelo agente no fim de cada tarefa. Regras completas no `CLAUDE.md` global do João, secção «Diário do projeto».

- As entradas novas vão para o fim do ficheiro. Só se muda numa entrada antiga o estado do PR.
- **Este ficheiro é público:** nada de dados de pessoas, segredos, conversas privadas, pontos de segurança por resolver nem detalhes da produção.

### 2026-12-28 · 🔴 Risco · Primeira versão

- **O que é:** registo de horas por projeto, com cronómetro, preço por hora e períodos de faturação ajustáveis. Vistas por dia, semana, mês e faturação, exportação para a fatura, contas só por convite com código por email, cópias de segurança encriptadas e uma demo que corre só no browser. Aspeto igual ao do Open Timesheet e do Open Transcriber.
- **Decisões:** cada registo é arredondado ao cêntimo e os totais somam os registos, para todas as vistas e o ficheiro darem o mesmo valor (`docs/RULES.md`). Um período faturado fica fechado até ser reaberto. O único período de um projeto não se apaga. A demo fica no GitHub Pages, sem custos.
- **Revisões:** revisor, segurança e RGPD. O que apontaram antes da publicação foi corrigido, com testes.
- **Um teste mudou:** o percurso da faturação procurava o registo pela descrição no início do botão. O nome do projeto passou para primeiro, como nas imagens aprovadas, e o teste passou a procurar a descrição em qualquer parte. As contas que verifica são as mesmas.
- **Pendente:** instalar no Railway, validar à mão as seis contas de `core/reference.test.ts` e decidir os prazos do aviso de privacidade.

### 2026-12-28 · 🔴 Risco · Horas certas com a internet lenta e nome novo

- **O que mudou:** um registo acaba quando se carrega em «Parar», mesmo que o pedido demore a chegar. Se a resposta do servidor se perder, o ecrã mostra o que ficou gravado, e repetir um «Guardar» não cria outro registo. O projeto passou a chamar-se Open Timelogger (`open-timelogger`), por escolha do João.
- **PR:** https://github.com/jpp910/open-time-logger/pull/7, juntado em 2026-12-28. O repositório muda de nome na mesma altura.
- **Testes:** 210 passaram e 0 falharam. No telemóvel, os avisos tapavam o botão de exportar e não desapareciam com o dedo em cima: agora os cliques passam através deles e saem sempre ao fim de uns segundos. O limite de tempo do percurso mais longo, que eu tinha subido por causa disto, voltou aos 90 segundos.
- **Mudança de plano:** a app do João vai correr no PC dele, e não no Railway. Fica sem efeito o «instalar no Railway» da entrada anterior.
- **Pendente:** versão para o PC, validar à mão as seis contas e decidir os prazos do aviso de privacidade.

### 2026-12-28 · 🔴 Risco · Versão para o PC

- **O que mudou:** a app também corre num só PC, aberta por um atalho, sem servidor, base de dados, login nem custos mensais. As horas ficam num ficheiro, com cópias numa pasta à escolha. A atualização faz-se num passo: experimenta a versão nova numa cópia das horas e, se algo falhar, volta à anterior. O guia é o `docs/LOCAL.md`.
- **PR:** https://github.com/jpp910/open-time-logger/pull/8, juntado em 2026-12-28, depois do PR 7.
- **Decisões do João:** abrir sem login e cópias só na pasta escolhida. As horas reais só passam com o OK dele.
- **Revisões:** à primeira, o revisor não aprovou: uma atualização falhada podia pôr de lado horas acabadas de registar. Corrigido, com testes que usam programas a sério, e aprovado à segunda. Um teste deste ramo passou a esperar o contrário por causa disso: horas registadas durante uma atualização que falha ficam, em vez de voltarem as de antes.
- **Testes:** 265 passaram e 0 falharam. Ensaiado num PC com dados inventados: instalar, copiar, repor, desligar a pasta das cópias e atualizar.
- **Pendente:** instalar com os atalhos, reiniciar o PC, experiência do João com dados inventados e só depois a passagem das horas.

### 2026-12-28 · 🟡 Normal · Pedidos grandes demais na versão para o PC

- **O que mudou:** um pedido com mais de 1 MB era recusado, mas podia deixar o seguinte à espera na mesma ligação. A app nunca faz pedidos desse tamanho e as horas não corriam risco. Apanhou-o um teste no GitHub, depois de juntar o PR 8.
- **PR:** https://github.com/jpp910/open-timelogger/pull/9, juntado em 2026-12-28.
- **Testes:** 266 passaram e 0 falharam, com um teste novo que falha sem a correção.
- **Também feito:** o repositório mudou de nome para `open-timelogger`, a demo está no endereço novo e a app foi instalada no PC, ainda sem as horas reais.

### 2026-12-28 · 🔴 Risco · Contar os segundos nos totais e nas faturas

- **O que mudou:** a app deitava fora os segundos de cada registo, e os totais ficavam um pouco abaixo de uma fatura que os conte. Agora soma os segundos do período, passa a horas com duas casas decimais e só depois multiplica pelo preço. Os registos não mudam. Esta regra substitui a de arredondar cada registo.
- **A saber:** somar os registos ou as linhas do CSV um a um pode dar uma pequena diferença do total, e a app diz isso. Os períodos já faturados mostram valores pela regra nova. Um registo sem segundos também pode mudar: 1h20 conta como 1,33 h.
- **Atualização no PC:** a versão instalada só aceita outra que encontre os mesmos números, por isso essa verificação ficou com a conta antiga. A partir daqui, compara também os registos um a um.
- **PR:** https://github.com/jpp910/open-timelogger/pull/10, juntado em 2026-12-28.
- **Testes:** os valores das contas mudaram pela regra nova e foram calculados à parte do código. As seis contas de referência continuam à espera que o João as valide à mão.

### 2026-12-29 · 🟡 Normal · Nome novo da conta do GitHub

- **O que mudou:** a conta passou a chamar-se `jpp-works`. Os links do README, da demo e do guia usam o nome novo, e também o endereço de onde uma instalação nova no PC recebe as atualizações. A demo antiga já não abre.
- **A saber:** uma instalação que já exista guarda o endereço em dois sítios, `data/config.json` e o git da pasta `code`. É preciso mudar os dois.
- **PR:** https://github.com/jpp-works/open-timelogger/pull/11, juntado em 2026-12-29.
- **Testes:** no PC passaram lint, tipos e 211 testes. Os que precisam de base de dados correm no GitHub.

### 2026-12-31 · 🟡 Normal · Aspeto comum das três aplicações

- **O que mudou:** o topo ocupa a largura toda e mostra sempre o nome. No telemóvel, Horas, Projetos e Custos passaram para uma barra em baixo, com ícones, que sai da frente quando o teclado abre. A faixa da demonstração fica por baixo do topo, numa linha, e «Recomeçar» é um ícone no topo do telemóvel. O seletor PT/EN ficou igual ao do Open Transcriber e, no computador, o topo, a faixa e o menu têm as mesmas alturas que lá. Vale para o servidor, a demonstração e a versão para o PC, que só muda quando for atualizada.
- **Ao deslizar:** ficam fixos o topo e o cronómetro a contar; a faixa sai com a página.
- **Testes que mudaram:** três da demonstração procuravam os textos antigos da faixa e do botão. O que verificam é o mesmo.
- **PR:** https://github.com/jpp-works/open-timelogger/pull/12.
- **Pendente:** ver num telemóvel a sério, sobretudo o menu com o teclado aberto.

### 2026-12-31 · 🟢 Ajuste · Vídeo de apresentação no topo do README

- **O que mudou:** o README abre com um vídeo de 28 segundos, em inglês e com dados inventados, para se perceber logo para que serve a aplicação. A imagem dos custos do mês desceu para «What it does». A app não muda.
- **PR:** https://github.com/jpp-works/open-timelogger/pull/13.
- **Pendente:** nada.

### 2026-12-31 · 🟢 Ajuste · Cor própria: roxo

- **O que mudou:** o azul-escuro que as três aplicações partilhavam passou aqui a roxo, para se perceber logo em qual se está. Muda no logótipo, nos botões principais, no menu ativo, nos links, na faixa da demonstração, nos emails e nos ícones. As cores dos projetos e as de erro, aviso e aprovado ficam iguais.
- **A saber:** a versão para o PC só muda de cor quando for atualizada. O vídeo do README ainda está em azul.
- **Decisão do João:** a paleta, uma cor por aplicação, e juntar assim que os testes passem.
- **PR:** https://github.com/jpp-works/open-timelogger/pull/14.

### 2027-01-01 · 🟢 Ajuste · Vídeo do README na cor nova

- **O que mudou:** o vídeo no topo do README passou a roxo, a cor da aplicação. A história, o som e os dados inventados são os mesmos. A app não muda.
- **PR:** https://github.com/jpp-works/open-timelogger/pull/15, por juntar.
- **Testes:** só muda texto, por isso correm apenas as verificações do GitHub. A página mostra o leitor de vídeo no sítio certo.
