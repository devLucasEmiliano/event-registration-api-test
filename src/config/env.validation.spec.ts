import { validate } from './env.validation.js';

const validEnv = {
  DATABASE_URL: 'postgres://postgres:postgres@localhost:5432/events',
  GATEWAY_BASE_URL: 'https://www.juntosefaz.com.br/gateway/api/v1',
  GATEWAY_TOKEN: 'test-token',
};

describe('validate', () => {
  it('converts numeric variables and applies defaults', () => {
    const env = validate({ ...validEnv, GATEWAY_TIMEOUT_MS: '8000' });

    expect(env.GATEWAY_TIMEOUT_MS).toBe(8000);
    expect(env.PORT).toBe(3000);
    expect(env.RESERVATION_TTL_MINUTES).toBe(30);
  });

  it('rejects an empty gateway token, naming the variable', () => {
    expect(() => validate({ ...validEnv, GATEWAY_TOKEN: '' })).toThrow(
      /GATEWAY_TOKEN/,
    );
  });

  it('reports the invalid variable without echoing its value', () => {
    let message = '';
    try {
      validate({ ...validEnv, GATEWAY_BASE_URL: 'not a url' });
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain('GATEWAY_BASE_URL');
    expect(message).not.toContain('not a url');
  });
});
