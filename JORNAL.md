# JORNAL: open-time-logger

Diário das alterações deste projeto, escrito pelo agente no fim de cada tarefa. Regras completas no `CLAUDE.md` global do João, secção «Diário do projeto».

- As entradas novas vão para o fim do ficheiro. Só se muda numa entrada antiga o estado do PR.
- **Este ficheiro é público:** nada de dados de pessoas, segredos, conversas privadas, pontos de segurança por resolver nem detalhes da produção.

### 2026-12-28 · 🔴 Risco · Primeira versão

- **O que é:** registo de horas por projeto, com cronómetro, preço por hora e períodos de faturação ajustáveis. Vistas por dia, semana, mês e faturação, exportação para a fatura, contas só por convite com código por email, cópias de segurança encriptadas e uma demo que corre só no browser. Aspeto igual ao do Open Timesheet e do Open Transcriber.
- **Decisões:** cada registo é arredondado ao cêntimo e os totais somam os registos, para todas as vistas e o ficheiro darem o mesmo valor (`docs/RULES.md`). Um período faturado fica fechado até ser reaberto. O único período de um projeto não se apaga. A demo fica no GitHub Pages, sem custos.
- **Revisões:** revisor, segurança e RGPD. O que apontaram antes da publicação foi corrigido, com testes.
- **Um teste mudou:** o percurso da faturação procurava o registo pela descrição no início do botão. O nome do projeto passou para primeiro, como nas imagens aprovadas, e o teste passou a procurar a descrição em qualquer parte. As contas que verifica são as mesmas.
- **Pendente:** instalar no Railway, validar à mão as seis contas de `core/reference.test.ts` e decidir os prazos do aviso de privacidade.
