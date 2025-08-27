// utils/smsHelper.js
const axios = require("axios");

/**
 * Send an SMS notification.
 * @param {string} phoneNumber - Recipient's phone number.
 * @param {string} message - SMS content.
 * @returns {Promise<Object>} - API response.
 */
exports.sendSMS = async (phoneNumber, message) => {
  try {
    const response = await axios.post(
      `${process.env.SMS_BASE_URL}/api/sms/send`,
      {
        phoneNumber: phoneNumber,
        message: message,
      },
      {
        headers: {
          "Content-Type": "application/json",
          "X-API-Key": process.env.SMS_API_KEY,
        },
      }
    );

    return { success: true, response: response.data };
  } catch (error) {
    console.error("SMS Sending Error:", error);
    return {
      success: false,
      message: "Failed to send SMS",
      error: error.response?.data || error.message,
    };
  }
};

/**
 * Send SMS with SEEDCO branding and account number
 * @param {string} phoneNumber - Recipient's phone number
 * @param {string} message - SMS content
 * @param {string} accountNumber - User's account number
 * @returns {Promise<Object>} - API response
 */
exports.sendSeedcoSMS = async (phoneNumber, message, accountNumber = null) => {
  try {
    let formattedMessage = "SEEDCO";
    
    if (accountNumber) {
      formattedMessage += ` (${accountNumber})`;
    }
    
    formattedMessage += `:\n${message}`;
    
    return await exports.sendSMS(phoneNumber, formattedMessage);
  } catch (error) {
    console.error("SEEDCO SMS Sending Error:", error);
    return {
      success: false,
      message: "Failed to send SEEDCO SMS",
      error: error.message,
    };
  }
};
