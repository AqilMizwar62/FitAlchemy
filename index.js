require('dotenv').config();
const express = require('express');
const axios = require('axios');
const path = require('path');
const cors = require('cors');
const app = express();
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');
const nodemailer = require('nodemailer');
const PORT = process.env.PORT || 3000;

const db = mysql.createPool({
  host: 'localhost',
  user: 'root',
  password: process.env.DB_PASSWORD,
  database: 'satask'
});

// Middleware
app.use(cors());
app.use(express.static('public'));
app.use(express.json());

let customExercises = [];

// Store registered users in memory (for demo only)
let users = []; // { email, password }

// Email transporter setup
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER || 'your-email@gmail.com',
    pass: process.env.EMAIL_PASS || 'your-app-password'
  }
});

// Store reset codes in memory (in production, use database)
const resetCodes = new Map(); // email -> { code, expiresAt }

// Serve frontend

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'login.html'));
});

app.get('/login.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'login.html'));
});

app.get('/dashboard.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'dashboard.html'));
});

app.get('/spoonacular.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'spoonacular.html'));
});

app.get('/wger.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'wger.html'));
});

app.post('/api/register', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ message: "Email and password required." });

  // Check if user exists
  const [users] = await db.query('SELECT * FROM users WHERE email = ?', [email]);
  if (users.length > 0) return res.status(400).json({ message: "Email already registered." });

  // Hash password
  const hashed = await bcrypt.hash(password, 10);
  await db.query('INSERT INTO users (email, password) VALUES (?, ?)', [email, hashed]);
  res.json({ message: "Registration successful!" });
});

// Login endpoint (moved outside register)
app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;
  const [users] = await db.query('SELECT * FROM users WHERE email = ?', [email]);
  if (users.length === 0) return res.status(400).json({ message: "Email not registered." });

  const user = users[0];
  const match = await bcrypt.compare(password, user.password);
  if (!match) return res.status(400).json({ message: "Incorrect password." });

  // For demo: return user id (in production, use JWT or session)
  res.json({ message: "Login successful!", userId: user.id });
});

// Request password reset
app.post('/api/request-reset', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ message: "Email is required." });

    // Check if user exists
    const [users] = await db.query('SELECT * FROM users WHERE email = ?', [email]);
    if (users.length === 0) return res.status(400).json({ message: "Email not registered." });

    // Generate 6-digit verification code
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Store code in memory
    resetCodes.set(email, { code, expiresAt });

    // Send email
    const mailOptions = {
      from: process.env.EMAIL_USER || 'your-email@gmail.com',
      to: email,
      subject: 'Password Reset Code - FitAlchemy',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #2d6cdf;">Password Reset Request</h2>
          <p>You requested a password reset for your FitAlchemy account.</p>
          <p>Your verification code is:</p>
          <div style="background: #f0f0f0; padding: 20px; text-align: center; font-size: 24px; font-weight: bold; color: #2d6cdf; border-radius: 8px; margin: 20px 0;">
            ${code}
          </div>
          <p>This code will expire in 10 minutes.</p>
          <p>If you didn't request this reset, please ignore this email.</p>
          <p>Best regards,<br>FitAlchemy Team</p>
        </div>
      `
    };

    await transporter.sendMail(mailOptions);
    res.json({ message: "Reset code sent to your email." });

  } catch (error) {
    console.error('Password reset error:', error);
    res.status(500).json({ message: "Failed to send reset code. Please try again." });
  }
});

// Verify reset code and reset password
app.post('/api/reset-password', async (req, res) => {
  try {
    const { email, code, newPassword } = req.body;
    if (!email || !code || !newPassword) {
      return res.status(400).json({ message: "Email, code, and new password are required." });
    }

    // Check if code exists and is valid
    const resetData = resetCodes.get(email);
    if (!resetData) {
      return res.status(400).json({ message: "No reset code found for this email." });
    }

    if (resetData.code !== code) {
      return res.status(400).json({ message: "Invalid verification code." });
    }

    if (new Date() > resetData.expiresAt) {
      resetCodes.delete(email);
      return res.status(400).json({ message: "Verification code has expired." });
    }

    // Hash new password and update user
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await db.query('UPDATE users SET password = ? WHERE email = ?', [hashedPassword, email]);

    // Remove used code
    resetCodes.delete(email);

    res.json({ message: "Password reset successful!" });

  } catch (error) {
    console.error('Password reset error:', error);
    res.status(500).json({ message: "Failed to reset password. Please try again." });
  }
});

// Exercises endpoint with filter and sort by category
app.get('/api/exercises', async (req, res) => {
  try {
    // Fetch from /exercise/ (basic info)
    const basicRes = await axios.get('https://wger.de/api/v2/exercise/', {
      params: { limit: 500, language: 2 }
    });

    // Fetch from /exerciseinfo/ (detailed info)
    const infoRes = await axios.get('https://wger.de/api/v2/exerciseinfo/', {
      params: { limit: 500, language: 2 }
    });

    // Map exerciseinfo by id for quick lookup
    const infoMap = {};
    infoRes.data.results.forEach(ex => {
      infoMap[ex.id] = ex;
    });

    // Merge both sources
    let exercises = basicRes.data.results.map(basic => {
      const info = infoMap[basic.id];
      let description =
        (basic.description && basic.description !== 'undefined' ? basic.description : '') ||
        (info?.translations?.[0]?.description && info.translations[0].description !== 'undefined' ? info.translations[0].description : '') ||
        '';

      return {
        id: basic.id,
        name: basic.name || 'Exercise',
        description,
        category: (basic.category?.name && basic.category.name !== 'undefined' ? basic.category.name : '') ||
          (info?.category?.name && info.category.name !== 'undefined' ? info.category.name : '') ||
          'Uncategorized',
        equipment: info && Array.isArray(info.equipment)
          ? info.equipment.map(eq => eq.name || 'Unknown')
          : [],
        image: (info?.images?.[0]?.image && info.images[0].image !== 'undefined')
          ? info.images[0].image
          : null
      };
    })
    // Only keep exercises with a valid image
    .filter(ex => ex.image);

    // Filter by category if requested
    if (req.query.category) {
      const cat = req.query.category.toLowerCase();
      exercises = exercises.filter(ex =>
        ex.category && ex.category.toLowerCase() === cat
      );
    }

    // Sort by category if requested
    if (req.query.sort === 'category') {
      exercises.sort((a, b) => a.category.localeCompare(b.category));
    }

    res.json(exercises);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch exercises' });
  }
});


// Spoonacular endpoints
app.get("/api/search", async (req, res) => {
  const { query } = req.query;
  try {
    const response = await axios.get("https://api.spoonacular.com/recipes/complexSearch", {
      params: {
        apiKey: process.env.SPOONACULAR_API_KEY,
        query: query,
        number: 20
      },
    });
    res.json(response.data);
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch recipes" });
  }
});

app.get("/api/recommend", async (req, res) => {
  try {
    const response = await axios.get("https://api.spoonacular.com/recipes/random", {
      params: {
        apiKey: process.env.SPOONACULAR_API_KEY,
        number: 8 // Number of random meals
      },
    });
    res.json(response.data);
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch recommended recipes" });
  }
});

// Quote endpoint with better error handling and caching
app.get('/api/quote', async (req, res) => {
  try {
    const response = await axios.get('https://zenquotes.io/api/random', {
      timeout: 5000 // 5 second timeout
    });
    
    // Check if response is valid
    if (!response.data || !Array.isArray(response.data) || response.data.length === 0) {
      return res.status(503).json({ error: 'Quote API returned invalid data' });
    }
    
    const quote = response.data[0];
    if (!quote.q || !quote.a) {
      return res.status(503).json({ error: 'Quote API returned incomplete data' });
    }
    
    res.json(response.data); // ZenQuotes returns an array: [{q: "...", a: "..."}]
  } catch (error) {
    console.error('Quote API error:', error.message);
    
    // Check for specific error types
    if (error.code === 'ECONNABORTED') {
      return res.status(503).json({ error: 'Quote API timeout' });
    }
    
    if (error.response) {
      // API returned an error response (like rate limit)
      if (error.response.status === 429) {
        return res.status(429).json({ error: 'Rate limit exceeded. Please try again later.' });
      }
      return res.status(error.response.status).json({ error: 'Quote API error' });
    }
    
    res.status(500).json({ error: 'Failed to fetch quote' });
  }
});

// POST /api/routine
app.post('/api/routine', async (req, res) => {
  const { userId, routine } = req.body; // userId should come from session/JWT in production
  if (!Array.isArray(routine)) return res.status(400).json({ error: 'Routine must be an array' });

  // Remove old routines for this user
  await db.query('DELETE FROM routines WHERE user_id = ?', [userId]);

  // Insert new routines
  for (const ex of routine) {
    await db.query(
      'INSERT INTO routines (user_id, name, description, day, reps, category, image) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [userId, ex.name, ex.description, ex.day, ex.reps, ex.category, ex.image]
    );
  }
  res.json({ message: 'Routine saved' });
});

// GET /api/routine?userId=123
app.get('/api/routine', async (req, res) => {
  const userId = req.query.userId;
  const [rows] = await db.query('SELECT * FROM routines WHERE user_id = ?', [userId]);
  res.json(rows);
});

// Save meal plan (replace all for user)
app.post('/api/mealplan', async (req, res) => {
  const { userId, mealPlan } = req.body;
  if (!Array.isArray(mealPlan)) return res.status(400).json({ error: 'Meal plan must be an array' });
  await db.query('DELETE FROM meal_plans WHERE user_id = ?', [userId]);
  for (const meal of mealPlan) {
    await db.query(
      'INSERT INTO meal_plans (user_id, title, image, day, meal) VALUES (?, ?, ?, ?, ?)',
      [userId, meal.title, meal.image, meal.day, meal.meal]
    );
  }
  res.json({ message: 'Meal plan saved' });
});

// Get meal plan
app.get('/api/mealplan', async (req, res) => {
  const userId = req.query.userId;
  const [rows] = await db.query('SELECT * FROM meal_plans WHERE user_id = ?', [userId]);
  res.json(rows);
});

// Save favorites (replace all for user)
app.post('/api/favorites', async (req, res) => {
  try {
    const { userId, favorites } = req.body;
    if (typeof favorites !== 'object') return res.status(400).json({ error: 'Favorites must be an object' });
    
    await db.query('DELETE FROM favorites WHERE user_id = ?', [userId]);
    
    for (const [type, items] of Object.entries(favorites)) {
      for (const item of items) {
        // Convert object to JSON string for MySQL JSON column
        const content = typeof item === 'object' ? JSON.stringify(item) : JSON.stringify({ content: item });
        
        await db.query(
          'INSERT INTO favorites (user_id, type, content) VALUES (?, ?, ?)',
          [userId, type, content]
        );
      }
    }
    res.json({ message: 'Favorites saved' });
  } catch (error) {
    console.error('Error saving favorites:', error);
    res.status(500).json({ error: 'Failed to save favorites' });
  }
});

// Get favorites
app.get('/api/favorites', async (req, res) => {
  try {
    const userId = req.query.userId;
    const [rows] = await db.query('SELECT * FROM favorites WHERE user_id = ?', [userId]);
    // Group by type
    const grouped = {};
    for (const row of rows) {
      if (!grouped[row.type]) grouped[row.type] = [];
      // Parse JSON string back to object
      try {
        const content = typeof row.content === 'string' ? JSON.parse(row.content) : row.content;
        grouped[row.type].push(content);
      } catch (parseError) {
        console.error('Error parsing JSON content:', parseError);
        // If parsing fails, push the raw content
        grouped[row.type].push(row.content);
      }
    }
    res.json(grouped);
  } catch (error) {
    console.error('Error fetching favorites:', error);
    res.status(500).json({ error: 'Failed to fetch favorites' });
  }
});

// Get detailed info for a recipe by ID
app.get('/api/recipe/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const response = await axios.get(`https://api.spoonacular.com/recipes/${id}/information`, {
      params: {
        apiKey: process.env.SPOONACULAR_API_KEY,
        includeNutrition: true
      }
    });
    res.json(response.data);
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch recipe details" });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});