import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma, TransactionStatus } from '../generated/prisma/client.js';

@Injectable()
export class TransactionsService {
  constructor(private readonly prisma: PrismaService) {}

  async deposit(
    accountToId: number,
    amount: Prisma.Decimal,
    idempotency: string,
  ) {
    return this.createTransaction(null, accountToId, amount, idempotency);
  }

  async withdraw(
    accountFromId: number,
    amount: Prisma.Decimal,
    idempotency: string,
  ) {
    return this.createTransaction(accountFromId, null, amount, idempotency);
  }
  async transfer(
    accountFromId: number,
    accountToId: number,
    amount: Prisma.Decimal,
    idempotency: string,
  ) {
    return this.createTransaction(
      accountFromId,
      accountToId,
      amount,
      idempotency,
    );
  }

  private async createTransaction(
    accountFromId: number | null,
    accountToId: number | null,
    amount: Prisma.Decimal,
    idempotencyKey: string | null,
  ) {
    if (!amount || amount.lessThanOrEqualTo(0) || amount.decimalPlaces() > 2) {
      throw new Error('Invalid amount');
    }

    if (accountFromId !== null && accountFromId === accountToId) {
      throw new Error('Cannot transfer to the same account');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const accountIds = [accountFromId, accountToId].filter(
          (id): id is number => id !== null,
        );

        // Deadlock oldini olish uchun ID bo'yicha tartiblab bloklaymiz
        const lockedAccounts = await tx.$queryRaw<
          { id: number; currency: string }[]
        >`SELECT id, currency FROM "accounts" WHERE id = ANY(${accountIds}) ORDER BY id ASC FOR UPDATE`;

        const fromAccount = lockedAccounts.find((a) => a.id === accountFromId);
        const toAccount = lockedAccounts.find((a) => a.id === accountToId);

        if (accountFromId !== null && !fromAccount) {
          throw new Error('Sender account not found');
        }

        if (accountToId !== null && !toAccount) {
          throw new Error('Receiver account not found');
        }

        if (
          fromAccount &&
          toAccount &&
          fromAccount.currency !== toAccount.currency
        ) {
          throw new Error('Currency mismatch');
        }

        if (accountFromId !== null) {
          const incoming = await tx.transaction.aggregate({
            where: {
              accountToId: accountFromId,
              status: TransactionStatus.COMPLETED,
            },
            _sum: { amount: true },
          });

          const outgoing = await tx.transaction.aggregate({
            where: {
              accountFromId: accountFromId,
              status: TransactionStatus.COMPLETED,
            },
            _sum: { amount: true },
          });

          const totalIn = incoming._sum.amount ?? new Prisma.Decimal(0);
          const totalOut = outgoing._sum.amount ?? new Prisma.Decimal(0);
          const available = totalIn.minus(totalOut);

          if (available.lessThan(amount)) {
            throw new Error('Insufficient funds');
          }
        }

        return await tx.transaction.create({
          data: {
            accountFromId,
            accountToId,
            amount,
            status: TransactionStatus.COMPLETED,
            createdAt: new Date(),
            idempotencyKey,
          },
        });
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new Error('Duplicate idempotency key');
      }
      throw e;
    }
  }
}
