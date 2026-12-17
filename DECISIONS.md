# Decisions

Why this project is built the way it is, in the owner's own words. Each
`<!-- OWNER: ... -->` block is for you to replace with your answer.

## Money type

Chosen: amount is Decimal / NUMERIC(15, 2)

I chose Decimal (NUMERIC(15, 2) in PostgreSQL) to store monetary amounts accurately. Unlike binary floating-point types (Float / DOUBLE PRECISION), which cause rounding inaccuracies like 0.1 + 0.2 = 0.30000000000000004, NUMERIC stores exact decimal values without precision loss. Using Float is risky for financial data because tiny rounding errors can accumulate and cause account balance discrepancies. I picked (15, 2) to support up to 13 digits before the decimal point (up to trillions) and 2 decimal places for cents. However, a risk of this precision is that PostgreSQL silently rounds values with more than 2 decimal places (such as 1.005 becoming 1.01), so the application will validate and reject extra decimal digits before saving. Additionally, a database CHECK (amount > 0) constraint blocks non-positive amounts. (The GraphQL return format will be documented after finalizing the scalar type.)

## Primary keys and seed data

Chosen: `SERIAL` ids.

<!-- OWNER: what happens on the first insert after the seed, and how you
handled it -->

## Balance and available

Chosen: _not decided yet_

<!-- OWNER: which transactions count towards balance and towards available
(statuses, holds, parent_id), with an example from the data -->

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
