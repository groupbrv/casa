# BRV360 — Plano mestre (unificação Wilma + BRV360)

Documento de continuidade: o que foi feito, o que falta e as decisões tomadas. Atualize ao fim de cada etapa.
Plano completo e diagnóstico: documento "BRV 360 — Plano de Unificação (versão enxuta)" (Claude Docs).

## Arquitetura atual
| Sistema | Código | Dados |
|---|---|---|
| BRV360 | este repositório (site estático, GitHub Pages) | Supabase (São Paulo), RLS por área, auditoria, lixeira |
| PDV Bravus / Bravinhos | Apps Script ligado a cada planilha | planilhas "Sistema PDV Bravus/Bravinhos" (backup diário automático) |
| Painel Wilma (a aposentar) | projeto Apps Script "Wilma" v1.2.0 | lê os PDVs; custos, parâmetros, equipe e folha nas Propriedades do script |

Backups: banco do BRV360 → repositório privado `groupbrv/casa-backup` (todo domingo + manual). Configurações do Wilma → arquivo privado no Drive "Wilma - configuracoes 2026-12-25 (backup).json".

## Decisões aprovadas (25/12/2026)
1. Vendas sincronizadas lendo as planilhas dos PDVs, sem alterar os PDVs.
2. Custos fixos das lojas passam a viver só no BRV360 (contas recorrentes; marcação "compartilhado" para rateio).
3. Pagamento da equipe migra do Wilma para o BRV360 com as mesmas regras.
4. Corrigir o usuário da vendedora da Bravinhos (ligado a "neto" na aba Funcionarios).

## Fase 1 — andamento
- [x] Diagnóstico dos quatro sistemas (sem alterações)
- [x] Backup das configurações do Wilma (arquivo privado no Drive)
- [x] Tela "Metas de faturamento" (12, 6 e 3 meses + mensal), com realizado vindo das vendas — `js/faturamento.js`
- [x] `db/04` metas + correções de segurança (aplicado 25/12/2026)
- [x] `db/05` espelho das vendas (`pdv_linhas`) e sincronização com registro por janela de 15 min (aplicado)
- [x] `db/06` equipe (só administradores) + parâmetros e equipe importados do Wilma direto no banco (dados fora do repositório, que é público)
- [x] Motor de cálculo `js/motor.js` gerado do código do Wilma por `tools/montar_motor.py` (mesmas regras, sem reescrita)
- [x] Telas: Vendas e resultado (loja e consolidado, equilíbrio consolidado pelo mix), Pagamento da equipe (lançar, fechar, marcar pago)
- [x] Conferência dos custos fixos (Wilma × contas recorrentes) com troca de fonte pelo administrador
- [x] Rotina "BRV360 Sincronização" criada no Apps Script do proprietário (só leitura, Sheets API) — código em `sync/`
- [x] Usuário da vendedora da Bravinhos corrigido na aba Funcionarios do PDV
- [x] Testes de segurança: 39 de 39 OK em produção (`db/testes_seguranca.sql`, versão de 25/12 com patrimônio e orçamento)
- [x] Rotina autorizada e ativa: 1ª cópia 25/12 21:07, gatilho automático confirmado (21:12); 16 abas por loja
- [x] Paridade: números de produção (out–dez, Bravus e Bravinhos, e comissões de dez) idênticos ao cálculo do código do Wilma sobre as planilhas
- [ ] Conferir custos fixos e trocar a fonte para as contas recorrentes do BRV360 (decisão 2)
- [ ] Rodar BRV360 e Wilma juntos por 2 semanas e comparar faturamento, equilíbrio, meta diária e comissão
- [ ] Integrar o pagamento da equipe a Contas (hoje há salário como conta recorrente: decidir para não duplicar)
- [ ] Desativar o painel Wilma (após os critérios de aceitação)

## Fase 2 — Patrimônio e reserva (adiantada a pedido, 25/12/2026)
- [x] `db/07` bens, dívidas e fotografia mensal, com RLS por área (aplicado)
- [x] Tela Patrimônio e reserva: patrimônio líquido, ativos, dívidas, reserva, meses de segurança, evolução; estoque das lojas entra automático
- [ ] Cadastrar bens, dívidas e reserva (proprietário) e registrar a primeira fotografia mensal

## Planejamento estratégico (25/12/2026)
- [x] `db/11` objetivos e objetivo_acoes (RLS por área; ação herda a área do objetivo; auditoria)
- [x] Tela Planejamento estratégico: Visão executiva (progresso, prazos, responsáveis, metas intermediárias, alertas de risco, prioridades da semana), Objetivos (indicadores e gráficos por tipo) e Desdobramento (12, 6 e 3 meses com semanas)
- [x] Indicadores com dados reais: crescimento (metas de faturamento e vendas), redução de despesas (contas lançadas, referência configurável, economia efetiva, oportunidades por categoria), projeto (etapas, cronograma, custos) e reserva (aportes das economias vinculadas)
- [x] Objetivos e ações de 2027 gravados direto no banco (fora do repositório); resumo no Dashboard da Visão geral
- [x] Correção: no painel de metas, escolher uma empresa não soma mais a renda pessoal (e vice-versa)
- [x] Reserva começa do zero em 2027 (economia própria) com registro manual do valor guardado no próprio objetivo
- [x] Reorganização (30/12): objetivos com números e visuais em Economias e metas (abas Objetivos, Indicadores, Economias, Arquivadas); Planejamento estratégico fica com o plano de ação (12/6/3 meses e semanas) e a aba Rotina e dicas (rotina semanal/mensal/trimestral e ideias de ações com números reais, adicionáveis ao plano)
- [x] Aviso automático de nova versão (30/12): abas abertas há dias passam a oferecer "Atualizar agora"
- [x] Visão executiva visual (30/12): anel de progresso, curva plano × realizado por objetivo e roteiro do ano com metas intermediárias, prazos e marca de hoje

## Planejamento oficial 2027 (25/12/2026)
- [x] `db/10` metas por frente: coluna `pessoa` em metas_faturamento (frentes de pessoa guardadas na área Casa) e tabela `faturamento_realizado` para as frentes sem integração (Hub e pessoas)
- [x] Metas 2027 gravadas direto no banco (os valores ficam só no banco, fora do repositório)
- [x] Painel de metas na aba Metas de faturamento: filtros por empresa, pessoa, mês, trimestre, semestre e ano; meta, realizado, %, falta, projeção, média diária necessária, barra e comparativo mensal; faturamento empresarial e renda pessoal só se somam no total geral
- [x] Edição mensal grava no banco e recalcula trimestre, semestre e ano; lançamento mensal do realizado; resumo do mês no Dashboard da Visão geral
- [x] `faturamento_realizado` nos testes de segurança e no backup diário
- [x] Visão de atingimento do plano (gráficos): % atingido, falta em R$ e %, projeção, média diária necessária, atingimento por fonte (realizado, projeção, meta e ritmo esperado), desvio projetado por fonte, participação de cada fonte e meta × realizado por mês

## Ajustes pedidos em 25/12/2026 (noite)
- [x] Tudo de "Pagamento da equipe" do Wilma conferido com o Wilma ao vivo (idêntico ao backup): equipe, folhas de nov e dez já estavam; fichas cadastrais importadas (`db/09`, só administradores; dados fora do repositório)
- [x] Comissão (RV) por loja a partir de dez/2026 (`tools/motor_brv360.js`), corrigida em 25/12 à noite: o faturamento total da loja só destrava a faixa da regra de comissão do PDV da loja (aba ComissaoRegras); o % incide só sobre a base elegível da pessoa na loja (pago na hora + fiado quando pago − trocas/devoluções; fiado a receber nunca entra). Sem meta individual. Meses anteriores seguem a regra do Wilma
- [x] Plano 5W2H opcional em cada meta de faturamento (coluna `plano`), aba Planejamento → Metas de faturamento (abre em 2027)
- Faixas de comissão são mantidas no PDV de cada loja; o BRV360 lê a regra vigente a cada sincronização
- Histórico de eventos do Wilma (46 registros) não foi migrado: é só registro de atividade, segue no Wilma

## Fase 3 — Planejamento (25/12/2026)
- [x] `db/08` orçamento por categoria (limite mensal com vigência, categoria obrigatoriamente da mesma área, RLS, auditoria) — aplicado
- [x] Tela Orçamento: orçado × realizado (pago + em aberto, sem canceladas), alertas de estouro, gastos fora do orçamento, resumo por área na Visão geral
- [x] Simuladores (nada é gravado): rentabilidade (pré-preenchido com a projeção real da loja) e quitação de dívidas (maiores juros × menores dívidas)
- [ ] Definir os limites de orçamento por categoria (proprietário)
- [ ] Importação de extrato bancário (OFX/CSV) — EM ESPERA por decisão do proprietário (25/12): reavaliar após as 2 semanas em paralelo com o Wilma. Não construir antes disso.

## Regras de cálculo (preservadas do Wilma)
- Equilíbrio = custos fixos ÷ % de margem de contribuição (margem dos últimos 90 dias).
- Variáveis: CMV, imposto, taxas de cartão/Pix (+ antecipação), custo por venda, comissão, cashback resgatado.
- Rateio de compartilhados: metade, proporcional ao faturamento ou percentual.
- Fiado entra quando é pago; devolução abate no mês em que acontece.
- Comissão por faixa de atingimento da meta individual, somando as duas lojas.

## Segurança (testes de 25/12/2026)
- Corrigido: usuário não administrador podia mudar as próprias áreas de acesso (perfis.alterar_proprio).
- Corrigido: permissões residuais do papel anon em `espacos` e `v_lancamentos`; funções auxiliares sem execução para anon.
- `db/testes_seguranca.sql` simula anon, usuário sem perfil, editor restrito e leitor; tudo é desfeito ao final.

## Pendências conhecidas
- Uma ficha cadastral no Wilma está preenchida com dados de outra pessoa (corrigir antes de migrar as fichas).
- Tabelas de INSS/IRRF 2026 fixas no código do Wilma: revisar todo ano quando migrar.
- Simulador de rentabilidade arredonda margens a 2 casas: equilíbrio pode diferir alguns reais do painel de Vendas.
