import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { RegistrationsService } from './registrations.service.js';

@Injectable()
export class RegistrationExpirationJob {
  constructor(private readonly registrationsService: RegistrationsService) {}

  // O @nestjs/schedule captura e registra em log qualquer erro deste método,
  // então uma execução com falha não derruba o processo.
  @Cron(CronExpression.EVERY_MINUTE)
  run(): Promise<void> {
    return this.registrationsService.expireOverdue(new Date());
  }
}
