import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Event } from '../events/entities/event.entity.js';
import { GatewayModule } from '../gateway/gateway.module.js';
import { Registration } from '../registrations/entities/registration.entity.js';
import { Payment } from './entities/payment.entity.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';

@Module({
  // Registration e Event entram aqui para ler a inscrição e o evento sem
  // importar o RegistrationsModule: a dependência vai de registrations para
  // payments, nunca o inverso.
  imports: [
    GatewayModule,
    TypeOrmModule.forFeature([Payment, Registration, Event]),
  ],
  controllers: [PaymentsController],
  providers: [PaymentsService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
