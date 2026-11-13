import z from "zod";
import { Prisma } from "../../generated/prisma/client";
import { CommandStatus } from "../../generated/prisma/enums";

export const MAX_ATTEMPTS = 5
export const RETRY_DELAY_SECONDS = 30

const pendingCommandSchema = z.object({
    id: z.string(),
    trigger_execution_id: z.string(),
    sort_order: z.number().int(),
    command: z.string(),
    attempts: z.number().int(),
})

export type PendingCommand = z.infer<typeof pendingCommandSchema>

// Locks the next sendable command until the transaction ends. SKIP LOCKED makes a concurrent
// cycle ignore it, and NOT EXISTS keeps sort_order: a command only goes out after every earlier
// command of the same trigger execution was sent or resolved manually.
export async function lockNextPendingCommand(tx: Prisma.TransactionClient): Promise<PendingCommand | undefined> {
    const rows = await tx.$queryRaw`
        SELECT c.id, c.trigger_execution_id, c.sort_order, c.command, c.attempts
        FROM command_executions c
        WHERE c.status = 'PENDING'
          AND (c.next_attempt_at IS NULL OR c.next_attempt_at <= now())
          AND NOT EXISTS (
              SELECT 1 FROM command_executions previous
              WHERE previous.trigger_execution_id = c.trigger_execution_id
                AND previous.sort_order < c.sort_order
                AND previous.status IN ('PENDING', 'NEEDS_ACTION')
          )
        ORDER BY c.next_attempt_at ASC, c.sort_order ASC
        LIMIT 1
        FOR UPDATE OF c SKIP LOCKED
    `

    return z.array(pendingCommandSchema).parse(rows)[0]
}

export async function markCommandSent(commandId: string, response: string, tx: Prisma.TransactionClient) {
    return tx.commandsExecutions.update({
        where: { id: commandId },
        data: {
            status: CommandStatus.SENT,
            sentAt: new Date(),
            lastResponse: response,
        },
    })
}

const failedCommandSchema = z.object({
    status: z.enum(CommandStatus),
    attempts: z.number().int(),
    next_attempt_at: z.date(),
})

// The retry time is computed by the database (now() + delay), the same clock lockNextPendingCommand
// compares against. A Node timestamp here would be off by the difference between the two clocks.
export async function registerCommandFailure(command: PendingCommand, message: string, tx: Prisma.TransactionClient) {
    const attempts = command.attempts + 1
    const reachedLimit = attempts >= MAX_ATTEMPTS
    const status = reachedLimit ? CommandStatus.NEEDS_ACTION : CommandStatus.PENDING
    const nextAttemptAt = reachedLimit
        ? Prisma.sql`next_attempt_at`
        : Prisma.sql`now() + make_interval(secs => ${RETRY_DELAY_SECONDS})`

    const rows = await tx.$queryRaw`
        UPDATE command_executions
        SET attempts = ${attempts},
            last_response = ${message},
            status = ${status}::"CommandStatus",
            next_attempt_at = ${nextAttemptAt},
            updated_at = now()
        WHERE id = ${command.id}
        RETURNING status::text AS status, attempts, next_attempt_at
    `

    const failed = z.array(failedCommandSchema).length(1).parse(rows)[0]
    return { status: failed.status, attempts: failed.attempts, nextAttemptAt: failed.next_attempt_at }
}
