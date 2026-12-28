import { Args, Int, Mutation, Resolver } from '@nestjs/graphql';
import { Prisma } from '../generated/prisma/client.js';
import { Transaction } from './transaction.model.js';
import { TransactionsService } from './transactions.service.js';

@Resolver(() => Transaction)
export class TransactionsResolver {
  constructor(private readonly transactionsService: TransactionsService) {}

  @Mutation(() => Transaction)
  async deposit(
    @Args('accountToId', { type: () => Int }) accountToId: number,
    @Args('amount', { type: () => Prisma.Decimal }) amount: Prisma.Decimal,
    @Args('idempotencyKey') idempotencyKey: string,
  ) {
    return this.transactionsService.deposit(
      accountToId,
      amount,
      idempotencyKey,
    );
  }

  @Mutation(() => Transaction)
  async withdraw(
    @Args('accountFromId', { type: () => Int }) accountFromId: number,
    @Args('amount', { type: () => Prisma.Decimal }) amount: Prisma.Decimal,
    @Args('idempotencyKey') idempotencyKey: string,
  ) {
    return this.transactionsService.withdraw(
      accountFromId,
      amount,
      idempotencyKey,
    );
  }

  @Mutation(() => Transaction)
  async transfer(
    @Args('accountFromId', { type: () => Int }) accountFromId: number,
    @Args('accountToId', { type: () => Int }) accountToId: number,
    @Args('amount', { type: () => Prisma.Decimal }) amount: Prisma.Decimal,
    @Args('idempotencyKey') idempotencyKey: string,
  ) {
    return this.transactionsService.transfer(
      accountFromId,
      accountToId,
      amount,
      idempotencyKey,
    );
  }
}
