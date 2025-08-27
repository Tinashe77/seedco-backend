// debug_admin.js - Run this script to debug admin authentication
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
require('dotenv').config();

// Import your Admin model
const Admin = require('./models/Admin');

async function debugAdmin() {
    try {
        // Connect to MongoDB
        await mongoose.connect(process.env.MONGO_URI);
        console.log('Connected to MongoDB');

        const testUsername = 'admin';
        const testPassword = 'password123';

        console.log('\n=== DEBUGGING ADMIN AUTHENTICATION ===\n');

        // 1. Check if admin exists
        let admin = await Admin.findOne({ username: testUsername });
        if (admin) {
            console.log('1. Existing admin found:');
            console.log('   Username:', admin.username);
            console.log('   Password hash:', admin.password);
            console.log('   Role:', admin.role);
            
            // Test password comparison
            const isMatch = await bcrypt.compare(testPassword, admin.password);
            console.log('   Password test result:', isMatch);
            
            if (!isMatch) {
                console.log('\n   ❌ Password mismatch detected!');
                console.log('   This could be due to double-hashing or incorrect password.');
                
                // Delete the existing admin
                await Admin.deleteOne({ username: testUsername });
                console.log('   🗑️  Deleted existing admin');
                admin = null;
            } else {
                console.log('   ✅ Password matches correctly');
            }
        } else {
            console.log('1. No existing admin found');
        }

        // 2. Create a new admin if needed
        if (!admin) {
            console.log('\n2. Creating new admin...');
            
            admin = new Admin({
                username: testUsername,
                password: testPassword,
                role: 'admin'
            });

            await admin.save();
            console.log('   ✅ New admin created');
            console.log('   Username:', admin.username);
            console.log('   Password hash:', admin.password);
            console.log('   Role:', admin.role);
        }

        // 3. Test password comparison
        console.log('\n3. Testing password comparison...');
        const finalTest = await bcrypt.compare(testPassword, admin.password);
        console.log('   Password test result:', finalTest);
        
        if (finalTest) {
            console.log('   ✅ Authentication should work now');
        } else {
            console.log('   ❌ Authentication will still fail');
        }

        // 4. Provide test credentials
        console.log('\n=== TEST CREDENTIALS ===');
        console.log('Username:', testUsername);
        console.log('Password:', testPassword);
        console.log('=========================\n');

        // 5. Test different scenarios
        console.log('4. Testing various password scenarios...');
        
        // Test with exact password
        const test1 = await bcrypt.compare(testPassword, admin.password);
        console.log(`   "${testPassword}" -> ${test1}`);
        
        // Test with wrong password
        const test2 = await bcrypt.compare('wrongpassword', admin.password);
        console.log(`   "wrongpassword" -> ${test2}`);
        
        // Test with empty password
        const test3 = await bcrypt.compare('', admin.password);
        console.log(`   "" -> ${test3}`);

        mongoose.disconnect();
        console.log('\nDebugging complete. Try logging in with the test credentials above.');

    } catch (error) {
        console.error('Debug Error:', error);
        mongoose.disconnect();
    }
}

// Run the debug function
debugAdmin();
