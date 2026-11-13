// Command profile (config/commands.*.json): validation and conversion into trigger_commands rows.
// No database access here, so a profile can be checked without touching any database.
import z from "zod";
import { EventColor, markupLine, messageBlock, tellraw } from "../src/lib/minecraft-text";

const PLAYER = "{player}"
// Replaced in message texts by GOAL_REWARD_LABEL when the profile is applied, so the chat says the
// same thing as the goal announcement ("Ao bater: <label>").
const REWARD = "{reward}"

export const RULES = ["FIRST_PURCHASE", "LEADER_CHANGED", "GOAL_REACHED", "TOP_BUYER"] as const
export type Rule = typeof RULES[number]

// Same color per event as the messages had before profiles existed.
const RULE_COLORS: Record<Rule, EventColor> = {
    FIRST_PURCHASE: "green",
    LEADER_CHANGED: "gold",
    GOAL_REACHED: "aqua",
    TOP_BUYER: "light_purple",
}

const singleLine = z.string().trim().min(1).refine(text => !/[\r\n]/.test(text), "não pode ter quebra de linha")

const messageEntry = z.strictObject({
    type: z.literal("message"),
    target: z.enum(["@a", PLAYER]),
    title: singleLine.max(40),
    lines: z.array(singleLine.max(120)).min(1).max(3),
    requiresOnline: z.boolean().default(false),
})

const commandEntry = z.strictObject({
    type: z.literal("command"),
    command: singleLine.max(1000),
    requiresOnline: z.boolean().default(false),
})

const entry = z.discriminatedUnion("type", [messageEntry, commandEntry])
    // A private message only makes sense while the player is online.
    .refine(item => item.type !== "message" || item.target !== PLAYER || item.requiresOnline, {
        message: `mensagem privada (target "${PLAYER}") exige requiresOnline: true`,
    })

type Entry = z.infer<typeof entry>

function mentionsPlayer(item: Entry) {
    const texts = item.type === "message" ? [item.target, item.title, ...item.lines] : [item.command]
    return texts.some(text => text.includes(PLAYER))
}

// GOAL_REACHED is global: there is no player to replace {player} or to wait for.
const goalEntry = entry
    .refine(item => !mentionsPlayer(item), { message: `GOAL_REACHED não tem jogador: não use ${PLAYER}` })
    .refine(item => !item.requiresOnline, { message: "GOAL_REACHED não tem jogador: requiresOnline não é permitido" })

export const profileSchema = z.strictObject({
    FIRST_PURCHASE: z.array(entry).optional(),
    LEADER_CHANGED: z.array(entry).optional(),
    GOAL_REACHED: z.array(goalEntry).optional(),
    TOP_BUYER: z.array(entry).optional(),
}).refine(profile => RULES.some(rule => profile[rule] !== undefined), { message: "o perfil não tem nenhuma regra" })

export type Profile = z.infer<typeof profileSchema>

export interface CommandRow {
    sortOrder: number
    command: string
    requiresOnline: boolean
}

function toCommand(rule: Rule, item: Entry, rewardLabel: string): string {
    if (item.type === "command") return item.command

    const fill = (text: string) => text.replaceAll(REWARD, rewardLabel)
    const component = messageBlock({ color: RULE_COLORS[rule], title: fill(item.title), lines: item.lines.map(line => markupLine(fill(line))) })
    return tellraw(item.target, component)
}

// Only the rules present in the profile; sort_order follows the order in the file (1, 2, 3...).
export function profileCommands(profile: Profile, rewardLabel: string): Map<Rule, CommandRow[]> {
    const result = new Map<Rule, CommandRow[]>()

    for (const rule of RULES) {
        const entries = profile[rule]
        if (entries === undefined) continue

        result.set(rule, entries.map((item, index) => ({
            sortOrder: index + 1,
            command: toCommand(rule, item, rewardLabel),
            requiresOnline: item.requiresOnline,
        })))
    }

    return result
}

export function formatIssues(error: z.ZodError) {
    return error.issues.map(issue => `- ${issue.path.length > 0 ? issue.path.join(".") : "(perfil)"}: ${issue.message}`).join("\n")
}
