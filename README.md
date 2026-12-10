# BallotLive — Votação Online em Tempo Real

Aplicativo web completo de votação online em português do Brasil (`pt-BR`), com autenticação por senha, troca obrigatória no primeiro login, permissões de acesso (RBAC), relatórios detalhados/consolidados e sincronização ao vivo via Server-Sent Events (SSE) — construído em **Java 17** puro, sem dependências externas.

## Funcionalidades

- **Enquetes e Votação ao Vivo**:
  - Criação de enquetes com 2 a 12 opções, escolha única ou múltipla escolha, **Votação Secreta** (votos desvinculados dos votantes), **Votação Restrita** (seleção dos usuários autorizados a votar), **Enquete Privada** (visível somente para os usuários escolhidos, moderadores e administradores, incluindo filtragem em tempo real no SSE e nos relatórios) e Modo Quiosque/Demonstração.
  - Resultados ao vivo em tempo real via SSE (`/api/events`) com barras proporcionais, destaque de liderança/empate e links diretos compartilháveis (`#poll/<id>`).
  - Busca, filtro por status (`Todas`, `Abertas`, `Encerradas`) e Modo Claro / Modo Escuro.
- **Usuários com Senha e Permissões de Acesso (RBAC)**:
  - **Administrador (`ADMIN`)**: acesso total a todas as enquetes e ao painel **Usuários** (cadastrar, alterar perfil, ativar/desativar, redefinir senha e excluir contas).
  - **Moderador (`MODERATOR`)**: cria enquetes, vota e gerencia apenas as enquetes criadas por ele.
  - **Eleitor (`VOTER`)**: visualiza enquetes e registra voto autenticado.
  - **Visitante**: visualiza enquetes e resultados públicos; precisa entrar ou criar conta para votar.
- **Segurança e Troca de Senha no Primeiro Login**:
  - Senhas protegidas com hash **PBKDF2-HMAC-SHA256** (salt aleatório de 16 bytes e 120.000 iterações) e sessões com cookie `HttpOnly; SameSite=Lax`.
  - Contas criadas pelo Administrador (ou com senha redefinida) exigem troca obrigatória de senha no primeiro acesso (`mustChangePassword`), com bloqueio real no backend (`403`) até a troca ser concluída.
  - Botão **Senha** no cabeçalho para alteração voluntária de senha a qualquer momento.
- **Relatórios Detalhados e Consolidados**:
  - **Relatório Detalhado Individual** por enquete com metadados, KPIs, margem de vantagem, tabela ranqueada e **Auditoria de Votos Autenticados** (visível apenas para gestores e automaticamente desativada em enquetes de votação secreta).
  - **Relatório Geral** de **todas as enquetes** ou **somente das enquetes selecionadas** (via modo de seleção direta nos cards ou seletor dentro do modal).
  - Exportação em **CSV** (UTF-8 com BOM para Excel), **JSON** e **Imprimir / Salvar PDF** (`@media print`).

## Contas Padrão

| Perfil | Usuário | Senha | Permissões |
| :--- | :--- | :--- | :--- |
| **Administrador** | `admin` | `admin123` | Tudo + Gestão de Usuários |
| **Moderador** | `moderador` | `mod123` | Criar enquetes + Gerenciar suas próprias enquetes + Votar |
| **Eleitor** | `eleitor` | `voto123` | Votar nas enquetes abertas |

## Como Executar

Requer **Java 17+**.

```powershell
.\start.ps1
```

Ou em outra porta:

```powershell
.\start.ps1 -Port 3000
```

Depois acesse **http://localhost:8080** no navegador.

## Publicação Online (Deploy)

O projeto está pronto para rodar em produção com HTTPS (cookie `Secure` ativado automaticamente quando atrás de proxy HTTPS via `X-Forwarded-Proto: https` ou `COOKIE_SECURE=true`) e variável `DATA_DIR` para disco persistente.

### 1. Deploy via Docker / Docker Compose (VPS ou servidor próprio)
```bash
docker compose up -d --build
```
Os dados ficam salvos no volume Docker `ballotlive_data` montado em `/app/data`.

### 2. Deploy na Nuvem (Render, Railway ou Fly.io)
- **Render**: suba a pasta para um repositório no GitHub e importe como **Blueprint** (o arquivo `render.yaml` já configura Docker, health check `/api/health`, `COOKIE_SECURE=true` e disco persistente em `/app/data`) ou crie um **Web Service → Docker**.
- **Railway / Fly.io**: conecte o repositório GitHub (eles detectam o `Dockerfile` automaticamente) e adicione um volume persistente montado em `/app/data`.

### 3. Variáveis de Ambiente Suportadas
- `PORT` — Porta HTTP do servidor (padrão: `8080`).
- `DATA_DIR` — Diretório onde `polls.json` e `users.json` são salvos (padrão: `./data`).
- `COOKIE_SECURE` — Defina como `true` para forçar a flag `Secure` no cookie de sessão (também é ativada automaticamente quando há `X-Forwarded-Proto: https`).

> **Importante em produção:** altere a senha padrão do usuário `admin` logo após o primeiro acesso e desative/altere as contas de demonstração (`moderador` e `eleitor`).

## Estrutura do Projeto

- `server/VotingServer.java` — Servidor HTTP, APIs (`/api/auth/*`, `/api/users/*`, `/api/polls/*`, `/api/reports/summary`, `/api/events`), PBKDF2, sessões e persistência em `data/users.json` e `data/polls.json`.
- `public/index.html`, `public/styles.css`, `public/app.js` — Interface web SPA em `pt-BR`.
- `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `render.yaml` — Arquivos prontos para deploy em nuvem e containers.
- `data/polls.json`, `data/users.json` — Armazenamento local das enquetes e contas.
- `start.ps1` — Script PowerShell para compilar e iniciar o servidor.
