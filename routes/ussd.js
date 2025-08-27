const express = require('express');
const { handleUSSD } = require('../controllers/ussdController');
const router = express.Router();

// Add middleware to handle raw XML
router.use(express.text({ type: 'application/xml' }));

// USSD endpoint
router.post('/', handleUSSD);

module.exports = router;
