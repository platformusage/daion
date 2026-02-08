export type AlertConfig = {
    alertWebhookUrl?: string;
    alertCooldownMs: number;
    serviceName: string;
};

export class AlertSink {
    private lastSent = new Map<string, number>();

    constructor(private readonly cfg: AlertConfig) {}

    async notify(event: string, payload: Record<string, unknown>) {
        if (!this.cfg.alertWebhookUrl) {
            return;
        }
        const now = Date.now();
        const last = this.lastSent.get(event) ?? 0;
        if (now - last < this.cfg.alertCooldownMs) {
            return;
        }
        this.lastSent.set(event, now);
        try {
            const body = {
                service: this.cfg.serviceName,
                event,
                ts: new Date().toISOString(),
                payload,
            };
            await fetch(this.cfg.alertWebhookUrl, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(body),
            });
        } catch (err) {
            // Avoid crashing the main loop due to alerting failures.
            // eslint-disable-next-line no-console
            console.warn('Alert delivery failed', err);
        }
    }
}
