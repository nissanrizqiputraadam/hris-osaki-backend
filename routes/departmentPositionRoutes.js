const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authenticate, isAdmin } = require('../middleware/auth');

// ============================================================
// DEPARTMENTS
// ============================================================

router.get('/departments', authenticate, async (req, res) => {
  try {
    const [departments] = await db.query('SELECT * FROM departments ORDER BY department_name ASC');
    res.json(departments);
  } catch (error) {
    console.error('Get departments error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan' });
  }
});

router.post('/departments', authenticate, isAdmin, async (req, res) => {
  try {
    const { department_name, description } = req.body;
    if (!department_name?.trim()) return res.status(400).json({ message: 'Nama departemen wajib diisi' });
    const [existing] = await db.query('SELECT id FROM departments WHERE department_name = ?', [department_name.trim()]);
    if (existing.length > 0) return res.status(400).json({ message: 'Nama departemen sudah ada' });
    const [result] = await db.query('INSERT INTO departments (department_name, description) VALUES (?, ?)', [department_name.trim(), description || null]);
    res.status(201).json({ message: 'Departemen berhasil ditambahkan', id: result.insertId });
  } catch (error) {
    console.error('Create department error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan' });
  }
});

router.put('/departments/:id', authenticate, isAdmin, async (req, res) => {
  try {
    const { department_name, description } = req.body;
    const { id } = req.params;
    if (!department_name?.trim()) return res.status(400).json({ message: 'Nama departemen wajib diisi' });
    const [existing] = await db.query('SELECT id FROM departments WHERE department_name = ? AND id != ?', [department_name.trim(), id]);
    if (existing.length > 0) return res.status(400).json({ message: 'Nama departemen sudah ada' });
    const [result] = await db.query('UPDATE departments SET department_name = ?, description = ? WHERE id = ?', [department_name.trim(), description || null, id]);
    if (result.affectedRows === 0) return res.status(404).json({ message: 'Departemen tidak ditemukan' });
    res.json({ message: 'Departemen berhasil diupdate' });
  } catch (error) {
    console.error('Update department error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan' });
  }
});

router.delete('/departments/:id', authenticate, isAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const [emp] = await db.query('SELECT COUNT(*) as count FROM employees WHERE department_id = ?', [id]);
    if (emp[0].count > 0) return res.status(400).json({ message: `Tidak dapat dihapus. Masih ada ${emp[0].count} karyawan di departemen ini.` });
    const [pos] = await db.query('SELECT COUNT(*) as count FROM positions WHERE department_id = ?', [id]);
    if (pos[0].count > 0) return res.status(400).json({ message: `Tidak dapat dihapus. Masih ada ${pos[0].count} posisi di departemen ini. Hapus posisinya terlebih dahulu.` });
    const [result] = await db.query('DELETE FROM departments WHERE id = ?', [id]);
    if (result.affectedRows === 0) return res.status(404).json({ message: 'Departemen tidak ditemukan' });
    res.json({ message: 'Departemen berhasil dihapus' });
  } catch (error) {
    console.error('Delete department error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan' });
  }
});

// ============================================================
// POSITIONS
// ============================================================

router.get('/positions', authenticate, async (req, res) => {
  try {
    const [positions] = await db.query(`
      SELECT p.*, d.department_name
      FROM positions p
      LEFT JOIN departments d ON p.department_id = d.id
      ORDER BY p.position_name ASC
    `);
    res.json(positions);
  } catch (error) {
    console.error('Get positions error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan' });
  }
});

router.post('/positions', authenticate, isAdmin, async (req, res) => {
  try {
    const { position_name, department_id, description } = req.body;
    if (!position_name?.trim()) return res.status(400).json({ message: 'Nama posisi wajib diisi' });
    if (!department_id) return res.status(400).json({ message: 'Departemen wajib dipilih' });
    const [existing] = await db.query('SELECT id FROM positions WHERE position_name = ?', [position_name.trim()]);
    if (existing.length > 0) return res.status(400).json({ message: 'Nama posisi sudah ada' });
    const [result] = await db.query('INSERT INTO positions (position_name, department_id, description) VALUES (?, ?, ?)', [position_name.trim(), department_id, description || null]);
    res.status(201).json({ message: 'Posisi berhasil ditambahkan', id: result.insertId });
  } catch (error) {
    console.error('Create position error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan' });
  }
});

router.put('/positions/:id', authenticate, isAdmin, async (req, res) => {
  try {
    const { position_name, department_id, description } = req.body;
    const { id } = req.params;
    if (!position_name?.trim()) return res.status(400).json({ message: 'Nama posisi wajib diisi' });
    if (!department_id) return res.status(400).json({ message: 'Departemen wajib dipilih' });
    const [existing] = await db.query('SELECT id FROM positions WHERE position_name = ? AND id != ?', [position_name.trim(), id]);
    if (existing.length > 0) return res.status(400).json({ message: 'Nama posisi sudah ada' });
    const [result] = await db.query('UPDATE positions SET position_name = ?, department_id = ?, description = ? WHERE id = ?', [position_name.trim(), department_id, description || null, id]);
    if (result.affectedRows === 0) return res.status(404).json({ message: 'Posisi tidak ditemukan' });
    res.json({ message: 'Posisi berhasil diupdate' });
  } catch (error) {
    console.error('Update position error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan' });
  }
});

router.delete('/positions/:id', authenticate, isAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const [emp] = await db.query('SELECT COUNT(*) as count FROM employees WHERE position_id = ?', [id]);
    if (emp[0].count > 0) return res.status(400).json({ message: `Tidak dapat dihapus. Masih ada ${emp[0].count} karyawan dengan posisi ini.` });
    const [result] = await db.query('DELETE FROM positions WHERE id = ?', [id]);
    if (result.affectedRows === 0) return res.status(404).json({ message: 'Posisi tidak ditemukan' });
    res.json({ message: 'Posisi berhasil dihapus' });
  } catch (error) {
    console.error('Delete position error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan' });
  }
});

module.exports = router;