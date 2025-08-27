// controllers/paymentController.js
const Transaction = require('../models/Transaction');
const User = require('../models/User');
const ecocashHelper = require('../utils/ecocashHelper');
const smsHelper = require('../utils/smsHelper');

exports.handleEcocashCallback = async (req, res) => {
    try {
        console.log('EcoCash callback received');
        
        // Get raw body data
        const rawBody = req.body.toString();
        console.log('Raw callback data:', rawBody);
        
        // Process the callback data
        const callbackData = await ecocashHelper.processCallback(rawBody);
        console.log('Processed callback data:', callbackData);
        
        // Find the transaction by reference code
        const transaction = await Transaction.findOne({ 
            reference: callbackData.referenceCode || callbackData.clientCorrelator 
        });
        
        if (!transaction) {
            console.error('Transaction not found for reference:', callbackData.referenceCode);
            return res.status(200).send('OK'); // Always return OK to EcoCash
        }
        
        // Update transaction status
        transaction.status = callbackData.status;
        transaction.ecocashReference = callbackData.ecocashReference;
        transaction.updatedAt = new Date();
        await transaction.save();
        
        console.log('Transaction updated:', transaction._id, callbackData.status);
        
        // If payment was completed, update user balance
        if (callbackData.status === 'COMPLETED') {
            const user = await User.findById(transaction.userId);
            if (user) {
                user.balance += transaction.amount;
                await user.save();
                
                // Send confirmation SMS
                await smsHelper.sendSMS(
                    user.phone,
                    `Payment of $${transaction.amount} successful! Your new balance is $${user.balance}.`
                );
                
                console.log(`User ${user._id} balance updated: +$${transaction.amount}`);
            }
        }
        
        // Always return 200 OK to EcoCash
        return res.status(200).send('OK');
    } catch (error) {
        console.error('Error processing EcoCash callback:', error);
        // Always return 200 OK to EcoCash even on error
        return res.status(200).send('OK');
    }
};

exports.checkPaymentStatus = async (req, res) => {
    try {
        const { transactionId } = req.params;
        
        const transaction = await Transaction.findById(transactionId);
        if (!transaction) {
            return res.status(404).json({
                status: 'error',
                message: 'Transaction not found'
            });
        }
        
        // Get the user to find their phone number
        const user = await User.findById(transaction.userId);
        if (!user) {
            return res.status(404).json({
                status: 'error',
                message: 'User not found'
            });
        }
        
        // Check status with EcoCash
        const statusResponse = await ecocashHelper.checkPaymentStatus(
            transaction.clientCorrelator,
            user.phone
        );
        
        // Update transaction if status has changed
        if (statusResponse.success && 
            statusResponse.status !== transaction.status) {
            
            transaction.status = statusResponse.status;
            transaction.ecocashReference = statusResponse.reference;
            await transaction.save();
            
            // If payment completed, update user balance
            if (statusResponse.status === 'COMPLETED' && transaction.status !== 'COMPLETED') {
                user.balance += transaction.amount;
                await user.save();
                
                // Send confirmation SMS
                await smsHelper.sendSMS(
                    user.phone,
                    `Payment of $${transaction.amount} successful! Your new balance is $${user.balance}.`
                );
            }
        }
        
        res.json({
            status: 'success',
            data: {
                transactionId: transaction._id,
                reference: transaction.reference,
                amount: transaction.amount,
                status: transaction.status,
                ecocashReference: transaction.ecocashReference,
                clientCorrelator: transaction.clientCorrelator,
                createdAt: transaction.createdAt,
                updatedAt: transaction.updatedAt
            }
        });
    } catch (error) {
        console.error('Error checking payment status:', error);
        res.status(500).json({
            status: 'error',
            message: 'Failed to check payment status',
            error: error.message
        });
    }
};
