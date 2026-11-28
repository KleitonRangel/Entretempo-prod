# Agências e Ferramentas

## ⚠️ REGRAS DE COMPORTAMENTO DO AGENTE (OBRIGATÓRIO)

### 🛑 NUNCA entre em loops de leitura/releitura!

**Sintoma:** ler o mesmo arquivo múltiplas vezes sem fazer progresso, repetir a mesma operação `read` com os mesmos parâmetros.

**Regra absoluta:**
- Leia cada arquivo **UMA ÚNICA VEZ** e guarde o conteúdo na memória.
- Se precisa de mais contexto, leia **outros arquivos**, não o mesmo.
- Após ler um arquivo, **use imediatamente** o que aprendeu — nunca releia.
- Máximo: **1 leitura por arquivo** antes de começar a editar.
- Se não tem informação suficiente, **faça uma única leitura complementar**. Não itere.

### 🛑 NUNCA repita tool calls idênticos!

Se uma `read` já foi feita e retornou o mesmo conteúdo, **pare de ler e comece a agir** (editar, construir, testar).

---

## Sobre Nós

Somos uma equipe de desenvolvimento focado em criar aplicações web modernas. Nosso objetivo é fornecer ferramentas completas para deployment, testes e integração com APIs como Supabase.

## Resumo do Projeto

- **Entretempo** - Aplicativo de entretenimento com autenticação Supabase
- **Framework** - Vite + React (frontend) + Netlify Functions (API)
- **Teste** - 97 testes passando no Vitest (58 originais + 13 API client + 4 auth + 2 rate-limit + 3 session)
- **Deploy** - Netlify — [https://entretempo-app.netlify.app](https://entretempo-app.netlify.app)

---

## ⚠️ REGRAS CRÍTICAS DE DEPLOY (LEIA ANTES DE TUDO)

### 🛑 NUNCA force-push para testar ou validar!

Cada push ao GitHub **dispara automaticamente** um deploy no Netlify. O free tier do Netlify **NÃO tem limite de deploys**.

**Regra absoluta:**
- Teste **TUDO** localmente (`npm test`, `npx vite build`) ANTES de qualquer commit.
- Faça **UM ÚNICO COMMIT** com todas as alterações.
- Force-push **APENAS UMA VEZ** quando estiver 100% pronto para produção.

### 🛑 NUNCA faça commits sem me avisar primeiro!

**Regra absoluta:** O agente **NUNCA** executa `git add`, `git commit` ou `git push` sozinho. Antes de qualquer commit, o agente deve:

1. **Parar e informar ao usuário** que todas as alterações estão prontas
2. **Mostrar o resumo** do que foi alterado (arquivos modificados, testes, build)
3. **Aguardar confirmação explícita** do usuário antes de executar qualquer comando git

```
Fluxo correto:
1. Agente faz TODAS as alterações no código
2. Rode npm test → deve passar
3. Rode npx vite build → deve compilar
4. AGENTE PARA e pergunta: "Tudo pronto para commit? (sim/não)"
5. SOMENTE APÓS confirmação do usuário: git add . → commit → force-push
```

> ⚠️ **Mesmo que todos os testes passem e o build compile, o agente NÃO executa commits sem permissão explícita do usuário.**

### 🛑 NUNCA faça commits pequenos apenas para testar!

Cada commit = deploy automático no Netlify. Se você precisa fazer 5 tentativas, são 5 deploys gastos.

**Fluxo correto:**
```
1. Faça TODAS as alterações necessárias
2. Rode npm test → deve passar 97/97
3. Rode npx vite build → deve compilar sem erros
4. Rode powershell -ExecutionPolicy Bypass -File validate-deploy.ps1 contra a URL de produção existente
5. SOMENTE SE TUDO PASSAR: git add . → commit único → force-push UMA VEZ
```

### ✅ Deploy no Netlify (CORRETO)

- **Repo GitHub**: `https://github.com/KleitonRangel/Entretempo-prod`
- **Build command**: `npm run build` (tsc -b && vite build)
- **Publish directory**: `dist`
- **Functions directory**: `netlify/functions`
- **URL de produção**: https://entretempo-app.netlify.app

> ⚠️ **Deploy atual**: commit `c579979` empurrado para `main`. Working tree limpo.

---

## 🔐 Autenticação e Segurança

### Supabase Auth
- **Método**: Email + senha (sem login social)
- **Arquivos principais**: `src/lib/auth.ts`, `src/components/LoginScreen.tsx`
- **Sessão**: Gerenciada via `src/App.tsx` — dados sync por user_id no Supabase

### Hardening de Segurança (Frontend/Backend)
- **Rate limiting**: Implementado em `server/rate-limit.ts` e `netlify/functions/api.ts`
- **CSP & Headers**: Configurados em `public/_headers` (HSTS, X-Frame-Options, Content-Security-Policy)

### ✅ SUPABASE — Schema executado com sucesso
- **RLS policies**: Ativas (cada usuário só vê/altera seus próprios itens)
- **Trigger anti-tamper**: Ativo (não é permitido trocar o dono de um item)
- **Status**: Pronto para uso

### ⚠️ Configuração de Acesso (SOMENTE EU)
- **Criar conta**: Se der erro "não tenho acesso à internet" ao tentar criar conta:
  - Verifique se o Supabase tem **"Enable sign ups"** marcado em: Authentication → Providers → Email
  - Se estiver desmarcado, marque e tente de novo
  - Após criar sua conta, **desmarque** "Enable sign ups" para bloquear novos cadastros

---

## Configuração do Git (OBRIGATÓRIO)

**Antes de qualquer commit, verifique a autoria:**

```bash
git config user.name    # deve ser "Kleiton Rangel"
git config user.email   # deve ser KleitonRangel@users.noreply.github.com
```

Se estiver diferente, corrija ANTES de commitar:

```bash
git config --global user.name "Kleiton Rangel"
git config --global user.email "KleitonRangel@users.noreply.github.com"
```

> ⚠️ **NUNCA use `SEU_NOME` ou `SEU_EMAIL`** — o Netlify pode bloquear deploys se a autoria do commit não corresponder ao autor configurado no Git.

---

## Deploy no Netlify

1. Configure o Git corretamente (veja seção acima)
2. Faça **TODAS** as alterações de uma vez
3. **Crie/adicione testes de regressão para CUALQUER bug corrigido** (veja seção abaixo)
4. Rode `npm test` — deve passar no total (atual: 97)
5. Rode `npx vite build` — deve compilar sem erros
6. Rode `powershell -ExecutionPolicy Bypass -File validate-deploy.ps1` contra a URL existente
7. **SOMENTE SE TUDO PASSAR:** `git add . → git commit -m "descrição" → git push --force origin main` (UMA ÚNICA VEZ)

> ⚠️ **NUNCA faça deploy sem testes de regressão para bugs corrigidos.** Se mudou lógica que causava crash, o teste deve simular o cenário exato do bug.

---

## Monitoramento de Deploy (OBRIGATÓRIO)

**Sempre após fazer push, acompanhe o deploy do Netlify até o final.** Não assuma que deu certo só porque o commit foi empurrado. Siga estes passos:

1. Após `git push`, aguarde o Netlify finalizar a build (verifique no painel ou use `ntl status`)
2. Teste **todas** as rotas da API usando o script de validação:
   ```bash
   powershell -ExecutionPolicy Bypass -File validate-deploy.ps1
   ```
3. Acesse a URL de produção (obtida no Netlify após o deploy) e verifique se o frontend carrega sem erros no console
4. Se qualquer rota falhar, corrija o código, faça **UM ÚNICO** commit+push, e repita

> ⚠️ **Nunca encerre a sessão até confirmar que todas as rotas estão funcionando na produção.**

---

## Regressão de Testes (OBRIGATÓRIO)

**REGRAS:**
1. **Sempre que corrigir um bug, CRIE um teste regressivo ANTES de fazer deploy.**
2. O teste deve simular o cenário exato do bug (mesmos dados, mesma rota).
3. O teste deve falhar com o código antigo e passar com o fix.
4. **NUNCA** faça deploy sem pelo menos um novo teste para cada bug corrigido.

**O QUE SEMPRE TESTAR:**
- ✅ Respostas de API malformadas (campo faltante, tipo errado) → não devem crashar frontend
- ✅ JSON parse falhando em status 200 → deve lançar ApiError com mensagem clara
- ✅ Network error → deve lançar ApiError, não crashar
- ✅ Dados null/undefined → deve retornar valor padrão seguro

**ONDE COLOCAR:**
- Bugs de API response format → `server/api-response.test.ts`
- Bugs de frontend/cliente → `src/lib/<modulo>.test.ts` (criar se não existir)
- Bugs de storage/parsing → `src/lib/storage.test.ts`

**EXEMPRO PRÁTICO:**
Quando o bug foi "frontend crashava ao acessar `.runtime` porque API retornava `{ id }` sem `{ details }`":
1. Bug corrigido em `netlify/functions/api.ts` (wrap em `{ details }`)
2. Teste criado em `server/api-response.test.ts`: simula resposta sem `details`, verifica que não crasha

> ⚠️ **Se o resumo do chat comprimir esta instrução, ela ainda está no AGENTS.md — leia sempre antes de deploy.**

---

## Problemas Conhecidos

### HLTB (HowLongToBeat) Bloqueando Requests
- A API do HLTB retorna 403 (IFW-U01) bloqueando requisições serverless.
- Busca de jogos retorna array vazio.
- Solução: usar outra API gratuita de jogos (IGDB via Stremio/Cinemeta, ou RAWG).

---

## Suporte

Se você tiver alguma dúvida, sinta-se à vontade para perguntar em Português do Brasil.
