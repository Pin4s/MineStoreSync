// Manual test tool: sends a signed ORDER_APPROVED webhook to the local server (127.0.0.1:PORT, default 3333).
// Usage: npm run send:test-webhook -- <nickname> [valor em reais] [paid_at ISO com fuso]
//   npm run send:test-webhook -- Steve
//   npm run send:test-webhook -- Steve 49.90
//   npm run send:test-webhook -- Steve 49.90 2026-10-31T23:30:00-03:00
import { createHmac } from "node:crypto";
import z from "zod";
import { verifyWebhookSignature } from "../src/modules/webhooks/webhooks.signature";

const DEFAULT_PRICE = 10

const argsSchema = z.tuple([
    z.string().min(1, "informe o nickname"),
    z.coerce.number().positive("o valor deve ser maior que zero").optional(),
    z.iso.datetime({ offset: true, message: "paid_at deve ser ISO com fuso, ex.: 2026-11-12T10:00:00-03:00" }).optional(),
])

const envSchema = z.object({
    CENTRALCART_WEBHOOK_SECRET: z.string().trim().min(1, "CENTRALCART_WEBHOOK_SECRET não está definido"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3333),
})

// Same scheme the system validates: HMAC-SHA256 hex of `${timestamp}.${raw body}`.
function sign(timestamp: string, rawBody: string, secret: string) {
    return createHmac("sha256", secret).update(`${timestamp}.`).update(rawBody).digest("hex")
}

async function main() {
    const args = argsSchema.safeParse(process.argv.slice(2))
    if (!args.success) {
        console.error(`Argumentos inválidos: ${args.error.issues.map(issue => issue.message).join("; ")}`)
        console.error("Uso: npm run send:test-webhook -- <nickname> [valor em reais] [paid_at ISO com fuso]")
        process.exitCode = 1
        return
    }

    const config = envSchema.safeParse(process.env)
    if (!config.success) {
        console.error(`Configuração inválida: ${config.error.issues.map(issue => issue.message).join("; ")}`)
        process.exitCode = 1
        return
    }

    const [nickname, price = DEFAULT_PRICE, paidAt = new Date().toISOString()] = args.data
    const { CENTRALCART_WEBHOOK_SECRET: secret, PORT: port } = config.data
    const id = `test-${Date.now()}`

    const rawBody = JSON.stringify({
        id,
        event: "ORDER_APPROVED",
        date: new Date().toISOString(),
        data: { client_identifier: nickname, internal_id: `test-order-${Date.now()}`, price, paid_at: paidAt },
    })

    const timestamp = String(Math.floor(Date.now() / 1000))
    const signature = sign(timestamp, rawBody, secret)

    // Self-check with the system's own verifier, so a mismatch shows up here and not as a 401.
    const check = verifyWebhookSignature({
        headers: { "x-centralcart-signature": signature, "x-centralcart-timestamp": timestamp },
        rawBody: Buffer.from(rawBody, "utf8"),
        secret,
        now: new Date(),
    })
    if (check !== "valid") throw new Error(`a assinatura gerada não passou na verificação do sistema (${check})`)

    // 127.0.0.1, not "localhost": Node's fetch resolves localhost to ::1 first, and the server
    // listens on 0.0.0.0 (IPv4 only), so "localhost" would be refused.
    const url = `http://127.0.0.1:${port}/webhooks/central-cart`
    console.log(`POST ${url}`)
    console.log(`  evento ${id} | nickname ${nickname} | R$ ${price.toFixed(2)} | paid_at ${paidAt}`)

    const response = await fetch(url, {
        method: "POST",
        headers: {
            "content-type": "application/json",
            "x-centralcart-timestamp": timestamp,
            "x-centralcart-signature": signature,
        },
        body: rawBody,
    })

    console.log(`HTTP ${response.status}`)
    console.log(await response.text())
    if (!response.ok) process.exitCode = 1
}

// fetch wraps the network error (e.g. ECONNREFUSED when the server is not running) in `cause`.
function describeError(error: unknown) {
    if (!(error instanceof Error)) return String(error)
    const cause = error.cause instanceof Error ? ` (${error.cause.message})` : ""
    return `${error.message}${cause}`
}

main().catch(error => {
    console.error(`Falha ao enviar: ${describeError(error)}`)
    process.exitCode = 1
})
