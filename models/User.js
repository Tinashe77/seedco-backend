// models/User.js
const mongoose = require('mongoose');

const ProductSelectionSchema = new mongoose.Schema({
    productId: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'Product',
        required: true 
    },
    name: { 
        type: String, 
        required: true 
    },
    price: { 
        type: Number, 
        required: true 
    },
    quantity: { 
        type: Number, 
        required: true,
        min: 1 
    },
    total: { 
        type: Number, 
        required: true 
    }
});

const UserSchema = new mongoose.Schema({
    phone: { 
        type: String, 
        unique: true, 
        required: true 
    },
    nationalId: { 
        type: String, 
        required: true 
    },
    fullName: { 
        type: String, 
        required: true 
    },
    district: { 
        type: String, 
        required: true 
    },
    pin: { 
        type: String, 
        required: true 
    },
    accountNumber: {
        type: String,
        unique: true,
        required: true
    },
    balance: { 
        type: Number, 
        default: 0 
    },
    targetAmount: { 
        type: Number, 
        default: 0 
    },
    selectedProducts: [ProductSelectionSchema],
    createdAt: {
        type: Date,
        default: Date.now
    },
    lastActive: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model('User', UserSchema);
