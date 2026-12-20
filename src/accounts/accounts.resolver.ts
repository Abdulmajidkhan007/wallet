import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { PrismaService } from '../prisma/prisma.service.js';
import { Transaction } from '../transactions/transaction.model.js';
import { Account } from './account.model.js';
import { Prisma } from '../generated/prisma/client.js';

@Resolver(() => Account)
export class AccountsResolver {
  constructor(private readonly prisma: PrismaService) {}

  @ResolveField(() => [Transaction])
  async transactions(@Parent() account: Account) {
    return this.prisma.transaction.findMany({
      where: {
        OR: [{ accountFromId: account.id }, { accountToId: account.id }],
      },
      orderBy: { id: 'asc' },
    });
  }

  @ResolveField(() => Prisma.Decimal)
  async balance(@Parent() account: Account): Promise<Prisma.Decimal> {
    const result = await this.prisma.$queryRaw<
      Array<{ balance: Prisma.Decimal | null }>
    >`
      SELECT COALESCE(SUM(
        CASE
          WHEN account_to = ${account.id} THEN amount
          WHEN account_from = ${account.id} THEN -amount
        END
      ), 0) AS balance
      FROM transactions
      WHERE status = 'COMPLETED'
        AND (account_to = ${account.id} OR account_from = ${account.id})
    `;

    return new Prisma.Decimal(result[0]?.balance ?? 0);
  }
  @ResolveField(() => Prisma.Decimal)
  async available(@Parent() account: Account): Promise<Prisma.Decimal> {
    const result = await this.prisma.$queryRaw<
      Array<{ available: Prisma.Decimal | null }>
    >`
      SELECT COALESCE(SUM(
        CASE
          WHEN t.status = 'COMPLETED' AND t.account_to = ${account.id} THEN t.amount
          WHEN t.status = 'COMPLETED' AND t.account_from = ${account.id} THEN -t.amount
          WHEN t.status = 'HELD' AND t.account_from = ${account.id}
               AND NOT EXISTS (SELECT 1 FROM transactions c WHERE c.parent_id = t.id)
          THEN -t.amount
        END
      ), 0) AS available
      FROM transactions t
      WHERE t.status IN ('COMPLETED', 'HELD')
        AND (t.account_to = ${account.id} OR t.account_from = ${account.id})
    `;

    return new Prisma.Decimal(result[0]?.available ?? 0);
  }
}
