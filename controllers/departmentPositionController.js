const db = require('../config/database');

// ============================================================
// DEPARTMENTS
// ============================================================

const getAllDepartments = async (req, res) => {
  try {
    const [departments] = await db.query(
      'SELECT * FROM departments ORDER BY department_name ASC'
    );
    res.json(departments);
  } catch (error) {
    console.error('Get departments error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

const createDepartment = async (req, res) => {
  try {
    const { department_name, description } = req.body;
    if (!department_name) {
      return res.status(400).json({ message: 'Nama departemen wajib diisi' });
    }

    const [result] = await db.query(
      'INSERT INTO departments (department_name, description) VALUES (?, ?)',
      [department_name, description || null]
    );

    res.status(201).json({
      message: 'Departemen berhasil ditambahkan',
      id: result.insertId
    });
  } catch (error) {
    console.error('Create department error:', error);
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: 'Nama departemen sudah ada' });
    }
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

const updateDepartment = async (req, res) => {
  try {
    const { id } = req.params;
    const { department_name, description } = req.body;
    if (!department_name) {
      return res.status(400).json({ message: 'Nama departemen wajib diisi' });
    }

    const [result] = await db.query(
      'UPDATE departments SET department_name = ?, description = ? WHERE id = ?',
      [department_name, description || null, id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Departemen tidak ditemukan' });
    }

    res.json({ message: 'Departemen berhasil diupdate' });
  } catch (error) {
    console.error('Update department error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

const deleteDepartment = async (req, res) => {
  try {
    const { id } = req.params;

    // Cek apakah masih ada karyawan di departemen ini
    const [employees] = await db.query(
      'SELECT COUNT(*) as count FROM employees WHERE department_id = ?', [id]
    );
    if (employees[0].count > 0) {
      return res.status(400).json({
        message: `Tidak dapat menghapus. Masih ada ${employees[0].count} karyawan di departemen ini.`
      });
    }

    // Cek apakah masih ada posisi di departemen ini
    const [positions] = await db.query(
      'SELECT COUNT(*) as count FROM positions WHERE department_id = ?', [id]
    );
    if (positions[0].count > 0) {
      return res.status(400).json({
        message: `Tidak dapat menghapus. Masih ada ${positions[0].count} posisi di departemen ini. Hapus posisinya terlebih dahulu.`
      });
    }

    const [result] = await db.query('DELETE FROM departments WHERE id = ?', [id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Departemen tidak ditemukan' });
    }

    res.json({ message: 'Departemen berhasil dihapus' });
  } catch (error) {
    console.error('Delete department error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

// ============================================================
// POSITIONS
// ============================================================

const getAllPositions = async (req, res) => {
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
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

const createPosition = async (req, res) => {
  try {
    const { position_name, department_id, description } = req.body;
    if (!position_name || !department_id) {
      return res.status(400).json({ message: 'Nama posisi dan departemen wajib diisi' });
    }

    const [result] = await db.query(
      'INSERT INTO positions (position_name, department_id, description) VALUES (?, ?, ?)',
      [position_name, department_id, description || null]
    );

    res.status(201).json({
      message: 'Posisi berhasil ditambahkan',
      id: result.insertId
    });
  } catch (error) {
    console.error('Create position error:', error);
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: 'Nama posisi sudah ada' });
    }
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

const updatePosition = async (req, res) => {
  try {
    const { id } = req.params;
    const { position_name, department_id, description } = req.body;
    if (!position_name || !department_id) {
      return res.status(400).json({ message: 'Nama posisi dan departemen wajib diisi' });
    }

    const [result] = await db.query(
      'UPDATE positions SET position_name = ?, department_id = ?, description = ? WHERE id = ?',
      [position_name, department_id, description || null, id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Posisi tidak ditemukan' });
    }

    res.json({ message: 'Posisi berhasil diupdate' });
  } catch (error) {
    console.error('Update position error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

const deletePosition = async (req, res) => {
  try {
    const { id } = req.params;

    // Cek apakah masih ada karyawan dengan posisi ini
    const [employees] = await db.query(
      'SELECT COUNT(*) as count FROM employees WHERE position_id = ?', [id]
    );
    if (employees[0].count > 0) {
      return res.status(400).json({
        message: `Tidak dapat menghapus. Masih ada ${employees[0].count} karyawan dengan posisi ini.`
      });
    }

    const [result] = await db.query('DELETE FROM positions WHERE id = ?', [id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Posisi tidak ditemukan' });
    }

    res.json({ message: 'Posisi berhasil dihapus' });
  } catch (error) {
    console.error('Delete position error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

module.exports = {
  getAllDepartments, createDepartment, updateDepartment, deleteDepartment,
  getAllPositions, createPosition, updatePosition, deletePosition
};