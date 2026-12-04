import { DomainError } from '../common/errors/domain.error.js';

export class GatewayError extends DomainError {
  constructor(code: 'GATEWAY_TIMEOUT' | 'GATEWAY_ERROR', message: string) {
    super(code, message);
  }
}
