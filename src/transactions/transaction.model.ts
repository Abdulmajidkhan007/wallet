import { Field, Int, ObjectType, registerEnumType } from '@nestjs/graphql';
import { TransactionStatus } from '../generated/prisma/enums.js';
import { Prisma } from '../generated/prisma/client.js';

registerEnumType(TransactionStatus, {
  name: 'TransactionStatus',
});

@ObjectType()
export class Transaction {
  @Field(() => Int)
  id!: number;

  @Field(() => Int, { nullable: true })
  accountFromId!: number | null;

  @Field(() => Int, { nullable: true })
  accountToId!: number | null;

  @Field(() => Prisma.Decimal)
  amount!: Prisma.Decimal;

  @Field(() => TransactionStatus)
  status!: TransactionStatus;

  @Field(() => Int, { nullable: true })
  parentId!: number | null;

  @Field()
  createdAt!: Date;
}
