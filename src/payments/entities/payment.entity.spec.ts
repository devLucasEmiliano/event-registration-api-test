import { DomainError } from '../../common/errors/domain.error.js';
import {
  PAYMENT_STATUSES,
  Payment,
  type PaymentStatus,
} from './payment.entity.js';

const now = new Date('2026-12-10T12:00:00Z');

type Transition = {
  name: string;
  from: PaymentStatus;
  to: PaymentStatus;
  run: (payment: Payment) => void;
  field?: 'paidAt' | 'refundedAt' | 'failureReason';
  value?: Date | string;
};

const transitions: Transition[] = [
  {
    name: 'approve',
    from: 'pending',
    to: 'approved',
    run: (p) => p.approve(now),
    field: 'paidAt',
    value: now,
  },
  { name: 'decline', from: 'pending', to: 'declined', run: (p) => p.decline() },
  {
    name: 'fail',
    from: 'pending',
    to: 'failed',
    run: (p) => p.fail('gateway timeout'),
    field: 'failureReason',
    value: 'gateway timeout',
  },
  { name: 'cancel', from: 'pending', to: 'cancelled', run: (p) => p.cancel() },
  { name: 'expire', from: 'pending', to: 'expired', run: (p) => p.expire() },
  {
    name: 'refund',
    from: 'approved',
    to: 'refunded',
    run: (p) => p.refund(now),
    field: 'refundedAt',
    value: now,
  },
];

function build(status: PaymentStatus): Payment {
  return Object.assign(new Payment(), {
    status,
    paidAt: null,
    refundedAt: null,
    failureReason: null,
  });
}

function codeOf(fn: () => void) {
  try {
    fn();
  } catch (error) {
    return (error as DomainError).code;
  }
  return undefined;
}

describe('Payment', () => {
  const cases = transitions.flatMap((t) =>
    PAYMENT_STATUSES.map((status) => ({ t, status })),
  );

  it.each(cases.filter(({ t, status }) => status === t.from))(
    '$t.name moves $status to its target and records the field',
    ({ t, status }) => {
      const payment = build(status);
      t.run(payment);
      expect(payment.status).toBe(t.to);
      if (t.field) expect(payment[t.field]).toBe(t.value);
    },
  );

  it.each(cases.filter(({ t, status }) => status !== t.from))(
    '$t.name rejects from $status and changes nothing',
    ({ t, status }) => {
      const payment = build(status);
      const expected =
        t.name === 'refund' ? 'PAYMENT_NOT_APPROVED' : 'PAYMENT_NOT_PENDING';
      expect(codeOf(() => t.run(payment))).toBe(expected);
      expect(payment.status).toBe(status);
      expect(payment.paidAt).toBeNull();
      expect(payment.refundedAt).toBeNull();
      expect(payment.failureReason).toBeNull();
    },
  );
});
