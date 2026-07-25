const express = require("express");
const router = express.Router();

const Employee = require("../models/Employee");
const { protect, adminOnly } = require("../middleware/authMiddleware");
const { generateUniqueCode } = require("../utils/codeGenerator");

// GET /api/employees
// Admin gets list of all employees (search by name or id via ?search=)
router.get("/", protect, adminOnly, async (req, res) => {
  try {
    const { search } = req.query;
    const query = { isActive: true };

    if (search) {
      query.$or = [
        { name: { $regex: search, $options: "i" } },
        { employeeId: { $regex: search, $options: "i" } },
      ];
    }

    // Never return the tempCode in the list — only in the detail view
    const employees = await Employee.find(query)
  .select("-fcmToken")
  .sort({ createdAt: -1 })
  .lean();

const result = employees.map(({ tempCode, ...emp }) => ({
  ...emp,
  activated: !tempCode,
}));

res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/employees/:employeeId
// Admin gets full detail of one employee including tempCode if still active
router.get("/:employeeId", protect, adminOnly, async (req, res) => {
  try {
    const employee = await Employee.findOne({
      employeeId: req.params.employeeId.toUpperCase(),
    }).select("-fcmToken");

    if (!employee) return res.status(404).json({ message: "Employee not found" });

    res.json(employee);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/employees
// Admin adds a new employee — auto-generates a unique one-time code
router.post("/", protect, adminOnly, async (req, res) => {
  try {
    const { employeeId, name, email } = req.body;
    if (!employeeId || !name || !email)
      return res.status(400).json({ message: "Employee id, name and email are required" });

    const exists = await Employee.findOne({
      $or: [{ employeeId: employeeId.toUpperCase() }, { email: email.toLowerCase() }],
    });
    if (exists) return res.status(409).json({ message: "Employee id or email already exists" });

    const tempCode = await generateUniqueCode();

    const employee = await Employee.create({
      employeeId: employeeId.toUpperCase(),
      name,
      email: email.toLowerCase(),
      tempCode,
    });

    res.status(201).json({
      employeeId: employee.employeeId,
      name: employee.name,
      email: employee.email,
      tempCode: employee.tempCode, // returned once so admin can see it
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// PUT /api/employees/:employeeId
// Admin updates employee name or email
router.put("/:employeeId", protect, adminOnly, async (req, res) => {
  try {
    const { name, email } = req.body;
    const employee = await Employee.findOneAndUpdate(
      { employeeId: req.params.employeeId.toUpperCase() },
      { ...(name && { name }), ...(email && { email: email.toLowerCase() }) },
      { new: true }
    ).select("-tempCode -fcmToken");

    if (!employee) return res.status(404).json({ message: "Employee not found" });
    res.json(employee);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// DELETE /api/employees/:employeeId
// Soft-delete — marks inactive, keeps all history
router.delete("/:employeeId", protect, adminOnly, async (req, res) => {
  try {
    await Employee.findOneAndUpdate(
      { employeeId: req.params.employeeId.toUpperCase() },
      { isActive: false }
    );
    res.json({ message: "Employee deactivated" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/employees/:employeeId/regenerate-code
// Admin regenerates a new one-time code (for re-login or lost code)
router.post("/:employeeId/regenerate-code", protect, adminOnly, async (req, res) => {
  try {
    const newCode = await generateUniqueCode();
    const employee = await Employee.findOneAndUpdate(
      { employeeId: req.params.employeeId.toUpperCase() },
      { tempCode: newCode },
      { new: true }
    );
    if (!employee) return res.status(404).json({ message: "Employee not found" });

    res.json({ tempCode: newCode });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/employees/me/profile
// Employee gets their own profile + leave balance
router.get("/me/profile", protect, async (req, res) => {
  try {
    const employee = await Employee.findById(req.user.id).select(
      "employeeId name email leaveBalance isActive createdAt"
    );
    if (!employee) return res.status(404).json({ message: "Not found" });
    res.json(employee);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
