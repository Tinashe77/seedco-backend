// utils/paymentServiceHelper.js
const axios = require('axios');
const PAYMENT_SERVICE_URL = process.env.PAYMENT_SERVICE_URL || 'https://seedco-payment-service.onrender.com';

// Function to communicate with payment service
async function communicateWithPaymentService(endpoint, data) {
  try {
    const response = await axios.post(`${PAYMENT_SERVICE_URL}/${endpoint}`, data);
    return response.data;
  } catch (error) {
    console.error('Payment service error:', error.message);
    return { success: false, error: error.message };
  }
}

// Function to check payment status
async function checkPaymentStatus(transactionId) {
  try {
    const response = await communicateWithPaymentService('check-status', { transactionId });
    return response;
  } catch (error) {
    console.error('Error checking payment status:', error);
    return { success: false, error: error.message };
  }
}

// Function to initiate payment
async function initiatePayment(phoneNumber, amount, reference, transactionId, callbackUrl) {
  try {
    const response = await communicateWithPaymentService('initiate-payment', {
      phoneNumber,
      amount,
      reference,
      transactionId,
      callbackUrl
    });
    return response;
  } catch (error) {
    console.error('Error initiating payment:', error);
    return { success: false, error: error.message };
  }
}

module.exports = {
  communicateWithPaymentService,
  checkPaymentStatus,
  initiatePayment
};
