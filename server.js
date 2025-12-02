import express from 'express';
import session from 'express-session';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data'); // Changed to root 'data' folder to match Nginx logic

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Middleware
app.use(express.json({ limit: '50mb' })); // Support large JSON (images)
app.use(express.urlencoded({ extended: true }));

// Session Configuration
app.use(session({
  secret: process.env.SESSION_SECRET || 'fallback_secret_key',
  resave: false,
  saveUninitialized: false,
  cookie: { 
    secure: false, // Set to true if using HTTPS
    maxAge: 24 * 60 * 60 * 1000 // 24 hours
  }
}));

// Authentication Middleware
const requireAuth = (req, res, next) => {
  if (req.session && req.session.user) {
    return next();
  }
  res.status(401).json({ error: 'Unauthorized' });
};

// --- API Routes ---

// 1. Login
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  
  if (username === process.env.ADMIN_USER && password === process.env.ADMIN_PASS) {
    req.session.user = { username };
    return res.json({ success: true, message: 'Login successful' });
  }
  
  res.status(401).json({ success: false, message: 'Invalid credentials' });
});

// 2. Check Auth Status
app.get('/api/check-auth', (req, res) => {
  if (req.session && req.session.user) {
    return res.json({ authenticated: true, user: req.session.user });
  }
  res.json({ authenticated: false });
});

// 3. Logout
app.post('/api/logout', (req, res) => {
  req.session.destroy();
  res.json({ success: true });
});

// 4. Save Data (Write to File) - PROTECTED
app.post('/api/save-data', requireAuth, (req, res) => {
  try {
    const data = req.body;
    
    // Generate filename based on date/time to ensure uniqueness and sort order
    // Format: blog-YYYYMMDD-HHmmss.json
    const now = new Date();
    const timestamp = now.toISOString().replace(/[-:T]/g, '').split('.')[0];
    const filename = `blog-${timestamp}.json`;
    const filePath = path.join(DATA_DIR, filename);

    // Ensure lastUpdated is set
    data.lastUpdated = Date.now();

    fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
    
    console.log(`[Data Saved] ${filename}`);
    res.json({ success: true, filename });
  } catch (error) {
    console.error('Save failed:', error);
    res.status(500).json({ error: 'Failed to save data' });
  }
});

// --- Static Files & Autoindex ---

// Serve the /data/ directory with a simple HTML index (Autoindex simulation)
// This allows the frontend to scan for the latest file
app.get('/data/', (req, res) => {
  fs.readdir(DATA_DIR, (err, files) => {
    if (err) return res.status(500).send('Error reading data directory');
    
    // Filter JSON files
    const jsonFiles = files.filter(f => f.endsWith('.json'));
    
    // Generate simple HTML list mimicking Nginx autoindex
    const html = `
      <html>
        <head><title>Index of /data/</title></head>
        <body>
          <h1>Index of /data/</h1>
          <hr>
          <pre>
${jsonFiles.map(f => `<a href="${f}">${f}</a>`).join('\n')}
          </pre>
          <hr>
        </body>
      </html>
    `;
    res.send(html);
  });
});

// Serve individual data files
app.use('/data', express.static(DATA_DIR));

// Serve Admin Page (Protected)
// We intercept /admin.html to ensure auth check, but since it's an SPA, 
// we usually serve the file and let the frontend handle the login UI if session is missing.
// However, for strict security, we could redirect here. 
// For this implementation, we will serve it statically and let AdminApp.tsx handle the login form.
app.use(express.static(path.join(__dirname, 'dist')));

// SPA Fallback for non-API routes
app.get('*', (req, res) => {
  if (req.path.startsWith('/admin')) {
      res.sendFile(path.join(__dirname, 'dist', 'admin.html'));
  } else {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
  }
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`Admin User: ${process.env.ADMIN_USER}`);
});
