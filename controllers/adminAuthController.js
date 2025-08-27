// controllers/adminAuthController.js - Improved version
const jwt = require('jsonwebtoken');
const Admin = require('../models/Admin');

exports.adminLogin = async (req, res) => {
    try {
        const { username, password } = req.body;
        
        // Validate input
        if (!username || !password) {
            return res.status(400).json({ 
                message: 'Username and password are required' 
            });
        }

        console.log('Login attempt for username:', username);
        
        // Use the static authenticate method
        const admin = await Admin.authenticate(username, password);
        
        if (!admin) {
            console.log('Authentication failed for username:', username);
            return res.status(401).json({ message: 'Invalid credentials' });
        }

        // Create and sign token
        const token = jwt.sign(
            { 
                id: admin._id,
                username: admin.username, 
                role: admin.role 
            },
            process.env.JWT_SECRET,
            { expiresIn: '24h' }
        );

        console.log('Login successful for user:', username);

        // Return token and user info
        res.json({
            message: 'Login successful',
            token,
            user: {
                id: admin._id,
                username: admin.username,
                role: admin.role,
                lastLogin: admin.lastLogin
            }
        });
    } catch (error) {
        console.error('Login Error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

exports.registerAdmin = async (req, res) => {
    try {
        const { username, password } = req.body;

        // Validate input
        if (!username || !password) {
            return res.status(400).json({ 
                message: 'Username and password are required' 
            });
        }

        if (password.length < 6) {
            return res.status(400).json({ 
                message: 'Password must be at least 6 characters long' 
            });
        }

        console.log('Registration attempt for username:', username);

        // Check if admin exists
        const existingAdmin = await Admin.findOne({ 
            username: username.toLowerCase().trim() 
        });
        
        if (existingAdmin) {
            console.log('Admin already exists:', username);
            return res.status(400).json({ message: 'Admin already exists' });
        }

        // Create admin - the pre-save hook will hash the password
        const admin = new Admin({
            username: username.toLowerCase().trim(),
            password,
            role: 'admin'
        });

        await admin.save();
        
        console.log('Admin created successfully:', username);
        
        res.status(201).json({ 
            message: 'Admin registered successfully',
            admin: {
                id: admin._id,
                username: admin.username,
                role: admin.role,
                createdAt: admin.createdAt
            }
        });
    } catch (error) {
        console.error('Registration Error:', error);
        
        if (error.code === 11000) {
            return res.status(400).json({ 
                message: 'Username already exists' 
            });
        }
        
        res.status(500).json({ message: 'Internal server error' });
    }
};

// Helper endpoint to create initial admin (remove in production)
exports.createInitialAdmin = async (req, res) => {
    try {
        const adminCount = await Admin.countDocuments();
        
        if (adminCount > 0) {
            return res.status(400).json({ 
                message: 'Admins already exist in the system' 
            });
        }

        const admin = new Admin({
            username: 'admin',
            password: 'admin123',
            role: 'admin'
        });

        await admin.save();

        res.json({
            message: 'Initial admin created',
            credentials: {
                username: 'admin',
                password: 'admin123'
            },
            warning: 'Please change these credentials immediately'
        });
    } catch (error) {
        console.error('Initial Admin Creation Error:', error);
        res.status(500).json({ message: 'Error creating initial admin' });
    }
};
