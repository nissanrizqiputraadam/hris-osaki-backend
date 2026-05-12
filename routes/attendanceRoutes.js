const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authenticate } = require('../middleware/auth');

// ═══════════════════════════════════════════════════════════
// HELPER: Ambil tanggal dan waktu sekarang dalam WIB (UTC+7)
// ═══════════════════════════════════════════════════════════
const getWIBDateTime = () => {
  const now = new Date();
  // Tambah offset 7 jam untuk WIB
  const wibOffset = 7 * 60 * 60 * 1000;
  const wibDate = new Date(now.getTime() + wibOffset);

  // Format tanggal: YYYY-MM-DD
  const date = wibDate.toISOString().split('T')[0];

  // Format waktu: HH:MM:SS
  const time = wibDate.toISOString().split('T')[1].substring(0, 8);

  // Jam WIB untuk menentukan shift
  const hour = wibDate.getUTCHours();

  return { date, time, hour };
};

// ═══════════════════════════════════════════════════════════
// GET attendance records
// ═══════════════════════════════════════════════════════════
router.get('/', authenticate, async (req, res) => {
  try {
    const { date, month, year, status } = req.query;
    const userRole = req.user.role;
    const userId = req.user.id;

    let query = `
      SELECT 
        a.id,
        a.employee_id,
        a.date,
        a.check_in,
        a.check_out,
        a.status,
        a.shift,
        a.notes,
        a.created_at,
        e.full_name as employee_name
      FROM attendance a
      LEFT JOIN employees e ON a.employee_id = e.employee_id
      WHERE 1=1
    `;

    const params = [];

    // PRIVACY FILTER for employee
    if (userRole === 'employee') {
      const [users] = await db.query(
        'SELECT employee_id FROM users WHERE id = ?',
        [userId]
      );
      if (users.length > 0) {
        query += ' AND a.employee_id = ?';
        params.push(users[0].employee_id);
      }
    }

    // DATE FILTER
    if (date) {
      query += ' AND a.date = ?';
      params.push(date);
    } else {
      if (month) {
        query += ' AND MONTH(a.date) = ?';
        params.push(parseInt(month));
      }
      if (year) {
        query += ' AND YEAR(a.date) = ?';
        params.push(parseInt(year));
      }
    }

    // STATUS FILTER
    if (status && status !== 'all') {
      query += ' AND a.status = ?';
      params.push(status);
    }

    query += ' ORDER BY a.date DESC, a.check_in DESC';

    const [attendance] = await db.query(query, params);
    res.json(attendance);

  } catch (error) {
    console.error('❌ ERROR:', error);
    res.status(500).json({ message: 'Error fetching attendance' });
  }
});

// ═══════════════════════════════════════════════════════════
// GET attendance stats
// ═══════════════════════════════════════════════════════════
router.get('/stats', authenticate, async (req, res) => {
  try {
    const { date, month, year } = req.query;
    const userRole = req.user.role;
    const userId = req.user.id;

    let query = `
      SELECT 
        SUM(CASE WHEN status IN ('Hadir', 'Present') THEN 1 ELSE 0 END) as hadir,
        SUM(CASE WHEN status = 'Sakit' THEN 1 ELSE 0 END) as sakit,
        SUM(CASE WHEN status = 'Izin' THEN 1 ELSE 0 END) as izin,
        SUM(CASE WHEN status = 'Alpha' THEN 1 ELSE 0 END) as alpha,
        SUM(CASE WHEN shift = 1 THEN 1 ELSE 0 END) as shift1,
        SUM(CASE WHEN shift = 2 THEN 1 ELSE 0 END) as shift2
      FROM attendance
      WHERE 1=1
    `;

    const params = [];

    if (userRole === 'employee') {
      const [users] = await db.query(
        'SELECT employee_id FROM users WHERE id = ?',
        [userId]
      );
      if (users.length > 0) {
        query += ' AND employee_id = ?';
        params.push(users[0].employee_id);
      }
    }

    if (date) {
      query += ' AND date = ?';
      params.push(date);
    } else {
      if (month) {
        query += ' AND MONTH(date) = ?';
        params.push(parseInt(month));
      }
      if (year) {
        query += ' AND YEAR(date) = ?';
        params.push(parseInt(year));
      }
    }

    const [stats] = await db.query(query, params);
    res.json(stats[0]);

  } catch (error) {
    console.error('❌ Stats error:', error);
    res.status(500).json({ message: 'Error fetching stats' });
  }
});

// ═══════════════════════════════════════════════════════════
// GET today's attendance
// ═══════════════════════════════════════════════════════════
router.get('/today', authenticate, async (req, res) => {
  try {
    const userId = req.user.id;

    const [users] = await db.query(
      'SELECT employee_id FROM users WHERE id = ?',
      [userId]
    );

    if (users.length === 0) {
      return res.status(404).json({ message: 'User not found' });
    }

    const employeeId = users[0].employee_id;

    // Gunakan tanggal WIB
    const { date: today } = getWIBDateTime();
    console.log('📅 Today WIB:', today);

    const [attendance] = await db.query(
      `SELECT * FROM attendance WHERE employee_id = ? AND date = ?`,
      [employeeId, today]
    );

    res.json(attendance[0] || null);

  } catch (error) {
    console.error('Get today attendance error:', error);
    res.status(500).json({ message: 'Error fetching today attendance' });
  }
});

// ═══════════════════════════════════════════════════════════
// POST check-in (WIB timezone)
// ═══════════════════════════════════════════════════════════
router.post('/check-in', authenticate, async (req, res) => {
  try {
    const userId = req.user.id;

    const [users] = await db.query(
      'SELECT employee_id FROM users WHERE id = ?',
      [userId]
    );

    if (users.length === 0) {
      return res.status(404).json({ message: 'User not found' });
    }

    const employeeId = users[0].employee_id;

    // Gunakan tanggal & waktu WIB
    const { date: today, time: checkInTime, hour } = getWIBDateTime();
    console.log(`📅 Check-in WIB: date=${today}, time=${checkInTime}, hour=${hour}`);

    // Cek apakah sudah check in hari ini (berdasarkan tanggal WIB)
    const [existing] = await db.query(
      'SELECT * FROM attendance WHERE employee_id = ? AND date = ?',
      [employeeId, today]
    );

    if (existing.length > 0) {
      return res.status(400).json({ message: 'Sudah check in hari ini' });
    }

    // Shift 1: 06:00 - 14:59 WIB
    // Shift 2: 15:00 - 23:59 WIB
    const shift = (hour >= 6 && hour < 15) ? 1 : 2;
    const status = 'Hadir';

    await db.query(
      `INSERT INTO attendance (employee_id, date, check_in, status, shift) 
       VALUES (?, ?, ?, ?, ?)`,
      [employeeId, today, checkInTime, status, shift]
    );

    console.log(`✅ Check-in saved: employee=${employeeId}, date=${today}, time=${checkInTime}, shift=${shift}`);

    res.json({
      message: 'Check in berhasil',
      status,
      check_in: checkInTime,
      shift,
      date: today
    });

  } catch (error) {
    console.error('Check in error:', error);
    res.status(500).json({ message: 'Error during check in' });
  }
});

// ═══════════════════════════════════════════════════════════
// POST check-out (WIB timezone)
// ═══════════════════════════════════════════════════════════
router.post('/check-out', authenticate, async (req, res) => {
  try {
    const userId = req.user.id;

    const [users] = await db.query(
      'SELECT employee_id FROM users WHERE id = ?',
      [userId]
    );

    if (users.length === 0) {
      return res.status(404).json({ message: 'User not found' });
    }

    const employeeId = users[0].employee_id;

    // Gunakan tanggal & waktu WIB
    const { date: today, time: checkOutTime } = getWIBDateTime();
    console.log(`📅 Check-out WIB: date=${today}, time=${checkOutTime}`);

    const [existing] = await db.query(
      'SELECT * FROM attendance WHERE employee_id = ? AND date = ?',
      [employeeId, today]
    );

    if (existing.length === 0) {
      return res.status(400).json({ message: 'Belum check in hari ini' });
    }

    if (existing[0].check_out) {
      return res.status(400).json({ message: 'Sudah check out hari ini' });
    }

    await db.query(
      'UPDATE attendance SET check_out = ? WHERE employee_id = ? AND date = ?',
      [checkOutTime, employeeId, today]
    );

    console.log(`✅ Check-out saved: employee=${employeeId}, date=${today}, time=${checkOutTime}`);

    res.json({
      message: 'Check out berhasil',
      check_out: checkOutTime,
      date: today
    });

  } catch (error) {
    console.error('Check out error:', error);
    res.status(500).json({ message: 'Error during check out' });
  }
});

// ═══════════════════════════════════════════════════════════
// POST create attendance manual (Admin)
// ═══════════════════════════════════════════════════════════
router.post('/', authenticate, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Only admin can create attendance' });
    }

    const { employee_id, date, check_in, check_out, status, notes } = req.body;

    // Tentukan shift otomatis berdasarkan jam check_in
    let shift = null;
    if (check_in) {
      const hour = parseInt(check_in.split(':')[0]);
      shift = (hour >= 6 && hour < 15) ? 1 : 2;
    }

    await db.query(
      `INSERT INTO attendance (employee_id, date, check_in, check_out, status, shift, notes) 
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [employee_id, date, check_in, check_out || null, status, shift, notes || null]
    );

    res.status(201).json({ message: 'Attendance created successfully' });

  } catch (error) {
    console.error('Create attendance error:', error);
    res.status(500).json({ message: 'Error creating attendance' });
  }
});

// ═══════════════════════════════════════════════════════════
// PUT update attendance (Admin)
// ═══════════════════════════════════════════════════════════
router.put('/:id', authenticate, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Only admin can update attendance' });
    }

    const { check_in, check_out, status, notes } = req.body;

    // Update shift otomatis berdasarkan jam check_in
    let shift = null;
    if (check_in) {
      const hour = parseInt(check_in.split(':')[0]);
      shift = (hour >= 6 && hour < 15) ? 1 : 2;
    }

    await db.query(
      `UPDATE attendance 
       SET check_in = ?, check_out = ?, status = ?, shift = ?, notes = ?
       WHERE id = ?`,
      [check_in, check_out || null, status, shift, notes || null, req.params.id]
    );

    res.json({ message: 'Attendance updated successfully' });

  } catch (error) {
    console.error('Update attendance error:', error);
    res.status(500).json({ message: 'Error updating attendance' });
  }
});

// ═══════════════════════════════════════════════════════════
// DELETE attendance (Admin)
// ═══════════════════════════════════════════════════════════
router.delete('/:id', authenticate, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Only admin can delete attendance' });
    }

    await db.query('DELETE FROM attendance WHERE id = ?', [req.params.id]);

    res.json({ message: 'Attendance deleted successfully' });

  } catch (error) {
    console.error('Delete attendance error:', error);
    res.status(500).json({ message: 'Error deleting attendance' });
  }
});

module.exports = router;