-- CreateTable
CREATE TABLE "agent_write_previews" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "row_id" UUID NOT NULL,
    "before_action" VARCHAR(500) NOT NULL,
    "after_action" VARCHAR(500) NOT NULL,
    "row_updated_at" TIMESTAMPTZ(3) NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'pending',
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "agent_write_previews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_write_audits" (
    "id" UUID NOT NULL,
    "preview_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "row_id" UUID NOT NULL,
    "before_action" VARCHAR(500) NOT NULL,
    "after_action" VARCHAR(500) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_write_audits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agent_write_previews_user_id_status_idx" ON "agent_write_previews"("user_id", "status");

-- CreateIndex
CREATE INDEX "agent_write_previews_row_id_idx" ON "agent_write_previews"("row_id");

-- CreateIndex
CREATE UNIQUE INDEX "agent_write_audits_preview_id_key" ON "agent_write_audits"("preview_id");

-- CreateIndex
CREATE INDEX "agent_write_audits_row_id_idx" ON "agent_write_audits"("row_id");

-- AddForeignKey
ALTER TABLE "agent_write_audits" ADD CONSTRAINT "agent_write_audits_preview_id_fkey" FOREIGN KEY ("preview_id") REFERENCES "agent_write_previews"("id") ON DELETE RESTRICT ON UPDATE CASCADE;