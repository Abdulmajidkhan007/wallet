import {
  Args,
  Int,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import { PrismaService } from '../prisma/prisma.service.js';
import { User } from './user.model.js';
import { Account } from '../accounts/account.model.js';

@Resolver(() => User)
export class UsersResolver {
  constructor(private readonly prisma: PrismaService) {}

  @Query(() => User, { nullable: true })
  async user(@Args('id', { type: () => Int }) id: number) {
    return this.prisma.user.findUnique({
      where: { id },
    });
  }
  @ResolveField(() => [Account])
  async accounts(@Parent() user: User) {
    return this.prisma.account.findMany({
      where: { userId: user.id },
    });
  }
}
