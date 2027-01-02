import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma, TransactionStatus } from '../generated/prisma/client.js';

type DbClient = PrismaService | Prisma.TransactionClient;

@Injectable()
export class TransactionsService {
  constructor(private readonly prisma: PrismaService) {}

  async deposit(accountToId: number, amount: Prisma.Decimal, idempotency: string) {
    return this.createTransaction(null, accountToId, amount, idempotency);
  }

  async withdraw(accountFromId: number, amount: Prisma.Decimal, idempotency: string) {
    return this.createTransaction(accountFromId, null, amount, idempotency);
  }

  async transfer(accountFromId: number, accountToId: number, amount: Prisma.Decimal, idempotency: string) {
    return this.createTransaction(accountFromId, accountToId, amount, idempotency);
  }

  async getAvailableBalance(db: DbClient, accountId: number): Promise<Prisma.Decimal> {
    const result = await db.$queryRaw<Array<{ available: Prisma.Decimal | null }>>`
      SELECT COALESCE(SUM(
        CASE
          WHEN t.status = 'COMPLETED' AND t.account_to = ${accountId} THEN t.amount
          WHEN t.status = 'COMPLETED' AND t.account_from = ${accountId} THEN -t.amount
          WHEN t.status = 'HELD' AND t.account_from = ${accountId} AND NOT EXISTS (SELECT 1 FROM transactions c WHERE c.parent_id = t.id)
          THEN -t.amount
        END
      ), 0) AS available
      FROM transactions t
      WHERE t.status IN ('COMPLETED', 'HELD')
        AND (t.account_to = ${accountId} OR t.account_from = ${accountId})
    `;

    return new Prisma.Decimal(result[0]?.available ?? 0);
  }

  private async createTransaction(accountFromId: number | null, accountToId: number | null, amount: Prisma.Decimal, idempotencyKey: string | null) {
    if (!amount || amount.lessThanOrEqualTo(0) || amount.decimalPlaces() > 2) throw new Error('Invalid amount');

    if (accountFromId !== null && accountFromId === accountToId) throw new Error('Cannot transfer to the same account');

    if (idempotencyKey) {
      const existing = await this.prisma.transaction.findUnique({ where: { idempotencyKey } });
      if (existing) return this.validateAndReturnExisting(existing, accountFromId, accountToId, amount);
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const accountIds = [accountFromId, accountToId].filter((id): id is number => id !== null);

        const lockedAccounts = await tx.$queryRaw<
          { id: number; currency: string }[]
        >`SELECT id, currency FROM "accounts" WHERE id = ANY(${accountIds}) ORDER BY id ASC FOR UPDATE`;

        const fromAccount = lockedAccounts.find((a) => a.id === accountFromId);
        const toAccount = lockedAccounts.find((a) => a.id === accountToId);

        if (accountFromId !== null && !fromAccount) throw new Error('Sender account not found');

        if (accountToId !== null && !toAccount) throw new Error('Receiver account not found');

        if (fromAccount && toAccount && fromAccount.currency !== toAccount.currency) throw new Error('Currency mismatch');

        if (accountFromId !== null) {
          const available = await this.getAvailableBalance(tx, accountFromId);
          if (available.lessThan(amount)) throw new Error('Insufficient funds');

          return await tx.transaction.create({
            data: { accountFromId, accountToId, amount, status: TransactionStatus.COMPLETED, createdAt: new Date(), idempotencyKey },
          });
        }
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002' && idempotencyKey) {
        const existing = await this.prisma.transaction.findUnique({ where: { idempotencyKey } });
        if (existing) return this.validateAndReturnExisting(existing, accountFromId, accountToId, amount);
        throw e;
      }
    }
  }
  private validateAndReturnExisting<T extends { accountFromId: number | null; accountToId: number | null; amount: Prisma.Decimal }>(
    existing: T,
    accountFromId: number | null,
    accountToId: number | null,
    amount: Prisma.Decimal,
  ): T {
    const isSameRequest = existing.accountFromId === accountFromId && existing.accountToId === accountToId && existing.amount.equals(amount);
    if (!isSameRequest) throw new Error('Idempotency key already used with different parameters');
    return existing;
  }
}
