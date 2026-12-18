# Decisions

Why this project is built the way it is, in the owner's own words. Each
`<!-- OWNER: ... -->` block is for you to replace with your answer.

## Money type

Chosen: amount is Decimal / NUMERIC(15, 2)

I chose Decimal (NUMERIC(15, 2) in PostgreSQL) to store monetary amounts accurately. Unlike binary floating-point types (Float / DOUBLE PRECISION), which cause rounding inaccuracies like 0.1 + 0.2 = 0.30000000000000004, NUMERIC stores exact decimal values without precision loss. Using Float is risky for financial data because tiny rounding errors can accumulate and cause account balance discrepancies. I picked (15, 2) to support up to 13 digits before the decimal point (up to trillions) and 2 decimal places for cents. However, a risk of this precision is that PostgreSQL silently rounds values with more than 2 decimal places (such as 1.005 becoming 1.01), so the application will validate and reject extra decimal digits before saving. Additionally, a database CHECK (amount > 0) constraint blocks non-positive amounts. (The GraphQL return format will be documented after finalizing the scalar type.)

## Primary keys and seed data

Chosen: Auto-incrementing integer (SERIAL / autoincrement()).

I chose this type because sequential numeric IDs are compact, fast to index, easy to read during debugging, and keep foreign key relationships simple across tables.

**Issue & Diagnosis:** When testing a new row insertion via psql, PostgreSQL threw the error: duplicate key value violates unique constraint "transactions_pkey" with the detail Key (id)=(2) already exists. Checking the seed data migration, I found that
explicit id values had been manually inserted, leaving PostgreSQL's internal sequences behind the actual records in the tables.

**Resolution & Outcome:** To fix this, I created a custom migration using SELECT setval(pg_get_serial_sequence(...), (SELECT MAX(id) FROM ...)) to sync each table's sequence with its highest existing ID. After applying the fix, a test INSERT succeeded and properly received id = 71.

**Limitation:** If a table is empty, MAX(id) returns NULL. When setval receives NULL, it leaves the sequence untouched, so a brand-new empty table still cleanly starts at id = 1 (which I verified using a temporary table). If rows existed previously and were deleted, the sequence simply remains at its higher value, which only leaves harmless gaps in IDs without causing any errors.

**Foreign keys:** I configured `ON DELETE RESTRICT` on the `transactions` foreign keys (`account_from`, `account_to`, and `parent_id`). By default, optional relations used `ON DELETE SET NULL`, which would turn account references into `NULL` if an account were deleted—erasing where funds came from or went and breaking the financial audit trail. Choosing `RESTRICT` prevents deleting any account with existing transactions or a parent transaction that still has child transactions. I verified this in `psql` by attempting to delete account `1001`, which PostgreSQL blocked with a foreign key constraint violation (`transactions_account_to_fkey`). Therefore, account deletion in the application must be handled via soft delete (marking the account as closed or inactive and anonymizing personal user data like their name) while keeping the transaction records intact.

## Balance and available

**Chosen:** Dynamic calculation from the `transactions` table rather than storing mutable balance columns, with separate rules for **ledger balance** (`balance`) and **spendable balance** (`available`). Each account's balance is calculated strictly in its own currency (for example, account `101` is in USD, and balances across different currencies are never combined).

**Transaction Impact Rules:**

| Transaction Case | `balance` | `available` | Reason |
| :--- | :---: | :---: | :--- |
| `COMPLETED` incoming (`account_to`) | `+` | `+` | Funds have settled into the account (includes external deposits where `account_from` is `NULL`). |
| `COMPLETED` outgoing (`account_from`) | `-` | `-` | Funds have left the account (includes external withdrawals where `account_to` is `NULL`). |
| `HELD` with no child transaction | `0` | `-` | Funds have not left the ledger yet, but are reserved and cannot be spent. |
| `HELD` with a child transaction | `0` | `0` | Already settled or canceled by its child transaction; counting it would double-deduct funds. |
| `FAILED` | `0` | `0` | Transaction did not succeed; no funds moved or remained held. |

**Why Parented Holds Are Excluded (`#4 → #5`):**
In chain `#4` (`HELD 45.67`) → `#5` (`COMPLETED 45.67`), `#5` is the settled child of `#4`. If both rows were deducted, `45.67` would be subtracted twice (`91.34`). Once a `HELD` transaction has a child row, the hold is resolved and only the resulting child transaction affects balances.

**How Parent–Child Chains (`parent_id`) Work (Examples from Seed Data):**
* **Full capture (`#4 HELD 45.67` → `#5 COMPLETED 45.67`):** The reserved amount is fully settled into the recipient's account.
* **Partial capture (`#23 HELD 80.00` → `#24 COMPLETED 64.50`):** Only `64.50` is deducted; the remaining `15.50` is automatically released back into the sender's `available` balance.
* **Void / release (`#25 HELD 25.00` → `#26 FAILED 25.00`):** The hold fails and is canceled; `25.00` is never deducted and returns to `available`.
* **Partial refunds (`#8 COMPLETED 199.99` → `#9 (50.00)`, `#13 (49.99)`, `#21 (100.00) COMPLETED`):** Refunds are recorded as reverse `COMPLETED` transactions referencing `#8` via `parent_id`, returning `199.99` across three transactions without mutating history.
* **Hold → Capture → Full refund (`#60 HELD` → `#61 COMPLETED` → `#62 COMPLETED`):** Demonstrates the full lifecycle where funds are first reserved, then captured, and later refunded in reverse.

**Concrete Account Example (`account_id = 101`):**
* **Ledger `balance`:** `8276.14` (incoming `COMPLETED`, including external deposits `#2`, `#3`, `#12` with `account_from = NULL`) `- 2552.46` (outgoing `COMPLETED`, including external withdrawal `#10` with `account_to = NULL`) `= 5723.68` (verified manually against the raw query rows).
* **Open `HELD` amount:** `300.00` (the single open hold `#22` dated `2026-03-05` with no child transaction).
* **`available` balance:** `5723.68 - 300.00 = 5423.68`.

## Monthly stats

Chosen: _not decided yet_

<!-- OWNER: how months are cut (time zone), what counts as income and
expense (own-account transfers, refunds, chargebacks), and what you do about
accounts in different currencies -->

## Mutations and concurrency

Chosen: _not decided yet_

<!-- OWNER: what stops two concurrent withdrawals or transfers from
overdrawing an account when the app runs in two replicas -->

## Nested data in GraphQL

Chosen: _not decided yet_

<!-- OWNER: how user -> accounts -> transactions / monthlyStats are loaded,
and what queries hit the database for the README query (without
transactions) -->

## Database initialization

Chosen: _not decided yet_

<!-- OWNER: how and where migrations run, what happens when two replicas
start at the same time, and how you would make them run exactly once -->

## Dockerfile

Chosen: _not decided yet_

<!-- OWNER: what ends up in the final image and why; its size and start
time -->

## Template conventions

Chosen: _not decided yet_

<!-- OWNER: which conventions from .claude/skills you kept, changed or
removed, and why -->

## What I delegated

Chosen: _not decided yet_

<!-- OWNER: what you wrote or decided yourself, what you delegated to a
tool, and how you checked the result -->
