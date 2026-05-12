const express = require('express');
const router = express.Router();
const leaveController = require('../controllers/leaveController');
const { authenticate } = require('../middleware/auth');
const upload = require('../middleware/upload');  // NEW: Import upload middleware

// Semua route memerlukan authentication
router.use(authenticate);

// Get leave quota for current user (from token)
router.get('/quota', leaveController.getLeaveQuota);

// Get leave balance for specific employee (admin)
router.get('/balance/:employee_id', leaveController.getEmployeeLeaveBalance);

// Get leave statistics (place before /:id to avoid conflicts)
router.get('/stats/summary', leaveController.getLeaveStats);

// Download sick letter - NEW! (place before /:id)
router.get('/:id/sick-letter', leaveController.downloadSickLetter);

// Get all leave requests (with optional filters)
router.get('/', leaveController.getAllLeaveRequests);

// Get specific leave request
router.get('/:id', leaveController.getLeaveRequestById);

// Create new leave request - UPDATED: dengan upload middleware
router.post('/', upload.single('sick_letter'), leaveController.createLeaveRequest);

// Update leave request status (approve/reject)
router.put('/:id', leaveController.updateLeaveRequestStatus);

// Delete leave request
router.delete('/:id', leaveController.deleteLeaveRequest);

module.exports = router;