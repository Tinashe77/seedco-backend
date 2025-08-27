// models/Transaction.js - Updated schema
const mongoose = require('mongoose');

const TransactionSchema = new mongoose.Schema({
    userId: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'User', 
        required: true 
    },
    type: { 
        type: String, 
        enum: ['topup', 'purchase', 'redemption'], 
        required: true 
    },
    amount: { 
        type: Number, 
        required: true 
    },
    status: { 
        type: String, 
        enum: [
            'INITIATED',
            'PENDING', 
            'COMPLETED', 
            'FAILED', 
            'PENDING SUBSCRIBER VALIDATION',
            'CANCELLED',
            'EXPIRED',
            'ERROR'
        ], 
        default: 'PENDING' 
    },
    productId: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'Product' 
    },
    shopId: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'Shop' 
    },
    quantity: { 
        type: Number 
    },
    pollUrl: { 
        type: String 
    },
    reference: { 
        type: String 
    },
    serverReference: { 
        type: String 
    },
    ecocashReference: { 
        type: String 
    },
    clientCorrelator: {
        type: String
    },
    phoneNumber: {
        type: String
    },
    error: {
        type: String
    },
    balanceUpdated: {
        type: Boolean,
        default: false
    },
    date: { 
        type: Date, 
        default: Date.now 
    },
    lastUpdated: {
        type: Date,
        default: Date.now
    },
    transactionID: {
        type: String,
        comment: 'Econet USSD transaction ID'
    },
    applicationTransactionID: {
        type: String,
        comment: 'Our application transaction ID'
    }
});

// Update lastUpdated timestamp before save
TransactionSchema.pre('save', function(next) {
    this.lastUpdated = new Date();
    next();
});

// Method to update status based on Econet response
TransactionSchema.methods.updateFromEcocashCallback = function(callbackData) {
    this.status = callbackData.status;
    this.ecocashReference = callbackData.ecocashReference;
    this.lastUpdated = new Date();
    return this.save();
};

module.exports = mongoose.model('Transaction', TransactionSchema);
