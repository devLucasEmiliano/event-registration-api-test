// @Type() reads decorator metadata, so this file cannot rely on Nest loading it first.
import 'reflect-metadata';
import { plainToInstance, Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsString,
  IsUrl,
  Max,
  Min,
  validateSync,
} from 'class-validator';

export class EnvironmentVariables {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  @IsString()
  @IsNotEmpty()
  DATABASE_URL: string;

  @IsUrl({ require_tld: false })
  GATEWAY_BASE_URL: string;

  @IsString()
  @IsNotEmpty()
  GATEWAY_TOKEN: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  GATEWAY_TIMEOUT_MS: number = 5000;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  RESERVATION_TTL_MINUTES: number = 30;
}

export function validate(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config);
  const errors = validateSync(validated);

  if (errors.length > 0) {
    // Names and rules only: the values include the gateway token.
    const lines = errors.flatMap((error) =>
      Object.values(error.constraints ?? {}),
    );
    throw new Error(`Invalid environment variables:\n- ${lines.join('\n- ')}`);
  }

  return validated;
}
