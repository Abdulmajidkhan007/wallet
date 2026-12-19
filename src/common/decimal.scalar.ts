import { CustomScalar, Scalar } from '@nestjs/graphql';
import { Kind, ValueNode } from 'graphql';
import { Prisma } from '../generated/prisma/client.js';

@Scalar('Decimal', () => Prisma.Decimal)
export class DecimalScalar implements CustomScalar<string, Prisma.Decimal> {
  description = 'Decimal custom scalar type';

  parseValue(value: unknown): Prisma.Decimal {
    if (typeof value === 'string' || typeof value === 'number') {
      return new Prisma.Decimal(value);
    }
    throw new Error('Decimal must be a string or number');
  }

  serialize(value: unknown): string {
    if (value instanceof Prisma.Decimal) {
      return value.toFixed(2);
    }
    if (typeof value === 'string' || typeof value === 'number') {
      return new Prisma.Decimal(value).toFixed(2);
    }
    throw new Error('Invalid Decimal value');
  }

  parseLiteral(ast: ValueNode): Prisma.Decimal {
    if (
      ast.kind === Kind.STRING ||
      ast.kind === Kind.INT ||
      ast.kind === Kind.FLOAT
    ) {
      return new Prisma.Decimal(ast.value);
    }
    throw new Error('Decimal literal must be a string or number');
  }
}
