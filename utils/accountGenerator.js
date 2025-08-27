// utils/accountGenerator.js
const User = require('../models/User');

/**
 * Generate the next account number in sequence
 * Format: PU000001, PU000002, etc.
 */
const generateAccountNumber = async () => {
    try {
        // Find the user with the highest account number
        const lastUser = await User.findOne({
            accountNumber: { $regex: /^PU\d{6}$/ }
        }).sort({ accountNumber: -1 });

        let nextNumber = 1;

        if (lastUser && lastUser.accountNumber) {
            // Extract the numeric part from the last account number
            const lastNumber = parseInt(lastUser.accountNumber.substring(2));
            nextNumber = lastNumber + 1;
        }

        // Format the number with leading zeros (6 digits total)
        const formattedNumber = nextNumber.toString().padStart(6, '0');
        
        return `PU${formattedNumber}`;
    } catch (error) {
        console.error('Error generating account number:', error);
        // Fallback to timestamp-based generation
        const timestamp = Date.now().toString().slice(-6);
        return `PU${timestamp}`;
    }
};

/**
 * Check if an account number already exists
 */
const accountNumberExists = async (accountNumber) => {
    try {
        const existingUser = await User.findOne({ accountNumber });
        return !!existingUser;
    } catch (error) {
        console.error('Error checking account number:', error);
        return false;
    }
};

/**
 * Generate a unique account number with retry logic
 */
const generateUniqueAccountNumber = async (maxRetries = 5) => {
    for (let i = 0; i < maxRetries; i++) {
        const accountNumber = await generateAccountNumber();
        const exists = await accountNumberExists(accountNumber);
        
        if (!exists) {
            return accountNumber;
        }
        
        // If it exists, wait a short moment and try again
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    
    // Final fallback - use timestamp
    const timestamp = Date.now().toString().slice(-6);
    return `PU${timestamp}`;
};

module.exports = {
    generateAccountNumber,
    generateUniqueAccountNumber,
    accountNumberExists
};
