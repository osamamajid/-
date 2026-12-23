-- 1) إصلاح التجهيز من الصفر: العمود موجود في الجدول ولا يعرفه النظام، فكانت إضافة أي حقل تفشل
ALTER TABLE "contract_fields" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;

-- 2) الاعتماد والتجديد والتحقق
ALTER TABLE "contracts" ADD COLUMN "verifyToken" TEXT NOT NULL DEFAULT gen_random_uuid()::text;
ALTER TABLE "contracts" ADD COLUMN "approvedById" UUID;
ALTER TABLE "contracts" ADD COLUMN "approvedAt" TIMESTAMP(3);
ALTER TABLE "contracts" ADD COLUMN "rejectionReason" TEXT;
ALTER TABLE "contracts" ADD COLUMN "renewedFromId" UUID;

CREATE UNIQUE INDEX "contracts_verifyToken_key" ON "contracts"("verifyToken");
CREATE INDEX "contracts_renewedFromId_idx" ON "contracts"("renewedFromId");
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_approvedById_fkey"
  FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_renewedFromId_fkey"
  FOREIGN KEY ("renewedFromId") REFERENCES "contracts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 3) الدفعات والأقساط
CREATE TABLE "installments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "contractId" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "installments_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "installments_contractId_sequence_key" ON "installments"("contractId", "sequence");
CREATE INDEX "installments_dueDate_idx" ON "installments"("dueDate");
ALTER TABLE "installments" ADD CONSTRAINT "installments_contractId_fkey"
  FOREIGN KEY ("contractId") REFERENCES "contracts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "payments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "installmentId" UUID NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'CASH',
    "note" TEXT,
    "receivedById" UUID,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "payments_installmentId_idx" ON "payments"("installmentId");
CREATE INDEX "payments_paidAt_idx" ON "payments"("paidAt");
ALTER TABLE "payments" ADD CONSTRAINT "payments_installmentId_fkey"
  FOREIGN KEY ("installmentId") REFERENCES "installments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_receivedById_fkey"
  FOREIGN KEY ("receivedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 4) مرفقات العقد
CREATE TABLE "contract_attachments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "contractId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contract_attachments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "contract_attachments_contractId_idx" ON "contract_attachments"("contractId");
ALTER TABLE "contract_attachments" ADD CONSTRAINT "contract_attachments_contractId_fkey"
  FOREIGN KEY ("contractId") REFERENCES "contracts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 5) سجل التذكيرات
CREATE TABLE "reminder_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kind" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reminder_logs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "reminder_logs_kind_targetId_day_key" ON "reminder_logs"("kind", "targetId", "day");

-- 6) صلاحية الاعتماد: للمدير، وللحساب التجريبي حتى تبقى الطباعة متاحة في العرض
INSERT INTO "permissions" ("code", "name", "module")
VALUES ('contracts:approve', 'اعتماد العقود وإلغاء الدفعات', 'contracts')
ON CONFLICT ("code") DO NOTHING;
INSERT INTO "role_permissions" ("roleId", "permissionId")
SELECT r."id", p."id" FROM "roles" r CROSS JOIN "permissions" p
WHERE r."name" IN ('ADMIN', 'DEMO') AND p."code" = 'contracts:approve'
ON CONFLICT DO NOTHING;
