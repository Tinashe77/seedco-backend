const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const cron = require('node-cron');
const { BankTransaction, BankStatement } = require('../models/BankStatement');

class BankStatementProcessor {
  constructor(config) {
    this.fileDirectory = config.fileDirectory || '../files/statements';
    this.processedDirectory = config.processedDirectory || '../files/processed_statements';
    this.decryptionKey = config.decryptionKey || null;
  }

  // Initialize the cron job
  initCronJob() {
    // Run every day at midnight
    cron.schedule('0 0 * * *', async () => {
      console.log('Running bank statement processor cron job');
      try {
        await this.processNewFiles();
      } catch (error) {
        console.error('Error in bank statement processor cron job:', error);
      }
    });
  }

  // Process all new files in the directory
  async processNewFiles() {
    console.log(`Checking for files in directory: ${this.fileDirectory}`);
    
    try {
      // Ensure the directories exist
      if (!fs.existsSync(this.fileDirectory)) {
        console.error(`Error: Directory does not exist: ${this.fileDirectory}`);
        return;
      }
      
      if (!fs.existsSync(this.processedDirectory)) {
        fs.mkdirSync(this.processedDirectory, { recursive: true });
        console.log(`Created processed directory: ${this.processedDirectory}`);
      }
      
      const files = fs.readdirSync(this.fileDirectory);
      console.log(`Found ${files.length} files in directory`);
      
      for (const file of files) {
        if (path.extname(file) === '.txt') {
          try {
            const filePath = path.join(this.fileDirectory, file);
            console.log(`Processing file: ${filePath}`);
            
            const statements = await this.processFile(filePath, file);
            console.log(`Successfully processed ${statements.length} statements from file ${file}`);
            
            // Move processed file to processed directory
            const destinationPath = path.join(this.processedDirectory, `${file}_${Date.now()}`);
            fs.renameSync(filePath, destinationPath);
            console.log(`Moved processed file to: ${destinationPath}`);
          } catch (error) {
            console.error(`Error processing file ${file}:`, error);
          }
        }
      }
    } catch (error) {
      console.error('Error in processNewFiles:', error);
      throw error;
    }
  }

  // Process a single file
  async processFile(filePath, fileName) {
    const content = await fs.promises.readFile(filePath, 'utf8');
    
    // If encryption is used, decrypt the file
    const decryptedContent = this.decryptionKey 
      ? this.decryptFile(content) 
      : content;
    
    // Parse the SWIFT MT940 format
    const statements = this.parseSwiftMT940(decryptedContent);
    
    // Store in MongoDB
    await this.saveToDatabase(statements, fileName);
    
    return statements;
  }

  // Placeholder for decryption logic - implement based on your encryption method
  decryptFile(content) {
    // Implement your decryption logic here
    // For now, just return the content
    return content;
  }

  // Parse SWIFT MT940 format bank statement
  parseSwiftMT940(content) {
    const statements = [];
    
    // Split the content by the message separator and opening of next message
    const messagePattern = /-}\s*{1:F01/g;
    let messages = [];
    
    // Handle first message separately
    let firstMessageEndIndex = content.indexOf('-}');
    if (firstMessageEndIndex !== -1) {
      messages.push(content.substring(0, firstMessageEndIndex + 2));
      
      // Find remaining messages
      let startIndex = firstMessageEndIndex + 2;
      let match;
      while ((match = messagePattern.exec(content)) !== null) {
        // Extract the message up to the match
        const messageContent = content.substring(startIndex, match.index + 2);
        messages.push(messageContent);
        startIndex = match.index + 2;
      }
      
      // Add the last message if there's content left
      if (startIndex < content.length) {
        messages.push(content.substring(startIndex));
      }
    } else {
      // If no separator found, treat the whole content as one message
      messages.push(content);
    }
    
    messages.forEach(message => {
      if (!message.trim()) return;
      
      try {
        const statementData = this.parseStatement(message);
        if (statementData) {
          statements.push(statementData);
        }
      } catch (error) {
        console.error('Error parsing message:', error);
      }
    });
    
    return statements;
  }

  // Parse a single SWIFT statement
  parseStatement(message) {
    // Initialize statement object
    const statement = {
      reference: '',
      accountNumber: '',
      sequenceNumber: '',
      openingBalance: {
        date: null,
        currency: '',
        amount: 0,
        debitCredit: ''
      },
      closingBalance: {
        date: null,
        currency: '',
        amount: 0,
        debitCredit: ''
      },
      availableBalance: {
        date: null,
        currency: '',
        amount: 0,
        debitCredit: ''
      },
      transactions: []
    };
    
    // Regular expressions to match different tags in MT940
    const referenceRe = /:20:([^\n:]+)/;
    const accountRe = /:25:([^\n:]+)/;
    const sequenceRe = /:28C:([^\n:]+)/;
    const openingBalanceRe = /:60F:([DC])(\d{6})([A-Z]{3})([0-9,]+\.?\d*)/;
    const closingBalanceRe = /:62F:([DC])(\d{6})([A-Z]{3})([0-9,]+\.?\d*)/;
    const availableBalanceRe = /:64:([DC])(\d{6})([A-Z]{3})([0-9,]+\.?\d*)/;
    
    // Extract statement metadata
    const referenceMatch = message.match(referenceRe);
    if (referenceMatch) statement.reference = referenceMatch[1].trim();
    
    const accountMatch = message.match(accountRe);
    if (accountMatch) statement.accountNumber = accountMatch[1].trim();
    
    const sequenceMatch = message.match(sequenceRe);
    if (sequenceMatch) statement.sequenceNumber = sequenceMatch[1].trim();
    
    // Extract opening balance
    const openingMatch = message.match(openingBalanceRe);
    if (openingMatch) {
      statement.openingBalance = {
        debitCredit: openingMatch[1],
        date: this.parseDate(openingMatch[2]),
        currency: openingMatch[3],
        amount: this.parseAmount(openingMatch[4])
      };
    }
    
    // Extract closing balance
    const closingMatch = message.match(closingBalanceRe);
    if (closingMatch) {
      statement.closingBalance = {
        debitCredit: closingMatch[1],
        date: this.parseDate(closingMatch[2]),
        currency: closingMatch[3],
        amount: this.parseAmount(closingMatch[4])
      };
    }
    
    // Extract available balance
    const availableMatch = message.match(availableBalanceRe);
    if (availableMatch) {
      statement.availableBalance = {
        debitCredit: availableMatch[1],
        date: this.parseDate(availableMatch[2]),
        currency: availableMatch[3],
        amount: this.parseAmount(availableMatch[4])
      };
    }
    
    // Find all transaction pairs (transaction line + information line)
    const transactionPairs = message.match(/(:61:[^\n]+\n:86:[^\n]+\n)/g) || [];
    
    for (const pair of transactionPairs) {
      try {
        // Extract transaction line and information line
        const transactionMatch = pair.match(/:61:(\d{6})(\d{4})([DC])([0-9,]+\.?\d*)([A-Z]+)([^\n]+)\n:86:([^\n]+)/);
        
        if (transactionMatch) {
          const valueDate = this.parseDate(transactionMatch[1]);
          const entryDate = transactionMatch[2].substring(0, 2) + '/' + transactionMatch[2].substring(2);
          const debitCredit = transactionMatch[3];
          const amount = this.parseAmount(transactionMatch[4]);
          const transactionType = transactionMatch[5];
          const reference = transactionMatch[6].trim();
          const description = transactionMatch[7].trim();
          
          // Extract more detailed information from reference
          const refParts = reference.split('/');
          const referenceNumber = refParts[0] || '';
          const transactionDate = refParts[1] || '';
          const supplementaryInfo = refParts.slice(2).join('/');
          
          const transaction = {
            valueDate,
            entryDate,
            debitCredit,
            amount,
            transactionType,
            reference,
            description,
            // Additional detailed fields
            referenceNumber,
            transactionDate,
            supplementaryInfo
          };
          console.log('Transaction match:', transactionMatch);

          statement.transactions.push(transaction);
        }
      } catch (error) {
        console.error('Error parsing transaction pair:', error, pair);
      }
    }
    
    // If no transactions found with the pair approach, try the original method
    if (statement.transactions.length === 0) {
      // Split by :61: to get all transaction blocks
      const transactionBlocks = message.split(':61:').slice(1); // Skip the first element (header)
      
      for (const block of transactionBlocks) {
        try {
          // Example format: 2503210321DG2851,02NTRF717/21-03-2025/1//7759795316\n:86:CITY OF HARARE PAYEX 77597953167454
          // Extract the transaction details and info line
          const transactionMatch = block.match(/^(\d{6})(\d{4})([DC])([0-9,]+\.?\d*)([A-Z]+)(.+?)(?:\n:86:(.+))?(?:\n:|$)/s);
          
          if (transactionMatch) {
            const valueDate = this.parseDate(transactionMatch[1]);
            const entryDate = transactionMatch[2].substring(0, 2) + '/' + transactionMatch[2].substring(2);
            const debitCredit = transactionMatch[3];
            const amount = this.parseAmount(transactionMatch[4]);
            const transactionType = transactionMatch[5];
            const reference = transactionMatch[6].trim();
            const description = transactionMatch[7] ? transactionMatch[7].trim() : '';
            
            // Extract more detailed information from reference
            const refParts = reference.split('/');
            const referenceNumber = refParts[0] || '';
            const transactionDate = refParts[1] || '';
            const supplementaryInfo = refParts.slice(2).join('/');
            
            const transaction = {
              valueDate,
              entryDate,
              debitCredit,
              amount,
              transactionType,
              reference,
              description,
              // Additional detailed fields
              referenceNumber,
              transactionDate,
              supplementaryInfo
            };
            
            statement.transactions.push(transaction);
          }
        } catch (error) {
          console.error('Error parsing transaction block:', error);
        }
      }
    }
    
    return statement;
  }

  // Parse date from YYMMDD format to ISO date
  parseDate(dateStr) {
    if (!dateStr || dateStr.length !== 6) return null;
    
    const year = 2000 + parseInt(dateStr.substring(0, 2), 10);
    const month = parseInt(dateStr.substring(2, 4), 10) - 1; // Month is 0-indexed
    const day = parseInt(dateStr.substring(4, 6), 10);
    
    return new Date(year, month, day).toISOString().split('T')[0];
  }

  // Parse amount from string format (handles commas as decimal separators)
  parseAmount(amountStr) {
    return parseFloat(amountStr.replace(',', '.'));
  }

  // Save statements to MongoDB
  async saveToDatabase(statements, fileName) {
    for (const statementData of statements) {
      try {
        // Create new statement
        const statement = new BankStatement({
          fileName,
          reference: statementData.reference,
          accountNumber: statementData.accountNumber,
          sequenceNumber: statementData.sequenceNumber,
          openingBalance: statementData.openingBalance,
          closingBalance: statementData.closingBalance,
          availableBalance: statementData.availableBalance,
          processedAt: new Date()
        });
        
        // Save statement
        const savedStatement = await statement.save();
        
        // Create and save transactions
        for (const transactionData of statementData.transactions) {
          const transaction = new BankTransaction({
            statement: savedStatement._id,
            valueDate: transactionData.valueDate,
            entryDate: transactionData.entryDate,
            debitCredit: transactionData.debitCredit,
            amount: transactionData.amount,
            transactionType: transactionData.transactionType,
            reference: transactionData.reference,
            description: transactionData.description,
            // Additional detailed fields
            referenceNumber: transactionData.referenceNumber,
            transactionDate: transactionData.transactionDate,
            supplementaryInfo: transactionData.supplementaryInfo
          });
          
          await transaction.save();
        }
      } catch (error) {
        console.error('Error saving statement to database:', error);
      }
    }
  }
}

module.exports = BankStatementProcessor;