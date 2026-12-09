-- CreateTable
CREATE TABLE "Call" (
    "id" TEXT NOT NULL,
    "providerCallId" TEXT,
    "to" TEXT NOT NULL,
    "from" TEXT NOT NULL,
    "goal" TEXT NOT NULL,
    "context" TEXT NOT NULL DEFAULT '',
    "openingLine" TEXT,
    "responder" TEXT NOT NULL,
    "fallback" TEXT NOT NULL,
    "voice" TEXT,
    "language" TEXT,
    "status" TEXT NOT NULL,
    "summary" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "Call_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CallEvent" (
    "seq" SERIAL NOT NULL,
    "callId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CallEvent_pkey" PRIMARY KEY ("seq")
);

-- CreateIndex
CREATE UNIQUE INDEX "Call_providerCallId_key" ON "Call"("providerCallId");

-- CreateIndex
CREATE INDEX "Call_status_idx" ON "Call"("status");

-- CreateIndex
CREATE INDEX "CallEvent_callId_seq_idx" ON "CallEvent"("callId", "seq");

-- AddForeignKey
ALTER TABLE "CallEvent" ADD CONSTRAINT "CallEvent_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;
