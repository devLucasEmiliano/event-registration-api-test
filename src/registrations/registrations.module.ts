import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EventsModule } from '../events/events.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { Registration } from './entities/registration.entity.js';
import { RegistrationExpirationJob } from './registration-expiration.job.js';
import { RegistrationsController } from './registrations.controller.js';
import { RegistrationsService } from './registrations.service.js';

@Module({
  imports: [
    EventsModule,
    PaymentsModule,
    TypeOrmModule.forFeature([Registration]),
  ],
  controllers: [RegistrationsController],
  providers: [RegistrationsService, RegistrationExpirationJob],
})
export class RegistrationsModule {}
