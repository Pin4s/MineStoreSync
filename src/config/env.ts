import 'dotenv/config'
import z from 'zod'

const requiredValue = z.string().trim().min(1)
const port = z.coerce.number().int().min(1).max(65535)
// An empty line in .env (e.g. "STORE_URL=") means "not set", so the default applies.
const emptyAsUnset = (value: unknown) => value === "" ? undefined : value

const envSchema = z.object({
    DATABASE_URL: requiredValue,
    CENTRALCART_WEBHOOK_SECRET: requiredValue,
    ENVIRONMENT: requiredValue,
    PORT: port.default(3333),
    GOAL_TARGET_CENTS: z.coerce.number().int().positive(),
    GOAL_ANNOUNCE_INTERVAL_MINUTES: z.preprocess(emptyAsUnset, z.coerce.number().int().min(0).default(15)),
    GOAL_REWARD_LABEL: z.preprocess(emptyAsUnset, requiredValue.max(60).default("bônus global")),
    STORE_URL: z.preprocess(emptyAsUnset, z.url({ protocol: /^https?$/ }).optional()),
    OFFLINE_RECHECK_SECONDS: z.preprocess(emptyAsUnset, z.coerce.number().int().positive().default(60)),
    RCON_HOST: requiredValue.optional(),
    RCON_PORT: port.optional(),
    RCON_PASSWORD: requiredValue.optional(),
})

const result = envSchema.safeParse(process.env)

if (!result.success) {
    const problems = result.error.issues.map(issue => `- ${issue.path.join('.')}: ${issue.message}`)
    console.error(`Invalid environment variables:\n${problems.join('\n')}`)
    process.exit(1)
}

export const env = result.data
