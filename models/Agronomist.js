// models/Agronomist.js
const mongoose = require('mongoose');

const AgronomistSchema = new mongoose.Schema({
    name: { 
        type: String, 
        required: true 
    },
    phone: { 
        type: String,
        required: true,
        unique: true,
        validate: {
            validator: function(v) {
                return /^\+?[0-9]{10,15}$/.test(v);
            },
            message: props => `${props.value} is not a valid phone number!`
        }
    },
    province: { 
        type: String, 
        required: true,
        enum: [
            'Harare', 
            'Bulawayo', 
            'Manicaland', 
            'Mashonaland East', 
            'Mashonaland West', 
            'Mashonaland Central', 
            'Masvingo', 
            'Midlands', 
            'Matabeleland North', 
            'Matabeleland South'
        ]
    },
    specialization: {
        type: String,
        default: ''
    },
    active: {
        type: Boolean,
        default: true
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model('Agronomist', AgronomistSchema);
