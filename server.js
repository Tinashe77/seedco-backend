// server.js
const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const connectDB = require('./config/database');
const ussdRoutes = require('./routes/ussd');
const adminRoutes = require('./routes/admin');
const adminAuthRoutes = require('./routes/admin');
const errorHandler = require('./middleware/errorHandler');
const Transaction = require('./models/Transaction');
const User = require('./models/User');
const smsHelper = require('./utils/smsHelper');
const BankStatementProcessor = require('./controllers/statementProcessorController');
const bankStatementRoutes = require('./routes/statement');
const path = require('path');
const fs = require('fs');
const axios = require('axios');

require('dotenv').config();

const app = express();
const PAYMENT_SERVICE_URL = process.env.PAYMENT_SERVICE_URL || 'https://seedco-payment-service.onrender.com';

// CORS configuration
const corsOptions = {
    origin: [
        'https://seedco-admin.onrender.com',  // Add your admin frontend domain
        'https://seedco-ussd-jncj.onrender.com',
        'https://seedco-payment-service.onrender.com', // Add payment service to allowed origins
        'http://localhost:3000',
        'http://localhost:5173'
    ],
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
    optionsSuccessStatus: 200 // For legacy browser support
};

// Middleware
app.use(cors(corsOptions));
app.use(express.json());
app.use(express.text({ type: 'application/xml' })); // Add XML body parsing
app.use(express.urlencoded({ extended: true }));
app.use(bodyParser.json());

// Connect to MongoDB
connectDB();

// Root route
app.get('/', (req, res) => {
    res.json({ 
        status: 'ok',
        message: 'SEEDCO USSD API Service',
        version: '1.0.0'
    });
});

// Routes with /api prefix
app.use('/ussd_test', ussdRoutes);
app.use('/admin_innovations', adminRoutes);
app.use('/auth', adminAuthRoutes);
app.use('/api_innovations', bankStatementRoutes); // Add bank statement routes

app.options('*', cors(corsOptions));

// Payment callback endpoint from the payment microservice
app.post('/api/payment-callback', async (req, res) => {
    try {
        const { 
            transactionId,
            status,
            amount,
            reference,
            paymentReference,
            phoneNumber
        } = req.body;
        
        console.log('Payment service callback received:', {
            transactionId,
            status,
            reference
        });
        
        // Find the transaction
        const transaction = await Transaction.findById(transactionId);
        
        if (!transaction) {
            console.error(`Transaction not found: ${transactionId}`);
            return res.status(404).json({ success: false, message: 'Transaction not found' });
        }
        
        // Update transaction status
        transaction.status = status;
        transaction.paymentReference = paymentReference;
        transaction.lastUpdateTime = new Date();
        await transaction.save();
        
        // If payment successful, update user balance
        if (status === 'COMPLETED') {
            const user = await User.findById(transaction.userId);
            if (user) {
                user.balance += transaction.amount;
                await user.save();
                
                // Mark the transaction as processed
                transaction.balanceUpdated = true;
                await transaction.save();
                
                // Send SMS confirmation
                await smsHelper.sendSMS(
                    phoneNumber,
                    `Your account has been topped up with $${transaction.amount}. New balance: $${user.balance}`
                );
            }
        } else if (status === 'FAILED') {
            // Send SMS notification for failed transaction
            await smsHelper.sendSMS(
                phoneNumber,
                'Your payment was not successful. Please try again or contact support.'
            );
        }
        
        res.status(200).json({ success: true });
    } catch (error) {
        console.error('Error processing payment callback:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Payment status check endpoint
app.get('/api/check-payment-status/:transactionId', async (req, res) => {
    try {
        const { transactionId } = req.params;
        
        // First check local transaction status
        const transaction = await Transaction.findById(transactionId);
        
        if (!transaction) {
            return res.status(404).json({ success: false, message: 'Transaction not found' });
        }
        
        // If transaction is already completed locally, just return it
        if (transaction.status === 'COMPLETED' && transaction.balanceUpdated) {
            return res.json({
                success: true,
                status: transaction.status,
                transactionId: transaction._id,
                amount: transaction.amount,
                reference: transaction.reference,
                lastUpdateTime: transaction.lastUpdateTime
            });
        }
        
        // Otherwise, check with payment service
        try {
            const response = await axios.get(`${PAYMENT_SERVICE_URL}/check-status/${transaction.paymentServiceReference}`);
            
            // Update local transaction based on service response
            if (response.data.success) {
                transaction.status = response.data.status;
                transaction.lastUpdateTime = new Date();
                await transaction.save();
                
                // If status is COMPLETED, update user balance if not already done
                if (response.data.status === 'COMPLETED' && !transaction.balanceUpdated) {
                    const user = await User.findById(transaction.userId);
                    if (user) {
                        user.balance += transaction.amount;
                        await user.save();
                        
                        transaction.balanceUpdated = true;
                        await transaction.save();
                        
                        // Send confirmation SMS
                        await smsHelper.sendSMS(
                            transaction.phoneNumber,
                            `Your account has been topped up with $${transaction.amount}. New balance: $${user.balance}`
                        );
                    }
                }
            }
            
            return res.json({
                success: true,
                status: transaction.status,
                transactionId: transaction._id,
                amount: transaction.amount,
                reference: transaction.reference,
                balanceUpdated: transaction.balanceUpdated,
                lastUpdateTime: transaction.lastUpdateTime
            });
        } catch (error) {
            console.error('Error checking with payment service:', error);
            // Return local transaction data if service check fails
            return res.json({
                success: true,
                status: transaction.status,
                transactionId: transaction._id,
                amount: transaction.amount,
                reference: transaction.reference,
                lastUpdateTime: transaction.lastUpdateTime,
                serviceError: 'Could not communicate with payment service'
            });
        }
    } catch (error) {
        console.error('Error in payment status check endpoint:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Initialize bank statement processor
const initializeBankStatementProcessor = async () => {
    try {
      // Create directories if they don't exist - use relative paths
      const fileDirectory = process.env.BANK_FILE_DIRECTORY || './files/statements/';
      const processedDirectory = process.env.BANK_PROCESSED_DIRECTORY || './files/processed_statements/';
  
      // Use absolute paths based on current directory
      const absoluteFileDir = path.resolve(fileDirectory);
      const absoluteProcessedDir = path.resolve(processedDirectory);
  
      if (!fs.existsSync(absoluteFileDir)) {
        fs.mkdirSync(absoluteFileDir, { recursive: true });
        console.log(`Created directory: ${absoluteFileDir}`);
      }
  
      if (!fs.existsSync(absoluteProcessedDir)) {
        fs.mkdirSync(absoluteProcessedDir, { recursive: true });
        console.log(`Created directory: ${absoluteProcessedDir}`);
      }
  
      // Initialize and start the statement processor cron job
      const processor = new BankStatementProcessor({
        fileDirectory: absoluteFileDir,
        processedDirectory: absoluteProcessedDir,
        decryptionKey: process.env.BANK_DECRYPTION_KEY || null
      });
  
      processor.initCronJob();
      console.log('✅ Bank statement processor cron job initialized');
      
      // Optionally run immediate processing for testing
      if (process.env.NODE_ENV === 'development') {
        console.log('🔄 Running initial bank statement processing...');
        await processor.processNewFiles();
      }
    } catch (error) {
      console.error('Error initializing bank statement processor:', error);
    }
};

// Health check endpoint
app.get('/health', (req, res) => {
    res.status(200).json({ 
        status: 'ok', 
        timestamp: new Date(),
        env: process.env.NODE_ENV
    });
});

// Payment service health check
app.get('/check-payment-service', async (req, res) => {
    try {
        const response = await axios.get(`${PAYMENT_SERVICE_URL}/health`);
        res.json({
            status: 'ok',
            paymentService: response.data
        });
    } catch (error) {
        res.status(500).json({
            status: 'error',
            message: 'Could not connect to payment service',
            error: error.message
        });
    }
});
// Payment webhook endpoint to receive notifications from the payment service
// Payment webhook endpoint to receive notifications from the payment service
app.post('/api/payments/webhook', express.json(), async (req, res) => {
  try {
    console.log('💰 PAYMENT WEBHOOK RECEIVED:', JSON.stringify(req.body));
    console.log('💰 WEBHOOK HEADERS:', JSON.stringify(req.headers));
    
    const { 
      transactionId,
      userId,
      status,
      reference,
      amount,
      ecocashReference,
      serverReference,
      phoneNumber
    } = req.body;
    
    // Verify webhook authentication if you have a secret
    const webhookSecret = process.env.WEBHOOK_SECRET;
    if (webhookSecret) {
      const authHeader = req.headers.authorization;
      if (!authHeader || authHeader !== `Bearer ${webhookSecret}`) {
        console.error('⚠️ WEBHOOK AUTHENTICATION FAILED:', authHeader);
        return res.status(401).json({ 
          success: false, 
          message: 'Unauthorized' 
        });
      }
    }
    
    console.log('✅ PAYMENT WEBHOOK VALIDATED:', {
      transactionId,
      status,
      reference,
      amount
    });
    
    // Find or create the transaction locally
    let transaction = await Transaction.findById(transactionId);
    if (!transaction) {
      console.log('⚠️ Transaction not found locally, creating a new one');
      // If transaction doesn't exist locally, create it
      transaction = new Transaction({
        _id: transactionId,
        userId,
        type: 'topup',
        amount,
        reference,
        status,
        ecocashReference,
        serverReference,
        phoneNumber
      });
    } else {
      console.log('✅ Found existing transaction:', transaction._id);
      // Update existing transaction
      transaction.status = status;
      transaction.ecocashReference = ecocashReference;
      transaction.serverReference = serverReference;
    }
    
    transaction.lastUpdateTime = new Date();
    await transaction.save();
    console.log('✅ Transaction updated with status:', status);
    
    // If payment is completed, update user balance
    if (status === 'COMPLETED') {
      try {
        console.log('💰 Updating user balance for user:', userId);
        const user = await User.findById(userId);
        if (user) {
          const oldBalance = user.balance;
          user.balance += parseFloat(amount);
          await user.save();
          
          console.log(`✅ User balance updated: $${oldBalance} -> $${user.balance}`);
          
          // Mark transaction as processed
          transaction.balanceUpdated = true;
          await transaction.save();
          
          // Send confirmation SMS
          await smsHelper.sendSMS(
            phoneNumber,
            `Your account has been topped up with $${amount}. New balance: $${user.balance}`
          );
        } else {
          console.error(`⚠️ User not found for ID: ${userId}`);
        }
      } catch (error) {
        console.error('⚠️ Error updating user balance:', error);
      }
    } else if (status === 'FAILED') {
      // Send notification for failed payment
      console.log('⚠️ Payment failed, sending SMS notification');
      await smsHelper.sendSMS(
        phoneNumber,
        `Your payment of $${amount} was not successful. Please try again or contact support.`
      );
    }
    
    res.status(200).json({ success: true });
  } catch (error) {
    console.error('⚠️ Error processing payment webhook:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// 404 handler - Add this before error handler
app.use((req, res) => {
    res.status(404).json({ 
        status: 'error',
        message: 'Route not found',
        path: req.originalUrl
    });
});

// Global error handler
app.use(errorHandler);

// Start server
const PORT = process.env.PORT || 3000;
app.listen(PORT, async () => {
    console.log(`✅ Server running on port ${PORT}`);
    console.log(`🌍 Environment: ${process.env.NODE_ENV}`);
    console.log(`🔗 Payment Service URL: ${PAYMENT_SERVICE_URL}`);

    // Initialize bank statement processor after server starts
    await initializeBankStatementProcessor();
});

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
    console.error('Uncaught Exception:', error);
    process.exit(1);
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (error) => {
    console.error('Unhandled Rejection:', error);
    process.exit(1);
});
