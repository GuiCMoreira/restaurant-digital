import type { MessageErrorHandler } from '@golevelup/nestjs-rabbitmq';

const RETRY_DELAY_MS = 10_000;

/**
 * Tenta a mensagem mais uma vez depois de uma pausa e então a descarta. Sem isso, uma
 * mensagem com erro volta para a fila sem parar e consome a cota do plano gratuito.
 */
export const retryOnceHandler: MessageErrorHandler = async (
  channel,
  message,
  error,
) => {
  const isRetry = message.fields.redelivered;
  console.error(
    `[Fila] erro em ${message.fields.routingKey} (${isRetry ? 'descartada' : 'nova tentativa'}):`,
    error?.message ?? error,
  );

  if (!isRetry) {
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
  }
  try {
    channel.nack(message, false, !isRetry);
  } catch {
    // o canal caiu durante a pausa: o RabbitMQ reentrega a mensagem sozinho
  }
};
