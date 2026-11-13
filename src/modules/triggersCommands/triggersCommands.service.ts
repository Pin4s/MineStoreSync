import { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { logPipeline } from "../../lib/pipeline-log";

export class TriggerCommandsService {
    // {player} receives the player's display name (nick as it came in the webhook).
    async generateCommandExecutions(triggerKey: string, triggerExecutionId: string, playerName: string | null, db: Prisma.TransactionClient = prisma) {

        const commands = await db.triggerCommands.findMany({
            where: {
                triggerKey,
            }, orderBy: {
                sortOrder: "asc"
            }
        })

        logPipeline("commands.templates_loaded", { triggerExecutionId, triggerKey, count: commands.length });

        for (const command of commands) {
            const execution = await db.commandsExecutions.create({
                data: {
                    triggerExecutionId,
                    sortOrder: command.sortOrder,
                    command: playerName === null
                        ? command.command
                        : command.command.replaceAll("{player}", playerName),
                    status: "PENDING",
                    // Global commands (no player) never wait for anyone to be online.
                    requiresOnline: command.requiresOnline && playerName !== null,
                    playerName,
                }
            });
            logPipeline("commands.execution_saved", { triggerExecutionId, commandExecutionId: execution.id, sortOrder: command.sortOrder });
        }

        // Prisma fills next_attempt_at (@default(now())) with the Node clock. The sender compares it with
        // the database clock, so the new commands become due at the database now().
        await db.$executeRaw`UPDATE command_executions SET next_attempt_at = now() WHERE trigger_execution_id = ${triggerExecutionId}`

        logPipeline("commands.queued", { triggerExecutionId, count: commands.length });
        return commands.length;
    }

}