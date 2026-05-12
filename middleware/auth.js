const jwt = require('jsonwebtoken');

// Middleware to verify JWT token
const authenticate = (req, res, next) => {
  try {
    let token = null;
    
    // Method 1: Get token from Authorization header (standard way)
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1];
      console.log('📌 Token from Authorization header');
    }
    
    // Method 2: Get token from query parameter (for direct URL access)
    // This is needed when opening file in new tab
    if (!token && req.query.token) {
      token = req.query.token;
      console.log('📌 Token from query parameter');
    }
    
    // Method 3: Get token from cookies (optional, if you use cookies)
    if (!token && req.cookies && req.cookies.token) {
      token = req.cookies.token;
      console.log('📌 Token from cookie');
    }
    
    if (!token) {
      console.log('❌ No token found in request');
      return res.status(401).json({ message: 'No token provided' });
    }

    // Verify token
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key');
    
    // Add user info to request
    req.user = decoded;
    
    console.log('✅ Auth success:', {
      id: decoded.id,
      email: decoded.email,
      role: decoded.role
    });
    
    next();
  } catch (error) {
    console.error('❌ Authentication error:', error.message);
    
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Token expired' });
    }
    
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({ message: 'Invalid token' });
    }
    
    return res.status(401).json({ message: 'Authentication failed' });
  }
};

// Middleware to check if user is admin
const isAdmin = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication required' });
  }
  
  if (req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Admin access required' });
  }
  
  console.log('✅ Admin access granted for:', req.user.email);
  next();
};

module.exports = {
  authenticate,
  isAdmin
};