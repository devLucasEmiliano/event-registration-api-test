import type { ConfigService } from '@nestjs/config';
import { GatewayClient } from './gateway.client.js';

const BASE_URL = 'https://gateway.test/api/v1';
const TOKEN = 'fake-token-for-tests';
const TIMEOUT_MS = 1234;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('GatewayClient', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let client: GatewayClient;

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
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
});
