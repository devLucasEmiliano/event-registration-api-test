// Código de erro de negócio e o status HTTP que ele vira.
export const ERROR_STATUS = {
  EVENT_NOT_FOUND: 404,
  REGISTRATION_NOT_FOUND: 404,
  PAYMENT_NOT_FOUND: 404,
  EVENT_SOLD_OUT: 409,
  EVENT_ALREADY_STARTED: 409,
  REGISTRATION_ALREADY_EXISTS: 409,
  REGISTRATION_NOT_PENDING: 409,
  RESERVATION_EXPIRED: 409,
  PAYMENT_ALREADY_PENDING: 409,
  PAYMENT_NOT_PENDING: 409,
  PAYMENT_NOT_APPROVED: 409,
  CANCELLATION_DEADLINE_PASSED: 409,
  GATEWAY_ERROR: 502,
  GATEWAY_TIMEOUT: 504,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

export class DomainError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}
