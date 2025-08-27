// routes/paymentRoutes.js
const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/paymentController');

// EcoCash callback endpoint
router.post('/callback', express.raw({ type: '*/*' }), paymentController.handleEcocashCallback);

// Payment status check endpoint
router.get('/status/:transactionId', paymentController.checkPaymentStatus);

module.exports = router;
