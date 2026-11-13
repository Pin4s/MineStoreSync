-- AlterEnum
ALTER TYPE "CommandStatus" ADD VALUE 'WAITING_PLAYER';

-- AlterTable
ALTER TABLE "command_executions" ADD COLUMN     "player_name" TEXT,
ADD COLUMN     "requires_online" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "trigger_commands" ADD COLUMN     "requires_online" BOOLEAN NOT NULL DEFAULT false;

