import { Field, Int, ObjectType } from '@nestjs/graphql';
import { Prisma } from '../generated/prisma/client.js';

@ObjectType()
export class MonthlyStat {
  @Field(() => String)
  month!: string;

  @Field(() => Int)
  accountId!: number;

  @Field(() => Prisma.Decimal)
  income!: Prisma.Decimal;

  @Field(() => Prisma.Decimal)
  expense!: Prisma.Decimal;

  @Field(() => Int)
  count!: number;
}
