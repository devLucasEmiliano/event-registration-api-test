# API de inscrição em eventos

API HTTP para inscrição paga em eventos como workshops, cursos e encontros. O participante se inscreve, paga por Pix e garante a vaga.

O objetivo é criar e consultar pagamentos integrados ao gateway Juntos Se Faz, em ambiente de testes. Cada pagamento corresponde a uma transação no gateway. O projeto é a minha entrega do desafio técnico para a vaga de Desenvolvedor Back-end Júnior.

## Estado atual

Os dez endpoints da API funcionam. Os de eventos (`POST /events`, `GET /events` e `GET /events/:id`) criam e consultam eventos, e as respostas trazem `availableSeats`, as vagas livres no momento: a lotação menos as inscrições confirmadas e as pendentes com a reserva dentro do prazo. Os de inscrições (`POST /events/:eventId/registrations`, `GET /registrations/:id` e `POST /registrations/:id/cancel`) reservam a vaga, consultam a inscrição com os pagamentos dela e cancelam a inscrição. Os de pagamentos (`POST /registrations/:id/payments`, `GET /payments/:id`, `POST /payments/:id/approve` e `POST /payments/:id/decline`) criam a cobrança Pix no staging do Juntos Se Faz, consultam o pagamento e o aprovam ou recusam no gateway. Pagamento aprovado confirma a inscrição. Pagamento recusado deixa a inscrição pendente, e ela aceita uma nova tentativa enquanto a reserva estiver no prazo. Cancelar uma inscrição pendente cancela o pagamento pendente, se houver, e cancelar uma confirmada, até 24 horas antes do evento, reembolsa o pagamento aprovado. Uma tarefa agendada roda a cada minuto: marca como `expired` as inscrições pendentes com o prazo vencido e expira no gateway os pagamentos pendentes delas. Se o gateway não responde dentro de `GATEWAY_TIMEOUT_MS`, a API devolve `GATEWAY_TIMEOUT` (504), e qualquer outra falha do gateway vira `GATEWAY_ERROR` (502). Quando a falha acontece na criação, o pagamento fica gravado como `failed`. A validação de entrada e o formato único de erro (`statusCode`, `code`, `message` e `details`) valem para toda a API, e o Swagger UI fica em `/docs`. As tabelas `events`, `registrations` e `payments` são criadas por migrations. A rota de exemplo `GET /`, que veio com a estrutura inicial do NestJS, continua no projeto.

## Tecnologias

- TypeScript e NestJS 12, em projeto ESM
- Node.js 26 como runtime
- Bun como gerenciador de pacotes
- PostgreSQL 18, executado localmente via Docker Compose
- TypeORM 1.1, com o esquema do banco criado por migrations
- Vitest para os testes
- oxlint e Prettier para lint e formatação

## Como executar

Pré-requisitos: Node.js 26, Bun e Docker.

```bash
bun install
cp .env.example .env
```

Abra o `.env` e preencha `GATEWAY_TOKEN` com o token de teste do Juntos Se Faz, que fica em "Minha conta" no site do gateway. Sem ele a API não sobe.

Suba o PostgreSQL:

```bash
docker compose up -d
```

O banco fica em `localhost:5433`, com usuário `postgres`, senha `postgres` e banco `events`, os mesmos valores da `DATABASE_URL` do `.env.example`. A porta é a 5433 para não disputar a 5432 com um PostgreSQL que já esteja instalado na máquina. Os dados ficam em um volume do Docker e continuam lá depois de `docker compose down`. Para apagar o banco e começar do zero, use `docker compose down -v`.

Aplique as migrations e inicie a API:

```bash
bun run typeorm migration:run -d src/database/data-source.ts
bun run start:dev
```

A API sobe em `http://localhost:3000`. Para usar outra porta, altere `PORT` no `.env`. Ela precisa do banco no ar: com o PostgreSQL parado, tenta conectar dez vezes, por cerca de 30 segundos, e encerra com erro.

### Migrations

O TypeORM não altera tabelas sozinho (`synchronize: false`). O esquema muda só por migrations, que ficam em `src/database/migrations` e rodam pela CLI do TypeORM:

```bash
# aplica as migrations pendentes
bun run typeorm migration:run -d src/database/data-source.ts

# desfaz a última migration aplicada
bun run typeorm migration:revert -d src/database/data-source.ts
```

A primeira migration cria a tabela `events`. Rode `migration:run` depois de subir o banco e antes de iniciar a API.

## Variáveis de ambiente

A API lê as variáveis do arquivo `.env` e confere todas na subida. Se uma obrigatória faltar ou tiver valor inválido, a aplicação para com uma mensagem que cita o nome da variável.

| Variável | Obrigatória | Padrão | Uso |
|---|---|---|---|
| `PORT` | não | `3000` | Porta HTTP da API |
| `DATABASE_URL` | sim | | Conexão com o PostgreSQL |
| `GATEWAY_BASE_URL` | sim | | URL base do gateway Juntos Se Faz |
| `GATEWAY_TOKEN` | sim | | Token Bearer do gateway. Fica só no `.env`, que está fora do git |
| `GATEWAY_TIMEOUT_MS` | não | `5000` | Tempo máximo de cada chamada ao gateway, em milissegundos |
| `RESERVATION_TTL_MINUTES` | não | `30` | Prazo da reserva de vaga, em minutos |

Para conferir se o token funciona, sem exibi-lo no terminal:

```bash
node --env-file=.env -e "fetch(process.env.GATEWAY_BASE_URL + '/health', { headers: { Authorization: 'Bearer ' + process.env.GATEWAY_TOKEN } }).then(async r => console.log(r.status, await r.text()))"
```

A resposta esperada é `200 {"status":"ok","environment":"staging","simulated":true}`. Um `401` com `invalid_token` indica token errado.

## Como testar

### Pelo Swagger UI

Com a API no ar, o Swagger UI fica em `http://localhost:3000/docs` e o documento OpenAPI em `http://localhost:3000/docs-json`. Para chamar um endpoint pela tela, abra o endpoint, clique em "Try it out" e depois em "Execute".

### Testes automatizados

Os testes e2e sobem a aplicação inteira, então precisam do banco no ar (`docker compose up -d`) e das migrations aplicadas. Os unitários não usam o banco.

```bash
# testes unitários
bun run test

# testes e2e
bun run test:e2e
```

## Uso de inteligência artificial

Uso o Claude Code, da Anthropic. A estrutura inicial do projeto veio do `nest new`, sem IA.

| Etapa | O que foi feito com IA | Como foi revisado e testado |
|---|---|---|
| Definição de escopo e regras de domínio | Organização dos requisitos do desafio e das regras de negócio (entidades, estados e transições) antes de escrever código. | Comparei cada requisito e regra com o enunciado do desafio. |
| README inicial | Redação do texto, a partir de decisões que tomei respondendo a perguntas da ferramenta. | Revisei o texto e conferi que os comandos de instalação, execução e testes funcionam na minha máquina. |
| Configuração por variáveis de ambiente | `.env.example`, validação das variáveis na subida (`src/config/env.validation.ts`) e os testes dela. | Rodei os testes unitários e o e2e, subi a API com e sem `.env` para ver a subida falhar citando as variáveis que faltam, e chamei `GET /health` do gateway com o token real (resposta 200). |
| Docker Compose do banco | Explicação de cada linha do `compose.yaml`, que escrevi à mão, diagnóstico de um mapeamento de porta errado e redação do trecho deste README sobre o banco. | Subi o contêiner, consultei a versão do banco com `psql` dentro dele e conferi a porta publicada com `docker compose port db 5432`. |
| Conexão com o banco e migrations | Passo a passo e explicação da configuração do TypeORM (`TypeOrmModule.forRootAsync`, `src/database/data-source.ts` e o script `typeorm`), que escrevi à mão. Antes, a ferramenta testou a CLI de migrations em ESM no Node 26 em uma pasta descartável, e depois conferiu cada passo meu. Também redigiu o trecho deste README sobre migrations. | Subi a API e vi a conexão no log, rodei lint, build e os testes unitários e e2e, e criei, apliquei e desfiz uma migration vazia pela CLI. Com o banco parado, a API encerra com erro depois de dez tentativas. |
| Validação de entrada e formato de erro | A ferramenta propôs o código do filtro global de erros (`src/common/filters/http-error.filter.ts`) e da configuração do `ValidationPipe` (`src/common/validation.pipe.ts`), depois de testá-lo em uma cópia descartável do projeto, e explicou cada parte. Digitei os dois arquivos à mão. A ferramenta escreveu o teste e2e (`test/errors.e2e-spec.ts`) e o registro dos dois no `AppModule`. | Rodei lint, build e os testes. Os e2e cobrem corpo inválido (400 com a lista de campos), campo não declarado (400), rota inexistente (404) e erro inesperado (500, sem expor a mensagem interna). |
| Swagger UI | A ferramenta consultou a documentação atual do `@nestjs/swagger`, propôs o trecho do `src/main.ts` que serve a UI em `/docs` e explicou cada linha. Eu editei o arquivo e fiz o commit. A ferramenta também redigiu o trecho deste README sobre o Swagger. | Com a API no ar, a ferramenta chamou `/docs` e `/docs-json`: os dois responderam 200, e o JSON traz o título da API e a rota de exemplo. Lint, formatação e os testes unitários e e2e passaram. |
| Módulo de eventos | A entidade `Event` e a migration da tabela `events` foram digitadas por mim. A ferramenta escreveu os DTOs, o service, o controller, o módulo e os testes e2e (`test/events.e2e-spec.ts`), depois de testar o código em uma cópia descartável do projeto. | Rodei lint, build, os testes unitários e os e2e. A migration foi aplicada, desfeita e aplicada de novo. Os e2e cobrem criação (201), campos inválidos ou ausentes (400), listagem ordenada por início, consulta por ID, ID desconhecido (404) e ID que não é UUID (400). |
| Módulo de inscrições | A ferramenta escreveu o código do módulo: a entidade `Registration` e a migration da tabela `registrations`, os DTOs, o service, o controller, o cálculo de vagas ocupadas, o campo `availableSeats` nas respostas de evento e os testes e2e. A criação da inscrição trava a linha do evento durante a transação, para que duas requisições não ocupem a mesma vaga. | A ferramenta rodou lint, build, os testes unitários e os e2e, que incluem cinco requisições simultâneas disputando a última vaga. Também aplicou, desfez e aplicou de novo a migration de `registrations`. Os e2e cobrem criação (201), campos inválidos (400), evento lotado, e-mail repetido e evento já iniciado (409), reserva vencida que libera a vaga, consulta por ID (200, 404 e 400) e `availableSeats` na criação, na consulta e na listagem. |
| Cliente do gateway | A ferramenta conferiu na documentação oficial do Juntos Se Faz as seis chamadas que o projeto usa e escreveu o módulo `gateway` (`src/gateway`): o cliente HTTP com timeout, a conversão das falhas nos erros `GATEWAY_TIMEOUT` e `GATEWAY_ERROR` e os testes unitários, que trocam o `fetch` por um falso. | A ferramenta rodou lint, build, os testes unitários e os e2e. Os unitários cobrem a criação do Pix (centavos convertidos em reais, cabeçalhos e timeout), as cinco ações, tempo esgotado, falha de rede, HTTP 401, 422, 429, 500 e 503, corpo que não é JSON, criação sem `pix_code`, status inesperado e a ausência do token e do corpo do gateway nos logs e nas mensagens de erro. Para confirmar que esse último teste pega um vazamento, a ferramenta pôs de propósito a mensagem do erro no log, viu o teste falhar e desfez a mudança. Depois fez uma chamada real ao staging, que criou um pagamento de R$ 10,00 e o aprovou: o `id` veio com o prefixo `payments_` e o `pix_code` com `SIMULATED_PIX_NOT_PAYABLE_`. |
| Pagamentos, cancelamento e expiração | A ferramenta escreveu a entidade `Payment` e a migration da tabela `payments`, a criação e a consulta de pagamento, a aprovação e a recusa, o cancelamento de inscrição com reembolso e a expiração das reservas por uma tarefa agendada com `@nestjs/schedule`. Também escreveu os testes e2e de cada parte, que trocam o gateway por um falso. Toda operação de pagamento trava a linha da inscrição até o fim da transação, para que duas operações na mesma inscrição não se cruzem. | A ferramenta rodou lint, build, os testes unitários e os e2e, entre eles os de concorrência: cinco pedidos de pagamento simultâneos para a mesma inscrição criam um único pagamento. Também aplicou, desfez e aplicou de novo a migration de `payments`. Contra o staging real do gateway, criou um pagamento, recusou e viu a inscrição continuar pendente. Depois criou outro, aprovou e viu a inscrição confirmada. Cancelou essa inscrição e viu o pagamento reembolsado e a vaga liberada. Por fim subiu a API com um token inválido, pediu um pagamento e recebeu 502, com o pagamento gravado como `failed`. |
