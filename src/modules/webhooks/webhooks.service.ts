
import z from "zod";
import { Prisma, WebhookEvents } from "../../generated/prisma/client";
import { Status } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";



interface WebhookInput {
    externalId: string;
    eventType: string;
    payload: object;
}

export async function saveWebhook({
    externalId, eventType, payload,
}: WebhookInput) {


    // Prisma fills @default(now()) with the Node clock. The queue compares next_attempt_at with the
    // database clock, so it is set to the database now() in the same transaction.
    return prisma.$transaction(async (tx) => {
        const result = await tx.webhookEvents.create({
            data: {
                externalId,
                eventType,
                payload //thats refere at the "data", thats come from request
            }
        })

        await tx.$executeRaw`UPDATE webhook_events SET next_attempt_at = now() WHERE id = ${result.id}`

        return result
    })
}

export const MAX_ATTEMPTS = 5
const RETRY_DELAY_SECONDS = 30

const failedWebhookSchema = z.object({
    status: z.enum(Status),
    attempts: z.number().int(),
    next_attempt_at: z.date(),
})

// The retry time is computed by the database (now() + delay), the same clock findWebhookEvents
// compares against.
export async function registerWebhookFailure(webhookEvent: WebhookEvents, message: string) {
    const attempts = webhookEvent.attempts + 1
    const reachedLimit = attempts >= MAX_ATTEMPTS
    const status = reachedLimit ? Status.FAILED : Status.RECEIVED
    const nextAttemptAt = reachedLimit
        ? Prisma.sql`next_attempt_at`
        : Prisma.sql`now() + make_interval(secs => ${RETRY_DELAY_SECONDS})`

    const rows = await prisma.$queryRaw`
        UPDATE webhook_events
        SET attempts = ${attempts},
            last_error = ${message},
            status = ${status}::"Status",
            next_attempt_at = ${nextAttemptAt},
            updated_at = now()
        WHERE id = ${webhookEvent.id}
        RETURNING status::text AS status, attempts, next_attempt_at
    `

    const failed = z.array(failedWebhookSchema).length(1).parse(rows)[0]
    return { status: failed.status, attempts: failed.attempts, nextAttemptAt: failed.next_attempt_at }
}

export async function updateWebhookStatus(status: Status, webhookEventId: string, message?: string, db: Prisma.TransactionClient = prisma) {

    await db.webhookEvents.update({
        where: { id: webhookEventId },
        data: {
            status: status,
            lastError: status === Status.PROCESSED ? null : message,
            processedAt: status === Status.PROCESSED ? new Date() : null
        }
    })
}

const dueWebhookSchema = z.object({ id: z.string() })

// Eligibility is compared with the database clock (now()), the same clock that wrote next_attempt_at.
export async function findWebhookEvents() {
    const rows = await prisma.$queryRaw`
        SELECT id
        FROM webhook_events
        WHERE status = 'RECEIVED'
          AND next_attempt_at <= now()
        ORDER BY created_at ASC
        LIMIT 1
    `

    const due = z.array(dueWebhookSchema).parse(rows)[0]
    if (!due) return null

    return prisma.webhookEvents.findUnique({ where: { id: due.id } })
}

