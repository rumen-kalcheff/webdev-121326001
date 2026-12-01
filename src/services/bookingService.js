const bookingRepository = require('../data/bookingRepository');
const workstationRepository = require('../data/workstationRepository');
const { requireStaff } = require('./permissions');
const { assertBookableSlot, localDateString } = require('./slotRules');
const { NotFoundError, ConflictError, ForbiddenError } = require('./errors');

const BOOKING_LIMIT = 3;
const UNIQUE_VIOLATION = '23505'; // Postgres error code

// `now` is a parameter so the rules can be tested without the real clock.
async function createBooking(userId, { workstationId, date, hour }, now = new Date()) {
  const workstation = await workstationRepository.findById(workstationId);
  if (!workstation) {
    throw new NotFoundError('Workstation not found');
  }
  if (!workstation.in_service) {
    throw new ConflictError(`${workstation.name} is out of service`);
  }

  assertBookableSlot(date, hour, now);

  const today = localDateString(now);
  const currentHour = now.getHours();
  try {
    // The count and the insert happen under one lock per user, otherwise several
    // simultaneous requests would each see fewer than three bookings.
    return await bookingRepository.withUserLock(userId, async (conn) => {
      if (await bookingRepository.countActiveFromSlot(userId, today, currentHour + 1, conn) >= BOOKING_LIMIT) {
        throw new ConflictError(`Booking limit reached (${BOOKING_LIMIT})`);
      }

      if (await bookingRepository.findActiveBySlot(workstation.id, date, hour, conn)) {
        throw new ConflictError('This slot is taken');
      }

      return bookingRepository.insert(userId, workstation.id, date, hour, conn);
    });
  } catch (err) {
    // Two requests at the same moment: the unique index lets only one through.
    if (err.code === UNIQUE_VIOLATION) {
      throw new ConflictError('This slot is taken');
    }
    throw err;
  }
}

async function listMyBookings(userId) {
  return bookingRepository.findActiveByUser(userId);
}

// `user` is { id, role }: the owner of a booking and staff may cancel it, nobody else.
async function cancelBooking(user, bookingId) {
  const booking = await bookingRepository.findById(bookingId);
  if (!booking) {
    throw new NotFoundError('Booking not found');
  }
  if (booking.user_id !== user.id && user.role !== 'staff') {
    throw new ForbiddenError('You can only cancel your own bookings');
  }
  await bookingRepository.setStatus(booking.id, 'cancelled');
}

async function listAllBookings(user) {
  requireStaff(user);
  return bookingRepository.findAll();
}

module.exports = { listAllBookings, createBooking, listMyBookings, cancelBooking };
