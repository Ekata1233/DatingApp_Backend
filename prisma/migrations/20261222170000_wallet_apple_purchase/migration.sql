CREATE TABLE "WalletApplePurchase" (
    "transactionId" TEXT PRIMARY KEY,
    "walletTransactionId" UUID NOT NULL UNIQUE,
    "userId" UUID NOT NULL,
    "productId" TEXT NOT NULL,
    "environment" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
