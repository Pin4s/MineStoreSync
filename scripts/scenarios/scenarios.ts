import z from "zod";
import { prisma } from "../../src/lib/prisma";
import { RconConfig } from "../../src/lib/rcon";
import { processorCommandExecution } from "../../src/workers/command-executions.processor";
import { closePreviousMonth } from "../../src/workers/top-buyer.processor";
import { FakeRcon } from "../fake-rcon";
import { orderBody, postOrder, postWebhook, processWebhooks, sendCommands, sign, nowTimestamp, COMMANDS } from "./harness";

export type Check = [label: string, expected: unknown, actual: unknown]

export interface ScenarioContext {
    rcon: FakeRcon
    rconConfig: RconConfig
    unavailableRcon: RconConfig
}

export interface Scenario {
    id: string
    title: string
    input: string
    run: (context: ScenarioContext) => Promise<Check[]>
}

const iso = (date: Date | null | undefined) => date?.toISOString() ?? null

async function count(triggerKey?: string) {
    return {
        events: await prisma.webhookEvents.count(),
        purchases: await prisma.purchases.count(),
        triggers: await prisma.triggerExecutions.count({ where: triggerKey ? { triggerKey } : {} }),
        commands: await prisma.commandsExecutions.count({ where: triggerKey ? { triggerExecution: { triggerKey } } : {} }),
    }
}

async function commandsOf(triggerKey: string) {
    const rows = await prisma.commandsExecutions.findMany({
        where: { triggerExecution: { triggerKey } },
        orderBy: { createdAt: "asc" },
    })
    return rows.map(row => row.command)
}

async function goalCycles() {
    return prisma.goalCycles.findMany({ orderBy: { startedAt: "asc" } })
}

async function sumSince(startedAt: Date) {
    const result = await prisma.purchases.aggregate({ _sum: { amountCents: true }, where: { purchasedAt: { gte: startedAt } } })
    return result._sum.amountCents ?? 0
}

// The meta is 10000 cents. Purchases at 10:00, 10:10 and 10:20 (SP) add up to 12000.
async function reachGoal(prefix: string) {
    await postOrder({ id: `${prefix}1`, nick: `${prefix}Ana`, price: 40, paidAt: "2026-11-12T10:00:00-03:00" })
    await postOrder({ id: `${prefix}2`, nick: `${prefix}Bia`, price: 30, paidAt: "2026-11-12T10:10:00-03:00" })
    await postOrder({ id: `${prefix}3`, nick: `${prefix}Caio`, price: 50, paidAt: "2026-11-12T10:20:00-03:00" })
    await processWebhooks()
}

export const scenarios: Scenario[] = [
    {
        id: "C1",
        title: "Compra aprovada",
        input: "ORDER_APPROVED assinado, C1Player, R$ 25,00",
        run: async ({ rcon, rconConfig }) => {
            const response = await postOrder({ id: "c1", nick: "C1Player", price: 25, paidAt: "2026-11-10T12:00:00-03:00" })
            await processWebhooks()
            await sendCommands(rconConfig)

            const event = await prisma.webhookEvents.findUnique({ where: { externalId: "c1" } })
            const purchase = await prisma.purchases.findFirst({ include: { player: true } })
            const command = await prisma.commandsExecutions.findFirst()

            return [
                ["HTTP", 200, response.status],
                ["evento", "PROCESSED", event?.status],
                ["jogador (identidade)", "c1player", purchase?.player.nickname],
                ["nick de exibição", "C1Player", purchase?.player.displayName],
                ["compra (centavos)", 2500, purchase?.amountCents],
                ["comando", "SENT", command?.status],
                ["RCON recebeu", ["give C1Player diamond 1"], rcon.received],
            ]
        },
    },
    {
        id: "C2",
        title: "Webhook duplicado",
        input: "O mesmo webhook (mesmo id) enviado 2 vezes",
        run: async () => {
            const body = orderBody({ id: "c2", nick: "C2Player", price: 10, paidAt: "2026-11-10T12:00:00-03:00" })
            const first = await postWebhook(body)
            const second = await postWebhook(body)
            await processWebhooks()
            const totals = await count()

            return [
                ["1º envio", "200 Webhook received", `${first.status} ${first.message}`],
                ["2º envio", "200 Webhook already received", `${second.status} ${second.message}`],
                ["webhook_events", 1, totals.events],
                ["compras", 1, totals.purchases],
            ]
        },
    },
    {
        id: "C3",
        title: "Evento não aprovado ignorado",
        input: "ORDER_CREATED assinado",
        run: async () => {
            const response = await postOrder({ id: "c3", nick: "C3Player", price: 10, paidAt: "2026-11-10T12:00:00-03:00", event: "ORDER_CREATED" })
            await processWebhooks()
            const totals = await count()

            return [
                ["resposta", "200 Webhook ignored", `${response.status} ${response.message}`],
                ["webhook_events", 0, totals.events],
                ["compras", 0, totals.purchases],
            ]
        },
    },
    {
        id: "C4",
        title: "Primeira compra do mês",
        input: "Pin4s compra em 10/11/2026",
        run: async () => {
            await postOrder({ id: "c4", nick: "Pin4s", price: 10, paidAt: "2026-11-10T12:00:00-03:00" })
            await processWebhooks()
            const trigger = await prisma.triggerExecutions.findFirst({ where: { triggerKey: "FIRST_PURCHASE" } })
            const player = await prisma.player.findFirst()

            return [
                ["gatilhos FIRST_PURCHASE", 1, await prisma.triggerExecutions.count({ where: { triggerKey: "FIRST_PURCHASE" } })],
                ["período", "2026-11", trigger?.periodKey],
                ["jogador (identidade)", "pin4s", player?.nickname],
                ["nick de exibição", "Pin4s", player?.displayName],
                ["comandos ({player} com o nick original)", ["give Pin4s diamond 1"], await commandsOf("FIRST_PURCHASE")],
            ]
        },
    },
    {
        id: "C5",
        title: "Segunda compra no mês",
        input: "c5player compra em 03/11 e de novo em 20/11/2026 como C5Player",
        run: async () => {
            await postOrder({ id: "c5a", nick: "c5player", price: 10, paidAt: "2026-11-03T12:00:00-03:00" })
            await postOrder({ id: "c5b", nick: "C5Player", price: 15, paidAt: "2026-11-20T12:00:00-03:00" })
            await processWebhooks()
            const totals = await count("FIRST_PURCHASE")

            return [
                ["compras", 2, totals.purchases],
                ["gatilhos FIRST_PURCHASE", 1, totals.triggers],
                ["comandos FIRST_PURCHASE", 1, totals.commands],
                ["jogadores (mesma identidade)", 1, await prisma.player.count()],
                ["nick de exibição (webhook mais recente)", "C5Player", (await prisma.player.findFirst())?.displayName],
            ]
        },
    },
    {
        id: "C6",
        title: "Compra às 23:30 SP do último dia",
        input: "C6Player compra em 31/10/2026 23:30 SP (já 01/11 em UTC)",
        run: async () => {
            await postOrder({ id: "c6", nick: "C6Player", price: 10, paidAt: "2026-10-31T23:30:00-03:00" })
            await processWebhooks()
            const purchase = await prisma.purchases.findFirst()
            const trigger = await prisma.triggerExecutions.findFirst({ where: { triggerKey: "FIRST_PURCHASE" } })

            return [
                ["purchased_at (UTC)", "2026-11-01T02:30:00.000Z", iso(purchase?.purchasedAt)],
                ["mês da Regra 1", "2026-10", trigger?.periodKey],
            ]
        },
    },
    {
        id: "C7",
        title: "Meta atingida",
        input: "Meta 10000: R$ 40 + 30 + 50 entre 10:00 e 10:20 SP; depois R$ 30 às 11:30",
        run: async () => {
            await reachGoal("C7")
            const goalCommands = await commandsOf("GOAL_REACHED")
            await postOrder({ id: "c7after", nick: "C7Davi", price: 30, paidAt: "2026-11-12T11:30:00-03:00" })
            await processWebhooks()
            const cycles = await goalCycles()
            const next = cycles[1]

            return [
                ["gatilhos GOAL_REACHED", 1, await prisma.triggerExecutions.count({ where: { triggerKey: "GOAL_REACHED" } })],
                ["comandos globais", [COMMANDS.GOAL_REACHED], goalCommands],
                ["atingida em", "2026-11-12T13:20:00.000Z", iso(cycles[0]?.reachedAt)],
                ["espera até", "2026-11-12T14:20:00.000Z", iso(cycles[0]?.cooldownUntil)],
                ["novo ciclo começa em", "2026-11-12T14:20:00.000Z", iso(next?.startedAt)],
                ["soma do novo ciclo (excedente de 2000 descartado)", 3000, next ? await sumSince(next.startedAt) : null],
            ]
        },
    },
    {
        id: "C8",
        title: "Compra durante a espera da meta",
        input: "Meta batida às 10:20; C8Late compra R$ 90 às 10:50; C8After compra R$ 20 às 11:30",
        run: async () => {
            await reachGoal("C8")
            await postOrder({ id: "c8late", nick: "C8Late", price: 90, paidAt: "2026-11-12T10:50:00-03:00" })
            await processWebhooks()
            const cyclesDuringCooldown = (await goalCycles()).length
            const lateFirstPurchase = await prisma.triggerExecutions.count({ where: { triggerKey: "FIRST_PURCHASE", player: { nickname: "c8late" } } })

            await postOrder({ id: "c8after", nick: "C8After", price: 20, paidAt: "2026-11-12T11:30:00-03:00" })
            await processWebhooks()
            const next = (await goalCycles())[1]

            return [
                ["ciclos após a compra na espera", 1, cyclesDuringCooldown],
                ["gatilhos GOAL_REACHED", 1, await prisma.triggerExecutions.count({ where: { triggerKey: "GOAL_REACHED" } })],
                ["Regra 1 do C8Late", 1, lateFirstPurchase],
                ["soma do novo ciclo (R$ 90 da espera fora)", 2000, next ? await sumSince(next.startedAt) : null],
            ]
        },
    },
    {
        id: "C9",
        title: "Maior comprador com empate",
        input: "Outubro: C9Ana R$ 30 (05/10) + 20 (25/10) e C9Bia R$ 50 (10/10); fechamento simulado em 01/11 00:05 SP, 2 vezes",
        run: async () => {
            await postOrder({ id: "c9a1", nick: "C9Ana", price: 30, paidAt: "2026-10-05T12:00:00-03:00" })
            await postOrder({ id: "c9b1", nick: "C9Bia", price: 50, paidAt: "2026-10-10T12:00:00-03:00" })
            await postOrder({ id: "c9a2", nick: "C9Ana", price: 20, paidAt: "2026-10-25T12:00:00-03:00" })
            await processWebhooks()

            const first = await closePreviousMonth(new Date("2026-11-01T03:05:00Z"))
            const second = await closePreviousMonth(new Date("2026-11-01T03:06:00Z"))
            const winner = await prisma.triggerExecutions.findFirst({ where: { triggerKey: "TOP_BUYER" }, include: { player: true } })

            return [
                ["1º fechamento", "2026-10 closed", `${first.periodKey} ${first.result}`],
                ["2º fechamento", "2026-10 already_closed", `${second.periodKey} ${second.result}`],
                ["vencedor (empate em 5000, chegou primeiro)", "c9bia", winner?.player?.nickname],
                ["comandos TOP_BUYER", ["give C9Bia nether_star 1"], await commandsOf("TOP_BUYER")],
            ]
        },
    },
    {
        id: "C10",
        title: "RCON indisponível",
        input: "Comando PENDING e RCON fora do ar; 5 ciclos de envio (espera de 30s adiantada no banco)",
        run: async ({ rcon, unavailableRcon }) => {
            await postOrder({ id: "c10", nick: "C10Player", price: 10, paidAt: "2026-11-10T12:00:00-03:00" })
            await processWebhooks()

            const history: string[] = []
            let firstRetryDelayS: number | null = null

            for (let attempt = 1; attempt <= 5; attempt++) {
                await processorCommandExecution(unavailableRcon)
                const command = await prisma.commandsExecutions.findFirstOrThrow()
                history.push(`${command.attempts}:${command.status}`)

                if (attempt === 1) firstRetryDelayS = Math.round((command.nextAttemptAt.getTime() - Date.now()) / 1000)
                if (command.status === "PENDING") {
                    await prisma.commandsExecutions.update({ where: { id: command.id }, data: { nextAttemptAt: new Date() } })
                }
            }

            const pickedAfterLimit = await processorCommandExecution(unavailableRcon)

            return [
                ["tentativas", "1:PENDING, 2:PENDING, 3:PENDING, 4:PENDING, 5:NEEDS_ACTION", history.join(", ")],
                ["nova tentativa agendada em ~30s", true, firstRetryDelayS !== null && firstRetryDelayS >= 25 && firstRetryDelayS <= 30],
                ["pega de novo depois de NEEDS_ACTION", false, pickedAfterLimit],
                ["RCON recebeu", [], rcon.received],
            ]
        },
    },
    {
        id: "C11",
        title: "Reprocessamento sem duplicar",
        input: "Evento processado e enviado; volta para RECEIVED e é processado e enviado de novo",
        run: async ({ rcon, rconConfig }) => {
            await postOrder({ id: "c11", nick: "C11Player", price: 10, paidAt: "2026-11-10T12:00:00-03:00" })
            await processWebhooks()
            await sendCommands(rconConfig)

            await prisma.webhookEvents.update({ where: { externalId: "c11" }, data: { status: "RECEIVED", nextAttemptAt: new Date() } })
            await processWebhooks()
            await sendCommands(rconConfig)

            const totals = await count()
            const event = await prisma.webhookEvents.findUnique({ where: { externalId: "c11" } })

            return [
                ["evento", "PROCESSED", event?.status],
                ["compras", 1, totals.purchases],
                ["gatilhos (FIRST_PURCHASE + LEADER_CHANGED, este sem comandos)", 2, totals.triggers],
                ["comandos", 1, totals.commands],
                ["RCON recebeu", ["give C11Player diamond 1"], rcon.received],
            ]
        },
    },
    {
        id: "C12",
        title: "Assinatura inválida",
        input: "ORDER_APPROVED assinado com outro secret",
        run: async () => {
            const body = orderBody({ id: "c12", nick: "C12Player", price: 10, paidAt: "2026-11-10T12:00:00-03:00" })
            const timestamp = nowTimestamp()
            const response = await postWebhook(body, { timestamp, signature: sign(body, timestamp, "wrong-secret") })

            return [
                ["HTTP", 401, response.status],
                ["webhook_events", 0, await prisma.webhookEvents.count()],
            ]
        },
    },
    {
        id: "C13",
        title: "Corpo alterado após assinar",
        input: "Assinado com price 10; enviado com price 1000",
        run: async () => {
            const signedBody = orderBody({ id: "c13", nick: "C13Player", price: 10, paidAt: "2026-11-10T12:00:00-03:00" })
            const sentBody = orderBody({ id: "c13", nick: "C13Player", price: 1000, paidAt: "2026-11-10T12:00:00-03:00" })
            const timestamp = nowTimestamp()
            const response = await postWebhook(sentBody, { timestamp, signature: sign(signedBody, timestamp) })

            return [
                ["HTTP", 401, response.status],
                ["webhook_events", 0, await prisma.webhookEvents.count()],
            ]
        },
    },
    {
        id: "C14",
        title: "Troca de líder do mês",
        input: "Nov/2026: C14Ana R$ 10 (10:00); C14Bia R$ 20 (11:00); C14Bia R$ 5 (12:00); C14Ana R$ 15 (13:00, empata em 25); depois tudo reprocessado",
        run: async () => {
            await prisma.triggerCommands.create({ data: { triggerKey: "LEADER_CHANGED", sortOrder: 1, command: "say {player} lidera" } })
            const leaderTriggers = () => prisma.triggerExecutions.count({ where: { triggerKey: "LEADER_CHANGED" } })

            // One purchase at a time, so each one is evaluated with only the earlier ones in the database.
            const buy = async (id: string, nick: string, price: number, paidAt: string) => {
                await postOrder({ id, nick, price, paidAt })
                await processWebhooks()
                return leaderTriggers()
            }

            const afterFirst = await buy("c14a1", "C14Ana", 10, "2026-11-12T10:00:00-03:00")
            const afterOvertake = await buy("c14b1", "C14Bia", 20, "2026-11-12T11:00:00-03:00")
            const afterLeaderBuys = await buy("c14b2", "C14Bia", 5, "2026-11-12T12:00:00-03:00")
            const afterTie = await buy("c14a2", "C14Ana", 15, "2026-11-12T13:00:00-03:00")

            await prisma.webhookEvents.updateMany({ data: { status: "RECEIVED", nextAttemptAt: new Date() } })
            await processWebhooks()

            return [
                ["1ª compra do mês (ninguém → C14Ana): gatilhos", 1, afterFirst],
                ["C14Bia ultrapassa (20 > 10): gatilhos", 2, afterOvertake],
                ["líder C14Bia compra mais: gatilhos", 2, afterLeaderBuys],
                ["empate em 25 (C14Bia chegou primeiro): gatilhos", 2, afterTie],
                ["após reprocessar tudo: gatilhos", 2, await leaderTriggers()],
                ["comandos LEADER_CHANGED", ["say C14Ana lidera", "say C14Bia lidera"], await commandsOf("LEADER_CHANGED")],
            ]
        },
    },
    {
        id: "C15",
        title: "Entrega com jogador offline",
        input: "give (requires_online) + say (ordem 2) para C15Player; 1º envio com ninguém online; depois C15PLAYER aparece no minecraft:list",
        run: async ({ rcon, rconConfig }) => {
            await prisma.triggerCommands.updateMany({ where: { triggerKey: "FIRST_PURCHASE" }, data: { requiresOnline: true } })
            await prisma.triggerCommands.create({ data: { triggerKey: "FIRST_PURCHASE", sortOrder: 2, command: "say {player} recebeu" } })
            const give = () => prisma.commandsExecutions.findFirstOrThrow({ where: { sortOrder: 1 } })
            const say = () => prisma.commandsExecutions.findFirstOrThrow({ where: { sortOrder: 2 } })

            await postOrder({ id: "c15", nick: "C15Player", price: 10, paidAt: "2026-11-12T10:00:00-03:00" })
            await processWebhooks()

            rcon.online.push("OutroJogador")
            await sendCommands(rconConfig)
            const offline = await give()
            const recheckRows = await prisma.$queryRaw`
                SELECT round(extract(epoch FROM next_attempt_at - now()))::int AS seconds FROM command_executions WHERE id = ${offline.id}
            `
            const recheck = z.array(z.object({ seconds: z.number() })).parse(recheckRows)[0]?.seconds
            const sayWhileWaiting = (await say()).status
            const receivedWhileOffline = [...rcon.received]

            await sendCommands(rconConfig)
            const listsBeforeDue = rcon.listRequests

            rcon.online.push("C15PLAYER")
            await prisma.$executeRaw`UPDATE command_executions SET next_attempt_at = now() WHERE id = ${offline.id}`
            await sendCommands(rconConfig)
            const delivered = await give()

            return [
                ["offline: status do give", "WAITING_PLAYER", offline.status],
                ["offline: tentativas gastas", 0, offline.attempts],
                ["offline: nova verificação em ~60s (relógio do banco)", true, recheck !== undefined && recheck >= 55 && recheck <= 60],
                ["offline: say (ordem 2) bloqueado", "PENDING", sayWhileWaiting],
                ["offline: RCON recebeu", [], receivedWhileOffline],
                ["antes de vencer: minecraft:list consultado", 1, listsBeforeDue],
                ["online (C15PLAYER, outra caixa): status do give", "SENT", delivered.status],
                ["online: tentativas gastas", 0, delivered.attempts],
                ["online: RCON recebeu, na ordem", ["give C15Player diamond 1", "say C15Player recebeu"], rcon.received],
            ]
        },
    },
]
