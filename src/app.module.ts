import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EventsModule } from './events/events.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { RegistrationsModule } from './registrations/registrations.module.js';
import { validate } from './config/env.validation.js';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ApiKeyGuard } from './common/auth/api-key.guard.js';
import { HttpErrorFilter } from './common/filters/http-error.filter.js';
import { validationPipe } from './common/validation.pipe.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        url: config.getOrThrow<string>('DATABASE_URL'),
        autoLoadEntities: true,
        synchronize: false,
      }),
    }),
    // Registrado só aqui: cada forRoot() extra agendaria as tarefas de novo.
    ScheduleModule.forRoot(),
    EventsModule,
    RegistrationsModule,
    PaymentsModule,
  ],
  providers: [
    { provide: APP_PIPE, useValue: validationPipe },
    { provide: APP_FILTER, useClass: HttpErrorFilter },
    // useExisting deixa os testes e2e trocarem o guard com overrideProvider.
    ApiKeyGuard,
    { provide: APP_GUARD, useExisting: ApiKeyGuard },
  ],
})
export class AppModule {}
