// models/bankStatementModel.js
const mongoose = require('mongoose');
const Schema = mongoose.Schema;

// Schema for transaction details within a statement
const BankTransactionSchema = new Schema({
  statement: {
    type: Schema.Types.ObjectId,
    ref: 'BankStatement',
    required: true
  },
  valueDate: {
    type: String,
    required: true
  },
  entryDate: {
    type: String,
    required: true
  },
  debitCredit: {
    type: String,
    enum: ['D', 'C'],
    required: true
  },
  amount: {
    type: Number,
    required: true
  },
  transactionType: {
    type: String
  },
  reference: {
    type: String
  },
  description: {
    type: String
  },
  // Additional detailed fields
  referenceNumber: {
    type: String
  },
  transactionDate: {
    type: String
  },
  supplementaryInfo: {
    type: String
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

// Schema for balance information
const BalanceSchema = new Schema({
  date: {
    type: String
  },
  currency: {
    type: String
  },
  amount: {
    type: Number
  },
  debitCredit: {
    type: String,
    enum: ['D', 'C']
  }
});

// Schema for bank statements
const BankStatementSchema = new Schema({
  fileName: {
    type: String,
    required: true
  },
  reference: {
    type: String
  },
  accountNumber: {
    type: String
  },
  sequenceNumber: {
    type: String
  },
  openingBalance: {
    type: BalanceSchema
  },
  closingBalance: {
    type: BalanceSchema
  },
  availableBalance: {
    type: BalanceSchema
  },
  processedAt: {
    type: Date,
    default: Date.now
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

// Create indexes for common queries
BankTransactionSchema.index({ statement: 1 });
BankTransactionSchema.index({ valueDate: 1 });
BankStatementSchema.index({ accountNumber: 1 });
BankStatementSchema.index({ processedAt: 1 });

const BankTransaction = mongoose.model('BankTransaction', BankTransactionSchema);
const BankStatement = mongoose.model('BankStatement', BankStatementSchema);

module.exports = {
  BankTransaction,
  BankStatement
};