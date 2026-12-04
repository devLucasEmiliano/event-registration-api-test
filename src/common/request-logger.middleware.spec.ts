import { EventEmitter } from 'node:events';
import { Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { requestLogger } from './request-logger.middleware.js';

describe('requestLogger', () => {
  it('logs method, path, status and duration when the response finishes', () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    const req = {
      method: 'GET',
      path: '/payments',
      headers: { 'x-api-key': 'secret-key' },
    } as unknown as Request;
    const res = Object.assign(new EventEmitter(), { statusCode: 200 });
    const next = vi.fn();

    requestLogger(req, res as unknown as Response, next);
    expect(next).toHaveBeenCalledOnce();
    expect(log).not.toHaveBeenCalled();

    res.emit('finish');
    expect(log).toHaveBeenCalledWith({
      method: 'GET',
      path: '/payments',
      statusCode: 200,
      durationMs: expect.any(Number),
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret-key');
    log.mockRestore();
  });
});
