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
- **PR:** https://github.com/jpp910/open-time-logger/pull/7, à espera do "podes juntar". O repositório muda de nome na mesma altura.
- **Testes:** 207 passaram e 0 falharam. O percurso mais longo passou a ter 150 segundos de limite em vez de 90, porque uma vez não chegou com o PC ocupado. O que verifica é igual.
- **Mudança de plano:** a app do João vai correr no PC dele, e não no Railway. Fica sem efeito o «instalar no Railway» da entrada anterior.
- **Pendente:** versão para o PC, validar à mão as seis contas e decidir os prazos do aviso de privacidade.
