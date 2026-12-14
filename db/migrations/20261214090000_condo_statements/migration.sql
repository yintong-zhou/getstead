-- CreateTable
CREATE TABLE "stead_condo_statements" (
    "statement_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "total_cents" INTEGER NOT NULL,
    "adjustment_cents" INTEGER NOT NULL,

    CONSTRAINT "stead_condo_statements_pkey" PRIMARY KEY ("statement_id"),
    CHECK (total_cents BETWEEN 1 AND 1000000000),
    CHECK (adjustment_cents BETWEEN -1000000000 AND 1000000000),
    CHECK (period_start >= DATE '2000-01-01' AND period_start <= period_end AND period_end <= DATE '2100-12-31'
           AND EXTRACT(DAY FROM period_start) = 1 AND EXTRACT(DAY FROM (period_end + 1)) = 1)
);

-- CreateTable
CREATE TABLE "stead_condo_categories" (
    "category_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "stead_condo_categories_pkey" PRIMARY KEY ("category_id"),
    CHECK (length(btrim(name)) > 0)
);

-- CreateTable
CREATE TABLE "stead_condo_statement_items" (
    "item_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "statement_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "amount_cents" INTEGER NOT NULL,

    CONSTRAINT "stead_condo_statement_items_pkey" PRIMARY KEY ("item_id"),
    CHECK (amount_cents BETWEEN 1 AND 1000000000)
);

-- CreateIndex
CREATE UNIQUE INDEX "stead_condo_statements_user_id_statement_id_key" ON "stead_condo_statements"("user_id", "statement_id");

-- CreateIndex
CREATE UNIQUE INDEX "stead_condo_statements_user_id_property_id_statement_id_key" ON "stead_condo_statements"("user_id", "property_id", "statement_id");

-- CreateIndex
CREATE UNIQUE INDEX "stead_condo_statements_user_id_property_id_period_start_key" ON "stead_condo_statements"("user_id", "property_id", "period_start");

-- CreateIndex
CREATE UNIQUE INDEX "stead_condo_categories_user_id_category_id_key" ON "stead_condo_categories"("user_id", "category_id");

-- CreateIndex
CREATE UNIQUE INDEX "stead_condo_categories_user_id_property_id_category_id_key" ON "stead_condo_categories"("user_id", "property_id", "category_id");

-- CreateIndex
CREATE UNIQUE INDEX "stead_condo_categories_user_id_property_id_name_key" ON "stead_condo_categories"("user_id", "property_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "stead_condo_statement_items_user_id_statement_id_category_i_key" ON "stead_condo_statement_items"("user_id", "statement_id", "category_id");

-- AddForeignKey
ALTER TABLE "stead_condo_statements" ADD CONSTRAINT "stead_condo_statements_user_id_property_id_fkey" FOREIGN KEY ("user_id", "property_id") REFERENCES "stead_properties"("user_id", "property_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stead_condo_categories" ADD CONSTRAINT "stead_condo_categories_user_id_property_id_fkey" FOREIGN KEY ("user_id", "property_id") REFERENCES "stead_properties"("user_id", "property_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stead_condo_statement_items" ADD CONSTRAINT "stead_condo_statement_items_user_id_property_id_statement__fkey" FOREIGN KEY ("user_id", "property_id", "statement_id") REFERENCES "stead_condo_statements"("user_id", "property_id", "statement_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stead_condo_statement_items" ADD CONSTRAINT "stead_condo_statement_items_user_id_property_id_category_i_fkey" FOREIGN KEY ("user_id", "property_id", "category_id") REFERENCES "stead_condo_categories"("user_id", "property_id", "category_id") ON DELETE RESTRICT ON UPDATE CASCADE;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stead_auth_app') THEN
    GRANT SELECT, INSERT, DELETE ON public.stead_condo_statements, public.stead_condo_statement_items TO stead_auth_app;
    GRANT UPDATE (period_start, period_end, total_cents, adjustment_cents) ON public.stead_condo_statements TO stead_auth_app;
    GRANT SELECT, INSERT, UPDATE (name, archived_at) ON public.stead_condo_categories TO stead_auth_app;
  END IF;
END $$;
