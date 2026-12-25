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
- [x] Backup das configurações do Wilma
- [x] Tela "Metas de faturamento" (12, 6 e 3 meses + mensal), metas em branco — `js/faturamento.js`
- [x] Migração `db/04_metas_faturamento.sql` (tabela de metas + correções de segurança) — testada em cópia local
- [x] `db/04_metas_faturamento.sql` aplicado no Supabase em 25/12/2026; `db/testes_seguranca.sql`: 24 de 24 OK em produção
- [x] `metas_faturamento` incluída no backup automático (`casa-backup`)
- [ ] Tabelas de vendas + sincronização com os PDVs (conta de serviço Google, leitura)
- [ ] Parâmetros das lojas, custos fixos e equipe importados do backup do Wilma
- [ ] Tela de Vendas, ponto de equilíbrio e fechamento da equipe
- [ ] Período em paralelo com o Wilma e comparação dos números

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
- Realizado das metas de faturamento aparece como "aguardando vendas" até a sincronização existir.
