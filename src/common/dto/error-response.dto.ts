import { ApiProperty } from '@nestjs/swagger';

// Formato único de erro da API, produzido pelo HttpErrorFilter.
// Esta classe existe só para o Swagger descrever esse formato.
export class ErrorResponseDto {
  @ApiProperty({ example: 404 })
  statusCode: number;

  @ApiProperty({ example: 'EVENT_NOT_FOUND' })
  code: string;

  @ApiProperty({ example: 'Evento não encontrado.' })
  message: string;

  @ApiProperty({
    type: [Object],
    example: [],
    description: 'Em erros de validação, lista os campos recusados.',
  })
  details: unknown[];
}
