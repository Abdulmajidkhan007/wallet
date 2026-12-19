import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AccountsResolver } from './accounts.resolver.js';

@Module({
  imports: [PrismaModule],
  providers: [AccountsResolver],
})
export class AccountsModule {}
