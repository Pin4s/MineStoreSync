import { env } from "./config/env"
import { app } from "./app"
import { prisma } from "./lib/prisma"
import { checkRconConnection, getRconConfig } from "./lib/rcon"
import { logPipeline } from "./lib/pipeline-log"
import { WebhookEventsWorker } from "./workers/webhook-events.worker"
import { CommandExecutionsWorker } from "./workers/command-executions.worker"
import { TopBuyerWorker } from "./workers/top-buyer.worker"

const port = env.PORT
const worker = new WebhookEventsWorker()
const topBuyerWorker = new TopBuyerWorker()

const rconConfig = getRconConfig()
const commandWorker = rconConfig ? new CommandExecutionsWorker(rconConfig) : null

app.addHook("onClose", async () => {
    worker.stop();
    topBuyerWorker.stop();
    commandWorker?.stop();
});

async function shutdown() {
    try {
        await app.close();
    } catch (error) {
        app.log.error(error);
        process.exitCode = 1;
    }
}

process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());

async function healthCheck(name: string, check: () => Promise<unknown>) {
    try {
        await check()
        console.info(`[Health] ${name}: OK`)
    } catch (error) {
        console.error(`[Health] ${name}: FAIL`, error)
        process.exit(1)
    }
}

// Unlike the checks above, an RCON failure does not stop the boot: commands stay queued and the
// sender retries them when the server comes back. The password is never logged.
async function rconHealthCheck() {
    if (!rconConfig) {
        console.info("[Health] RCON: NÃO CONFIGURADO (envio desligado)")
        return
    }

    const target = `host: ${rconConfig.host} | porta: ${rconConfig.port}`
    const health = await checkRconConnection(rconConfig)

    if (health.connected) {
        console.info(`[Health] RCON: CONECTADO | ${target}`)
    } else {
        console.warn(`[Health] RCON: FALHA | ${target} | motivo: ${health.reason}`)
    }
}

async function bootstrap() {
    await healthCheck("DB", () => prisma.$queryRaw`SELECT 1`)
    await healthCheck("API", () => app.listen({ port, host: "0.0.0.0" }))
    await healthCheck("Worker", () => prisma.webhookEvents.findFirst({ select: { id: true } }))
    await rconHealthCheck()

    console.info(`Server is running on port ${port}`)
    worker.start()
    topBuyerWorker.start()

    if (commandWorker) {
        commandWorker.start()
    } else {
        logPipeline("commands.rcon_disabled")
    }
}

void bootstrap()
