import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { PrismaService } from '../prisma/prisma.service.js';
import { Transaction } from '../transactions/transaction.model.js';
import { Account } from './account.model.js';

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
}
