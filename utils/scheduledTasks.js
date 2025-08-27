// utils/scheduledTasks.js
const cron = require('node-cron');
const User = require('../models/User');
const UserProduct = require('../models/UserProduct');
const Transaction = require('../models/Transaction');
const notifications = require('./notificationHelper');

// Check progress and send notifications daily at 9 AM
cron.schedule('0 9 * * *', async () => {
    try {
        const users = await User.find({
            targetAmount: { $gt: 0 },
            balance: { $lt: { $ref: 'targetAmount' }}
        });

        for (const user of users) {
            // Calculate days since last transaction
            const lastTransaction = await Transaction.findOne({
                userId: user._id,
                type: 'topup',
                status: 'completed'
            }).sort({ createdAt: -1 });

            if (lastTransaction) {
                const daysSinceLastTransaction = Math.floor(
                    (new Date() - lastTransaction.createdAt) / (1000 * 60 * 60 * 24)
                );

                // Send reminder if no transaction in last 7 days
                if (daysSinceLastTransaction >= 7) {
                    await notifications.savingReminder(user);
                }
            }

            // Send progress update every Sunday
            if (new Date().getDay() === 0) {
                await notifications.progressUpdate(user);
            }
        }
    } catch (error) {
        console.error('Scheduled notifications error:', error);
    }
});

// Check for target achievement every hour
cron.schedule('0 * * * *', async () => {
    try {
        const users = await User.find({
            targetAmount: { $gt: 0 },
            balance: { $gte: { $ref: 'targetAmount' }}
        });

        for (const user of users) {
            await notifications.targetReached(user);
        }
    } catch (error) {
        console.error('Target achievement check error:', error);
    }
});