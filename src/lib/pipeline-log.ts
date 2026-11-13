type PipelineContext = Record<string, string | number | boolean | null>;

const messages: Record<string, string> = {
    "worker.started": "Worker iniciado. Aguardando webhooks",
    "worker.stopped": "Worker parado",
    "worker.poll_failed": "Worker falhou ao buscar ou processar um webhook",
    "webhook.received": "Webhook recebido",
    "webhook.signature_bypassed": "ATENÇÃO: assinatura NÃO verificada porque ENVIRONMENT=dev. Nunca use dev em produção",
    "webhook.signature_rejected": "Webhook recusado: assinatura inválida",
    "webhook.payload_rejected": "Webhook recusado: dados inválidos",
    "webhook.validated": "Webhook validado",
    "webhook.saved": "Webhook salvo. Aguardando o worker",
    "webhook.duplicate": "Webhook já recebido anteriormente",
    "webhook.save_failed": "Falha ao salvar o webhook",
    "webhook.selected": "Worker começou a processar o webhook",
    "webhook.payload_parsed": "Dados do webhook lidos",
    "webhook.processing_failed": "Falha durante o processamento",
    "webhook.failed_status_saved": "Webhook marcado como falho",
    "webhook.processed": "Pipeline concluída. Webhook marcado como processado",
    "player.resolved": "Jogador encontrado ou criado",
    "purchase.saved": "Compra salva",
    "rules.started": "Regras iniciadas para a compra",
    "rules.purchase_missing": "Compra não encontrada para aplicar as regras",
    "rules.period_resolved": "Período da regra definido",
    "rules.commands_ready": "Regras concluídas. Comandos preparados",
    "rules.completed": "Etapa de regras finalizada",
    "trigger.duplicate_found": "Gatilho já disparado para este alvo e período",
    "goal.cycle_created": "Novo ciclo da meta coletiva iniciado",
    "goal.progress": "Progresso da meta coletiva",
    "goal.reached": "Meta coletiva atingida. Espera de 1h iniciada",
    "goal.purchase_ignored": "Compra não conta para a meta coletiva",
    "leader.changed": "Novo Top Apoiador do mês",
    "top_buyer.worker_started": "Verificação do maior comprador iniciada (a cada 1 min)",
    "top_buyer.worker_stopped": "Verificação do maior comprador parada",
    "top_buyer.check_failed": "Falha na verificação do maior comprador",
    "top_buyer.deferred": "Fechamento do mês adiado: há webhooks pendentes na fila",
    "top_buyer.empty": "Mês sem compras: nenhum maior comprador para premiar",
    "top_buyer.closed": "Mês fechado. Maior comprador premiado",
    "trigger.saved": "Gatilho criado",
    "commands.templates_loaded": "Modelos de comando encontrados",
    "commands.execution_saved": "Comando colocado na fila",
    "commands.queued": "Fila de comandos pronta",
    "commands.rcon_disabled": "Envio de comandos DESLIGADO: defina RCON_HOST, RCON_PORT e RCON_PASSWORD para ativar",
    "commands.worker_started": "Worker de envio iniciado. Aguardando comandos",
    "commands.worker_stopped": "Worker de envio parado",
    "commands.worker_poll_failed": "Worker de envio falhou ao buscar ou gravar um comando",
    "command.selected": "Enviando comando via RCON",
    "command.sent": "Comando enviado",
    "command.waiting_player": "Jogador offline. Aguardando ficar online",
    "command.player_online": "Jogador online. Enviando comando",
    "command.send_failed": "Falha ao enviar comando via RCON",
    "command.retry_scheduled": "Nova tentativa de envio agendada",
    "command.needs_action": "Comando precisa de ação manual: tentativas esgotadas",
    "rcon.connection_error": "Erro na conexão RCON",
    "goal_announce.worker_started": "Anúncio da meta no chat iniciado",
    "goal_announce.worker_stopped": "Anúncio da meta no chat parado",
    "goal_announce.disabled": "Anúncio da meta no chat DESLIGADO (GOAL_ANNOUNCE_INTERVAL_MINUTES=0)",
    "goal_announce.sent": "Progresso da meta anunciado no chat",
    "goal_announce.skipped": "Anúncio da meta pulado",
    "goal_announce.failed": "Falha ao anunciar a meta no chat. Nova tentativa só no próximo intervalo"
};

const labels: Record<string, string> = {
    requestId: "requisição",
    webhookEventId: "webhook",
    externalId: "evento externo",
    eventType: "tipo",
    attempt: "tentativa",
    issues: "problemas",
    playerId: "jogador",
    purchaseId: "compra",
    periodKey: "período",
    triggerExecutionId: "gatilho",
    triggerKey: "regra",
    commandExecutionId: "comando",
    sortOrder: "ordem",
    commandCount: "comandos",
    count: "quantidade",
    nextAttemptAt: "próxima tentativa",
    maxAttempts: "máximo de tentativas",
    goalCycleId: "ciclo",
    totalCents: "total (centavos)",
    targetCents: "meta (centavos)",
    startedAt: "início",
    cooldownUntil: "espera até",
    pendingCount: "webhooks pendentes",
    nickname: "nick",
    reason: "motivo",
    percent: "progresso (%)",
    intervalMinutes: "intervalo (min)"
};

const reasons: Record<string, string> = {
    invalid_headers: "cabeçalhos ausentes ou inválidos",
    mismatch: "assinatura não confere",
    expired: "timestamp fora da janela de 5 minutos",
    missing_body: "corpo da requisição ausente",
    invalid_json: "corpo não é um objeto JSON válido",
    cooldown: "compra durante a espera de 1h após a meta",
    outside_cycle: "compra anterior ao ciclo atual",
    goal_cooldown: "meta atingida, em espera de 1h"
};

const warnings = new Set([
    "webhook.signature_bypassed",
    "webhook.signature_rejected",
    "webhook.payload_rejected",
    "webhook.duplicate",
    "webhook.failed_status_saved",
    "rules.purchase_missing",
    "trigger.duplicate_found",
    "commands.rcon_disabled",
    "command.retry_scheduled",
    "command.waiting_player",
    "command.needs_action",
    "top_buyer.deferred"
]);

const successes = new Set([
    "webhook.saved",
    "webhook.processed",
    "purchase.saved",
    "trigger.saved",
    "commands.queued",
    "command.sent",
    "goal.reached",
    "top_buyer.closed"
]);

function formatContext(context: PipelineContext): string {
    return Object.entries(context)
        .map(([key, value]) => {
            const readableValue = key === "reason"
                ? (reasons[String(value)] ?? String(value))
                : String(value);
            return `${labels[key] ?? key}: ${readableValue.replace(/[\r\n\t]/g, " ")}`;
        })
        .join(" | ");
}

function formatLine(step: string, context: PipelineContext, icon: string): string {
    const time = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
    const details = formatContext(context);
    return `[${time}] ${icon} ${messages[step] ?? step}${details ? ` | ${details}` : ""}`;
}

export function logPipeline(step: string, context: PipelineContext = {}): void {
    const icon = warnings.has(step) ? "⚠️" : successes.has(step) ? "✅" : "➡️";
    const line = formatLine(step, context, icon);
    if (warnings.has(step)) console.warn(line);
    else console.info(line);
}

export function logPipelineError(step: string, error: unknown, context: PipelineContext = {}): void {
    const reason = error instanceof Error ? error.message : String(error);
    console.error(`${formatLine(step, context, "❌")} | erro: ${reason.replace(/[\r\n\t]/g, " ")}`);
    if (error instanceof Error && error.stack) console.error(error.stack);
}
