const db = require('../config/database');
const bcrypt = require('bcrypt');

// Get all employees - JOIN ke tabel positions dan departments
const getAllEmployees = async (req, res) => {
  try {
    const [employees] = await db.query(`
      SELECT 
        e.*,
        u.email,
        u.role,
        u.is_active,
        p.position_name,
        d.department_name
      FROM employees e 
      LEFT JOIN users u ON e.user_id = u.id
      LEFT JOIN positions p ON e.position_id = p.id
      LEFT JOIN departments d ON e.department_id = d.id
      ORDER BY e.created_at DESC
    `);

    res.json(employees);
  } catch (error) {
    console.error('Get all employees error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

// Get employee by ID - JOIN ke tabel positions dan departments
const getEmployeeById = async (req, res) => {
  try {
    const { id } = req.params;

    const [employees] = await db.query(`
      SELECT 
        e.*,
        u.email,
        u.role,
        u.is_active,
        p.position_name,
        d.department_name
      FROM employees e 
      LEFT JOIN users u ON e.user_id = u.id
      LEFT JOIN positions p ON e.position_id = p.id
      LEFT JOIN departments d ON e.department_id = d.id
      WHERE e.id = ?
    `, [id]);

    if (employees.length === 0) {
      return res.status(404).json({ message: 'Karyawan tidak ditemukan' });
    }

    res.json(employees[0]);
  } catch (error) {
    console.error('Get employee by ID error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

// Create new employee - gunakan position_id dan department_id (FK)
const createEmployee = async (req, res) => {
  const connection = await db.getConnection();
  
  try {
    await connection.beginTransaction();

    const {
      employee_id, email, full_name, nik, birth_date,
      gender, phone, address, position_id, department_id,
      join_date, employment_status, salary
    } = req.body;

    // Validasi field wajib
    if (!employee_id || !email || !full_name) {
      await connection.rollback();
      return res.status(400).json({ message: 'Field wajib harus diisi' });
    }

    // Password default: osaki123
    const defaultPassword = 'osaki123';
    const hashedPassword = await bcrypt.hash(defaultPassword, 10);

    // Insert user
    const [userResult] = await connection.query(
      'INSERT INTO users (employee_id, email, password, role) VALUES (?, ?, ?, ?)',
      [employee_id, email, hashedPassword, 'employee']
    );

    // Insert employee - simpan position_id dan department_id (bukan text)
    const [employeeResult] = await connection.query(
      `INSERT INTO employees 
      (user_id, employee_id, full_name, nik, birth_date, gender, phone, address, 
       position_id, department_id, join_date, employment_status, salary) 
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userResult.insertId, employee_id, full_name, nik, birth_date, gender,
        phone, address,
        position_id || null,
        department_id || null,
        join_date || null,
        employment_status, salary || null
      ]
    );

    await connection.commit();

    res.status(201).json({
      message: 'Karyawan berhasil ditambahkan',
      employeeId: employeeResult.insertId
    });
  } catch (error) {
    await connection.rollback();
    console.error('Create employee error:', error);
    
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: 'Employee ID, Email, atau NIK sudah terdaftar' });
    }
    
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  } finally {
    connection.release();
  }
};

// Update employee - gunakan position_id dan department_id (FK)
const updateEmployee = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      full_name, nik, birth_date, gender, phone, address,
      position_id, department_id, employment_status, salary
    } = req.body;

    const [result] = await db.query(
      `UPDATE employees SET 
        full_name = ?,
        nik = ?,
        birth_date = ?,
        gender = ?,
        phone = ?,
        address = ?,
        position_id = ?,
        department_id = ?,
        employment_status = ?,
        salary = ?
      WHERE id = ?`,
      [
        full_name, nik, birth_date, gender, phone, address,
        position_id || null,
        department_id || null,
        employment_status, salary || null,
        id
      ]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Karyawan tidak ditemukan' });
    }

    res.json({ message: 'Data karyawan berhasil diupdate' });
  } catch (error) {
    console.error('Update employee error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

// Delete employee
const deleteEmployee = async (req, res) => {
  try {
    const { id } = req.params;

    const [employees] = await db.query('SELECT user_id FROM employees WHERE id = ?', [id]);
    
    if (employees.length === 0) {
      return res.status(404).json({ message: 'Karyawan tidak ditemukan' });
    }

    await db.query('DELETE FROM users WHERE id = ?', [employees[0].user_id]);

    res.json({ message: 'Karyawan berhasil dihapus' });
  } catch (error) {
    console.error('Delete employee error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

// Get employee statistics
const getEmployeeStats = async (req, res) => {
  try {
    const [stats] = await db.query(`
      SELECT 
        COUNT(*) as total_employees,
        SUM(CASE WHEN employment_status = 'Permanent' THEN 1 ELSE 0 END) as permanent,
        SUM(CASE WHEN employment_status = 'Contract' THEN 1 ELSE 0 END) as contract,
        SUM(CASE WHEN employment_status = 'Internship' THEN 1 ELSE 0 END) as internship,
        SUM(CASE WHEN gender = 'Laki-laki' THEN 1 ELSE 0 END) as male,
        SUM(CASE WHEN gender = 'Perempuan' THEN 1 ELSE 0 END) as female
      FROM employees
    `);

    res.json(stats[0]);
  } catch (error) {
    console.error('Get employee stats error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

module.exports = {
  getAllEmployees,
  getEmployeeById,
  createEmployee,
  updateEmployee,
  deleteEmployee,
  getEmployeeStats
};