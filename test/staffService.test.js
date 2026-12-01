const assert = require('node:assert/strict');
const db = require('./db');
const { resetDb } = require('./helpers');
const bookingService = require('../src/services/bookingService');
const labService = require('../src/services/labService');
const { ValidationError, NotFoundError, ConflictError, ForbiddenError } = require('../src/services/errors');

const NOW = new Date(2030, 0, 10, 9, 0, 0);
const FUTURE = '2030-01-15';

describe('Slice 3: staff rules in the services', () => {
  let student;
  let staff;
  let w1;
  let w2;

  beforeEach(async () => {
    await resetDb();
    await db.run('DELETE FROM bookings');
    await db.run("DELETE FROM labs WHERE name = 'New Lab'");
    await db.run('UPDATE workstations SET in_service = 1');
    student = (await db.get("SELECT id, role FROM users WHERE email = 'student@example.com'"));
    staff = (await db.get("SELECT id, role FROM users WHERE email = 'staff@example.com'"));
    [w1, w2] = (await db.all('SELECT id FROM workstations ORDER BY id LIMIT 2')).map((w) => w.id);
  });

  describe('AC-7 all bookings', () => {
    it('AC-7 a staff member sees the bookings of every student with lab, workstation, hour and status', async () => {
      await bookingService.createBooking(student.id, { workstationId: w1, date: FUTURE, hour: 10 }, NOW);
      await bookingService.createBooking(staff.id, { workstationId: w2, date: FUTURE, hour: 11 }, NOW);
      const all = await bookingService.listAllBookings(staff);
      assert.equal(all.length, 2);
      assert.deepEqual(Object.keys(all[0]).sort(), ['date', 'email', 'hour', 'id', 'lab', 'status', 'workstation']);
    });

    it('AC-7 a student who asks for all bookings is refused with ForbiddenError', async () => {
      await assert.rejects(async () => bookingService.listAllBookings(student), ForbiddenError);
    });
  });

  describe('AC-8 add a lab', () => {
    const labCount = async () => (await db.get('SELECT COUNT(*) AS n FROM labs')).n;

    it('AC-8 a staff member adds a lab: one new labs row and as many workstations as announced', async () => {
      const before = await labCount();
      const lab = await labService.addLab(staff, { name: 'New Lab', room: 'Room 303', workstationCount: 4 });
      assert.equal(await labCount(), before + 1);
      assert.equal(lab.name, 'New Lab');
      assert.equal((await db.get('SELECT COUNT(*) AS n FROM workstations WHERE lab_id = ?', lab.id)).n, 4);
      assert.ok((await labService.getAllLabs()).some((l) => l.name === 'New Lab'));
    });

    it('AC-8 a student who adds a lab is refused with ForbiddenError and no row is added', async () => {
      const before = await labCount();
      await assert.rejects(async () => labService.addLab(student, { name: 'New Lab', room: 'Room 303', workstationCount: 4 }), ForbiddenError);
      assert.equal(await labCount(), before);
    });

    [
      { name: '', room: 'Room 1', workstationCount: 4 },
      { name: 'New Lab', room: '  ', workstationCount: 4 },
      { name: 'New Lab', room: 'Room 1', workstationCount: 0 },
      { name: 'New Lab', room: 'Room 1', workstationCount: 'many' },
      { room: 'Room 1', workstationCount: 4 },
      { name: 'New Lab', workstationCount: 4 }
    ].forEach((input) => {
      it(`AC-8 invalid input ${JSON.stringify(input)} is refused with ValidationError and no row is added`, async () => {
        const before = await labCount();
        await assert.rejects(async () => labService.addLab(staff, input), ValidationError);
        assert.equal(await labCount(), before);
      });
    });
  });

  describe('AC-9 out of service', () => {
    it('AC-9 a staff member marks a workstation out of service and it is no longer offered for booking', async () => {
      await labService.setWorkstationStatus(staff, w1, false);
      const offered = (await labService.getLabsWithWorkstations()).flatMap((lab) => lab.workstations.map((w) => w.id));
      assert.equal(offered.includes(w1), false);
      assert.equal(offered.includes(w2), true);
    });

    it('AC-9 a booking request for an out-of-service workstation is refused with ConflictError and adds no row', async () => {
      await labService.setWorkstationStatus(staff, w1, false);
      await assert.rejects(
        async () => bookingService.createBooking(student.id, { workstationId: w1, date: FUTURE, hour: 10 }, NOW),
        (err) => err instanceof ConflictError && /out of service/.test(err.message)
      );
      assert.equal((await db.get('SELECT COUNT(*) AS n FROM bookings')).n, 0);
    });

    it('AC-9 putting the workstation back in service offers it again', async () => {
      await labService.setWorkstationStatus(staff, w1, false);
      await labService.setWorkstationStatus(staff, w1, true);
      await bookingService.createBooking(student.id, { workstationId: w1, date: FUTURE, hour: 10 }, NOW);
      assert.equal((await db.get('SELECT COUNT(*) AS n FROM bookings')).n, 1);
    });

    it('AC-9 a student who changes a workstation status is refused and the row is unchanged', async () => {
      await assert.rejects(async () => labService.setWorkstationStatus(student, w1, false), ForbiddenError);
      assert.equal((await db.get('SELECT in_service FROM workstations WHERE id = ?', w1)).in_service, 1);
    });

    it('AC-9 a workstation that does not exist is refused with NotFoundError', async () => {
      await assert.rejects(async () => labService.setWorkstationStatus(staff, 99999, false), NotFoundError);
    });

    it('AC-9 a status that is not true or false is refused with ValidationError', async () => {
      await assert.rejects(async () => labService.setWorkstationStatus(staff, w1, 'maybe'), ValidationError);
    });
  });
});
