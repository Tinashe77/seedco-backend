const Transaction = require('../models/Transaction');
const User = require('../models/User');
const smsHelper = require('../utils/smsHelper');
const ecocashHelper = require('../utils/ecocashHelper');

/**
 * Process EcoCash callback
 * @param {string|object} data - Data from EcoCash callback (XML string or JSON object)
 * @returns {Object} Processing result
 */
exports.processEcocashCallback = async (data) => {
    try {
        // Parse the callback data
        const callbackData = await ecocashHelper.processCallback(data);
        console.log('Processed EcoCash callback:', callbackData);
        
        // Find the transaction by clientCorrelator or serverReference
        let transaction = await Transaction.findOne({ clientCorrelator: callbackData.clientCorrelator });
        
        // If not found by clientCorrelator, try serverReference
        if (!transaction) {
            transaction = await Transaction.findOne({ serverReference: callbackData.serverReference });
        }
        
        if (!transaction) {
            console.error('Transaction not found for callback:', callbackData);
            return { success: false, message: 'Transaction not found' };
        }
        
        // Update transaction with status from callback
        transaction.status = callbackData.status;
        transaction.ecocashReference = callbackData.ecocashReference;
        transaction.lastUpdated = new Date();
        await transaction.save();
        
        // If payment completed successfully, update user balance
        if (callbackData.status === 'COMPLETED' && !transaction.balanceUpdated) {
            const user = await User.findById(transaction.userId);
            if (!user) {
                console.error('User not found for transaction:', transaction);
                return { success: false, message: 'User not found' };
            }
            
            // Update user balance
            const oldBalance = user.balance;
            user.balance += transaction.amount;
            
            // Check if target amount is now reached
            const targetReached = oldBalance < user.targetAmount && user.balance >= user.targetAmount;
            await user.save();
            
            // Mark transaction as processed
            transaction.balanceUpdated = true;
            await transaction.save();
            
            // Send notification about successful payment
            await smsHelper.sendSMS(
                user.phone,
                `Payment of $${transaction.amount} successful. New balance: $${user.balance}`
            );
            
            // If target reached, send additional notification
            if (targetReached) {
                await smsHelper.sendSMS(
                    user.phone,
                    `Congratulations! You have reached your target amount of $${user.targetAmount}. You can now redeem your seeds.`
                );
            }
            
            return { 
                success: true, 
                message: 'Payment processed successfully',
                transaction,
                user
            };
        } 
        else if (callbackData.status === 'COMPLETED' && transaction.balanceUpdated) {
            return {
                success: true,
                message: 'Payment already processed',
                transaction
            };
        }
        else if (callbackData.status === 'FAILED') {
            // Send notification about failed payment
            const user = await User.findById(transaction.userId);
            if (user) {
                await smsHelper.sendSMS(
                    user.phone,
                    `Your payment of $${transaction.amount} was not successful. Please try again.`
                );
            }
            
            return {
                success: false,
                message: 'Payment failed',
                transaction
            };
        }
        else {
            // Payment is in some other state (PENDING, etc.)
            return {
                success: true,
                message: 'Transaction status updated',
                transaction,
                status: callbackData.status
            };
        }
    } catch (error) {
        console.error('Error processing EcoCash callback:', error);
        return {
            success: false,
            message: error.message,
            error
        };
    }
};

/**
 * Controller for handling EcoCash callback endpoint
 */
exports.handleEcocashCallback = async (req, res) => {
    try {
        let callbackData;
        
        // Handle different content types
        if (req.is('application/xml') || req.is('text/xml')) {
            callbackData = req.body.toString();
        } else if (req.is('application/json')) {
            callbackData = req.body;
        } else {
            callbackData = req.body;
        }
        
        console.log('Received EcoCash callback:', 
            typeof callbackData === 'string' ? callbackData : JSON.stringify(callbackData));
        
        const result = await exports.processEcocashCallback(callbackData);
        
        if (result.success) {
            res.set('Content-Type', 'application/xml');
            res.send('<response><status>OK</status></response>');
        } else {
            console.error('Failed to process EcoCash callback:', result.message);
            res.set('Content-Type', 'application/xml');
            res.status(400).send('<response><status>ERROR</status><message>' + result.message + '</message></response>');
        }
    } catch (error) {
        console.error('Error in EcoCash callback handler:', error);
        res.set('Content-Type', 'application/xml');
        res.status(500).send('<response><status>ERROR</status><message>Internal server error</message></response>');
    }
};
