// Shop.js
const mongoose = require('mongoose');

const ShopSchema = new mongoose.Schema({
    shopCode: { 
        type: String, 
        unique: true, 
        required: true,
        validate: {
            validator: function(v) {
                return /^[A-Z0-9]{4,6}$/.test(v);
            },
            message: props => `${props.value} is not a valid shop code! Code should be 4-6 characters long and contain only uppercase letters and numbers.`
        }
    },
    name: { type: String, required: true },
    location: { type: String, required: true },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' }
});

module.exports = mongoose.model('Shop', ShopSchema);
