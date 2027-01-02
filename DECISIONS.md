# Decisions

Why this project is built the way it is, in the owner's own words. Each
`<!-- OWNER: ... -->` block is for you to replace with your answer.

## Money type

Chosen: amount is Decimal / NUMERIC(15, 2), serialized as a fixed 2-decimal string in GraphQL.

I chose Decimal (NUMERIC(15, 2) in PostgreSQL) to store monetary amounts accurately. Unlike binary floating-point types (Float / DOUBLE PRECISION), which cause rounding inaccuracies like 0.1 + 0.2 = 0.30000000000000004, NUMERIC stores exact decimal values without precision loss. Using Float is risky for financial data because tiny rounding errors can accumulate and cause account balance discrepancies. I picked (15, 2) to support up to 13 digits before the decimal point (up to trillions) and 2 decimal places for cents. However, a risk of this precision is that PostgreSQL silently rounds values with more than 2 decimal places (such as 1.005 becoming 1.01), so the application validates and rejects values with more than 2 decimal places (amount.decimalPlaces() > 2) as well as non-positive amounts (amount <= 0) at the input layer in TransactionsService.createTransaction. Additionally, a database CHECK (amount > 0) constraint blocks non-positive amounts. In the GraphQL API, a custom `Decimal` scalar serializes `Prisma.Decimal` values as 2-decimal strings (e.g., `"5723.68"`) rather than JavaScript `number` / `Float` so floating-point precision is never lost in transit.

## Primary keys and seed data

Chosen: Auto-incrementing integer (SERIAL / autoincrement()).

I chose this type because sequential numeric IDs are compact, fast to index, easy to read during debugging, and keep foreign key relationships simple across tables.

**Issue & Diagnosis:** When testing a new row insertion via psql, PostgreSQL threw the error: duplicate key value violates unique constraint "transactions_pkey" with the detail Key (id)=(2) already exists. Checking the seed data migration, I found that
explicit id values had been manually inserted, leaving PostgreSQL's internal sequences behind the actual records in the tables.

**Resolution & Outcome:** To fix this, I created a custom migration using SELECT setval(pg_get_serial_sequence(...), (SELECT MAX(id) FROM ...)) to sync each table's sequence with its highest existing ID. After applying the fix, a test INSERT succeeded and properly received id = 71.

**Limitation:** If a table is empty, MAX(id) returns NULL. When setval receives NULL, it leaves the sequence untouched, so a brand-new empty table still cleanly starts at id = 1 (which I verified using a temporary table). If rows existed previously and were deleted, the sequence simply remains at its higher value, which only leaves harmless gaps in IDs without causing any errors.

**Foreign keys:** I configured `ON DELETE RESTRICT` on the `transactions` foreign keys (`account_from`, `account_to`, and `parent_id`). By default, optional relations used `ON DELETE SET NULL`, which would turn account references into `NULL` if an account were deleted—erasing where funds came from or went and breaking the financial audit trail. Choosing `RESTRICT` prevents deleting any account with existing transactions or a parent transaction that still has child transactions. I verified this in `psql` by attempting to delete account `1001`, which PostgreSQL blocked with a foreign key constraint violation (`transactions_account_to_fkey`). Therefore, account deletion in the application must be handled via soft delete (marking the account as closed or inactive and anonymizing personal user data like their name) while keeping the transaction records intact.

**User names:** I added a `@unique` constraint on `users.name` because the GraphQL API queries users by `name` (`user(name: "Alice")`). In this API, `name` acts as a unique handle to satisfy the fixed query contract, whereas in a real production system I would add a separate unique `username` column and keep `name` as a non-unique display name. Lookup is case-sensitive; for case-insensitive logins, I would add a unique index on `LOWER(name)` and query with `mode: 'insensitive'`.

## Balance and available

**Chosen:** Dynamic calculation from the `transactions` table rather than storing mutable balance columns, with separate rules for **ledger balance** (`balance`) and **spendable balance** (`available`). Each account's balance is calculated strictly in its own currency (for example, account `101` is in USD, and balances across different currencies are never combined).

**Transaction Impact Rules:**

| Transaction Case                      | `balance` | `available` | Reason                                                                                           |
| :------------------------------------ | :-------: | :---------: | :----------------------------------------------------------------------------------------------- |
| `COMPLETED` incoming (`account_to`)   |    `+`    |     `+`     | Funds have settled into the account (includes external deposits where `account_from` is `NULL`). |
| `COMPLETED` outgoing (`account_from`) |    `-`    |     `-`     | Funds have left the account (includes external withdrawals where `account_to` is `NULL`).        |
| `HELD` with no child transaction      |    `0`    |     `-`     | Funds have not left the ledger yet, but are reserved and cannot be spent.                        |
| `HELD` with a child transaction       |    `0`    |     `0`     | Already settled or canceled by its child transaction; counting it would double-deduct funds.     |
| `FAILED`                              |    `0`    |     `0`     | Transaction did not succeed; no funds moved or remained held.                                    |

**Why Parented Holds Are Excluded (`#4 → #5`):**
In chain `#4` (`HELD 45.67`) → `#5` (`COMPLETED 45.67`), `#5` is the settled child of `#4`. If both rows were deducted, `45.67` would be subtracted twice (`91.34`). Once a `HELD` transaction has a child row, the hold is resolved and only the resulting child transaction affects balances.

**How Parent–Child Chains (`parent_id`) Work (Examples from Seed Data):**

- **Full capture (`#4 HELD 45.67` → `#5 COMPLETED 45.67`):** The reserved amount is fully settled into the recipient's account.
- **Partial capture (`#23 HELD 80.00` → `#24 COMPLETED 64.50`):** Only `64.50` is deducted; the remaining `15.50` is automatically released back into the sender's `available` balance.
- **Void / release (`#25 HELD 25.00` → `#26 FAILED 25.00`):** The hold fails and is canceled; `25.00` is never deducted and returns to `available`.
- **Partial refunds (`#8 COMPLETED 199.99` → `#9 (50.00)`, `#13 (49.99)`, `#21 (100.00) COMPLETED`):** Refunds are recorded as reverse `COMPLETED` transactions referencing `#8` via `parent_id`, returning `199.99` across three transactions without mutating history.
- **Hold → Capture → Full refund (`#60 HELD` → `#61 COMPLETED` → `#62 COMPLETED`):** Demonstrates the full lifecycle where funds are first reserved, then captured, and later refunded in reverse.

**Concrete Account Example (`account_id = 101`):**

- **Ledger `balance`:** `8276.14` (incoming `COMPLETED`, including external deposits `#2`, `#3`, `#12` with `account_from = NULL`) `- 2552.46` (outgoing `COMPLETED`, including external withdrawal `#10` with `account_to = NULL`) `= 5723.68` (verified manually against the raw query rows).
- **Open `HELD` amount:** `300.00` (the single open hold `#22` dated `2026-03-05` with no child transaction).
- **`available` balance:** `5723.68 - 300.00 = 5423.68`.

## Monthly stats

Chosen: Monthly aggregation in UTC grouped by `(month, accountId)` using `UNION ALL` over `COMPLETED` transactions, serialized via the custom `Decimal` scalar.

Months are formatted in UTC (`to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM')`) so month boundaries match the `TIMESTAMPTZ` timestamps stored in UTC. Only `COMPLETED` transactions are included (`HELD` and `FAILED` rows are excluded). Although the task's base query omits `accountId`, I added `accountId` as an extra field and grouped by `(month, accountId)` because aggregating at the user level would mix different currencies (USD, EUR, GBP) and count internal own-account transfers (such as `#6: 101 → 102`) as both income and expense; the client can resolve each row's currency from `User.accounts` via `accountId`. Using `UNION ALL`, outgoing rows (`account_from`) contribute to `expense` and incoming rows (`account_to`) contribute to `income`, matching per-account bank statements. Refunds (`parent_id` pointing to a `COMPLETED` transaction in reverse) are counted as regular `income` rather than subtracting from prior-month expenses. Accounts or months with zero `COMPLETED` transactions (such as Alice's account `104` in GBP) are omitted from the grouped result, and monetary totals return as 2-decimal strings via the `Decimal` scalar to preserve precision and match `Transaction.amount`.

## Mutations and concurrency

Chosen: Atomic Prisma interactive transaction (`$transaction`) with database-level row locking (`SELECT ... FOR UPDATE`) and idempotency key handling (`src/transactions/transactions.service.ts`).

Because the application runs across two replicas behind `nginx`, in-memory locks cannot prevent race conditions when concurrent requests spend from the same account. Inside `TransactionsService.createTransaction`, I lock the involved `Account` rows using `SELECT ... FOR UPDATE` in ascending `id` order (`ORDER BY id ASC`) so simultaneous bidirectional transfers (e.g., `101 → 102` and `102 → 101`) cannot deadlock. While holding the row lock, the service calculates `available` (`COMPLETED` net minus open `HELD` rows without a `parent_id` child) via `getAvailableBalance(tx, accountFromId)` and rejects the mutation with `Insufficient funds` if `available < amount`. For retry safety, `idempotency_key` has a `@unique` constraint: retrying a request with the same key and identical parameters (`accountFromId`, `accountToId`, `amount`) returns the existing transaction without double-charging (handled both before the transaction and on `P2002` unique constraint conflicts), while reusing the key with different parameters throws an error. I verified this with concurrent `4000.00 + 4000.00` withdrawals against account `101` (`available = 5423.68`), where only one succeeded and the second was rejected, as well as parallel bidirectional transfers and duplicate `idempotencyKey` retries.

## Nested data in GraphQL

Chosen: Field-level lazy loading via `@ResolveField` on `User` and `Account`.

Each nested field (`User.accounts`, `User.monthlyStats`, `Account.transactions`, `Account.balance`, and `Account.available`) is implemented as a separate `@ResolveField` method so queries only execute database calls for fields the client actually requests. For the README query (`user(name: "Alice")` fetching `accounts` with `balance` and `available`, without `transactions` or `monthlyStats`), 10 SQL queries hit PostgreSQL (verified by enabling Prisma query logging): 1 query for `users`, 1 query for `accounts`, and 2 SQL queries per account (`balance` and `available`, `4 × 2 = 8` queries). Initially, this executed 14 queries because `available` called `balance` internally and recalculated `COMPLETED` rows twice; combining both into a single SQL query for `available` reduced it to 10. Requesting `monthlyStats` adds 1 aggregate SQL query per user. If `transactions` were requested across many accounts, this pattern would cause an N+1 query problem, which would be solved by batching lookups per parent ID using `DataLoader`.

## Database initialization

Chosen: Migrations currently run on container startup before the Node.js process starts; for multi-replica deployments, a dedicated one-shot `migrate` service (`service_completed_successfully`) is the proper design, which was kept simple for this single-database test setup after verifying both replicas start cleanly.

Currently, Prisma migrations execute during container startup prior to launching the NestJS server (`prisma migrate deploy`). When two app replicas start simultaneously against an unmigrated database, both attempt to acquire PostgreSQL's advisory lock. While Prisma's advisory lock serializes execution so only one applies the SQL, the second replica waits up to Prisma's default 10-second advisory lock timeout and fails with an error if the migration takes longer. To guarantee migrations run strictly once before traffic arrives, `docker-compose.yml` should define a separate one-shot `migrate` service that runs `npx prisma migrate deploy` and exits, with both `app` replicas waiting on `depends_on: { migrate: { condition: service_completed_successfully } }`.

**Verification with 2 Replicas:** When starting two replicas (`wallet-app-1` and `wallet-app-2`) against a clean database via `make up`, `app-2` acquired the PostgreSQL advisory lock first and applied all 8 migrations, while `app-1` waited on the lock and then logged `No pending migrations to apply` before both started at the same second. Stopping `wallet-app-1` (`docker stop wallet-app-1`) confirmed that `nginx` automatically routed GraphQL requests to `wallet-app-2` with zero downtime.

## Dockerfile

Chosen: Single-stage `node:alpine` build image as provided in the template, keeping full build dependencies and Prisma CLI available at runtime.

The image is built in a single stage on `node:alpine`: it installs all dependencies via `npm ci`, copies the source files, compiles TypeScript with `npm run build` into `dist/`, and starts the app via `npm run start:prod`. Because it uses a single stage without pruning `devDependencies` or excluding source/test files (no `.dockerignore` filtering), `node_modules` (including TypeScript, NestJS CLI, and Prisma engines) and raw `.ts` files remain inside the final `1.23GB` image (`306MB` compressed). In a production optimization, a multi-stage build copying only `dist/`, `node_modules` after `npm prune --omit=dev`, and `prisma/` would reduce the image size to around 200–250 MB and speed up container startup by running `node dist/main.js` directly instead of `npm run start:prod`.

## Template conventions

Chosen: Selective adoption — kept Prisma migration rules and `DECISIONS.md` ownership rules, while rejecting unsafe financial, over-engineered, and committed-artifact template skills.

**Reviewing** `.claude/skills/` revealed several intentional anti-patterns that I rejected: `wallet/SKILL.md` recommended plain JS `number` with `Math.round` for money and in-memory `Map` locks instead of database row locks, which would cause precision loss and race conditions across replicas; `nestjs-graphql/SKILL.md` forbade `@ResolveField` in favor of loading all transactions into memory to compute balances in TypeScript; `architecture/SKILL.md` prescribed microservices and CQRS for a small single-database wallet; and `prisma/SKILL.md` asked to commit `src/generated/prisma` into Git, which I rejected by keeping it in `.gitignore` and generating the client during build. Regarding `docker/SKILL.md`, migrations still run inside the app container on startup due to time limits, though a dedicated `migrate` service would be better in production. I kept the migration-only database workflow and `decisions/SKILL.md` (documenting design rationale in my own words).

**I also set printWidth: 160 in .prettierrc to keep method signatures readable on single lines during development and review.**

## What I delegated

Chosen: Manual schema, migrations, SQL queries, and testing; AI assistance used for documentation explanations, code review, ~20–30% of code snippets (which I debugged and adapted), and English translation of my Uzbek drafts.

I disabled GitHub Copilot autocomplete early on and wrote the Prisma schema changes, custom SQL migrations, balance/monthly-stats queries, and GraphQL resolvers myself while learning NestJS, Prisma, and PostgreSQL patterns. I used AI assistants to translate and explain official documentation (`setval`, `NOT EXISTS`, `FOR UPDATE`, `COALESCE`), review my code, and suggest implementations (~20–30% of the code, such as the shared `getAvailableBalance` query and `P2002` idempotency retry handling), where I caught and fixed several syntax and type issues myself. I also used AI to translate my Uzbek drafts for `DECISIONS.md` into English. Every query, lock, and mutation was tested and verified directly by me against the running containers using `psql`, `curl`, and Apollo Sandbox.
