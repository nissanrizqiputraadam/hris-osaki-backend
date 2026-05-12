const db = require('../config/database');

// Get attendance statistics - PERBAIKI untuk return shift1, shift2, hadir, izin, sakit
const getAttendanceStats = async (req, res) => {
  try {
    const { date, month, year } = req.query;
    const params = [];
    const conditions = [];

    if (date) {
      conditions.push('a.date = ?');
      params.push(date);
    } else {
      if (month) { conditions.push('MONTH(a.date) = ?'); params.push(month); }
      if (year)  { conditions.push('YEAR(a.date) = ?');  params.push(year);  }
    }

    const whereClause = conditions.length > 0
      ? 'WHERE ' + conditions.join(' AND ')
      : '';

    const query = `
      SELECT 
        SUM(CASE WHEN a.shift = 1 AND a.status = 'Hadir' THEN 1 ELSE 0 END) as shift1,
        SUM(CASE WHEN a.shift = 2 AND a.status = 'Hadir' THEN 1 ELSE 0 END) as shift2,
        SUM(CASE WHEN a.status = 'Hadir' THEN 1 ELSE 0 END) as hadir,
        SUM(CASE WHEN a.status = 'Izin'  THEN 1 ELSE 0 END) as izin,
        SUM(CASE WHEN a.status = 'Sakit' THEN 1 ELSE 0 END) as sakit
      FROM attendance a
      ${whereClause}
    `;

    const [rows] = await db.query(query, params);
    res.json(rows[0] || { shift1: 0, shift2: 0, hadir: 0, izin: 0, sakit: 0 });
  } catch (error) {
    console.error('Get attendance stats error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

// Check in
const checkIn = async (req, res) => {
  try {
    const { employee_id } = req.body;
    const today = new Date().toISOString().split('T')[0];
    const currentTime = new Date().toTimeString().split(' ')[0];

    // Check if already checked in today
    const [existing] = await db.query(
      'SELECT * FROM attendance WHERE employee_id = ? AND date = ?',
      [employee_id, today]
    );

    if (existing.length > 0) {
      return res.status(400).json({ message: 'Sudah melakukan check-in hari ini' });
    }

    // Insert check-in
    await db.query(
      'INSERT INTO attendance (employee_id, date, check_in, status) VALUES (?, ?, ?, ?)',
      [employee_id, today, currentTime, 'Hadir']
    );

    res.status(201).json({ 
      message: 'Check-in berhasil',
      time: currentTime 
    });
  } catch (error) {
    console.error('Check-in error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

// Check out
const checkOut = async (req, res) => {
  try {
    const { employee_id } = req.body;
    const today = new Date().toISOString().split('T')[0];
    const currentTime = new Date().toTimeString().split(' ')[0];

    // Check if already checked in
    const [existing] = await db.query(
      'SELECT * FROM attendance WHERE employee_id = ? AND date = ?',
      [employee_id, today]
    );

    if (existing.length === 0) {
      return res.status(400).json({ message: 'Belum melakukan check-in' });
    }

    if (existing[0].check_out) {
      return res.status(400).json({ message: 'Sudah melakukan check-out hari ini' });
    }

    // Update check-out
    await db.query(
      'UPDATE attendance SET check_out = ? WHERE employee_id = ? AND date = ?',
      [currentTime, employee_id, today]
    );

    res.json({ 
      message: 'Check-out berhasil',
      time: currentTime 
    });
  } catch (error) {
    console.error('Check-out error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

// Create attendance (manual - admin only)
const createAttendance = async (req, res) => {
  try {
    const { employee_id, date, check_in, check_out, status, notes } = req.body;

    await db.query(
      'INSERT INTO attendance (employee_id, date, check_in, check_out, status, notes) VALUES (?, ?, ?, ?, ?, ?)',
      [employee_id, date, check_in, check_out, status, notes]
    );

    res.status(201).json({ message: 'Absensi berhasil ditambahkan' });
  } catch (error) {
    console.error('Create attendance error:', error);
    
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: 'Absensi untuk tanggal ini sudah ada' });
    }
    
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

// Update attendance
const updateAttendance = async (req, res) => {
  try {
    const { id } = req.params;
    const { check_in, check_out, status, notes } = req.body;

    const [result] = await db.query(
      'UPDATE attendance SET check_in = ?, check_out = ?, status = ?, notes = ? WHERE id = ?',
      [check_in, check_out, status, notes, id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Data absensi tidak ditemukan' });
    }

    res.json({ message: 'Absensi berhasil diupdate' });
  } catch (error) {
    console.error('Update attendance error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

// Delete attendance
const deleteAttendance = async (req, res) => {
  try {
    const { id } = req.params;

    const [result] = await db.query('DELETE FROM attendance WHERE id = ?', [id]);

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Data absensi tidak ditemukan' });
    }

    res.json({ message: 'Absensi berhasil dihapus' });
  } catch (error) {
    console.error('Delete attendance error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

// Get all attendance - TAMBAH support filter month, year, status
const getAllAttendance = async (req, res) => {
  try {
    const { date, employee_id, month, year, status } = req.query;
    let query = `
      SELECT a.*, e.full_name as employee_name, e.position, e.department 
      FROM attendance a 
      JOIN employees e ON a.employee_id = e.employee_id
    `;
    const params = [];
    const conditions = [];

    if (date) {
      conditions.push('a.date = ?');
      params.push(date);
    } else {
      if (month) {
        conditions.push('MONTH(a.date) = ?');
        params.push(month);
      }
      if (year) {
        conditions.push('YEAR(a.date) = ?');
        params.push(year);
      }
    }

    if (employee_id) {
      conditions.push('a.employee_id = ?');
      params.push(employee_id);
    }

    if (status) {
      conditions.push('a.status = ?');
      params.push(status);
    }

    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }

    query += ' ORDER BY a.date DESC, a.employee_id';

    const [attendance] = await db.query(query, params);
    res.json(attendance);
  } catch (error) {
    console.error('Get all attendance error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

module.exports = {
  getAllAttendance,
  checkIn,
  checkOut,
  createAttendance,
  updateAttendance,
  deleteAttendance,
  getAttendanceStats
};