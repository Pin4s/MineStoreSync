// Applies a command profile to trigger_commands.
// Usage: npm run commands:apply -- config/commands.vanilla.json
//
// For every rule present in the file, its templates are replaced in one transaction. Queued
// command_executions are not affected: each one keeps the command text copied when it was queued
// (there is no foreign key from command_executions to trigger_commands).
import { readFileSync } from "node:fs";
import { CommandRow, formatIssues, profileCommands, profileSchema } from "./commands-profile";

function readJson(path: string): unknown {
    return JSON.parse(readFileSync(path, "utf8"))
}

async function main() {
    const path = process.argv[2]
    if (!path) {
        console.error("Uso: npm run commands:apply -- <arquivo.json>")
        process.exitCode = 1
        return
    }

    let raw: unknown
    try {
        raw = readJson(path)
    } catch (error) {
        console.error(`Não foi possível ler ${path}: ${error instanceof Error ? error.message : String(error)}`)
        process.exitCode = 1
        return
    }

    const parsed = profileSchema.safeParse(raw)
    if (!parsed.success) {
        console.error(`Perfil inválido (${path}), nada foi alterado:\n${formatIssues(parsed.error)}`)
        process.exitCode = 1
        return
    }

    // Loaded only after validation, so an invalid profile never opens a database connection.
    const { env } = await import("../src/config/env.js")
    const { prisma } = await import("../src/lib/prisma.js")

    const rules = profileCommands(parsed.data, env.GOAL_REWARD_LABEL)

    try {
        // Host and port only: the URL also carries the user and password.
        const url = new URL(env.DATABASE_URL)
        console.log(`Banco: ${url.host}`)
        console.log(`Perfil: ${path}`)

        const results = await prisma.$transaction(async (tx) => {
            const summary: { rule: string, rows: CommandRow[], removed: number, created: number }[] = []
            for (const [rule, rows] of rules) {
                const removed = await tx.triggerCommands.deleteMany({ where: { triggerKey: rule } })
                const created = await tx.triggerCommands.createMany({ data: rows.map(row => ({ triggerKey: rule, ...row })) })
                summary.push({ rule, rows, removed: removed.count, created: created.count })
            }
            return summary
        })

        for (const { rule, rows, removed, created } of results) {
            console.log(`\n${rule}: ${removed} removido(s), ${created} cadastrado(s)`)
            for (const row of rows) {
                const kind = row.command.startsWith("tellraw ") ? `mensagem ${row.command.split(" ")[1]}` : "comando"
                const preview = row.command.startsWith("tellraw ") ? "" : `  ${row.command}`
                console.log(`  ${row.sortOrder}. ${kind}${row.requiresOnline ? " (exige online)" : ""}${preview}`)
            }
        }
    } finally {
        await prisma.$disconnect()
    }
}

main().catch(error => {
    console.error(`Falha ao aplicar o perfil (nada foi alterado): ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
})
