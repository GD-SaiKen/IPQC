ALTER TABLE "users" ADD COLUMN "last_agent_conversation_id" UUID;

CREATE TABLE "agent_conversations" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" VARCHAR(96) NOT NULL DEFAULT '新对话',
    "referenced_row_id" UUID,
    "previous_filters" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "agent_conversations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "agent_conversations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "agent_conversation_runs" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "client_request_id" UUID NOT NULL,
    "message" TEXT NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'running',
    "deadline_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "agent_conversation_runs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "agent_conversation_runs_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "agent_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "agent_conversation_events" (
    "run_id" UUID NOT NULL,
    "id" INTEGER NOT NULL,
    "type" VARCHAR(24) NOT NULL,
    "data" JSONB NOT NULL,
    CONSTRAINT "agent_conversation_events_pkey" PRIMARY KEY ("run_id", "id"),
    CONSTRAINT "agent_conversation_events_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "agent_conversation_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "agent_conversations_user_id_updated_at_id_idx" ON "agent_conversations"("user_id", "updated_at", "id");
CREATE INDEX "agent_conversation_runs_conversation_id_created_at_id_idx" ON "agent_conversation_runs"("conversation_id", "created_at", "id");
CREATE UNIQUE INDEX "agent_conversation_runs_user_id_client_request_id_key" ON "agent_conversation_runs"("user_id", "client_request_id");
CREATE UNIQUE INDEX "agent_conversation_runs_active_user_idx" ON "agent_conversation_runs"("user_id") WHERE "status" = 'running';
