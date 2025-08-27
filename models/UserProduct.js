// models/UserProduct.js
const mongoose = require('mongoose');

const UserProductSchema = new mongoose.Schema({
    userId: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'User', 
        required: true 
    },
    productId: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'Product', 
        required: true 
    },
    quantity: { 
        type: Number, 
        required: true,
        min: 1
    },
    targetAmount: { 
        type: Number, 
        required: true,
        min: 0
    },
    redeemed: { 
        type: Boolean, 
        default: false 
    },
    redeemedAt: { 
        type: Date 
    },
    shopId: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'Shop' 
    }
}, { 
    timestamps: true 
});

module.exports = mongoose.model('UserProduct', UserProductSchema);