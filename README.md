# API de inscrição em eventos

API HTTP para inscrição paga em eventos como workshops, cursos e encontros. O participante se inscreve, a vaga fica reservada por um prazo e a inscrição é confirmada quando o pagamento Pix é aprovado.

Os pagamentos são criados no gateway Juntos Se Faz, em ambiente de testes (staging). Cada pagamento da API corresponde a uma transação no gateway. O projeto é a minha entrega do desafio técnico para a vaga de Desenvolvedor Back-end Júnior. O objetivo é criar e consultar transações de pagamento com uma integração real ao gateway de testes, guardando no banco o estado de cada pagamento e tratando as falhas da integração. Ele roda localmente e não tem versão hospedada.

## Tecnologias

- TypeScript e NestJS 12, em projeto ESM
- Node.js 26 como runtime
- Bun como gerenciador de pacotes
- PostgreSQL 18 e a própria API em contêineres, com Docker Compose
- TypeORM 1.1, com o esquema do banco criado por migrations
- `class-validator` para validar a entrada
- `helmet` para os cabeçalhos de segurança e o `ConsoleLogger` do Nest para os logs em JSON
- `@nestjs/swagger` para o Swagger UI e `@nestjs/schedule` para a tarefa que expira reservas
- Vitest e Supertest para os testes
- oxlint e Prettier para lint e formatação

## Como executar

Pré-requisito: Docker. Para rodar a API fora do Docker ou rodar os testes, também Node.js 26 e Bun.

```bash
cp .env.example .env
```

Abra o `.env` e preencha três variáveis. A API não sobe sem elas.

- `GATEWAY_TOKEN`: o token de teste do Juntos Se Faz, que fica em "Minha conta" no site do gateway.
- `ADMIN_API_KEY` e `CLIENT_API_KEY`: as chaves de acesso da API, com pelo menos 32 caracteres e diferentes entre si. Gere cada uma com `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

### Com Docker

```bash
docker compose up -d --build
```

O comando sobe o PostgreSQL e a API. Antes de iniciar, o contêiner da API aplica as migrations pendentes. A API fica em `http://localhost:3000` e o Swagger UI em `http://localhost:3000/docs`. Para ver os logs, use `docker compose logs -f api`, e para parar tudo, `docker compose down`.

Dentro do compose, a API lê o `.env` e troca só a `DATABASE_URL`, porque ali o banco é o serviço `db`, na porta 5432.

### Sem Docker para a API

```bash
bun install
docker compose up -d db
bun run typeorm migration:run -d src/database/data-source.ts
bun run start
```

O `docker compose up -d db` sobe só o banco. Ele fica em `localhost:5433`, com usuário `postgres`, senha `postgres` e banco `events`, os mesmos valores da `DATABASE_URL` do `.env.example`. A porta é a 5433 para não disputar a 5432 com um PostgreSQL que já esteja instalado na máquina. Os dados ficam em um volume do Docker e continuam lá depois de `docker compose down`. Para apagar o banco e começar do zero, use `docker compose down -v`.

A API sobe em `http://localhost:3000`. Ela precisa do banco no ar: com o PostgreSQL parado, tenta conectar dez vezes, por cerca de 30 segundos, e encerra com erro. Se a API do Docker estiver rodando, pare-a antes com `docker compose stop api`, porque as duas usam a porta 3000.

### Variáveis de ambiente

A API lê as variáveis do arquivo `.env` e confere todas na subida. Se uma obrigatória faltar ou tiver valor inválido, a aplicação para com uma mensagem que cita o nome da variável. Uma variável definida no próprio comando vale mais que a do `.env`, e os passos 7 e 8 do roteiro de teste manual usam isso.

| Variável | Obrigatória | Padrão | Uso |
|---|---|---|---|
| `PORT` | não | `3000` | Porta HTTP da API |
| `DATABASE_URL` | sim | | Conexão com o PostgreSQL |
| `GATEWAY_BASE_URL` | sim | | URL base do gateway Juntos Se Faz |
| `GATEWAY_TOKEN` | sim | | Token Bearer do gateway. Fica só no `.env`, que está fora do git |
| `GATEWAY_TIMEOUT_MS` | não | `5000` | Tempo máximo de cada chamada ao gateway, em milissegundos |
| `RESERVATION_TTL_MINUTES` | não | `30` | Prazo da reserva de vaga, em minutos |
| `ADMIN_API_KEY` | sim | | Chave de acesso de administrador, com pelo menos 32 caracteres |
| `CLIENT_API_KEY` | sim | | Chave de acesso de cliente, com pelo menos 32 caracteres e diferente da de administrador |

Para conferir se o token funciona, sem exibi-lo no terminal:

```bash
node --env-file=.env -e "fetch(process.env.GATEWAY_BASE_URL + '/health', { headers: { Authorization: 'Bearer ' + process.env.GATEWAY_TOKEN } }).then(async r => console.log(r.status, await r.text()))"
```

A resposta esperada é `200 {"status":"ok","environment":"staging","simulated":true}`. Um `401` com `invalid_token` indica token errado.

### Migrations

O TypeORM não altera tabelas sozinho (`synchronize: false`). O esquema muda só por migrations escritas em SQL, uma por tabela (`events`, `registrations` e `payments`). Elas ficam em `src/database/migrations` e rodam pela CLI do TypeORM:

```bash
# aplica as migrations pendentes
bun run typeorm migration:run -d src/database/data-source.ts

# desfaz a última migration aplicada
bun run typeorm migration:revert -d src/database/data-source.ts
```

## Como testar

### Pelo Swagger UI

Com a API no ar, o Swagger UI fica em `http://localhost:3000/docs` e o documento OpenAPI em `http://localhost:3000/docs-json`. Os dois abrem sem chave. Antes de chamar um endpoint, clique em "Authorize", cole a `ADMIN_API_KEY` do seu `.env` e confirme: o Swagger manda a chave no cabeçalho `X-API-Key` de cada chamada e a guarda mesmo se a página for recarregada. Depois abra o endpoint, clique em "Try it out" e em "Execute". Valores de dinheiro vão em centavos (`15000` é R$ 150,00) e datas em ISO 8601.

As rotas aparecem em três grupos: `Events`, `Registrations` e `Payments`. O Swagger fica sempre ligado, porque o desafio pede o Swagger UI acessível. Em uma API de produção ele ficaria desligado ou atrás de login.

### Pelo Postman

A coleção `postman/event-registration-api.postman_collection.json` roda o roteiro abaixo inteiro, com scripts que guardam os IDs entre as requisições e conferem cada resposta. Ela também tem uma pasta com os erros principais (401, 403, 400 e 404).

1. No Postman, clique em "Import" e escolha o arquivo.
2. Abra a coleção, vá à aba "Variables" e preencha o "Current value" de `apiKey` com a `ADMIN_API_KEY` e o de `clientKey` com a `CLIENT_API_KEY`. O "Current value" fica só na sua máquina e não é sincronizado com a nuvem do Postman.
3. Clique em "Run" na coleção. A pasta "Fluxo completo" precisa rodar em ordem.

Pela linha de comando, a mesma coleção roda com o newman:

```bash
npx newman run postman/event-registration-api.postman_collection.json --env-var "apiKey=<ADMIN_API_KEY>" --env-var "clientKey=<CLIENT_API_KEY>"
```

A pasta `postman/collections/` guarda a mesma coleção no formato YAML da visão local (Local View) do Postman, com um arquivo por requisição, e o `.postman/resources.yaml` registra essa pasta no Postman. Nenhum dos dois formatos guarda as chaves: `apiKey` e `clientKey` ficam vazias no repositório.

### Roteiro de teste manual

Este roteiro passa pelo fluxo inteiro no Swagger UI, com chamadas reais ao staging do gateway. Comece clicando em "Authorize" e colando a `ADMIN_API_KEY`.

1. Em `POST /events`, crie um evento com uma vaga e início daqui a mais de 24 horas, porque o passo 6 cancela uma inscrição confirmada, o que só é permitido até 24 horas antes do evento:

   ```json
   {
     "name": "Workshop de NestJS",
     "startsAt": "2027-01-15T19:00:00Z",
     "capacity": 1,
     "priceCents": 15000
   }
   ```

   Resultado esperado: 201, com `availableSeats` igual a 1. Guarde o `id` do evento.

2. Em `POST /events/{eventId}/registrations`, inscreva um participante:

   ```json
   {
     "participantName": "Ana Souza",
     "participantEmail": "ana@example.com"
   }
   ```

   Resultado esperado: 201, com `status` igual a `pending` e `expiresAt` 30 minutos à frente. Guarde o `id` da inscrição. Em `GET /events/{id}`, `availableSeats` agora é 0.

3. Repita a inscrição com outro e-mail, como `bruno@example.com`. Resultado esperado: 409 `EVENT_SOLD_OUT`. Com `ana@example.com` de novo, a resposta é 409 `REGISTRATION_ALREADY_EXISTS`.

4. Em `POST /registrations/{id}/payments`, que não tem corpo, crie um pagamento para a inscrição. Resultado esperado: 201, com `status` igual a `pending`, `amountCents` igual a 15000, `gatewayPaymentId` começando com `payments_` e `pixCode` começando com `SIMULATED_PIX_NOT_PAYABLE_`. Recuse esse pagamento em `POST /payments/{id}/decline`: a resposta é 200, com `status` igual a `declined`, e em `GET /registrations/{id}` a inscrição segue `pending`.

5. Crie outro pagamento para a mesma inscrição e aprove-o em `POST /payments/{id}/approve`. Resultado esperado: 200, com `status` igual a `approved` e `paidAt` preenchido. Em `GET /registrations/{id}`, a inscrição está `confirmed` e lista os dois pagamentos.

6. Cancele a inscrição em `POST /registrations/{id}/cancel`. Resultado esperado: 200, com a inscrição `cancelled` e o pagamento aprovado agora `refunded`. Em `GET /events/{id}`, `availableSeats` volta a 1.

7. Pare a API e suba de novo com reserva de 1 minuto: `RESERVATION_TTL_MINUTES=1 bun run start`. Inscreva alguém no mesmo evento e crie um pagamento. Resultado esperado: assim que passa o `expiresAt`, `GET /events/{id}` mostra `availableSeats` igual a 1. Até um minuto depois, a tarefa agendada grava a inscrição e o pagamento como `expired`, e o log da API mostra `expire: HTTP 200`.

8. Pare a API e suba com um token inválido: `GATEWAY_TOKEN=invalido bun run start`. Inscreva alguém no evento e peça um pagamento. Resultado esperado: 502 `GATEWAY_ERROR`. Em `GET /registrations/{id}`, o pagamento aparece como `failed`, com `failureReason` igual a `GATEWAY_ERROR`. Depois, pare a API e suba com `bun run start` para voltar ao token do `.env`.

Os comandos dos passos 7 e 8 usam a sintaxe do bash. Outra forma é mudar o valor no `.env`, reiniciar a API e desfazer a mudança no fim.

### Testes automatizados

```bash
# testes unitários
bun run test

# testes e2e
bun run test:e2e
```

Os testes unitários não usam banco nem rede. Eles cobrem a validação das variáveis de ambiente, as transições de estado das entidades `Registration` e `Payment` (as 42 combinações de estado e transição do pagamento) e o cliente do gateway, com o `fetch` trocado por um falso.

Os testes e2e sobem a aplicação inteira com o banco local e trocam o cliente do gateway por um falso, então nenhuma chamada vai ao staging. O guard das chaves de acesso fica desligado em todos, menos no `test/auth.e2e-spec.ts`, que testa as chaves. Eles precisam do banco no ar, das migrations aplicadas e do `.env` preenchido, porque a validação das variáveis roda na subida. Cada arquivo apaga no fim o que criou. Os e2e cobrem todos os endpoints com os erros de cada um, as falhas do gateway, a expiração de reservas, o documento OpenAPI e quatro casos de concorrência: cinco inscrições simultâneas para a última vaga, cinco pedidos de pagamento simultâneos para a mesma inscrição, aprovação e recusa ao mesmo tempo e cancelamento e aprovação ao mesmo tempo.

Não rode os e2e com a API no ar, nem a do Docker (`docker compose stop api` para parar). A tarefa de expiração da API usa o mesmo banco e pode mudar linhas que os testes criaram.

## Regras de negócio

O domínio tem três entidades:

- `Event` (evento): nome, data e hora de início, lotação e preço em centavos.
- `Registration` (inscrição): pertence a um evento e guarda nome e e-mail do participante, o preço do evento no momento da inscrição e o prazo da reserva (`expiresAt`). Não existe tabela de participantes.
- `Payment` (pagamento): pertence a uma inscrição. Uma inscrição pode ter vários pagamentos, um por tentativa.

Regras:

1. A vaga é reservada quando a inscrição é criada. Ocupam vaga as inscrições `confirmed` e as `pending` dentro do prazo. Sem vaga, a inscrição é recusada.
2. A reserva vale por `RESERVATION_TTL_MINUTES` (padrão: 30 minutos). Vencido o prazo, a vaga é liberada na hora, e uma tarefa agendada, que roda a cada minuto, grava a inscrição e o pagamento pendente dela como `expired`.
3. Pagamento aprovado confirma a inscrição.
4. Pagamento recusado ou com falha deixa a inscrição pendente, e ela aceita um novo pagamento enquanto a reserva estiver no prazo.
5. Cada inscrição tem no máximo um pagamento pendente por vez. Inscrição que não está pendente não aceita pagamento.
6. Cancelar uma inscrição pendente cancela o pagamento pendente, se houver, e libera a vaga.
7. Uma inscrição confirmada só pode ser cancelada até 24 horas antes do início do evento, com reembolso integral e liberação da vaga.
8. Um e-mail só pode ter uma inscrição ativa (`confirmed`, ou `pending` dentro do prazo) por evento. O e-mail é gravado em minúsculas.
9. O pagamento cobra o preço gravado na inscrição.
10. Evento que já começou não aceita inscrição nem criação de pagamento. A aprovação confere só o prazo da reserva, então uma inscrição feita pouco antes do início ainda pode ser confirmada depois que o evento começa.
11. A única forma de pagamento é Pix.

A entrada é validada na borda da API. No evento, o nome é obrigatório, a lotação é um inteiro maior ou igual a 1, o preço é um inteiro maior que zero e o início precisa estar no futuro. Na inscrição, o nome é obrigatório e o e-mail precisa ser válido. Campos que o endpoint não declara são recusados com 400.

Ficam fora do projeto: eventos gratuitos, edição e exclusão de eventos, lista de espera, lotes, cupons, reembolso parcial, transferência de inscrição, check-in e envio de e-mails.

## Endpoints

| Método | Rota | O que faz | Chave | Sucesso | Erros |
|---|---|---|---|---|---|
| POST | `/events` | Cria um evento | admin | 201 | 400, 401, 403 |
| GET | `/events` | Lista os eventos, do início mais próximo ao mais distante | qualquer | 200 | 401 |
| GET | `/events/{id}` | Consulta um evento | qualquer | 200 | 400, 401, 404 |
| POST | `/events/{eventId}/registrations` | Cria a inscrição e reserva a vaga | qualquer | 201 | 400, 401, 404, 409 |
| GET | `/registrations/{id}` | Consulta a inscrição com os pagamentos dela | qualquer | 200 | 400, 401, 404 |
| POST | `/registrations/{id}/cancel` | Cancela a inscrição, com reembolso se estiver confirmada | qualquer | 200 | 400, 401, 404, 409, 502, 504 |
| POST | `/registrations/{id}/payments` | Cria um pagamento Pix para a inscrição | qualquer | 201 | 400, 401, 404, 409, 502, 504 |
| GET | `/payments` | Lista o histórico de pagamentos, com filtros e paginação | admin | 200 | 400, 401, 403 |
| GET | `/payments/{id}` | Consulta um pagamento | qualquer | 200 | 400, 401, 404 |
| POST | `/payments/{id}/approve` | Aprova o pagamento no gateway e confirma a inscrição | admin | 200 | 400, 401, 403, 404, 409, 502, 504 |
| POST | `/payments/{id}/decline` | Recusa o pagamento no gateway | admin | 200 | 400, 401, 403, 404, 409, 502, 504 |

As respostas de evento trazem `availableSeats`, as vagas livres no momento.

`GET /payments` devolve `{ items, total, limit, offset }`, do pagamento mais recente para o mais antigo. Os filtros são opcionais e se combinam: `status`, `eventId`, `registrationId`, `createdFrom` (inclusive) e `createdTo` (exclusive). A paginação usa `limit` (de 1 a 100, padrão 20) e `offset` (padrão 0), e `total` conta todos os pagamentos que atendem aos filtros. Exemplo: `GET /payments?eventId={id}&status=approved&limit=10`.

Toda rota com ID devolve 400 quando o valor não é um UUID. As rotas `POST` de pagamento e de cancelamento não têm corpo. O JSON usa `camelCase`, dinheiro em centavos inteiros e datas em ISO 8601.

## Autenticação e autorização

Toda rota pede o cabeçalho `X-API-Key`. Só o Swagger UI (`/docs`) e o documento OpenAPI (`/docs-json`) ficam abertos. Há duas chaves, definidas no `.env`:

- `ADMIN_API_KEY` pode tudo. É a chave do organizador e do sistema que recebe os avisos do gateway.
- `CLIENT_API_KEY` é a chave do aplicativo usado pelos participantes. Ela inscreve, paga, consulta e cancela, mas recebe 403 `ADMIN_KEY_REQUIRED` ao criar evento, ao listar o histórico de pagamentos e ao aprovar ou recusar pagamento. O histórico mostra os pagamentos de todos os participantes. Aprovar e recusar fazem o papel do aviso do gateway, e um participante que as chamasse poderia aprovar o próprio pagamento.

Sem a chave, ou com uma chave que não existe, a resposta é 401 `INVALID_API_KEY`. A conferência é feita por um guard global (`src/common/auth/api-key.guard.ts`) antes da validação da entrada, então a chave cliente recebe 403 em `approve` mesmo com um ID que não existe. As rotas só de administrador levam o decorator `@AdminOnly()`.

O guard compara o SHA-256 da chave recebida com o de cada chave configurada usando `timingSafeEqual`, para que o tempo da resposta não indique quantos caracteres batem. A subida da API recusa chaves com menos de 32 caracteres ou iguais entre si. As chaves não aparecem nos logs.

## Arquitetura

O código é dividido em módulos por domínio: `events`, `registrations`, `payments` e `gateway`. Cada um tem controller, service e acesso a dados, menos o `gateway`, que é só o cliente HTTP do Juntos Se Faz.

```mermaid
flowchart LR
    client["Cliente HTTP ou Swagger UI"]

    subgraph api["API NestJS"]
        registrations["RegistrationsModule"]
        payments["PaymentsModule"]
        events["EventsModule"]
        gateway["GatewayModule"]
    end

    db[("PostgreSQL")]
    jsf["Juntos Se Faz staging"]

    client -->|HTTP JSON| api
    registrations --> events
    registrations --> payments
    payments --> gateway
    events -->|TypeORM| db
    registrations -->|TypeORM| db
    payments -->|TypeORM| db
    gateway -->|HTTPS com token Bearer| jsf
```

| Módulo | Responsabilidade | Depende de |
|---|---|---|
| `events` | Criar e consultar eventos e calcular as vagas disponíveis | nenhum módulo |
| `registrations` | Reservar vaga, consultar, cancelar e expirar inscrições | `events` e `payments` |
| `payments` | Criar, consultar, listar, aprovar, recusar, cancelar, reembolsar e expirar pagamentos | `gateway` |
| `gateway` | Chamar o Juntos Se Faz com timeout e traduzir as falhas em erros da API | nenhum módulo |

As dependências têm uma direção só: `registrations` usa `events` e `payments`, e `payments` usa `gateway`. Quando `events` precisa contar inscrições, ou `payments` precisa ler a inscrição e o evento, o módulo registra o repositório da entidade com `TypeOrmModule.forFeature`, sem importar o outro módulo. Assim não há dependência circular nem `forwardRef`. Só o módulo `gateway` faz chamadas HTTP externas.

Dentro de cada módulo:

| Camada | Faz | Não faz |
|---|---|---|
| Controller | Rotas, DTOs e anotações do Swagger | Regra de negócio |
| Service | Regras de negócio, transações e chamadas ao gateway | Detalhes de HTTP |
| Entity | Dados e transições de estado (`registration.confirm()`, `payment.approve()` etc.) | Acesso ao banco ou a outros módulos |
| DTO | Validação da entrada e formato da saída | Lógica |

As respostas sempre passam por um DTO de saída, que escolhe campo a campo o que sai. As transições de estado ficam nas entidades, então cada regra de transição existe em um lugar só e tem teste unitário sem banco.

```
src/
├── main.ts                 # sobe a API e serve o Swagger UI em /docs
├── openapi.ts              # monta o documento OpenAPI
├── app.module.ts           # módulo raiz: configuração, banco, agendador, pipe e filtro globais
├── config/                 # validação das variáveis de ambiente
├── common/                 # DomainError, filtro global de erros, ValidationPipe, DTO de erro,
│                           # guard das chaves de acesso e log de requisições
├── database/               # data source da CLI e migrations
├── events/                 # controller, service, entidade e DTOs
├── registrations/          # controller, service, entidade, DTOs e tarefa de expiração
├── payments/               # controller, service, entidade e DTOs
└── gateway/                # cliente HTTP do Juntos Se Faz e seus erros
test/                       # testes e2e
postman/                    # coleção do Postman com o roteiro de teste
```

Os testes unitários ficam ao lado do código, em arquivos `*.spec.ts`.

### Modelo de dados

```mermaid
erDiagram
    events ||--o{ registrations : "recebe"
    registrations ||--o{ payments : "tem tentativas"

    events {
        uuid id PK
        varchar name
        timestamptz starts_at
        int capacity
        int price_cents
        timestamptz created_at
        timestamptz updated_at
    }

    registrations {
        uuid id PK
        uuid event_id FK
        varchar participant_name
        varchar participant_email
        int price_cents
        varchar status
        timestamptz expires_at
        timestamptz confirmed_at
        timestamptz cancelled_at
        timestamptz created_at
        timestamptz updated_at
    }

    payments {
        uuid id PK
        uuid registration_id FK
        int amount_cents
        varchar method
        varchar status
        varchar gateway_payment_id
        text pix_code
        varchar failure_reason
        timestamptz paid_at
        timestamptz refunded_at
        timestamptz created_at
        timestamptz updated_at
    }
```

- As chaves são UUID, para não expor IDs sequenciais na API.
- Dinheiro é inteiro em centavos (`price_cents`, `amount_cents`).
- Datas são `timestamptz`, e a API recebe e devolve ISO 8601.
- Os estados ficam em colunas de texto com restrição `CHECK` listando os valores válidos. Lotação, preço e valor também têm `CHECK`.
- `registrations.price_cents` é uma cópia do preço do evento no momento da inscrição.
- Podem ficar vazios `confirmed_at`, `cancelled_at`, `gateway_payment_id`, `pix_code`, `failure_reason`, `paid_at` e `refunded_at`, que só são preenchidos quando o estado correspondente acontece. As outras colunas são obrigatórias.
- Há índices em `registrations (event_id, status)`, `payments (registration_id)` e `payments (status)`. Um índice único parcial em `payments (registration_id) WHERE status = 'pending'` garante no banco a regra de um pagamento pendente por inscrição.
- As chaves estrangeiras usam `ON DELETE RESTRICT`. A API não apaga nada: os registros mudam de estado.

### Máquinas de estado

Inscrição (`Registration`):

```mermaid
stateDiagram-v2
    [*] --> pending: inscrição criada, vaga reservada
    pending --> confirmed: pagamento aprovado
    pending --> expired: prazo da reserva venceu
    pending --> cancelled: participante desistiu
    confirmed --> cancelled: cancelada com reembolso até 24h antes
    expired --> [*]
    cancelled --> [*]
```

Pagamento (`Payment`):

```mermaid
stateDiagram-v2
    [*] --> pending: pagamento criado
    pending --> approved: aprovado no gateway
    pending --> declined: recusado no gateway
    pending --> failed: falha na criação no gateway
    pending --> cancelled: inscrição cancelada
    pending --> expired: reserva vencida
    approved --> refunded: inscrição confirmada foi cancelada
    declined --> [*]
    failed --> [*]
    cancelled --> [*]
    expired --> [*]
    refunded --> [*]
```

Cada transição é um método da entidade. Uma transição fora desses diagramas lança um `DomainError` e vira HTTP 409, sem alterar dados.

### Expiração de reservas

A contagem de vagas ocupadas só considera inscrições `confirmed` e inscrições `pending` com `expires_at` no futuro. Uma reserva vencida libera a vaga na hora, antes mesmo de o status mudar. Criar, aprovar e recusar pagamento conferem o prazo e devolvem 409 `RESERVATION_EXPIRED` se ele venceu.

O status muda por uma tarefa agendada com `@nestjs/schedule`, que roda a cada minuto. Ela marca como `expired` as inscrições pendentes vencidas e depois expira no gateway os pagamentos pendentes delas. Cada inscrição e cada pagamento têm a própria transação. Se a chamada de expiração ao gateway falhar, a inscrição expira mesmo assim e o pagamento continua pendente até a execução seguinte tentar de novo.

### Concorrência

- A criação de inscrição trava a linha do evento (`SELECT ... FOR UPDATE`) antes de contar as vagas e conferir o e-mail. Inscrições do mesmo evento esperam a vez, e duas pessoas nunca ficam com a última vaga.
- Toda operação sobre pagamento e o cancelamento de inscrição começam travando a linha da inscrição. Aprovar e cancelar a mesma inscrição ao mesmo tempo, por exemplo, nunca se cruzam.
- Em aprovar, recusar, cancelar e reembolsar, a chamada ao gateway acontece dentro da transação, com a trava aberta. Se o gateway falhar, a transação é desfeita e nada muda. A trava fica presa durante a chamada HTTP, e o timeout do gateway limita esse tempo.
- A criação de pagamento é a exceção e tem três etapas. Uma transação trava a inscrição, valida e grava o pagamento `pending`. A chamada ao gateway acontece fora da transação. Por fim, outra transação grava o resultado: o ID e o código Pix do gateway, ou `failed` em caso de falha. Assim a tentativa com falha fica registrada. A resposta mostra o pagamento como ficou gravado, porque um cancelamento ou uma expiração pode tê-lo encerrado durante a chamada.

## Gateway e fluxo de pagamento

O gateway escolhido é o [Juntos Se Faz](https://www.juntosefaz.com.br/gateway/docs), no ambiente de staging. A URL base é `https://www.juntosefaz.com.br/gateway/api/v1`, a autenticação usa o cabeçalho `Authorization: Bearer` com o token e o limite é de 120 requisições por minuto por IP.

O staging é um simulador. Ele não grava nada: consultar um pagamento devolve o `id` enviado, sempre com status `pending`. Qualquer ID é aceito, nenhuma transição é validada e o `pix_code` devolvido não pode ser pago. Ele também não envia webhooks.

Isso definiu três decisões da integração:

- O banco da API é a fonte da verdade. As consultas (`GET`) leem do PostgreSQL e nunca chamam o gateway, que responderia `pending` para tudo.
- A validação é da API. Como o gateway aceita qualquer transição, o estado, o prazo e o valor são conferidos antes de cada chamada.
- Os endpoints `approve` e `decline` fazem o papel da notificação que um gateway real mandaria quando o pagamento é aprovado ou recusado. No staging não há pagador nem webhook, então a API não tem receptor de webhooks.

Na criação, a API manda ao gateway o valor convertido de centavos para reais, `currency: BRL`, `method: pix` e o ID do pagamento da API como `reference`. A resposta do gateway também é conferida: a criação precisa trazer `id`, `pix_code` e status `pending`, e cada ação precisa trazer o status correspondente (`approved` para `approve`, por exemplo).

| Operação na API | Chamada ao gateway | Resultado gravado após sucesso |
|---|---|---|
| Criar pagamento | `POST /payments` | Pagamento `pending`, com `gatewayPaymentId` e `pixCode` |
| Aprovar pagamento | `POST /payments/{gid}/approve` | Pagamento `approved` e inscrição `confirmed` |
| Recusar pagamento | `POST /payments/{gid}/decline` | Pagamento `declined`; a inscrição segue `pending` |
| Cancelar inscrição pendente | `POST /payments/{gid}/cancel`, se houver pagamento pendente | Pagamento `cancelled` e inscrição `cancelled` |
| Cancelar inscrição confirmada | `POST /payments/{gid}/refund` | Pagamento `refunded` e inscrição `cancelled` |
| Expirar reserva (tarefa agendada) | `POST /payments/{gid}/expire`, se houver pagamento pendente | Pagamento `expired`; a inscrição já foi gravada como `expired` |

`{gid}` é o `gatewayPaymentId`. Um pagamento fica pendente sem `gatewayPaymentId` enquanto a criação espera o gateway, e assim continua se o processo cair nesse meio-tempo. Para a API, essa cobrança não existe no gateway: recusar, cancelar e expirar mudam só o estado local, e aprovar devolve 409 `PAYMENT_NOT_PENDING`.

### Falhas do gateway

| Situação | Resposta da API |
|---|---|
| O gateway não respondeu dentro de `GATEWAY_TIMEOUT_MS` | 504 `GATEWAY_TIMEOUT` |
| Erro de rede, status HTTP de erro (como 401, 429 ou 503), corpo que não é JSON ou resposta fora do esperado | 502 `GATEWAY_ERROR` |

O que fica gravado depende da operação:

- Na criação, o pagamento passa a `failed`, com o código do erro em `failureReason`. A inscrição segue `pending` e aceita um novo pagamento.
- Em aprovar, recusar, cancelar e reembolsar, a transação é desfeita e nada muda.
- Na expiração, a inscrição expira e o pagamento fica pendente até a próxima execução da tarefa.

A resposta ao cliente nunca repassa o corpo de erro do gateway nem o token. O log registra a operação e o status HTTP, como `create: HTTP 201`, sem o token e sem o corpo da resposta.

### Fluxo principal: inscrição, pagamento e aprovação

```mermaid
sequenceDiagram
    autonumber
    actor C as Cliente
    participant R as Registrations
    participant P as Payments
    participant G as GatewayClient
    participant J as Juntos Se Faz
    participant DB as PostgreSQL

    C->>R: POST /events/{eventId}/registrations
    R->>DB: trava o evento, confere início, e-mail e vagas
    R->>DB: insere inscrição pending com expires_at
    R-->>C: 201 inscrição pending

    C->>P: POST /registrations/{id}/payments
    P->>DB: trava a inscrição, valida e insere pagamento pending
    Note over P,DB: a transação termina antes da chamada ao gateway
    P->>G: createPixPayment
    G->>J: POST /payments
    alt gateway respondeu como esperado
        J-->>G: 201 com id e pix_code
        G-->>P: id e pixCode
        P->>DB: trava a inscrição e grava gateway_payment_id e pix_code
        P-->>C: 201 pagamento como está gravado
    else tempo esgotado ou erro
        G-->>P: GatewayError
        P->>DB: grava failed, se o pagamento ainda estiver pending
        P-->>C: 502 ou 504
    end

    C->>P: POST /payments/{id}/approve
    P->>DB: trava a inscrição e relê o pagamento
    P->>P: confere pagamento pending, ID do gateway e reserva no prazo
    P->>G: approve
    G->>J: POST /payments/{gid}/approve
    J-->>G: 200 approved
    G-->>P: sucesso
    P->>DB: pagamento approved e inscrição confirmed
    P-->>C: 200 pagamento approved
```

### Fluxo de cancelamento

```mermaid
sequenceDiagram
    autonumber
    actor C as Cliente
    participant R as Registrations
    participant P as Payments
    participant G as GatewayClient
    participant J as Juntos Se Faz
    participant DB as PostgreSQL

    C->>R: POST /registrations/{id}/cancel
    R->>DB: trava a inscrição e carrega o evento
    alt inscrição pending
        R->>P: cancelPending
        opt existe pagamento pending
            P->>G: cancel, se o pagamento tem ID do gateway
            G->>J: POST /payments/{gid}/cancel
            J-->>G: 200 cancelled
            P->>DB: pagamento cancelled
        end
        R->>DB: inscrição cancelled
        R-->>C: 200 inscrição cancelled
    else confirmed e faltam 24 horas ou mais
        R->>P: refundApproved
        P->>G: refund
        G->>J: POST /payments/{gid}/refund
        J-->>G: 200 refunded
        P->>DB: pagamento refunded
        R->>DB: inscrição cancelled
        R-->>C: 200 inscrição cancelled
    else confirmed e faltam menos de 24 horas
        R-->>C: 409 CANCELLATION_DEADLINE_PASSED
    else expired ou cancelled
        R-->>C: 409 REGISTRATION_NOT_PENDING
    end
```

## Logs e cabeçalhos de segurança

A API escreve os logs em JSON na saída padrão, uma linha por evento, com `level`, `timestamp`, `context` e `message`. Cada requisição gera uma linha com contexto `HTTP` quando a resposta termina:

```json
{"level":"log","pid":1,"timestamp":1796425377119,"message":{"method":"GET","path":"/payments","statusCode":200,"durationMs":13},"context":"HTTP"}
```

Essa linha não traz query string, corpo nem cabeçalhos, porque eles podem ter o e-mail do participante ou a chave de acesso. As chamadas ao gateway geram linhas com contexto `GatewayClient`, como `create: HTTP 201`, também sem o token e sem o corpo da resposta. Erros inesperados saem com a pilha no log, e o cliente recebe só a mensagem genérica do `INTERNAL_ERROR`.

O `helmet` põe cabeçalhos de segurança em toda resposta, entre eles `X-Content-Type-Options: nosniff`, `Content-Security-Policy` e `Strict-Transport-Security`. A diretiva `upgrade-insecure-requests` fica desligada: com ela, o Swagger UI acessado por http fora de `localhost` pediria os próprios arquivos por https e não carregaria.

## Formato de erro

Toda resposta de erro tem o mesmo formato, produzido por um filtro global:

```json
{
  "statusCode": 409,
  "code": "EVENT_SOLD_OUT",
  "message": "Não há vagas disponíveis para este evento.",
  "details": []
}
```

Os erros de negócio são um `DomainError` com um código. A tabela de código para status HTTP fica em `src/common/errors/domain.error.ts`, e as entidades não conhecem HTTP.

| HTTP | Código | Quando |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Corpo inválido (os campos recusados vão em `details`), campo não declarado ou ID que não é UUID |
| 404 | `EVENT_NOT_FOUND`, `REGISTRATION_NOT_FOUND`, `PAYMENT_NOT_FOUND` | Não existe registro com o ID informado |
| 404 | `NOT_FOUND` | Rota inexistente |
| 409 | `EVENT_SOLD_OUT` | O evento não tem vaga |
| 409 | `EVENT_ALREADY_STARTED` | Inscrição ou criação de pagamento em evento que já começou |
| 409 | `REGISTRATION_ALREADY_EXISTS` | O e-mail já tem inscrição ativa no evento |
| 409 | `REGISTRATION_NOT_PENDING` | A inscrição não está pendente para receber, aprovar ou recusar pagamento, ou já foi cancelada ou expirou |
| 409 | `RESERVATION_EXPIRED` | O prazo da reserva venceu |
| 409 | `PAYMENT_ALREADY_PENDING` | A inscrição já tem um pagamento pendente |
| 409 | `PAYMENT_NOT_PENDING` | O pagamento não está pendente ou ainda não foi registrado no gateway |
| 409 | `PAYMENT_NOT_APPROVED` | Cancelamento de inscrição confirmada sem pagamento aprovado para reembolsar |
| 409 | `CANCELLATION_DEADLINE_PASSED` | Cancelamento de inscrição confirmada a menos de 24 horas do início do evento |
| 502 | `GATEWAY_ERROR` | O gateway falhou ou respondeu fora do esperado |
| 504 | `GATEWAY_TIMEOUT` | O gateway não respondeu a tempo |
| 401 | `INVALID_API_KEY` | Cabeçalho `X-API-Key` ausente ou com chave que não existe |
| 403 | `ADMIN_KEY_REQUIRED` | A chave cliente chamou uma rota só de administrador |
| 500 | `INTERNAL_ERROR` | Erro inesperado. A resposta não traz detalhes internos |

## Decisões e alternativas descartadas

| Decisão | Alternativa descartada | Motivo |
|---|---|---|
| A inscrição é a raiz: `registrations` orquestra e `payments` executa | Dependência circular entre os dois módulos | Evita `forwardRef` e import circular em ESM |
| Transições de estado nas entidades | Regras espalhadas nos services | Cada regra fica em um lugar só e tem teste sem banco |
| Erros de negócio como `DomainError` com tabela de código para status | Exceções HTTP lançadas nos services e entidades | A entidade não conhece HTTP e a tabela de códigos fica em um arquivo |
| Vaga liberada pela consulta, status atualizado por tarefa agendada | Expirar só quando alguém acessa a inscrição | A vaga volta na hora e o status não depende de uma consulta |
| Chamada ao gateway dentro da transação, com a trava aberta | Chamar o gateway fora da transação | Se o gateway falha, nada é gravado e não há o que desfazer. O custo é segurar a trava durante a chamada, por no máximo o timeout |
| DTOs com `class-validator` | Standard Schema (Zod) | Integração direta com o Swagger |
| `fetch` nativo com `AbortSignal.timeout` | Biblioteca HTTP externa | Menos dependências, e o cliente fica fácil de simular nos testes |
| Dinheiro em centavos inteiros | Decimal ou ponto flutuante | Evita erro de arredondamento |
| Endpoints `approve` e `decline` | Receptor de webhooks | O staging não tem pagador e não envia webhooks, então não haveria o que receber |
| Guard próprio com duas chaves fixas no ambiente | `@nestjs/authentication` e `@nestjs/authorization` | Os pacotes oficiais servem para chaves emitidas e guardadas em banco e para políticas por usuário. Duas chaves e dois papéis cabem em um guard de 70 linhas, sem duas dependências novas |

## Limitações conhecidas

- As chaves de acesso identificam o aplicativo, não a pessoa. A chave cliente consulta qualquer inscrição ou pagamento cujo ID conheça. Separar os dados por participante exigiria login de participante, que está fora do escopo.
- As chamadas ao gateway não têm nova tentativa automática, porque os `POST` do gateway não são idempotentes. Uma nova tentativa poderia criar uma segunda cobrança.
- O limite exato de 24 horas da regra de cancelamento não tem teste automatizado.

## API hospedada

Não há versão hospedada. A API roda localmente, pelos passos de "Como executar".

## Como o projeto foi desenvolvido

Antes de escrever código, fechei o escopo, as regras de negócio, o desenho da arquitetura e um roteiro em fases. Os diagramas deste README vêm desse desenho e foram corrigidos sempre que o código mudou.

O roteiro pôs os requisitos mínimos na frente, nesta ordem:

1. Base do projeto: variáveis de ambiente validadas, banco com migrations, validação de entrada, formato de erro e Swagger UI.
2. Eventos.
3. Inscrições, com a reserva de vaga.
4. Cliente do gateway, testado contra o staging antes de qualquer regra de pagamento depender dele.
5. Pagamentos, cancelamento com reembolso e expiração de reservas.
6. Revisão do Swagger, README e um teste do zero em um clone novo do repositório.

Os testes foram escritos junto com cada módulo. Os outros diferenciais vieram depois do mínimo, um de cada vez: Docker da API, histórico de pagamentos com filtros, logs em JSON e chaves de acesso. Ficaram de fora o deploy e o receptor de webhooks, este porque o staging do gateway não envia webhooks.

Cada item do roteiro virou um commit pequeno em Conventional Commits, e a documentação de cada parte entrou em um commit `docs:` logo depois. O histórico do git segue a ordem acima.

## Uso de inteligência artificial

Uso o Claude Code, da Anthropic. A estrutura inicial do projeto veio do `nest new`, sem IA.

Do módulo de eventos em diante, o trabalho foi dividido em tarefas. Em cada tarefa, uma execução da ferramenta escreveu o código e os testes, e outra execução, separada, revisou o resultado contra os requisitos da tarefa. Três achados dessas revisões viraram commits de correção: `fix(payments): return stored payment after gateway call`, `fix(payments): lock registration when storing gateway result` e `fix(payments): check reservation before declining`.

| Etapa | O que foi feito com IA | Como foi revisado e testado |
|---|---|---|
| Definição de escopo e regras de domínio | Organização dos requisitos do desafio e das regras de negócio (entidades, estados e transições) antes de escrever código. | Comparei cada requisito e regra com o enunciado do desafio. |
| README inicial | Redação do texto, a partir de decisões que tomei respondendo a perguntas da ferramenta. | Revisei o texto e conferi que os comandos de instalação, execução e testes funcionam na minha máquina. |
| Configuração por variáveis de ambiente | `.env.example`, validação das variáveis na subida (`src/config/env.validation.ts`) e os testes dela. | Rodei os testes unitários e o e2e, subi a API com e sem `.env` para ver a subida falhar citando as variáveis que faltam, e chamei `GET /health` do gateway com o token real (resposta 200). |
| Docker Compose do banco | Explicação de cada linha do `compose.yaml`, que escrevi à mão, diagnóstico de um mapeamento de porta errado e redação do trecho deste README sobre o banco. | Subi o contêiner, consultei a versão do banco com `psql` dentro dele e conferi a porta publicada com `docker compose port db 5432`. |
| Conexão com o banco e migrations | Passo a passo e explicação da configuração do TypeORM (`TypeOrmModule.forRootAsync`, `src/database/data-source.ts` e o script `typeorm`), que escrevi à mão. Antes, a ferramenta testou a CLI de migrations em ESM no Node 26 em uma pasta descartável, e depois conferiu cada passo meu. Também redigiu o trecho deste README sobre migrations. | Subi a API e vi a conexão no log, rodei lint, build e os testes unitários e e2e, e criei, apliquei e desfiz uma migration vazia pela CLI. Com o banco parado, a API encerra com erro depois de dez tentativas. |
| Validação de entrada e formato de erro | A ferramenta propôs o código do filtro global de erros (`src/common/filters/http-error.filter.ts`) e da configuração do `ValidationPipe` (`src/common/validation.pipe.ts`), depois de testá-lo em uma cópia descartável do projeto, e explicou cada parte. Digitei os dois arquivos à mão. A ferramenta escreveu o teste e2e (`test/errors.e2e-spec.ts`) e o registro dos dois no `AppModule`. | Rodei lint, build e os testes. Os e2e cobrem corpo inválido (400 com a lista de campos), campo não declarado (400), rota inexistente (404) e erro inesperado (500, sem expor a mensagem interna). |
| Swagger UI | A ferramenta consultou a documentação atual do `@nestjs/swagger`, propôs o trecho do `src/main.ts` que serve a UI em `/docs` e explicou cada linha. Eu editei o arquivo e fiz o commit. A ferramenta também redigiu o trecho deste README sobre o Swagger. | Com a API no ar, a ferramenta chamou `/docs` e `/docs-json`: os dois responderam 200, e o JSON traz o título da API. Lint, formatação e os testes unitários e e2e passaram. |
| Módulo de eventos | A entidade `Event` e a migration da tabela `events` foram digitadas por mim. A ferramenta escreveu os DTOs, o service, o controller, o módulo e os testes e2e (`test/events.e2e-spec.ts`), depois de testar o código em uma cópia descartável do projeto. | A ferramenta rodou lint, build e os testes unitários e e2e, e aplicou, desfez e aplicou de novo a migration. Com a API no ar, chamou os endpoints: criação (201), consulta (200), listagem (200), lotação 0 (400, com o campo em `details`), ID desconhecido (404 `EVENT_NOT_FOUND`) e ID que não é UUID (400). |
| Módulo de inscrições | A ferramenta escreveu os erros de domínio (`DomainError` e a tabela de códigos), a entidade `Registration` e a migration da tabela `registrations`, a criação da inscrição com reserva de vaga, a consulta da inscrição, o campo `availableSeats` nas respostas de evento e os testes. | A ferramenta rodou lint, build, os testes unitários (transições de estado da entidade, sem banco) e os e2e, e aplicou, desfez e aplicou de novo a migration. Um e2e manda cinco requisições simultâneas para a última vaga: uma recebe 201 e quatro recebem 409. Com a trava de linha removida de propósito, esse teste falha. Com a API no ar, a ferramenta seguiu os passos 1 a 3 do roteiro manual e viu os resultados esperados. |
| Cliente do gateway | A ferramenta conferiu na documentação oficial do Juntos Se Faz as seis chamadas que o projeto usa e escreveu o módulo `gateway`: o cliente HTTP com timeout, a conversão das falhas em `GATEWAY_TIMEOUT` e `GATEWAY_ERROR` e os testes unitários. | A ferramenta comparou as seis chamadas com a página da documentação oficial e não achou diferença. Os 17 testes unitários trocam o `fetch` por um falso e não usam a rede. Um deles prova que o token e o corpo da resposta do gateway não chegam à mensagem de erro nem ao log, e falha quando um vazamento é posto de propósito. Pelo cliente compilado, a ferramenta chamou o staging real: criou um pagamento Pix (201) e chamou `approve`, `decline`, `cancel`, `refund` e `expire` (200 em cada). Um token inválido deu `GATEWAY_ERROR` e um timeout de 1 ms deu `GATEWAY_TIMEOUT`. |
| Pagamentos, cancelamento e expiração | A ferramenta escreveu a entidade `Payment` e a migration da tabela `payments`, a criação e a consulta de pagamento, a aprovação e a recusa, o cancelamento de inscrição com reembolso, a tarefa agendada que expira as reservas e os testes e2e de cada parte, com o gateway trocado por um falso. | A ferramenta rodou lint, build, os testes unitários (as 42 combinações de estado e transição do pagamento) e os e2e, e aplicou, desfez e aplicou de novo a migration. Os e2e de concorrência mostram que cinco pedidos de pagamento simultâneos criam um pagamento só, que aprovar e recusar ao mesmo tempo deixa um vencedor só e que cancelar e aprovar ao mesmo tempo termina em estado consistente. Cada um falha quando a proteção dele é removida de propósito. Com a API ligada ao staging real, a ferramenta seguiu os 8 passos do roteiro manual e viu o resultado esperado em cada um, inclusive `expire: HTTP 200` do gateway no passo 7 e o 502 com o pagamento `failed` no passo 8. |
| Fechamento: Swagger e README | A ferramenta removeu a rota de exemplo `GET /` e os testes dela, revisou os exemplos e as respostas de erro do Swagger, separou a montagem do documento OpenAPI em `src/openapi.ts`, escreveu um teste e2e sobre esse documento e escreveu este README. | O teste e2e lê o documento OpenAPI e confere as dez rotas, o resumo de cada uma, o conjunto exato de códigos de status de cada rota e um exemplo em toda resposta de erro. Com a API no ar, `/docs` e `/docs-json` responderam 200, com dez operações e sem a rota de exemplo. Para este README, a ferramenta rodou os comandos na ordem em que aparecem: `bun install`, `docker compose up -d`, `migration:run` (nenhuma pendente), a subida da API em outra porta, a conferência do token (200), os 8 passos do roteiro manual contra o staging real, com o resultado esperado em cada um, e os testes unitários (75) e e2e (89), todos passando. Ficaram de fora `cp .env.example .env`, porque o `.env` já existia, e `migration:revert`, que apagaria a tabela `payments` com os dados locais. Os seis diagramas Mermaid foram renderizados sem erro com o `mermaid-cli`. |
| Docker da API | A ferramenta escreveu o `Dockerfile` (build em etapas: Bun instala as dependências e o Node compila e roda), o `.dockerignore`, o serviço `api` e o healthcheck do banco no `compose.yaml`, o glob de migrations do `src/database/data-source.ts`, que agora acha os `.js` compilados em `dist/`, e o `enableShutdownHooks` do `src/main.ts`. | A ferramenta subiu a imagem em um projeto do compose separado, com banco vazio: o contêiner aplicou as três migrations, `/docs` respondeu 200, um evento foi criado e um pagamento Pix real foi criado no staging de dentro do contêiner. O `docker compose stop` encerrou a API em 1 segundo. Os testes unitários e e2e continuaram passando. |
| Histórico e filtros de pagamentos | A ferramenta escreveu a rota `GET /payments`, com os filtros `status`, `eventId`, `registrationId`, `createdFrom` e `createdTo` e a paginação por `limit` e `offset` (`src/payments/dto/list-payments-query.dto.ts`, `src/payments/dto/payment-list-response.dto.ts` e `PaymentsService.findAll`), a documentação no Swagger e o teste e2e `test/payment-history.e2e-spec.ts`. | O e2e cria um evento com um pagamento recusado e outro pendente e confere a ordem, cada filtro, a paginação com o total e o 400 para status desconhecido, `limit` acima de 100, `offset` negativo, ID que não é UUID, data inválida e parâmetro não declarado. O teste do OpenAPI passou a exigir a rota nova com os códigos 200 e 400, e a mensagem do exemplo de 400 no Swagger foi conferida contra a mensagem real do `class-validator`. |
| Logs estruturados e cabeçalhos de segurança | A ferramenta ligou o `ConsoleLogger` do Nest em modo JSON, escreveu o middleware que registra cada requisição (`src/common/request-logger.middleware.ts`) e o teste unitário dele, e adicionou o `helmet` em `src/main.ts`, sem a diretiva `upgrade-insecure-requests`. | O teste unitário confere os campos da linha de log e que um cabeçalho com a chave de acesso não aparece nela. Com a API compilada no ar, a ferramenta conferiu as linhas JSON no terminal, os cabeçalhos `Content-Security-Policy` e `X-Content-Type-Options` na resposta de `/docs` e que o HTML do Swagger UI só carrega scripts do próprio servidor, o que a política permite. |
| Autenticação e autorização | A ferramenta escreveu o guard global das chaves de acesso (`src/common/auth/api-key.guard.ts`), os decorators `@ApiKeyAuth()` e `@AdminOnly()`, que também documentam o 401 e o 403 no Swagger, o esquema `X-API-Key` no documento OpenAPI, a validação das duas chaves na subida e os testes. Antes, consultou o guia oficial de autenticação do NestJS e optou por um guard próprio em vez de `@nestjs/authentication`, pelo motivo descrito em "Decisões e alternativas descartadas". | O e2e `test/auth.e2e-spec.ts` sobe a API com o guard e confere o 401 sem chave e com chave errada, o 403 da chave cliente em criar evento, listar o histórico, aprovar e recusar, e o acesso da chave admin. O teste do OpenAPI passou a exigir o esquema de segurança em todas as rotas e os códigos 401 e 403. Os testes unitários da configuração cobrem chave curta e chaves iguais. Com a API compilada no ar, a ferramenta repetiu as chamadas com `curl`, conferiu que as chaves não aparecem no log e renderizou o Swagger UI no Chrome headless: a página carregou com o botão Authorize e as 11 rotas. |
| Teste do zero | A ferramenta clonou o repositório do GitHub em uma pasta nova e seguiu só este README. | Pelo Docker: `cp .env.example .env`, preenchimento do token e das chaves e `docker compose up -d --build`. O contêiner aplicou as migrations em um banco vazio, `/docs` respondeu 200 e o fluxo principal rodou contra o staging real: evento criado, inscrição feita, pagamento criado e aprovado no gateway, inscrição `confirmed` e o pagamento no histórico. Sem Docker para a API, no mesmo clone: `bun install`, `migration:run`, build, testes unitários (78) e e2e (109), todos passando. O token e as chaves não aparecem em nenhum commit do histórico. |
| Coleção do Postman | A ferramenta gerou a coleção `postman/event-registration-api.postman_collection.json`, com o roteiro de teste em 12 passos e 6 casos de erro, cada um com um script que confere a resposta. | A ferramenta rodou a coleção com o newman contra a API do Docker ligada ao staging real: 18 requisições e 18 verificações, nenhuma falha. |
| Conferência final | A ferramenta rodou as verificações do projeto, repetiu o fluxo principal contra o staging real e comparou este README com o enunciado do desafio e com o documento de arquitetura. Dessa comparação saíram a seção sobre como o projeto foi desenvolvido, a linha de `approve` e `decline` na tabela de decisões, a lista de colunas que podem ficar vazias e a árvore de pastas atualizada. | Lint, formatação e build sem apontamentos, 78 testes unitários e 111 e2e passando. Na API do Docker ligada ao staging, 18 chamadas tiveram o status esperado, entre elas criação, recusa, aprovação e reembolso no gateway. |
