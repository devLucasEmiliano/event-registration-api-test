import { createHash, timingSafeEqual } from 'node:crypto';
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ADMIN_ONLY } from './api-key.decorators.js';

type Role = 'admin' | 'client';

// O timingSafeEqual exige dois buffers do mesmo tamanho: o SHA-256 deixa
// qualquer chave com 32 bytes, sem revelar o tamanho da chave certa.
function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

// Guard global: toda rota pede o cabeçalho X-API-Key. A chave admin pode
// tudo; a chave cliente não passa nas rotas marcadas com @AdminOnly().
@Injectable()
export class ApiKeyGuard implements CanActivate {
  private readonly keys: [Buffer, Role][];

  constructor(
    private readonly reflector: Reflector,
    config: ConfigService,
  ) {
    this.keys = [
      [digest(config.getOrThrow<string>('ADMIN_API_KEY')), 'admin'],
      [digest(config.getOrThrow<string>('CLIENT_API_KEY')), 'client'],
    ];
  }

  canActivate(context: ExecutionContext): boolean {
    const key = context
      .switchToHttp()
      .getRequest<Request>()
      .header('x-api-key');
    const role = key ? this.roleFor(key) : undefined;
    if (!role) {
      throw new UnauthorizedException({
        code: 'INVALID_API_KEY',
        message: 'Chave de acesso ausente ou inválida.',
      });
    }

    const adminOnly = this.reflector.getAllAndOverride<boolean>(ADMIN_ONLY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (adminOnly && role !== 'admin') {
      throw new ForbiddenException({
        code: 'ADMIN_KEY_REQUIRED',
        message: 'Esta rota exige a chave de administrador.',
      });
    }
    return true;
  }

  private roleFor(key: string): Role | undefined {
    const received = digest(key);
    return this.keys.find(([expected]) =>
      timingSafeEqual(received, expected),
    )?.[1];
  }
}
