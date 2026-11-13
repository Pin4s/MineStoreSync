// Manual test tool: registers in-game messages (tellraw @a) for the event rules, replacing any
// existing commands of these trigger keys. Same block layout as the goal announcement.
// Usage: npm run seed:test-commands
import { env } from "../src/config/env";
import { prisma } from "../src/lib/prisma";
import { body, highlight, messageBlock, tellrawAll } from "../src/lib/minecraft-text";

// {player} goes inside the JSON as is and becomes the player's display name: nicknames only accept
// letters, digits and "_", so they never contain quotes or backslashes.
const PLAYER = highlight("{player}")

const TEST_COMMANDS: Record<string, string> = {
    FIRST_PURCHASE: tellrawAll(messageBlock({
        color: "green",
        title: "PRIMEIRA COMPRA DO MÊS",
        lines: [
            [PLAYER, body(" fez a primeira compra do mês!")],
            [body("Recebeu o "), highlight("bônus mensal de primeira compra"), body(".")],
        ],
    })),
    LEADER_CHANGED: tellrawAll(messageBlock({
        color: "gold",
        title: "NOVO TOP APOIADOR",
        lines: [
            [PLAYER, body(" se tornou o "), highlight("Top Apoiador do mês"), body("!")],
            [body("É o favorito ao "), highlight("prêmio exclusivo"), body(".")],
        ],
    })),
    GOAL_REACHED: tellrawAll(messageBlock({
        color: "aqua",
        title: "META DE APOIO ATINGIDA",
        lines: [
            [highlight(env.GOAL_REWARD_LABEL), body(" liberado para todos!")],
        ],
    })),
    TOP_BUYER: tellrawAll(messageBlock({
        color: "light_purple",
        title: "TOP APOIADOR DO MÊS",
        lines: [
            [PLAYER, body(" foi o "), highlight("Top Apoiador do mês"), body("!")],
            [body("Recebeu o "), highlight("prêmio exclusivo"), body(".")],
        ],
    })),
}

async function main() {
    const triggerKeys = Object.keys(TEST_COMMANDS)

    // Only trigger_commands changes; command_executions already queued keep their own text.
    const [removed, created] = await prisma.$transaction([
        prisma.triggerCommands.deleteMany({ where: { triggerKey: { in: triggerKeys } } }),
        prisma.triggerCommands.createMany({
            data: triggerKeys.map(triggerKey => ({ triggerKey, sortOrder: 1, command: TEST_COMMANDS[triggerKey] })),
        }),
    ])

    console.log(`trigger_commands: ${removed.count} removido(s), ${created.count} cadastrado(s)`)
    for (const triggerKey of triggerKeys) console.log(`  ${triggerKey.padEnd(15)} ${TEST_COMMANDS[triggerKey]}`)
}

main()
    .catch(error => {
        console.error(`Falha ao cadastrar os comandos: ${error instanceof Error ? error.message : String(error)}`)
        process.exitCode = 1
    })
    .finally(() => prisma.$disconnect())
