const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const bodyParser = require('body-parser');
const { Sequelize, DataTypes, Op } = require('sequelize');
const { addDays, isBefore, format } = require('date-fns');

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(morgan('dev'));
app.use(bodyParser.json());

// Database Setup (SQLite - No setup required)
const sequelize = new Sequelize({
  dialect: 'sqlite',
  storage: './database.sqlite',
  logging: false
});

// Models
const AMC = sequelize.define('AMC', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  customerName: { type: DataTypes.STRING, allowNull: false },
  phone: { type: DataTypes.STRING, allowNull: false },
  address: { type: DataTypes.TEXT, allowNull: false },
  serviceType: { 
    type: DataTypes.ENUM('Solar', 'Water Tank', 'Both'), 
    allowNull: false 
  },
  frequency: { 
    type: DataTypes.ENUM('Monthly', 'Quarterly', 'Bi-Annually', 'Annually'), 
    allowNull: false 
  },
  startDate: { type: DataTypes.DATEONLY, allowNull: false },
  lastServiceDate: { type: DataTypes.DATEONLY },
  price: { type: DataTypes.FLOAT, defaultValue: 0 },
  status: { 
    type: DataTypes.ENUM('Active', 'Completed', 'Expired'), 
    defaultValue: 'Active' 
  },
  notes: { type: DataTypes.TEXT }
});

// Helper function to calculate next service date
const calculateNextService = (lastService, frequency) => {
  const date = new Date(lastService);
  switch (frequency) {
    case 'Monthly': return addDays(date, 30);
    case 'Quarterly': return addDays(date, 90);
    case 'Bi-Annually': return addDays(date, 180);
    case 'Annually': return addDays(date, 365);
    default: return addDays(date, 30);
  }
};

// Routes
app.get('/api/amcs', async (req, res) => {
  try {
    const amcs = await AMC.findAll({ order: [['createdAt', 'DESC']] });
    res.json(amcs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/amcs', async (req, res) => {
  try {
    const amc = await AMC.create(req.body);
    res.status(201).json(amc);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/amcs/:id', async (req, res) => {
  try {
    const amc = await AMC.findByPk(req.params.id);
    if (!amc) return res.status(404).json({ error: 'AMC not found' });
    await amc.update(req.body);
    res.json(amc);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/amcs/:id', async (req, res) => {
  try {
    const amc = await AMC.findByPk(req.params.id);
    if (!amc) return res.status(404).json({ error: 'AMC not found' });
    await amc.destroy();
    res.json({ message: 'Deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Reminder Logic Route
app.get('/api/reminders', async (req, res) => {
  try {
    const amcs = await AMC.findAll({ where: { status: 'Active' } });
    const reminders = amcs.map(amc => {
      const baseDate = amc.lastServiceDate || amc.startDate;
      const nextDate = calculateNextService(baseDate, amc.frequency);
      const today = new Date();
      
      let urgency = 'Upcoming';
      if (isBefore(nextDate, today)) urgency = 'Overdue';
      else if (isBefore(nextDate, addDays(today, 7))) urgency = 'Immediate';

      return {
        ...amc.toJSON(),
        nextServiceDate: format(nextDate, 'yyyy-MM-dd'),
        urgency
      };
    });

    // Sort by urgency and date
    reminders.sort((a, b) => new Date(a.nextServiceDate) - new Date(b.nextServiceDate));
    res.json(reminders);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Initialize DB and Server
sequelize.sync().then(() => {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
});
