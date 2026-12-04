import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { DomainError, ERROR_STATUS } from '../errors/domain.error.js';

interface ErrorBody {
  statusCode: number;
  code: string;
  message: string;
  details: unknown[];
}

@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const body = this.toBody(exception);
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(body.statusCode)
      .json(body);
  }

  private toBody(exception: unknown): ErrorBody {
    if (exception instanceof DomainError) {
      return {
        statusCode: ERROR_STATUS[exception.code],
        code: exception.code,
        message: exception.message,
        details: [],
      };
    }

    if (!(exception instanceof HttpException)) {
      //O Cliente recebe uma mensagem generica.
      this.logger.error(exception);
      return {
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        code: 'INTERNAL_ERROR',
        message: 'Erro interno. Tente novamente mais tarde!',
        details: [],
      };
    }

    const statusCode = exception.getStatus();
    const payload = exception.getResponse();
    const { code, message, details }: Partial<ErrorBody> =
      typeof payload === 'string' ? { message: payload } : payload;
    return {
      statusCode,
      // Todo 400 é um erro de validação.
      code:
        code ??
        (statusCode === 400 ? 'VALIDATION_ERROR' : HttpStatus[statusCode]),
      message: message ?? exception.message,
      details: details ?? [],
    };
  }
}
