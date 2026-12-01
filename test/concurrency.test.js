const assert = require('node:assert/strict');
const db = require('./db');
const { resetDb } = require('./helpers');
const bookingService = require('../src/services/bookingService');
const bookingRepository = require('../src/data/bookingRepository');

const FUTURE = '2099-01-15';

describe('Booking rules under simultaneous requests', () => {
  let studentId;

  beforeEach(async () => {
    await resetDb();
    studentId = (await db.get("SELECT id FROM users WHERE email = 'student@example.com'")).id;
  });

  const count = async () => (await db.get('SELECT COUNT(*) AS n FROM bookings')).n;
  const together = (requests) => Promise.allSettled(requests.map(([hour, workstationId]) =>
    bookingService.createBooking(studentId, { workstationId, date: FUTURE, hour })));

  it('AC-6 eight bookings sent at the same moment by one student leave exactly 3 rows', async () => {
    const results = await together([8, 9, 10, 11, 12, 13, 14, 15].map((hour) => [hour, 1]));
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 3);
    results.filter((r) => r.status === 'rejected')
      .forEach((r) => assert.equal(r.reason.message, 'Booking limit reached (3)'));
    assert.equal(await count(), 3);
  });

  it('AC-1 a database error that is not a taken slot is passed on, not reported as "This slot is taken"', async () => {
    const original = bookingRepository.insert;
    bookingRepository.insert = async () => { throw Object.assign(new Error('disk full'), { code: '53100' }); };
    try {
      await assert.rejects(together([[10, 1]]).then(([r]) => { throw r.reason; }), /disk full/);
    } finally {
      bookingRepository.insert = original;
    }
    assert.equal(await count(), 0);
  });
});
