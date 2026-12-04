import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CreateRegistrationDto {
  @ApiProperty({ example: 'Ana Souza', maxLength: 255 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  participantName: string;

  @ApiProperty({
    example: 'ana@example.com',
    maxLength: 255,
    description:
      'Gravado em minúsculas, para que a mesma pessoa não se inscreva duas vezes mudando a caixa das letras.',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(255)
  participantEmail: string;
}
