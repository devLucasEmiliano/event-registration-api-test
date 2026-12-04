import { ApiProperty } from '@nestjs/swagger';
import { PaymentResponseDto } from './payment-response.dto.js';

export class PaymentListResponseDto {
  @ApiProperty({
    type: [PaymentResponseDto],
    description: 'Pagamentos da página, do mais recente para o mais antigo.',
  })
  items: PaymentResponseDto[];

  @ApiProperty({
    type: 'integer',
    example: 1,
    description: 'Total de pagamentos que atendem aos filtros, sem paginação.',
  })
  total: number;

  @ApiProperty({ type: 'integer', example: 20 })
  limit: number;

  @ApiProperty({ type: 'integer', example: 0 })
  offset: number;
}
