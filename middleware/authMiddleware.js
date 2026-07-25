const jwt = require("jsonwebtoken");

// Attaches decoded user info to req.user if token is valid
// Use on any route that requires login
const protect = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Not authorised, no token" });
  }

  const token = authHeader.split(" ")[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded; // { id, role: "admin" | "employee", email }
    next();
  } catch {
    return res.status(401).json({ message: "Token invalid or expired" });
  }
};

// Extra check — only lets admin role through
const adminOnly = (req, res, next) => {
  if (req.user?.role !== "admin") {
    return res.status(403).json({ message: "Admin access only" });
  }
  next();
};

module.exports = { protect, adminOnly };
