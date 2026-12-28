import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { TransactionsResolver } from './transactions.resolver.js';
import { TransactionsService } from './transactions.service.js';

@Module({
  imports: [PrismaModule],
  providers: [TransactionsResolver, TransactionsService],
})
export class TransactionsModule {}
