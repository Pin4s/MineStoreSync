// Manual test tool: registers in-game messages (tellraw @a) for the event rules, replacing any
// existing commands of these trigger keys. Same visual identity as the goal announcement.
// Usage: npm run seed:test-commands
import { env } from "../src/config/env";
import { prisma } from "../src/lib/prisma";
import { highlight, message, plain, reward, tellrawAll, title } from "../src/lib/minecraft-text";

// {player} goes inside the JSON as is: nicknames only accept letters, digits and "_", so they never
// contain quotes or backslashes.
const PLAYER = "{player}"

const TEST_COMMANDS: Record<string, string> = {
    FIRST_PURCHASE: tellrawAll(message(
        highlight(PLAYER), plain(" fez a primeira compra do mês e recebeu o "), reward("bônus mensal de primeira compra"), plain("!"),
    )),
    LEADER_CHANGED: tellrawAll(message(
        highlight(PLAYER), plain(" se tornou o "), title("Top Apoiador do mês"), plain("! É o favorito ao "), reward("prêmio exclusivo"), plain("."),
    )),
    GOAL_REACHED: tellrawAll(message(
        title("Meta de apoio atingida!"), plain(" "), reward(env.GOAL_REWARD_LABEL), plain(" liberado para todos!"),
    )),
    TOP_BUYER: tellrawAll(message(
        highlight(PLAYER), plain(" foi o "), title("Top Apoiador do mês"), plain(" e recebeu o "), reward("prêmio exclusivo"), plain("!"),
    )),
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
