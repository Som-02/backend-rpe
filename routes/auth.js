const express = require("express");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const router = express.Router();

const AdminUser = require("../models/AdminUser");
const Employee = require("../models/Employee");
const { protect } = require("../middleware/authMiddleware");

const generateToken = (id, role, email) =>
  jwt.sign({ id, role, email }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || "7d",
  });

// POST /api/auth/admin/login
// Admin logs in with email + password
router.post("/admin/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password)
      return res.status(400).json({ message: "Email and password required" });

    const admin = await AdminUser.findOne({ email: email.toLowerCase() });
    if (!admin) return res.status(401).json({ message: "Invalid credentials" });

    const match = await bcrypt.compare(password, admin.passwordHash);
    if (!match) return res.status(401).json({ message: "Invalid credentials" });

    const token = generateToken(admin._id, "admin", admin.email);

    res.json({
      token,
      role: "admin",
      name: admin.name,
      email: admin.email,
      mustChangePassword: admin.mustChangePassword,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/auth/admin/change-password
// Force password change on first login
router.post("/admin/change-password", protect, async (req, res) => {
  try {
    const { newPassword } = req.body;
    if (!newPassword || newPassword.length < 8)
      return res.status(400).json({ message: "Password must be at least 8 characters" });

    const hash = await bcrypt.hash(newPassword, 10);
    await AdminUser.findByIdAndUpdate(req.user.id, {
      passwordHash: hash,
      mustChangePassword: false,
    });

    res.json({ message: "Password updated" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/auth/employee/login
// Employee logs in with employeeId + email + one-time code
router.post("/employee/login", async (req, res) => {
  try {
    const { employeeId, email, code } = req.body;
    if (!employeeId || !email || !code)
      return res.status(400).json({ message: "Employee id, email and code required" });

    const employee = await Employee.findOne({
      employeeId: employeeId.toUpperCase(),
      email: email.toLowerCase(),
    });

    if (!employee || !employee.isActive)
      return res.status(401).json({ message: "Employee not found or inactive" });

    if (!employee.tempCode || employee.tempCode !== code)
      return res.status(401).json({ message: "Invalid code" });

    // Code is valid — wipe it so it can never be reused
    employee.tempCode = null;
    await employee.save();

    const token = generateToken(employee._id, "employee", employee.email);

    res.json({
      token,
      role: "employee",
      name: employee.name,
      employeeId: employee.employeeId,
      email: employee.email,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/auth/employee/save-fcm-token
// Saves push notification token after login
router.post("/employee/save-fcm-token", protect, async (req, res) => {
  try {
    const { fcmToken } = req.body;
    if (req.user.role === "admin") {
      await AdminUser.findByIdAndUpdate(req.user.id, { fcmToken });
    } else {
      await Employee.findByIdAndUpdate(req.user.id, { fcmToken });
    }
    res.json({ message: "FCM token saved" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;

// GET /api/auth/verify
// Called on app startup to check if stored token is still valid and user still exists in DB
// If user was deleted from MongoDB, this returns 404 and the app clears stored credentials
router.get("/verify", protect, async (req, res) => {
  try {
    if (req.user.role === "admin") {
      const admin = await AdminUser.findById(req.user.id);
      if (!admin) return res.status(404).json({ message: "Admin not found" });
      return res.json({ valid: true, role: "admin" });
    } else {
      const Employee = require("../models/Employee");
      const emp = await Employee.findById(req.user.id);
      if (!emp || !emp.isActive) return res.status(404).json({ message: "Employee not found" });
      return res.json({ valid: true, role: "employee" });
    }
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
// PUT /api/auth/admin/update-profile
// Admin updates their login email and/or password
// Always requires current password to verify identity
router.put("/admin/update-profile", protect, async (req, res) => {
  try {
    if (req.user.role !== "admin")
      return res.status(403).json({ message: "Admin only" });

    const { currentPassword, newEmail, newPassword } = req.body;

    if (!currentPassword)
      return res.status(400).json({ message: "Current password is required to make changes" });

    const admin = await AdminUser.findById(req.user.id);
    if (!admin) return res.status(404).json({ message: "Admin not found" });

    // Verify current password before allowing any change
    const match = await bcrypt.compare(currentPassword, admin.passwordHash);
    if (!match)
      return res.status(401).json({ message: "Current password is incorrect" });

    // Update email if provided
    if (newEmail && newEmail.toLowerCase() !== admin.email) {
      const taken = await AdminUser.findOne({ email: newEmail.toLowerCase() });
      if (taken)
        return res.status(409).json({ message: "That email is already in use" });
      admin.email = newEmail.toLowerCase().trim();
    }

    // Update password if provided
    if (newPassword) {
      if (newPassword.length < 8)
        return res.status(400).json({ message: "New password must be at least 8 characters" });
      admin.passwordHash = await bcrypt.hash(newPassword, 10);
    }

    await admin.save();

    // Issue a fresh token since email may have changed
    const token = generateToken(admin._id, "admin", admin.email);

    res.json({
      message: "Profile updated",
      token,
      email: admin.email,
      name: admin.name,
      role: "admin",
      mustChangePassword: false,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});