# Auditoria técnica e de segurança

A revisão cobre o site público, o painel, as rotas HTTP, os serviços de autenticação e armazenamento, o PostgreSQL, o CI e os contratos de diagnóstico do jogo e do launcher. O [prompt da auditoria](PROMPT-AUDITORIA.md) descreve o procedimento e os critérios de aceitação.

## Login e sessões

- O painel mostra **Credenciais inválidas.** para e-mail malformado, desconhecido, senha incorreta, acesso suspenso ou conta de uso único consumida. A API usa HTTP 401 com o mesmo corpo nessas falhas. Um piso de temporização com pequena variação reduz diferenças observáveis. [OWASP Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)
- Cada cookie aceito tem um registro revogável com impressão digital protegida. Sair e suspender a conta invalidam as sessões afetadas. A concessão de uma sessão de uso único é atômica. A primeira implantação pede novo login de contas permanentes com cookies emitidos antes da migração.
- As mutações web exigem a origem configurada e os cookies são HttpOnly, SameSite Strict e Secure em produção. As páginas de suporte, autenticação e equipe usam CSP com nonce por resposta. A política estática cobre as páginas públicas, inclusive a apresentação do jogo.

## Limites das APIs

Os limites são aplicados no servidor por janela fixa e persistidos no PostgreSQL. O limite global agrega os clientes de cada grupo. Os endereços são pseudonimizados por HMAC a partir do IP que a Vercel encaminha. Uma cota excedida devolve HTTP 429 e `Retry-After`. [Vercel request headers](https://vercel.com/docs/headers/request-headers) · [OWASP API resource consumption](https://api-security.owasp.org/editions/2023/en/0xa4-unrestricted-resource-consumption/)

| Grupo de rotas                    | Janela | Por IP | Global |
| --------------------------------- | -----: | -----: | -----: |
| Login                             | 15 min |     12 |    250 |
| Ativação de conta                 | 30 min |     10 |     80 |
| Envio de relato público           | 30 min |      8 |     50 |
| Diagnóstico do jogo e do launcher | 15 min |     10 |     40 |
| Confirmação de anexos             | 30 min |     24 |    180 |
| Leituras administrativas          |  1 min |     90 |    600 |
| Alterações administrativas        |  5 min |     25 |    120 |
| Download de anexo                 |  5 min |     30 |    150 |
| Criação de convite                | 30 min |     12 |     50 |
| Saída                             |  5 min |     30 |    180 |
| Manutenção autenticada            |  5 min |      2 |      3 |

O login também limita a oito tentativas por e-mail normalizado em 15 minutos, incluindo endereços desconhecidos. A rota de fixture existe apenas na suíte de testes. O cron de manutenção verifica seu token antes de consumir a cota.

## Dados, anexos e publicação

- A aplicação usa uma função PostgreSQL dedicada para o suporte, com RLS e permissões restritas às operações necessárias. O usuário dono fica reservado aos scripts administrativos e às migrações. O cliente PostgreSQL valida o certificado e o hostname do servidor. [Supabase database TLS](https://supabase.com/docs/guides/platform/ssl-enforcement)
- O conteúdo dos relatos continua cifrado com AES-256-GCM. Arquivos ficam em armazenamento privado. O servidor valida metadados e assinatura de arquivo e restringe downloads a quem tem permissão. O teste de produção compara os hashes de um PNG e um MP4 enviados pelo formulário e baixados no painel. [OWASP File Upload Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)
- Os diagnósticos nativos exigem confirmação do jogador na interface e usam campos enumerados. A validação rejeita campos adicionais. Os IDs tornam reenvios idempotentes. A revisão dos clientes incluiu HTTPS e o fluxo de consentimento.
- As ações de CI usam revisões fixadas e o checkout de validação encerra a etapa sem preservar credenciais Git. A busca por padrões de chaves e tokens nos três repositórios e nos caminhos históricos inspecionados não encontrou correspondências. O npm audit registra as vulnerabilidades conhecidas para as versões instaladas.
- A troca de idioma preserva a aba selecionada nas notas e o fragmento de URL.

## Validação

Use `npm ci`, `npx playwright install chromium --only-shell` e `npm run verify`. A suíte usa dados isolados para cobrir respostas de login equivalentes, bloqueios por IP e por e-mail, CSRF, CSP, revogação, convidados permanentes e de uso único, autorização de anexos, diagnóstico e navegação nos dois idiomas. Use `npm audit --json` para atualizar o resultado do inventário de dependências.

Para a validação hospedada, `scripts/smoke-production.mjs` opera com uma conta de teste autorizada e com credenciais de operação carregadas localmente. Exercita o envio de anexos, a área da equipe, contas de teste, o login e os dois contratos de diagnóstico. O script verifica a mensagem genérica com um e-mail malformado, rejeitado pelo site antes de chegar ao Auth. As tentativas com senha incorreta e e-mails válidos são verificadas na suíte isolada. O script remove os relatos e colaboradores sintéticos no encerramento.

## Cobertura e riscos residuais

- Limites de aplicação controlam abuso das rotas e consumo das cotas. Ataques volumétricos dependem das proteções da infraestrutura de hospedagem.
- A análise de anexos confirma o formato esperado. A equipe deve tratar o conteúdo recebido como arquivo externo. Detecção de malware ou análise completa de mídia exigiria uma camada extra.
- A mensagem de login tem corpo e status uniformes. Variações de latência externas podem permanecer. MFA e auditoria ofensiva independente estão fora da cobertura desta revisão.
- O build habitual da Unity usa o arquivo de lock. O manifesto do jogo aponta a dependência de integração MCP para um ramo móvel, o que pode mudar a versão resolvida se o lock for regenerado. A revisão dos clientes nativos foi limitada ao contrato de suporte, testes do projeto e verificações pontuais de dependências.
