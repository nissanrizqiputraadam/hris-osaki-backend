const db = require('../config/database');
const path = require('path');
const fs = require('fs');

// Helper: Ambil tanggal WIB
const getWIBDate = () => {
  const now = new Date();
  const wibOffset = 7 * 60 * 60 * 1000;
  const wibDate = new Date(now.getTime() + wibOffset);
  return wibDate.toISOString().split('T')[0];
};

// Helper: Generate array of dates antara start dan end
const getDateRange = (startDate, endDate) => {
  const dates = [];
  const start = new Date(startDate);
  const end = new Date(endDate);
  const current = new Date(start);

  while (current <= end) {
    dates.push(current.toISOString().split('T')[0]);
    current.setDate(current.getDate() + 1);
  }
  return dates;
};

// Helper: Map leave_type ke status attendance
const getAttendanceStatus = (leaveType) => {
  if (leaveType === 'Sakit') return 'Sakit';
  if (leaveType === 'Izin' || leaveType === 'Cuti Tahunan') return 'Izin';
  return 'Izin';
};

// Get all leave requests
const getAllLeaveRequests = async (req, res) => {
  try {
    const { status, employee_id } = req.query;

    let query = `
      SELECT lr.*, e.full_name, e.position, e.department,
             u.full_name as reviewed_by_name
      FROM leave_requests lr
      JOIN employees e ON lr.employee_id = e.employee_id
      LEFT JOIN users u2 ON lr.reviewed_by = u2.id
      LEFT JOIN employees u ON u2.employee_id = u.employee_id
    `;

    const params = [];
    const conditions = [];

    if (req.user.role === 'employee') {
      const [users] = await db.query(
        'SELECT employee_id FROM users WHERE id = ?',
        [req.user.id]
      );
      if (users.length > 0) {
        conditions.push('lr.employee_id = ?');
        params.push(users[0].employee_id);
      }
    } else if (employee_id) {
      conditions.push('lr.employee_id = ?');
      params.push(employee_id);
    }

    if (status) {
      conditions.push('lr.status = ?');
      params.push(status);
    }

    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }

    query += ' ORDER BY lr.created_at DESC';

    const [leaveRequests] = await db.query(query, params);
    res.json(leaveRequests);
  } catch (error) {
    console.error('Get all leave requests error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

// Get leave request by ID
const getLeaveRequestById = async (req, res) => {
  try {
    const { id } = req.params;

    const [leaveRequests] = await db.query(`
      SELECT lr.*, e.full_name, e.position, e.department,
             u.full_name as reviewed_by_name
      FROM leave_requests lr
      JOIN employees e ON lr.employee_id = e.employee_id
      LEFT JOIN users u2 ON lr.reviewed_by = u2.id
      LEFT JOIN employees u ON u2.employee_id = u.employee_id
      WHERE lr.id = ?
    `, [id]);

    if (leaveRequests.length === 0) {
      return res.status(404).json({ message: 'Pengajuan cuti tidak ditemukan' });
    }

    res.json(leaveRequests[0]);
  } catch (error) {
    console.error('Get leave request by ID error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

// Create leave request
const createLeaveRequest = async (req, res) => {
  try {
    console.log('=== CREATE LEAVE REQUEST ===');
    console.log('Request body:', req.body);
    console.log('Request file:', req.file);
    console.log('User from token:', req.user);

    let { employee_id, leave_type, start_date, end_date, reason } = req.body;
    const sick_letter_path = req.file ? req.file.filename : null;

    if (!employee_id) {
      try {
        const [users] = await db.query('SELECT employee_id FROM users WHERE id = ?', [req.user.id]);
        if (users.length === 0) {
          if (req.file) fs.unlinkSync(req.file.path);
          return res.status(404).json({ message: 'User tidak ditemukan' });
        }
        employee_id = users[0].employee_id;
      } catch (err) {
        if (req.file) fs.unlinkSync(req.file.path);
        return res.status(500).json({ message: 'Gagal mendapatkan data employee' });
      }
    }

    if (!employee_id || !leave_type || !start_date || !end_date) {
      if (req.file) fs.unlinkSync(req.file.path);
      return res.status(400).json({ message: 'Semua field wajib harus diisi' });
    }

    if (leave_type === 'Sakit' && !sick_letter_path) {
      return res.status(400).json({ message: 'Surat keterangan sakit wajib diupload' });
    }

    const start = new Date(start_date);
    const end = new Date(end_date);
    const duration = Math.ceil((end - start) / (1000 * 60 * 60 * 24)) + 1;

    if (duration <= 0) {
      if (req.file) fs.unlinkSync(req.file.path);
      return res.status(400).json({ message: 'Tanggal tidak valid' });
    }

    if (leave_type === 'Cuti Tahunan') {
      const [employee] = await db.query(
        'SELECT total_cuti, terpakai_cuti FROM employees WHERE employee_id = ?',
        [employee_id]
      );
      if (employee.length === 0) {
        if (req.file) fs.unlinkSync(req.file.path);
        return res.status(404).json({ message: 'Employee tidak ditemukan' });
      }
      const sisaCuti = (employee[0].total_cuti || 12) - (employee[0].terpakai_cuti || 0);
      if (duration > sisaCuti) {
        if (req.file) fs.unlinkSync(req.file.path);
        return res.status(400).json({
          message: `Sisa kuota cuti tidak mencukupi. Sisa: ${sisaCuti} hari, diminta: ${duration} hari`
        });
      }
    }

    await db.query(
      `INSERT INTO leave_requests 
       (employee_id, leave_type, start_date, end_date, duration, reason, sick_letter_path, status) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [employee_id, leave_type, start_date, end_date, duration, reason, sick_letter_path, 'Pending']
    );

    console.log('Leave request created successfully');
    res.status(201).json({ message: 'Pengajuan cuti berhasil dibuat' });
  } catch (error) {
    if (req.file) {
      try { fs.unlinkSync(req.file.path); } catch (e) {}
    }
    console.error('Create leave request error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

// ═══════════════════════════════════════════════════════════
// Approve/Reject leave request
// Jika APPROVED → insert ke tabel attendance untuk setiap hari cuti
// Jika REJECTED → hapus attendance yang sudah dibuat (jika ada)
// ═══════════════════════════════════════════════════════════
const updateLeaveRequestStatus = async (req, res) => {
  const connection = await db.getConnection();

  try {
    const { id } = req.params;
    const { status, admin_notes } = req.body;
    const reviewed_by = req.user.id;

    if (!['Approved', 'Rejected'].includes(status)) {
      return res.status(400).json({ message: 'Status tidak valid' });
    }

    await connection.beginTransaction();

    // Ambil detail leave request
    const [leaveRequests] = await connection.query(
      'SELECT * FROM leave_requests WHERE id = ?', [id]
    );

    if (leaveRequests.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: 'Pengajuan cuti tidak ditemukan' });
    }

    const leaveRequest = leaveRequests[0];

    if (leaveRequest.status !== 'Pending') {
      await connection.rollback();
      return res.status(400).json({
        message: `Pengajuan ini sudah ${leaveRequest.status === 'Approved' ? 'disetujui' : 'ditolak'} sebelumnya`
      });
    }

    // Update status leave request
    await connection.query(
      `UPDATE leave_requests 
       SET status = ?, reviewed_by = ?, reviewed_at = NOW(), admin_notes = ? 
       WHERE id = ?`,
      [status, reviewed_by, admin_notes || null, id]
    );

    // ═══════════════════════════════════════════════════════
    // Jika APPROVED → insert attendance untuk setiap hari cuti
    // ═══════════════════════════════════════════════════════
   if (status === 'Approved') {
  if (leaveRequest.leave_type === 'Cuti Tahunan' || leaveRequest.leave_type === 'Sakit') {
    await connection.query(
      `UPDATE employees 
       SET terpakai_cuti = COALESCE(terpakai_cuti, 0) + ? 
       WHERE employee_id = ?`,
      [leaveRequest.duration, leaveRequest.employee_id]
    );
  }

  const attendanceStatus = getAttendanceStatus(leaveRequest.leave_type);
  const dates = getDateRange(leaveRequest.start_date, leaveRequest.end_date);
  
  console.log(`📅 Date range: ${leaveRequest.start_date} to ${leaveRequest.end_date}`);
  console.log(`📋 Dates to insert:`, dates);
  console.log(`👤 Employee: ${leaveRequest.employee_id}`);
  console.log(`📊 Status: ${attendanceStatus}`);

  for (const date of dates) {
    try {
      const [existing] = await connection.query(
        'SELECT id FROM attendance WHERE employee_id = ? AND date = ?',
        [leaveRequest.employee_id, date]
      );

      if (existing.length === 0) {
        const [insertResult] = await connection.query(
          `INSERT INTO attendance (employee_id, date, status, notes) 
           VALUES (?, ?, ?, ?)`,
          [
            leaveRequest.employee_id,
            date,
            attendanceStatus,
            `${leaveRequest.leave_type} - ${leaveRequest.reason || ''}`
          ]
        );
        console.log(`✅ Inserted attendance id=${insertResult.insertId} for ${leaveRequest.employee_id} on ${date}`);
      } else {
        await connection.query(
          `UPDATE attendance SET status = ?, notes = ? 
           WHERE employee_id = ? AND date = ?`,
          [
            attendanceStatus,
            `${leaveRequest.leave_type} - ${leaveRequest.reason || ''}`,
            leaveRequest.employee_id,
            date
          ]
        );
        console.log(`🔄 Updated attendance for ${leaveRequest.employee_id} on ${date}`);
      }
    } catch (insertError) {
      console.error(`❌ Error inserting attendance for ${date}:`, insertError);
      throw insertError; // Supaya rollback terpicu
    }
  }
}
    // ═══════════════════════════════════════════════════════
    // Jika REJECTED → hapus attendance yang mungkin sudah dibuat
    // ═══════════════════════════════════════════════════════
    if (status === 'Rejected') {
      const dates = getDateRange(leaveRequest.start_date, leaveRequest.end_date);
      const attendanceStatus = getAttendanceStatus(leaveRequest.leave_type);

      for (const date of dates) {
        await connection.query(
          `DELETE FROM attendance 
           WHERE employee_id = ? AND date = ? AND status = ?`,
          [leaveRequest.employee_id, date, attendanceStatus]
        );
      }
      console.log(`❌ Attendance records removed for rejected leave: ${leaveRequest.employee_id}`);
    }

    await connection.commit();

    res.json({
      message: `Pengajuan cuti berhasil di${status === 'Approved' ? 'setujui' : 'tolak'}`
    });
  } catch (error) {
    await connection.rollback();
    console.error('Update leave request status error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  } finally {
    connection.release();
  }
};

// Delete leave request
const deleteLeaveRequest = async (req, res) => {
  const connection = await db.getConnection();

  try {
    const { id } = req.params;

    await connection.beginTransaction();

    const [leaveRequests] = await connection.query(
      'SELECT * FROM leave_requests WHERE id = ?', [id]
    );

    if (leaveRequests.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: 'Pengajuan cuti tidak ditemukan' });
    }

    const leaveRequest = leaveRequests[0];

    if (req.user.role === 'employee') {
      const [users] = await connection.query(
        'SELECT employee_id FROM users WHERE id = ?', [req.user.id]
      );
      if (users.length === 0 || users[0].employee_id !== leaveRequest.employee_id) {
        await connection.rollback();
        return res.status(403).json({ message: 'Anda tidak memiliki akses' });
      }
      if (leaveRequest.status !== 'Pending') {
        await connection.rollback();
        return res.status(403).json({ message: 'Hanya pengajuan Pending yang dapat dihapus' });
      }
    }

    // Kembalikan kuota cuti jika sudah Approved
    if (leaveRequest.status === 'Approved' &&
      (leaveRequest.leave_type === 'Cuti Tahunan' || leaveRequest.leave_type === 'Sakit')) {
      await connection.query(
        `UPDATE employees 
         SET terpakai_cuti = COALESCE(terpakai_cuti, 0) - ? 
         WHERE employee_id = ?`,
        [leaveRequest.duration, leaveRequest.employee_id]
      );

      // Hapus attendance yang sudah dibuat saat approve
      const dates = getDateRange(leaveRequest.start_date, leaveRequest.end_date);
      const attendanceStatus = getAttendanceStatus(leaveRequest.leave_type);
      for (const date of dates) {
        await connection.query(
          `DELETE FROM attendance WHERE employee_id = ? AND date = ? AND status = ?`,
          [leaveRequest.employee_id, date, attendanceStatus]
        );
      }
    }

    // Hapus file surat sakit
    if (leaveRequest.sick_letter_path) {
      const filePath = path.join(__dirname, '../uploads/sick_letters', leaveRequest.sick_letter_path);
      if (fs.existsSync(filePath)) {
        try { fs.unlinkSync(filePath); } catch (err) {}
      }
    }

    await connection.query('DELETE FROM leave_requests WHERE id = ?', [id]);
    await connection.commit();

    res.json({ message: 'Pengajuan cuti berhasil dihapus' });
  } catch (error) {
    await connection.rollback();
    console.error('Delete leave request error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  } finally {
    connection.release();
  }
};

// Get leave statistics
const getLeaveStats = async (req, res) => {
  try {
    const { year } = req.query;

    let query = `
      SELECT status, leave_type, COUNT(*) as count, SUM(duration) as total_days
      FROM leave_requests
    `;

    const params = [];
    const conditions = [];

    if (req.user.role === 'employee') {
      const [users] = await db.query('SELECT employee_id FROM users WHERE id = ?', [req.user.id]);
      if (users.length > 0) {
        conditions.push('employee_id = ?');
        params.push(users[0].employee_id);
      }
    }

    if (year) {
      conditions.push('YEAR(start_date) = ?');
      params.push(year);
    }

    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }

    query += ' GROUP BY status, leave_type';

    const [stats] = await db.query(query, params);
    res.json(stats);
  } catch (error) {
    console.error('Get leave stats error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

// Get employee leave balance
const getEmployeeLeaveBalance = async (req, res) => {
  try {
    const { employee_id } = req.params;

    const [employees] = await db.query(
      `SELECT employee_id, full_name,
        COALESCE(total_cuti, 12) as total,
        COALESCE(terpakai_cuti, 0) as terpakai,
        (COALESCE(total_cuti, 12) - COALESCE(terpakai_cuti, 0)) as sisa
       FROM employees WHERE employee_id = ?`,
      [employee_id]
    );

    if (employees.length === 0) {
      return res.status(404).json({ message: 'Employee tidak ditemukan' });
    }

    res.json(employees[0]);
  } catch (error) {
    console.error('Get employee leave balance error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

// Get leave quota for current user
const getLeaveQuota = async (req, res) => {
  try {
    const [users] = await db.query('SELECT employee_id FROM users WHERE id = ?', [req.user.id]);

    if (users.length === 0) {
      return res.status(404).json({ message: 'User tidak ditemukan' });
    }

    const [employees] = await db.query(
      `SELECT employee_id, full_name,
        COALESCE(total_cuti, 12) as total,
        COALESCE(terpakai_cuti, 0) as terpakai,
        (COALESCE(total_cuti, 12) - COALESCE(terpakai_cuti, 0)) as sisa
       FROM employees WHERE employee_id = ?`,
      [users[0].employee_id]
    );

    if (employees.length === 0) {
      return res.status(404).json({ message: 'Employee tidak ditemukan' });
    }

    res.json(employees[0]);
  } catch (error) {
    console.error('Get leave quota error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

const downloadSickLetter = async (req, res) => {
  try {
    const { id } = req.params;

    const [leaveRequests] = await db.query(
      'SELECT sick_letter_path, employee_id, leave_type FROM leave_requests WHERE id = ?', [id]
    );

    if (leaveRequests.length === 0) {
      return res.status(404).json({ message: 'Pengajuan tidak ditemukan' });
    }

    const leaveRequest = leaveRequests[0];

    if (req.user.role === 'employee') {
      const [users] = await db.query('SELECT employee_id FROM users WHERE id = ?', [req.user.id]);
      if (users.length === 0 || users[0].employee_id !== leaveRequest.employee_id) {
        return res.status(403).json({ message: 'Anda tidak memiliki akses' });
      }
    }

    if (!leaveRequest.sick_letter_path) {
      return res.status(404).json({ message: 'File tidak ditemukan' });
    }

    const filePath = path.join(__dirname, '../uploads/sick_letters', leaveRequest.sick_letter_path);

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'File tidak ditemukan di server' });
    }

    const ext = path.extname(leaveRequest.sick_letter_path).toLowerCase();
    let contentType = 'application/octet-stream';
    let disposition = 'attachment';

    if (ext === '.pdf') { contentType = 'application/pdf'; disposition = 'inline'; }
    else if (ext === '.jpg' || ext === '.jpeg') { contentType = 'image/jpeg'; disposition = 'inline'; }
    else if (ext === '.png') { contentType = 'image/png'; disposition = 'inline'; }

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `${disposition}; filename="${leaveRequest.sick_letter_path}"`);
    res.setHeader('Cache-Control', 'no-cache');

    const fileStream = fs.createReadStream(filePath);
    fileStream.pipe(res);

  } catch (error) {
    console.error('Download sick letter error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

module.exports = {
  getAllLeaveRequests,
  getLeaveRequestById,
  createLeaveRequest,
  updateLeaveRequestStatus,
  deleteLeaveRequest,
  getLeaveStats,
  getEmployeeLeaveBalance,
  getLeaveQuota,
  downloadSickLetter
};