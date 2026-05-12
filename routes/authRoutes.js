const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/database');
const { authenticate, isAdmin } = require('../middleware/auth');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// ═══════════════════════════════════════════════════════════
// MULTER CONFIG - Upload foto profil
// ═══════════════════════════════════════════════════════════
const uploadDir = path.join(__dirname, '../uploads/photos');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const filename = `photo_${req.user.id}_${Date.now()}${ext}`;
    cb(null, filename);
  }
});

const fileFilter = (req, file, cb) => {
  const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (allowed.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('Format file tidak didukung. Gunakan JPG, PNG, atau WEBP.'), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 2 * 1024 * 1024 } // max 2MB
});

// ═══════════════════════════════════════════════════════════
// LOGIN
// ═══════════════════════════════════════════════════════════
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    console.log('Login attempt for:', email);

    if (!email || !password) {
      return res.status(400).json({ message: 'Email dan password harus diisi' });
    }

    const [users] = await db.query(
      'SELECT * FROM users WHERE email = ?',
      [email]
    );

    if (users.length === 0) {
      return res.status(401).json({ message: 'Email tidak terdaftar' });
    }

    const user = users[0];

    if (!user.password) {
      return res.status(500).json({ message: 'Data akun tidak lengkap. Hubungi admin.' });
    }

    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) {
      return res.status(401).json({ message: 'Password yang Anda masukkan salah' });
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role, employee_id: user.employee_id },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    console.log('Login successful for:', user.email);

    res.json({
      token,
      user: {
        id: user.id,
        employee_id: user.employee_id,
        email: user.email,
        full_name: user.full_name,
        role: user.role
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan', error: error.message });
  }
});

// ═══════════════════════════════════════════════════════════
// GET PROFILE - JOIN employees + positions + departments
// ═══════════════════════════════════════════════════════════
router.get('/profile', authenticate, async (req, res) => {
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
    res.status(500).json({ message: 'Terjadi kesalahan' });
  }
});

// ═══════════════════════════════════════════════════════════
// UPLOAD FOTO PROFIL
// ═══════════════════════════════════════════════════════════
router.post('/upload-photo', authenticate, upload.single('photo'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'File foto tidak ditemukan' });
    }

    const photoPath = `/uploads/photos/${req.file.filename}`;

    // Hapus foto lama jika ada
    const [employees] = await db.query(
      'SELECT photo, employee_id FROM employees WHERE user_id = ?',
      [req.user.id]
    );

    if (employees.length > 0 && employees[0].photo) {
      const oldPhotoPath = path.join(__dirname, '..', employees[0].photo);
      if (fs.existsSync(oldPhotoPath)) {
        fs.unlinkSync(oldPhotoPath);
      }
    }

    // Update kolom photo di tabel employees
    await db.query(
      'UPDATE employees SET photo = ? WHERE user_id = ?',
      [photoPath, req.user.id]
    );

    console.log('✅ Photo uploaded:', photoPath, 'for user:', req.user.id);

    res.json({
      message: 'Foto berhasil diupload',
      photo: photoPath
    });

  } catch (error) {
    console.error('Upload photo error:', error);
    res.status(500).json({ message: 'Gagal mengupload foto' });
  }
});

// ═══════════════════════════════════════════════════════════
// CHANGE PASSWORD
// ═══════════════════════════════════════════════════════════
router.post('/change-password', authenticate, async (req, res) => {
  try {
    const { oldPassword, newPassword } = req.body;

    if (!oldPassword || !newPassword) {
      return res.status(400).json({ message: 'Password lama dan baru harus diisi' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ message: 'Password baru minimal 6 karakter' });
    }

    const [users] = await db.query('SELECT password FROM users WHERE id = ?', [req.user.id]);

    if (users.length === 0) {
      return res.status(404).json({ message: 'User tidak ditemukan' });
    }

    const validPassword = await bcrypt.compare(oldPassword, users[0].password);
    if (!validPassword) {
      return res.status(401).json({ message: 'Password lama tidak sesuai' });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await db.query('UPDATE users SET password = ? WHERE id = ?', [hashedPassword, req.user.id]);

    res.json({ message: 'Password berhasil diubah' });

  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan' });
  }
});

module.exports = router;