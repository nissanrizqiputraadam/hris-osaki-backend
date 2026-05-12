const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authenticate, isAdmin } = require('../middleware/auth');

// Get all positions
router.get('/', authenticate, async (req, res) => {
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

// Create position (admin only)
router.post('/', authenticate, isAdmin, async (req, res) => {
  try {
    const { position_name, description, level } = req.body;
    
    await db.query(
      'INSERT INTO positions (position_name, description, level) VALUES (?, ?, ?)',
      [position_name, description, level]
    );
    
    res.status(201).json({ message: 'Position berhasil ditambahkan' });
  } catch (error) {
    console.error('Create position error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan' });
  }
});

// Update position (admin only)
router.put('/:id', authenticate, isAdmin, async (req, res) => {
  try {
    const { position_name, description, level } = req.body;
    
    await db.query(
      'UPDATE positions SET position_name = ?, description = ?, level = ? WHERE id = ?',
      [position_name, description, level, req.params.id]
    );
    
    res.json({ message: 'Position berhasil diupdate' });
  } catch (error) {
    console.error('Update position error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan' });
  }
});

// Delete position (admin only)
router.delete('/:id', authenticate, isAdmin, async (req, res) => {
  try {
    await db.query('DELETE FROM positions WHERE id = ?', [req.params.id]);
    res.json({ message: 'Position berhasil dihapus' });
  } catch (error) {
    console.error('Delete position error:', error);
    res.status(500).json({ message: 'Terjadi kesalahan' });
  }
});

module.exports = router;