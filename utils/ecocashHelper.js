// utils/ecocashHelper.js
const axios = require('axios');
const xml2js = require('xml2js');
require('dotenv').config();

class EcocashPayment {
    constructor() {
        this.baseURL = process.env.NODE_ENV === 'production'
            ? 'https://payonline.econet.co.zw/ecocashGateway/payment/v1'
            : 'https://payonline.econet.co.zw/ecocashGateway-preprod/payment/v1';

        this.config = {
            auth: {
                username: process.env.ECOCASH_USERNAME || 'ecocash',
                password: process.env.ECOCASH_PASSWORD || 'mobiquity'
            },
            headers: {
                'Content-Type': 'application/json'
            }
        };

        // Merchant details
        this.merchantCode = process.env.MERCHANT_CODE || '001535';
        this.merchantPin = process.env.MERCHANT_PIN || '4827';
        this.merchantNumber = process.env.MERCHANT_NUMBER || '788732685';
        this.terminalID = process.env.TERMINAL_ID || 'SEEDCOUSSD';
        this.location = process.env.LOCATION || 'SEEDCO Location';
        this.superMerchantName = process.env.SUPER_MERCHANT_NAME || 'SEEDCO';
        this.merchantName = process.env.MERCHANT_NAME || 'SEEDCO Seeds';
        
        // Callback URL - this is critical for EcoCash to notify your system
        this.notifyUrl = process.env.ECOCASH_NOTIFY_URL || 'https://seedco-ussd-jncj.onrender.com/api/payments/callback';
    }

    async initiateMobileTransaction(phoneNumber, amount, reference) {
        try {
            // Format phone number as required by EcoCash - must include country code
            // EcoCash expects format like 263771234567 (no + sign, with country code)
            let formattedPhone = phoneNumber;
            
            // Remove any + prefix
            if (formattedPhone.startsWith('+')) {
                formattedPhone = formattedPhone.substring(1);
            }
            
            // Add 263 prefix if not present
            if (!formattedPhone.startsWith('263')) {
                // If starts with 0, replace it with 263
                if (formattedPhone.startsWith('0')) {
                    formattedPhone = '263' + formattedPhone.substring(1);
                } else {
                    formattedPhone = '263' + formattedPhone;
                }
            }

            console.log('Formatted phone number for EcoCash:', formattedPhone);

            const clientCorrelator = `SEEDCO${Date.now()}`;
            
            const payload = {
                clientCorrelator: clientCorrelator,
                notifyUrl: this.notifyUrl,
                referenceCode: reference,
                tranType: "MER",
                endUserId: formattedPhone,
                remarks: "SEEDCO Seeds Purchase",
                transactionOperationStatus: "Charged",
                paymentAmount: {
                    charginginformation: {
                        amount: parseFloat(amount),
                        currency: "USD", // 
                        description: "SEEDCO Online Payment"
                    },
                    chargeMetaData: {
                        channel: "WEB", // Must be WEB as per EcoCash documentation
                        purchaseCategoryCode: "Online Payment",
                        onBeHalfOf: "SEEDCO Payment"
                    }
                },
                merchantCode: this.merchantCode,
                merchantPin: this.merchantPin,
                merchantNumber: this.merchantNumber,
                currencyCode: "USD", // Changed to ZWG as per documentation
                countryCode: "ZW",
                terminalID: this.terminalID,
                location: this.location,
                superMerchantName: this.superMerchantName,
                merchantName: this.merchantName
            };

            console.log('Initiating EcoCash transaction with payload:', JSON.stringify(payload, null, 2));
            
            const response = await axios.post(
                `${this.baseURL}/transactions/amount`,
                payload,
                this.config
            );

            console.log('EcoCash API response:', JSON.stringify(response.data, null, 2));

            // Properly format the poll URL for future status checks
            const pollUrl = `${this.baseURL}/${formattedPhone}/transactions/amount/${clientCorrelator}`;

            if (response.data.transactionOperationStatus === 'PENDING SUBSCRIBER VALIDATION') {
                return {
                    success: true,
                    phoneNumber: formattedPhone,
                    clientCorrelator: clientCorrelator,
                    pollUrl: pollUrl,
                    serverReference: response.data.serverReferenceCode,
                    transactionStatus: response.data.transactionOperationStatus,
                    instructions: 'Please check your phone and enter PIN to confirm payment'
                };
            }

            return {
                success: false,
                phoneNumber: formattedPhone,
                clientCorrelator: clientCorrelator,
                pollUrl: pollUrl,
                error: 'Payment initiation failed',
                status: response.data.transactionOperationStatus,
                serverReference: response.data.serverReferenceCode,
                details: response.data
            };

        } catch (error) {
            console.error('EcoCash Payment Error:', error);
            console.error('Response data:', error.response?.data);
            console.error('Response status:', error.response?.status);
            return {
                success: false,
                error: 'Payment processing failed',
                errorMessage: error.message,
                details: error.response?.data || error.message
            };
        }
    }

    async checkPaymentStatus(clientCorrelator, phoneNumber) {
        try {
            // Format phone number consistently
            let formattedPhone = phoneNumber;
            
            // Remove any + prefix
            if (formattedPhone.startsWith('+')) {
                formattedPhone = formattedPhone.substring(1);
            }
            
            // Add 263 prefix if not present
            if (!formattedPhone.startsWith('263')) {
                // If starts with 0, replace it with 263
                if (formattedPhone.startsWith('0')) {
                    formattedPhone = '263' + formattedPhone.substring(1);
                } else {
                    formattedPhone = '263' + formattedPhone;
                }
            }

            console.log(`Checking payment status for: ${formattedPhone}, correlator: ${clientCorrelator}`);

            const response = await axios.get(
                `${this.baseURL}/${formattedPhone}/transactions/amount/${clientCorrelator}`,
                this.config
            );

            console.log('EcoCash status check response:', JSON.stringify(response.data, null, 2));

            return {
                success: true,
                status: response.data.transactionOperationStatus,
                paid: response.data.transactionOperationStatus === 'COMPLETED',
                reference: response.data.ecocashReference || response.data.serverReferenceCode,
                amount: response.data.paymentAmount?.charginginformation?.amount,
                currency: response.data.paymentAmount?.charginginformation?.currency,
                transactionDate: response.data.transactionDate,
                rawResponse: response.data
            };

        } catch (error) {
            console.error('EcoCash Status Check Error:', error.message);
            console.error('Response data:', error.response?.data);
            console.error('Response status:', error.response?.status);
            
            return {
                success: false,
                status: 'ERROR',
                paid: false,
                error: error.message,
                details: error.response?.data
            };
        }
    }

    // Process callback from EcoCash - this handles both XML and JSON formats
   // Process callback from EcoCash - this handles both XML and JSON formats
async processCallback(callbackData) {
    try {
        let parsedData;
        
        // Check if the data is XML or JSON
        if (typeof callbackData === 'string' && callbackData.trim().startsWith('<')) {
            // Parse XML
            const parser = new xml2js.Parser({ explicitArray: false });
            parsedData = await parser.parseStringPromise(callbackData);
            
            // Extract the relevant object based on the XML structure
            if (parsedData.ecocashCallback) {
                parsedData = parsedData.ecocashCallback;
            } else if (parsedData.messageResponse) {
                parsedData = parsedData.messageResponse;
            }
        } else if (typeof callbackData === 'object') {
            // Already JSON
            parsedData = callbackData;
        } else {
            try {
                // Try to parse as JSON string
                parsedData = JSON.parse(callbackData);
            } catch (error) {
                throw new Error('Unsupported callback format');
            }
        }
        
        console.log('Parsed EcoCash callback:', parsedData);
        
        // Extract key information
        const result = {
            serverReference: parsedData.serverReferenceCode || parsedData.serverReference,
            ecocashReference: parsedData.ecocashReference,
            status: parsedData.transactionOperationStatus || parsedData.status,
            amount: parseFloat(
                parsedData.paymentAmount?.charginginformation?.amount || 
                parsedData.amount || 
                '0'
            ),
            phoneNumber: parsedData.endUserId || parsedData.phoneNumber,
            clientCorrelator: parsedData.clientCorrelator,
            referenceCode: parsedData.referenceCode,
            timestamp: parsedData.endTime || parsedData.timestamp || new Date().toISOString(),
            rawData: parsedData
        };
        
        // Add automatic notification for completed payments
        if (result.status === 'COMPLETED') {
            try {
                // Find the transaction
                const Transaction = require('../models/Transaction');
                const User = require('../models/User');
                const smsHelper = require('./smsHelper');
                
                const transaction = await Transaction.findOne({
                    clientCorrelator: result.clientCorrelator
                });
                
                if (transaction && !transaction.balanceUpdated) {
                    // Update transaction status
                    transaction.status = 'COMPLETED';
                    transaction.ecocashReference = result.ecocashReference;
                    transaction.lastUpdateTime = new Date();
                    
                    // Update user balance
                    const user = await User.findById(transaction.userId);
                    if (user) {
                        const oldBalance = user.balance;
                        user.balance += transaction.amount;
                        await user.save();
                        
                        // Mark transaction as updated
                        transaction.balanceUpdated = true;
                        await transaction.save();
                        
                        // Send SMS notification about successful payment
                        await smsHelper.sendSMS(
                            transaction.phoneNumber,
                            `Payment of $${transaction.amount} successful! Your balance has been updated from $${oldBalance} to $${user.balance}.`
                        );
                        
                        console.log(`SMS notification sent for completed payment: ${transaction.clientCorrelator}`);
                    } else {
                        console.error(`User not found for transaction: ${transaction._id}`);
                    }
                } else if (!transaction) {
                    console.error(`Transaction not found for clientCorrelator: ${result.clientCorrelator}`);
                } else if (transaction.balanceUpdated) {
                    console.log(`Transaction ${transaction._id} already processed, skipping balance update`);
                }
            } catch (notificationError) {
                console.error('Error processing payment completion notification:', notificationError);
                // Don't throw here - we still want to return the result
            }
        }
        
        return result;
    } catch (error) {
        console.error('Error processing EcoCash callback:', error);
        throw error;
    }
}
}

module.exports = new EcocashPayment();
