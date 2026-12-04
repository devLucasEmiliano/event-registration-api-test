import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Registration } from '../registrations/entities/registration.entity.js';
import { Payment } from '../payments/entities/payment.entity.js';
import { Event } from './entities/event.entity.js';
import { EventsController } from './events.controller.js';
import { EventsService } from './events.service.js';

@Module({
  // Registration entra aqui para contar vagas sem importar o RegistrationsModule.
  imports: [TypeOrmModule.forFeature([Event, Registration, Payment])],
  controllers: [EventsController],
  providers: [EventsService],
  exports: [EventsService],
})
export class EventsModule {}
