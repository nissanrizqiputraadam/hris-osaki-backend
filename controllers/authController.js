const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('../config/database');

// Login
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Email dan password harus diisi' });
    }

    console.log('Login attempt for:', email);

    const [users] = await db.query(
      'SELECT u.*, e.full_name, e.photo FROM users u LEFT JOIN employees e ON u.employee_id = e.employee_id WHERE u.email = ?',
      [email]
    );

    if (users.length === 0) {
      console.log('Email not found:', email);
      return res.status(401).json({ message: 'Email tidak terdaftar' });
    }

    const user = users[0];

    if (!user.is_active) {
      return res.status(401).json({ message: 'Akun tidak aktif. Hubungi Admin.' });
    }

    console.log('Comparing passwords...');
    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      console.log('Invalid password for:', email);
      return res.status(401).json({ message: 'Password yang Anda masukkan salah' });
    }

    const token = jwt.sign(
      {
        id: user.id,
        employee_id: user.employee_id,
        email: user.email,
        role: user.role
      },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRE }
    );

    delete user.password;

    console.log('Login successful for:', email);

    res.json({
      message: 'Login berhasil',
      token,
      user
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

// Register (hanya untuk admin)
const register = async (req, res) => {
  try {
    const { employee_id, email, password, role } = req.body;

    if (!employee_id || !email || !password) {
      return res.status(400).json({ message: 'Semua field harus diisi' });
    }

    const [existingUsers] = await db.query(
      'SELECT * FROM users WHERE email = ? OR employee_id = ?',
      [email, employee_id]
    );

    if (existingUsers.length > 0) {
      return res.status(400).json({ message: 'Email atau Employee ID sudah terdaftar' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const [result] = await db.query(
      'INSERT INTO users (employee_id, email, password, role) VALUES (?, ?, ?, ?)',
      [employee_id, email, hashedPassword, role || 'employee']
    );

    res.status(201).json({
      message: 'User berhasil didaftarkan',
      userId: result.insertId
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

// Get current user profile - JOIN employees + positions + departments
const getProfile = async (req, res) => {
  try {
    const [users] = await db.query(
      `SELECT 
        u.id,
        u.employee_id,
        u.email,
        u.role,
        u.is_active,
        e.full_name,
        e.nik,
        e.birth_date,
        e.gender,
        e.phone,
        e.address,
        e.join_date,
        e.employment_status,
        e.photo,
        p.position_name,
        d.department_name
      FROM users u
      LEFT JOIN employees e ON u.employee_id = e.employee_id
      LEFT JOIN positions p ON e.position_id = p.id
      LEFT JOIN departments d ON e.department_id = d.id
      WHERE u.id = ?`,
      [req.user.id]
    );

    if (users.length === 0) {
      return res.status(404).json({ message: 'User tidak ditemukan' });
    }

    const user = users[0];
    delete user.password;

    res.json(user);
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

// Change password
const changePassword = async (req, res) => {
  try {
    const { oldPassword, newPassword } = req.body;

    if (!oldPassword || !newPassword) {
      return res.status(400).json({ message: 'Password lama dan baru harus diisi' });
    }

    const [users] = await db.query('SELECT * FROM users WHERE id = ?', [req.user.id]);
    const user = users[0];

    const isPasswordValid = await bcrypt.compare(oldPassword, user.password);
    if (!isPasswordValid) {
      return res.status(401).json({ message: 'Password lama salah' });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await db.query('UPDATE users SET password = ? WHERE id = ?', [hashedPassword, req.user.id]);

    res.json({ message: 'Password berhasil diubah' });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

module.exports = {
  login,
  register,
  getProfile,
  changePassword
};