// models/Admin.js - Fixed version
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const AdminSchema = new mongoose.Schema({
    username: { 
        type: String, 
        unique: true, 
        required: true,
        trim: true,
        lowercase: true
    },
    password: { 
        type: String, 
        required: true,
        minlength: 6
    },
    role: { 
        type: String, 
        default: 'admin' 
    },
    createdAt: {
        type: Date,
        default: Date.now
    },
    lastLogin: {
        type: Date
    }
});

// Hash password before saving - but only if it's been modified
AdminSchema.pre('save', async function (next) {
    // Only hash the password if it has been modified (or is new)
    if (!this.isModified('password')) {
        return next();
    }

    try {
        console.log('Hashing password for admin:', this.username);
        console.log('Original password:', this.password);
        
        // Hash password with cost of 12
        const salt = await bcrypt.genSalt(12);
        this.password = await bcrypt.hash(this.password, salt);
        
        console.log('Hashed password:', this.password);
        next();
    } catch (error) {
        console.error('Error hashing password:', error);
        next(error);
    }
});

// Instance method to check password
AdminSchema.methods.comparePassword = async function(candidatePassword) {
    try {
        console.log('Comparing passwords for:', this.username);
        console.log('Candidate password:', candidatePassword);
        console.log('Stored hash:', this.password);
        
        const isMatch = await bcrypt.compare(candidatePassword, this.password);
        console.log('Password match result:', isMatch);
        
        return isMatch;
    } catch (error) {
        console.error('Error comparing passwords:', error);
        return false;
    }
};

// Static method to find and authenticate admin
AdminSchema.statics.authenticate = async function(username, password) {
    try {
        const admin = await this.findOne({ username: username.toLowerCase().trim() });
        
        if (!admin) {
            console.log('No admin found with username:', username);
            return null;
        }

        const isMatch = await admin.comparePassword(password);
        
        if (isMatch) {
            // Update last login
            admin.lastLogin = new Date();
            await admin.save();
            return admin;
        }
        
        return null;
    } catch (error) {
        console.error('Error in admin authentication:', error);
        return null;
    }
};

module.exports = mongoose.model('Admin', AdminSchema);
