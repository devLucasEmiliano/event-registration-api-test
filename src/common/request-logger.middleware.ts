import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

const logger = new Logger('HTTP');

// Uma linha por requisição, gravada quando a resposta termina. Só método,
// caminho sem query string, status e duração: nada de corpo nem cabeçalhos,
// que podem trazer e-mail ou a chave de acesso.
export function requestLogger(req: Request, res: Response, next: NextFunction) {
  const start = performance.now();
  res.on('finish', () => {
    logger.log({
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      durationMs: Math.round(performance.now() - start),
    });
  });
  next();
}
