import { DomainError } from '../../common/errors/domain.error.js';
import {
  Registration,
  type RegistrationStatus,
} from './registration.entity.js';

const now = new Date('2026-12-10T12:00:00Z');
const future = new Date('2026-12-10T12:30:00Z');

function build(status: RegistrationStatus, expiresAt = future): Registration {
  return Object.assign(new Registration(), {
    status,
    expiresAt,
    confirmedAt: null,
    cancelledAt: null,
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

describe('Registration', () => {
  it('confirms a pending registration inside the deadline', () => {
    const registration = build('pending');
    registration.confirm(now);
    expect(registration.status).toBe('confirmed');
    expect(registration.confirmedAt).toBe(now);
  });

  it('rejects confirm after the deadline with RESERVATION_EXPIRED', () => {
    const registration = build('pending', now);
    expect(codeOf(() => registration.confirm(now))).toBe('RESERVATION_EXPIRED');
    expect(registration.status).toBe('pending');
    expect(registration.confirmedAt).toBeNull();
  });

  it.each(['confirmed', 'expired', 'cancelled'] as const)(
    'rejects confirm from %s',
    (status) => {
      const registration = build(status);
      expect(codeOf(() => registration.confirm(now))).toBe(
        'REGISTRATION_NOT_PENDING',
      );
      expect(registration.status).toBe(status);
    },
  );

  it.each(['pending', 'confirmed'] as const)('cancels from %s', (status) => {
    const registration = build(status);
    registration.cancel(now);
    expect(registration.status).toBe('cancelled');
    expect(registration.cancelledAt).toBe(now);
  });

  it.each(['expired', 'cancelled'] as const)(
    'rejects cancel from %s',
    (status) => {
      const registration = build(status);
      expect(codeOf(() => registration.cancel(now))).toBe(
        'REGISTRATION_NOT_PENDING',
      );
      expect(registration.status).toBe(status);
      expect(registration.cancelledAt).toBeNull();
    },
  );

  it('expires a pending registration', () => {
    const registration = build('pending');
    registration.expire();
    expect(registration.status).toBe('expired');
  });

  it.each(['confirmed', 'expired', 'cancelled'] as const)(
    'rejects expire from %s',
    (status) => {
      const registration = build(status);
      expect(codeOf(() => registration.expire())).toBe(
        'REGISTRATION_NOT_PENDING',
      );
      expect(registration.status).toBe(status);
    },
  );
});
