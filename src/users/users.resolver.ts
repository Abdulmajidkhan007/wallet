import { Args, Parent, Query, ResolveField, Resolver } from '@nestjs/graphql';
import { PrismaService } from '../prisma/prisma.service.js';
import { User } from './user.model.js';
import { Account } from '../accounts/account.model.js';
import { MonthlyStat } from './monthly-stat.model.js';
import { Prisma } from '../generated/prisma/client.js';

@Resolver(() => User)
export class UsersResolver {
  constructor(private readonly prisma: PrismaService) {}

  @Query(() => User, { nullable: true })
  async user(@Args('name') name: string) {
    return this.prisma.user.findUnique({
      where: { name },
    });
  }
  @ResolveField(() => [Account])
  async accounts(@Parent() user: User) {
    return this.prisma.account.findMany({
      where: { userId: user.id },
    });
  }
  @ResolveField(() => [MonthlyStat])
  async monthlyStats(@Parent() user: User) {
    const rows = await this.prisma.$queryRaw<
      Array<{
        month: string;
        accountId: number;
        income: Prisma.Decimal;
        expense: Prisma.Decimal;
        count: number;
      }>
    >`
          SELECT month, account_id AS "accountId", SUM(income) AS income, SUM(expense) AS expense, COUNT(*)::int AS count
FROM (
  SELECT id, account_from AS account_id, 0 AS income, amount AS expense, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM') AS month
  FROM transactions
  WHERE status = 'COMPLETED' AND account_from IN (SELECT id FROM accounts WHERE user_id = ${user.id})
  UNION ALL
  SELECT id, account_to AS account_id, amount AS income, 0 AS expense, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM') AS month
  FROM transactions
  WHERE status = 'COMPLETED' AND account_to IN (SELECT id FROM accounts WHERE user_id = ${user.id})
) AS t
GROUP BY month, account_id
ORDER BY month, account_id;
          `;
    return rows.map((row) => ({
      month: row.month,
      accountId: row.accountId,
      income: new Prisma.Decimal(row.income),
      expense: new Prisma.Decimal(row.expense),
      count: row.count,
    }));
  }
}
