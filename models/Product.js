// models/Product.js - UPDATED VERSION
const mongoose = require('mongoose');

const ProductSchema = new mongoose.Schema({
    name: { 
        type: String, 
        required: [true, 'Product name is required'],
        trim: true,
        maxlength: [100, 'Product name cannot exceed 100 characters']
    },
    price: { 
        type: Number, 
        required: [true, 'Product price is required'],
        min: [0, 'Price cannot be negative']
    },
    stock: { 
        type: Number, 
        default: 0,
        min: [0, 'Stock cannot be negative']
    },
    description: { 
        type: String,
        default: '',
        maxlength: [500, 'Description cannot exceed 500 characters']
    },
    code: { 
        type: String, 
        unique: true, 
        required: [true, 'Product code is required'],
        uppercase: true,
        trim: true,
        maxlength: [10, 'Product code cannot exceed 10 characters']
    },
    createdAt: {
        type: Date,
        default: Date.now
    },
    updatedAt: {
        type: Date,
        default: Date.now
    }
});

// Auto-generate product code if not provided
ProductSchema.pre('save', async function(next) {
    try {
        // Update the updatedAt field
        this.updatedAt = Date.now();
        
        // If code is not provided, generate one
        if (!this.code) {
            // Find the last product to get the next number
            const lastProduct = await this.constructor.findOne({}, {}, { sort: { 'createdAt': -1 } });
            
            let nextNumber = 1;
            if (lastProduct && lastProduct.code) {
                // Extract number from last code (assumes format like PROD001, SEED002, etc.)
                const match = lastProduct.code.match(/(\d+)$/);
                if (match) {
                    nextNumber = parseInt(match[1]) + 1;
                }
            }
            
            // Generate code with format PROD + 3-digit number
            this.code = `PROD${nextNumber.toString().padStart(3, '0')}`;
        }
        
        next();
    } catch (error) {
        next(error);
    }
});

// Add index for better query performance
ProductSchema.index({ code: 1 });
ProductSchema.index({ name: 1 });

module.exports = mongoose.model('Product', ProductSchema);