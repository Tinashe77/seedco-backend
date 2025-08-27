// utils/notificationHelper.js
const smsHelper = require('./smsHelper');

const notifications = {
    targetReached: async (user) => {
        const message = `Congratulations! You have reached your target amount of $${user.targetAmount}. You can now redeem your seeds at any SEEDCO shop.`;
        return await smsHelper.sendSeedcoSMS(user.phone, message, user.accountNumber);
    },

    progressUpdate: async (user) => {
        const remaining = user.targetAmount - user.balance;
        const progress = ((user.balance / user.targetAmount) * 100).toFixed(1);
        const message = `Progress Update:\nSaved: $${user.balance}\nTarget: $${user.targetAmount}\nRemaining: $${remaining}\nProgress: ${progress}%`;
        return await smsHelper.sendSeedcoSMS(user.phone, message, user.accountNumber);
    },

    savingReminder: async (user) => {
        const remaining = user.targetAmount - user.balance;
        const message = `Reminder: You still need to save $${remaining} to reach your target of $${user.targetAmount} for your SEEDCO products.`;
        return await smsHelper.sendSeedcoSMS(user.phone, message, user.accountNumber);
    },

    productModification: async (user, products) => {
        let message = 'Your product selection has been updated:\n';
        products.forEach(p => {
            message += `${p.productId.name} x ${p.quantity}\n`;
        });
        message += `New target amount: $${user.targetAmount}`;
        return await smsHelper.sendSeedcoSMS(user.phone, message, user.accountNumber);
    },

    balanceUpdate: async (user, amount, newBalance) => {
        const message = `Your account has been topped up with $${amount}. New balance: $${newBalance}`;
        return await smsHelper.sendSeedcoSMS(user.phone, message, user.accountNumber);
    },

    paymentConfirmation: async (user, amount, reference) => {
        const message = `Payment confirmed! Your account has been topped up with $${amount}. New balance: $${user.balance}. Reference: ${reference}`;
        return await smsHelper.sendSeedcoSMS(user.phone, message, user.accountNumber);
    }
};

module.exports = notifications;
