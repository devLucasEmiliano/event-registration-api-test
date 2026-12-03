import { BadRequestException, ValidationPipe } from '@nestjs/common';

export const validationPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  exceptionFactory: (errors) =>
    new BadRequestException({
      message: 'Dados inválidos.',
      details: errors.map((error) => ({
        field: error.property,
        messages: Object.values(error.constraints ?? {}),
      })),
    }),
});
