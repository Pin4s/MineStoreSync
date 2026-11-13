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
                }
            });
            logPipeline("commands.execution_saved", { triggerExecutionId, commandExecutionId: execution.id, sortOrder: command.sortOrder });
        }

        logPipeline("commands.queued", { triggerExecutionId, count: commands.length });
        return commands.length;
    }

}