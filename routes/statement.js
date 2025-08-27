// routes/statementRoutes.js
const express = require('express');
const router = express.Router();
const { BankTransaction, BankStatement } = require('../models/BankStatement');

// Get all statements with pagination
router.get('/bank-statements', async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const statements = await BankStatement.find()
      .sort({ processedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const total = await BankStatement.countDocuments();

    res.json({
      statements: statements || [],
      totalPages: Math.ceil(total / limit) || 1,
      currentPage: page,
      total
    });
  } catch (error) {
    console.error('Error fetching statements:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get a specific statement by ID with its transactions
router.get('/bank-statements/:id', async (req, res) => {
  try {
    const statement = await BankStatement.findById(req.params.id).lean();
    
    if (!statement) {
      return res.status(404).json({ 
        statement: null,
        transactions: [],
        message: 'Statement not found' 
      });
    }

    const transactions = await BankTransaction.find({ statement: req.params.id })
      .sort({ valueDate: 1 })
      .lean();

    res.json({
      statement,
      transactions: transactions || []
    });
  } catch (error) {
    console.error('Error fetching statement:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get transactions for a date range
router.get('/bank-transactions', async (req, res) => {
  try {
    const { startDate, endDate, accountNumber } = req.query;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;

    // Build filter
    const filter = {};
    
    if (startDate && endDate) {
      filter.valueDate = { $gte: startDate, $lte: endDate };
    } else if (startDate) {
      filter.valueDate = { $gte: startDate };
    } else if (endDate) {
      filter.valueDate = { $lte: endDate };
    }

    // If accountNumber is provided, first find statements with this account
    if (accountNumber) {
      const statementIds = await BankStatement.find({ accountNumber })
        .distinct('_id');
      
      filter.statement = { $in: statementIds };
    }

    const transactions = await BankTransaction.find(filter)
      .sort({ valueDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('statement', 'accountNumber reference')
      .lean();
      console.log('API returning transactions:', transactions);

    const total = await BankTransaction.countDocuments(filter);

    res.json({
      transactions,
      totalPages: Math.ceil(total / limit) || 1,
      currentPage: page,
      total
    });
  } catch (error) {
    console.error('Error fetching transactions:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get transaction statistics
router.get('/bank-statistics', async (req, res) => {
  try {
    const { accountNumber, startDate, endDate } = req.query;

    // Build filter for statements
    const statementsFilter = {};
    if (accountNumber) {
      statementsFilter.accountNumber = accountNumber;
    }

    // Find statements that match the filter
    const statements = await BankStatement.find(statementsFilter);
    const statementIds = statements.map(s => s._id);

    // Build filter for transactions
    const transactionsFilter = { statement: { $in: statementIds } };
    if (startDate && endDate) {
      transactionsFilter.valueDate = { $gte: startDate, $lte: endDate };
    } else if (startDate) {
      transactionsFilter.valueDate = { $gte: startDate };
    } else if (endDate) {
      transactionsFilter.valueDate = { $lte: endDate };
    }

    // Calculate total debits and credits
    const aggregationResult = await BankTransaction.aggregate([
      { $match: transactionsFilter },
      {
        $group: {
          _id: '$debitCredit',
          total: { $sum: '$amount' },
          count: { $sum: 1 }
        }
      }
    ]);

    // Format the result
    const statistics = {
      totalCredits: 0,
      totalDebits: 0,
      creditCount: 0,
      debitCount: 0
    };

    aggregationResult.forEach(result => {
      if (result._id === 'C') {
        statistics.totalCredits = result.total;
        statistics.creditCount = result.count;
      } else if (result._id === 'D') {
        statistics.totalDebits = result.total;
        statistics.debitCount = result.count;
      }
    });

    // Add net position
    statistics.netPosition = statistics.totalCredits - statistics.totalDebits;

    res.json(statistics);
  } catch (error) {
    console.error('Error fetching statistics:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Trigger manual file processing (for testing)
router.post('/process-bank-statements', async (req, res) => {
  try {
    const BankStatementProcessor = require('../controllers/statementProcessorController');
    
    // Use relative paths and resolve them
    const fileDirectory = process.env.BANK_FILE_DIRECTORY || './files/statements';
    const processedDirectory = process.env.BANK_PROCESSED_DIRECTORY || './files/processed_statements';
    
    const absoluteFileDir = require('path').resolve(fileDirectory);
    const absoluteProcessedDir = require('path').resolve(processedDirectory);
    
    const processor = new BankStatementProcessor({
      fileDirectory: absoluteFileDir,
      processedDirectory: absoluteProcessedDir,
      decryptionKey: process.env.BANK_DECRYPTION_KEY || null
    });

    console.log(`Processing files from: ${absoluteFileDir}`);
    await processor.processNewFiles();
    
    res.json({ 
      message: 'Bank statement file processing initiated',
      directory: absoluteFileDir
    });
  } catch (error) {
    console.error('Error processing files:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

module.exports = router;