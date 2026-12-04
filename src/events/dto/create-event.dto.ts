import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsDate,
  IsInt,
  IsNotEmpty,
  IsString,
  Max,
  MaxLength,
  Min,
  MinDate,
} from 'class-validator';

// Maior valor que cabe em uma coluna integer do PostgreSQL.
const INT_MAX = 2147483647;

export class CreateEventDto {
  @ApiProperty({ example: 'Workshop de NestJS', maxLength: 255 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @ApiProperty({
    example: '2027-01-15T19:00:00Z',
    description:
      'Início do evento em ISO 8601, com fuso horário. Precisa estar no futuro.',
  })
  @Type(() => Date)
  @IsDate()
  @MinDate(() => new Date())
  startsAt: Date;

  @ApiProperty({
    type: 'integer',
    example: 30,
    minimum: 1,
    description: 'Número de vagas.',
  })
  @IsInt()
  @Min(1)
  @Max(INT_MAX)
  capacity: number;

  @ApiProperty({
    type: 'integer',
    example: 15000,
    minimum: 1,
    description: 'Preço em centavos. 15000 equivale a R$ 150,00.',
  })
  @IsInt()
  @Min(1)
  @Max(INT_MAX)
  priceCents: number;
}
