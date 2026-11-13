import { Rcon } from "rcon-client"
import { env } from "../config/env"
import { logPipelineError } from "./pipeline-log"

const RCON_TIMEOUT_MS = 5000

export interface RconConfig {
    host: string
    port: number
    password: string
}

export function getRconConfig(): RconConfig | null {
    const { RCON_HOST, RCON_PORT, RCON_PASSWORD } = env

    if (!RCON_HOST || !RCON_PORT || !RCON_PASSWORD) return null

    return { host: RCON_HOST, port: RCON_PORT, password: RCON_PASSWORD }
}

const CONNECT_TIMEOUT_MS = 5000

export type RconHealth = { connected: true } | { connected: false, reason: string }

class RconConnectTimeoutError extends Error {
    constructor() {
        super(`tempo esgotado (${CONNECT_TIMEOUT_MS / 1000}s)`)
    }
}

function errorCode(error: unknown) {
    return error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : undefined
}

function describeRconError(error: unknown): string {
    if (error instanceof RconConnectTimeoutError) return error.message

    switch (errorCode(error)) {
        case "ECONNREFUSED": return "conexão recusada"
        case "ENOTFOUND":
        case "EAI_AGAIN": return "host não encontrado"
        case "ECONNRESET": return "conexão encerrada pelo servidor"
        case "ETIMEDOUT":
        case "EHOSTUNREACH":
        case "ENETUNREACH": return "host inacessível"
    }

    const message = error instanceof Error ? error.message : String(error)
    if (message === "Authentication failed") return "senha incorreta"
    if (message.startsWith("Timeout for packet")) return "tempo esgotado esperando a resposta da autenticação"
    return message
}

// Health check only: connects, authenticates and disconnects, never sends a command.
// rcon-client has no connect timeout, so the socket is destroyed after CONNECT_TIMEOUT_MS.
export async function checkRconConnection(config: RconConfig): Promise<RconHealth> {
    const rcon = new Rcon({ ...config, timeout: CONNECT_TIMEOUT_MS })
    rcon.on("error", () => undefined) // failures are reported through the connect rejection

    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
            const error = new RconConnectTimeoutError()
            rcon.socket?.destroy(error)
            reject(error)
        }, CONNECT_TIMEOUT_MS)
    })

    try {
        await Promise.race([rcon.connect(), timeout])
        await rcon.end().catch(() => undefined)
        return { connected: true }
    } catch (error) {
        rcon.socket?.destroy()
        return { connected: false, reason: describeRconError(error) }
    } finally {
        clearTimeout(timer)
    }
}

// Vanilla/Paper output: "There are 2 of a max of 20 players online: Steve, Alex".
// With nobody online the list after the colon is empty.
const LIST_OUTPUT_REGEX = /^There are \d+ of a max of \d+ players online:(.*)$/s

export function parseOnlinePlayers(output: string): string[] {
    const match = LIST_OUTPUT_REGEX.exec(output.trim())
    if (!match) throw new Error(`Resposta inesperada do minecraft:list: ${output}`)

    return match[1].split(",").map(name => name.trim()).filter(name => name.length > 0)
}

// "minecraft:" runs the vanilla command, not a plugin's /list (e.g. Essentials) with another format.
export async function listOnlinePlayers(config: RconConfig): Promise<string[]> {
    return parseOnlinePlayers(await sendRconCommand(config, "minecraft:list"))
}

export async function sendRconCommand(config: RconConfig, command: string): Promise<string> {
    const rcon = new Rcon({ ...config, timeout: RCON_TIMEOUT_MS })

    // Without a listener, a socket error emitted after connect would crash the process.
    rcon.on("error", error => logPipelineError("rcon.connection_error", error))

    await rcon.connect()

    try {
        return await rcon.send(command)
    } finally {
        await rcon.end().catch(() => undefined)
    }
}
