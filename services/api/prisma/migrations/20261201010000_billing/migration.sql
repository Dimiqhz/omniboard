CREATE TYPE "billing_plan" AS ENUM ('free', 'team', 'business');

CREATE TYPE "invoice_status" AS ENUM ('paid_demo');

ALTER TABLE "organizations" ADD COLUMN     "billing_period_start" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "plan" "billing_plan" NOT NULL DEFAULT 'free',
ADD COLUMN     "seat_count" INTEGER NOT NULL DEFAULT 5;

CREATE TABLE "invoices" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "plan" "billing_plan" NOT NULL,
    "seats" INTEGER NOT NULL,
    "amount_kopecks" INTEGER NOT NULL,
    "period_start" TIMESTAMPTZ(3) NOT NULL,
    "period_end" TIMESTAMPTZ(3) NOT NULL,
    "status" "invoice_status" NOT NULL DEFAULT 'paid_demo',
    "issued_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "invoices_organization_id_issued_at_id_idx" ON "invoices"("organization_id", "issued_at" DESC, "id" DESC);

CREATE UNIQUE INDEX "invoices_organization_id_number_key" ON "invoices"("organization_id", "number");

ALTER TABLE "invoices" ADD CONSTRAINT "invoices_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;



ALTER TABLE "organizations"
    ADD CONSTRAINT "organizations_seat_count_check" CHECK ("seat_count" >= 1);

ALTER TABLE "invoices"
    ADD CONSTRAINT "invoices_amount_kopecks_check" CHECK ("amount_kopecks" >= 0),
    ADD CONSTRAINT "invoices_seats_check" CHECK ("seats" >= 1),
    ADD CONSTRAINT "invoices_period_check" CHECK ("period_end" > "period_start"),
    ADD CONSTRAINT "invoices_number_check" CHECK (char_length("number") BETWEEN 1 AND 40);
