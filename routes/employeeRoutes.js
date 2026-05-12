const express = require('express');
const router = express.Router();
const db = require('../config/database');
const bcrypt = require('bcryptjs');
const { authenticate, isAdmin } = require('../middleware/auth');

// Get all employees (admin only)
router.get('/', authenticate, isAdmin, async (req, res) => {
  try {
    const [employees] = await db.query(`
      SELECT e.*, d.department_name, p.position_name 
      FROM employees e
      LEFT JOIN departments d ON e.department_id = d.id
      LEFT JOIN positions p ON e.position_id = p.id
      ORDER BY e.created_at ASC
    `);
    
    res.json(employees);
  } catch (error) {
    console.error('Get employees error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan' });
  }
});

// Get employee by ID (admin only)
router.get('/:id', authenticate, isAdmin, async (req, res) => {
  try {
    const [employees] = await db.query(
      'SELECT * FROM employees WHERE id = ?',
      [req.params.id]
    );
    
    if (employees.length === 0) {
      return res.status(404).json({ message: 'Karyawan tidak ditemukan' });
    }
    
    res.json(employees[0]);
  } catch (error) {
    console.error('Get employee error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan' });
  }
});

// Create employee (admin only) - FIXED: NO EMAIL IN EMPLOYEES TABLE
router.post('/', authenticate, isAdmin, async (req, res) => {
  const connection = await db.getConnection();
  
  try {
    await connection.beginTransaction();
    
    const {
      full_name, nik, email, phone, birth_date, gender, address,
      position_id, department_id, employment_status, salary
    } = req.body;

    console.log('=== Creating Employee ===');
    console.log('Data received:', { full_name, email, nik, phone });

    // Validate required fields
    if (!full_name || !email || !nik) {
      await connection.rollback();
      return res.status(400).json({ message: 'Nama, email, dan NIK harus diisi' });
    }

    // Check if email already exists
    const [existingUser] = await connection.query(
      'SELECT id FROM users WHERE email = ?',
      [email]
    );
    
    if (existingUser.length > 0) {
      await connection.rollback();
      return res.status(400).json({ message: 'Email sudah terdaftar' });
    }

    // Generate employee_id
    const [lastEmployee] = await connection.query(
      'SELECT employee_id FROM employees ORDER BY id DESC LIMIT 1'
    );
    
    let newEmployeeId;
    if (lastEmployee.length > 0) {
      const lastId = parseInt(lastEmployee[0].employee_id.substring(3));
      newEmployeeId = 'EMP' + String(lastId + 1).padStart(3, '0');
    } else {
      newEmployeeId = 'EMP001';
    }

    console.log('Generated employee_id:', newEmployeeId);

    // Default password: osaki123
    const defaultPassword = 'osaki123';
    const hashedPassword = await bcrypt.hash(defaultPassword, 10);

    // STEP 1: Create user account (email goes here!)
    console.log('Step 1: Creating user account...');
    const [userResult] = await connection.query(
      `INSERT INTO users (employee_id, email, password, full_name, role) 
       VALUES (?, ?, ?, ?, 'employee')`,
      [newEmployeeId, email, hashedPassword, full_name]
    );

    const userId = userResult.insertId;
    console.log('User created with ID:', userId);

    // STEP 2: Create employee record (NO EMAIL - it's in users table!)
    console.log('Step 2: Creating employee record...');
    
    const employeeQuery = `
      INSERT INTO employees (
        user_id, 
        employee_id, 
        full_name, 
        nik, 
        phone, 
        birth_date, 
        gender, 
        address, 
        position_id, 
        department_id,
        employment_status, 
        join_date, 
        salary
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?)
    `;
    
    const employeeValues = [
      userId,
      newEmployeeId,
      full_name,
      nik,
      phone || null,
      birth_date || null,
      gender || null,
      address || null,
      position_id || null,
      department_id || null,
      employment_status || 'Contract',
      salary || null
    ];

    console.log('Employee query values:', employeeValues);

    const [employeeResult] = await connection.query(employeeQuery, employeeValues);
    console.log('Employee created with ID:', employeeResult.insertId);

    // Commit transaction
    await connection.commit();
    console.log('Transaction committed successfully!');
    console.log('=== Employee Created Successfully ===');

    res.status(201).json({
      message: 'Karyawan berhasil ditambahkan',
      employee_id: newEmployeeId,
      user_id: userId,
      employee_db_id: employeeResult.insertId,
      default_password: 'osaki123'
    });

  } catch (error) {
    await connection.rollback();
    console.error('=== Create employee error ===');
    console.error('Error message:', error.message);
    console.error('Error code:', error.code);
    console.error('Error SQL:', error.sql);
    console.error('Full error:', error);
    
    res.status(500).json({ 
      message: 'Terjadi kesalahan saat menambahkan karyawan',
      error: error.message,
      code: error.code
    });
  } finally {
    connection.release();
  }
});

// Update employee (admin only)
router.put('/:id', authenticate, isAdmin, async (req, res) => {
  const connection = await db.getConnection();
  
  try {
    await connection.beginTransaction();
    
    const {
      full_name, nik, email, phone, birth_date, gender, address,
      position_id, department_id, employment_status, salary
    } = req.body;

    // Get employee to update user table too
    const [employee] = await connection.query(
      'SELECT user_id FROM employees WHERE id = ?',
      [req.params.id]
    );

    if (employee.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: 'Karyawan tidak ditemukan' });
    }

    // Update employee record (NO EMAIL)
    await connection.query(
      `UPDATE employees SET 
        full_name = ?, nik = ?, phone = ?,
        birth_date = ?, gender = ?, address = ?,
        position_id = ?, department_id = ?,
        employment_status = ?, salary = ?
      WHERE id = ?`,
      [
        full_name, nik, phone,
        birth_date, gender, address,
        position_id, department_id,
        employment_status, salary || null,
        req.params.id
      ]
    );

    // Update user record (email and full_name)
    if (employee[0].user_id) {
      await connection.query(
        'UPDATE users SET email = ?, full_name = ? WHERE id = ?',
        [email, full_name, employee[0].user_id]
      );
    }

    await connection.commit();
    res.json({ message: 'Data karyawan berhasil diupdate' });
    
  } catch (error) {
    await connection.rollback();
    console.error('Update employee error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan' });
  } finally {
    connection.release();
  }
});

// Delete employee (admin only)
router.delete('/:id', authenticate, isAdmin, async (req, res) => {
  const connection = await db.getConnection();
  
  try {
    await connection.beginTransaction();
    
    // Get employee to delete user too
    const [employee] = await connection.query(
      'SELECT user_id FROM employees WHERE id = ?',
      [req.params.id]
    );

    if (employee.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: 'Karyawan tidak ditemukan' });
    }

    // Delete employee record
    await connection.query('DELETE FROM employees WHERE id = ?', [req.params.id]);

    // Delete user record
    if (employee[0].user_id) {
      await connection.query('DELETE FROM users WHERE id = ?', [employee[0].user_id]);
    }

    await connection.commit();
    res.json({ message: 'Karyawan berhasil dihapus' });
    
  } catch (error) {
    await connection.rollback();
    console.error('Delete employee error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan' });
  } finally {
    connection.release();
  }
});

// Get departments (for dropdown)
router.get('/master/departments', authenticate, async (req, res) => {
  try {
    const [departments] = await db.query(
      'SELECT * FROM departments ORDER BY department_name'
    );
    res.json(departments);
  } catch (error) {
    console.error('Get departments error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan' });
  }
});

// Get positions (for dropdown)
router.get('/master/positions', authenticate, async (req, res) => {
  try {
    const [positions] = await db.query(
      'SELECT * FROM positions ORDER BY position_name'
    );
    res.json(positions);
  } catch (error) {
    console.error('Get positions error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan' });
  }
});

module.exports = router;