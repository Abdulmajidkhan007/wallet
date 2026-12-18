-- CreateIndex
CREATE INDEX "transactions_account_from_idx" ON "transactions"("account_from");

-- CreateIndex
CREATE INDEX "transactions_account_to_idx" ON "transactions"("account_to");
