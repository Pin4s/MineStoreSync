// Manual test tool: registers harmless, in-game visible commands for the three rules,
// replacing any existing commands of these trigger keys.
// Usage: npm run seed:test-commands
import { prisma } from "../src/lib/prisma";

const TEST_COMMANDS: Record<string, string> = {
    FIRST_PURCHASE: "say [MSSYNC] {player} fez a primeira compra do mês!",
    GOAL_REACHED: "say [MSSYNC] Meta coletiva atingida! Bônus liberado para todos!",
    TOP_BUYER: "say [MSSYNC] {player} foi o maior comprador do mês!",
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
