import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { GatewayClient } from './gateway.client.js';
import { GatewayError } from './gateway.errors.js';

const BASE_URL = 'https://gateway.test/api/v1';
const TOKEN = 'fake-token-for-tests';
const TIMEOUT_MS = 1234;

const MESSAGES = {
  GATEWAY_TIMEOUT: 'O gateway de pagamento não respondeu a tempo.',
  GATEWAY_ERROR: 'Falha na comunicação com o gateway de pagamento.',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function expectGatewayError(
  call: Promise<unknown>,
  code: keyof typeof MESSAGES,
): Promise<void> {
  const error = await call.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(GatewayError);
  expect(error).toMatchObject({ code, message: MESSAGES[code] });
}

describe('GatewayClient', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let client: GatewayClient;
  let logSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    // Silencia o Logger e guarda o que ele recebeu.
    logSpy = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    errorSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const values: Record<string, unknown> = {
      GATEWAY_BASE_URL: BASE_URL,
      GATEWAY_TOKEN: TOKEN,
      GATEWAY_TIMEOUT_MS: TIMEOUT_MS,
    };
    // Falso em vez do ConfigService real, que leria o process.env primeiro.
    const config = { getOrThrow: (key: string) => values[key] };
    client = new GatewayClient(config as unknown as ConfigService);
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function lastRequest() {
    const [url, init] = fetchMock.mock.calls.at(-1) ?? [];
    return { url, init: init ?? {} };
  }

  it('creates a pix payment converting cents to reais', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          id: 'payments_abc',
          status: 'pending',
          pix_code: 'SIMULATED_PIX_NOT_PAYABLE_payments_abc',
        },
        201,
      ),
    );

    const payment = await client.createPixPayment({
      amountCents: 15000,
      reference: 'ref-1',
    });

    expect(payment).toEqual({
      id: 'payments_abc',
      pixCode: 'SIMULATED_PIX_NOT_PAYABLE_payments_abc',
    });
    const { url, init } = lastRequest();
    expect(url).toBe(`${BASE_URL}/payments`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({
      amount: 150,
      currency: 'BRL',
      method: 'pix',
      reference: 'ref-1',
    });
    expect(init.headers).toEqual({
      Authorization: `Bearer ${TOKEN}`,
      'Content-Type': 'application/json',
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(timeout).toHaveBeenCalledWith(TIMEOUT_MS);
  });

  it.each([
    ['approve', 'approved'],
    ['decline', 'declined'],
    ['cancel', 'cancelled'],
    ['refund', 'refunded'],
    ['expire', 'expired'],
  ] as const)('posts %s for the payment', async (action, status) => {
    fetchMock.mockResolvedValue(jsonResponse({ id: 'payments_a/b', status }));

    await expect(client[action]('payments_a/b')).resolves.toBeUndefined();

    const { url, init } = lastRequest();
    expect(url).toBe(`${BASE_URL}/payments/payments_a%2Fb/${action}`);
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      Authorization: `Bearer ${TOKEN}`,
      'Content-Type': 'application/json',
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('maps a timeout to GATEWAY_TIMEOUT', async () => {
    fetchMock.mockRejectedValue(
      new DOMException('The operation timed out.', 'TimeoutError'),
    );

    await expectGatewayError(client.approve('payments_1'), 'GATEWAY_TIMEOUT');
  });

  it('maps a network failure to GATEWAY_ERROR', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    await expectGatewayError(client.approve('payments_1'), 'GATEWAY_ERROR');
  });

  it.each([401, 422, 429, 500, 503])(
    'maps HTTP %i to GATEWAY_ERROR',
    async (status) => {
      fetchMock.mockResolvedValue(
        jsonResponse({ error: 'request_error' }, status),
      );

      await expectGatewayError(
        client.createPixPayment({ amountCents: 1000, reference: 'ref-1' }),
        'GATEWAY_ERROR',
      );
    },
  );

  it('maps a non-JSON body to GATEWAY_ERROR', async () => {
    fetchMock.mockResolvedValue(
      new Response('<html>Bad gateway</html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      }),
    );

    await expectGatewayError(
      client.createPixPayment({ amountCents: 1000, reference: 'ref-1' }),
      'GATEWAY_ERROR',
    );
  });

  it('maps a creation without pix_code to GATEWAY_ERROR', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ id: 'payments_1', status: 'pending' }, 201),
    );

    await expectGatewayError(
      client.createPixPayment({ amountCents: 1000, reference: 'ref-1' }),
      'GATEWAY_ERROR',
    );
  });

  it('maps an unexpected status to GATEWAY_ERROR', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ id: 'payments_1', status: 'pending' }),
    );

    await expectGatewayError(client.approve('payments_1'), 'GATEWAY_ERROR');
  });

  it('never exposes the token or the gateway body', async () => {
    // Curto para caber inteiro na mensagem de erro do JSON.parse.
    const detail = 'gw-secret';
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ error: detail }, 401))
      .mockResolvedValueOnce(new Response(detail))
      .mockResolvedValueOnce(jsonResponse({ id: detail, status: detail }));
    const input = { amountCents: 1000, reference: 'ref-1' };

    const messages = await Promise.all(
      [
        client.createPixPayment(input),
        client.createPixPayment(input),
        client.approve('payments_1'),
      ].map((call) =>
        call.then(
          () => 'resolved',
          (error: Error) => error.message,
        ),
      ),
    );

    expect(messages).toEqual(Array(3).fill(MESSAGES.GATEWAY_ERROR));
    expect(errorSpy).toHaveBeenCalled();
    const logged = JSON.stringify([
      ...logSpy.mock.calls,
      ...errorSpy.mock.calls,
    ]);
    expect(logged).not.toContain(TOKEN);
    expect(logged).not.toContain(detail);
  });
});
