const express = require("express");
const router = express.Router();

const LeaveRequest = require("../models/LeaveRequest");
const Employee = require("../models/Employee");
const AttendanceRecord = require("../models/AttendanceRecord");
const { protect, adminOnly } = require("../middleware/authMiddleware");

// POST /api/leave/apply
// Employee applies for leave
router.post("/apply", protect, async (req, res) => {
  try {
    if (req.user.role !== "employee")
      return res.status(403).json({ message: "Employees only" });

    const { type, fromDate, toDate, reason } = req.body;
    if (!type || !fromDate || !toDate || !reason)
      return res.status(400).json({ message: "All fields required" });

    const employee = await Employee.findById(req.user.id);

    // Count how many days the request covers (simple calendar day count)
    const from = new Date(fromDate);
    const to   = new Date(toDate);
    const days = Math.ceil((to - from) / (1000 * 60 * 60 * 24)) + 1;

    const remaining =
      employee.leaveBalance[type].total - employee.leaveBalance[type].used;

    if (days > remaining)
      return res.status(400).json({
        message: `Not enough ${type} leave. You have ${remaining} day(s) left.`,
      });

    const leave = await LeaveRequest.create({
      employeeId: employee.employeeId,
      type,
      fromDate,
      toDate,
      reason,
    });

    res.status(201).json(leave);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/leave/my
// Employee gets their own leave requests
router.get("/my", protect, async (req, res) => {
  try {
    const employee = await Employee.findById(req.user.id);
    const leaves = await LeaveRequest.find({ employeeId: employee.employeeId })
      .sort({ createdAt: -1 });
    res.json(leaves);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/leave/admin/all?status=pending
// Admin gets all leave requests, optionally filtered by status
router.get("/admin/all", protect, adminOnly, async (req, res) => {
  try {
    const { status } = req.query;
    const query = status ? { status } : {};
    const leaves = await LeaveRequest.find(query).sort({ createdAt: -1 });
    res.json(leaves);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/leave/admin/:leaveId/action
// Admin approves or rejects a leave request
router.post("/admin/:leaveId/action", protect, adminOnly, async (req, res) => {
  try {
    const { action } = req.body; // "approved" or "rejected"
    if (!["approved", "rejected"].includes(action))
      return res.status(400).json({ message: "Action must be approved or rejected" });

    const leave = await LeaveRequest.findById(req.params.leaveId);
    if (!leave) return res.status(404).json({ message: "Leave request not found" });
    if (leave.status !== "pending")
      return res.status(400).json({ message: "Already actioned" });

    leave.status   = action;
    leave.actionedBy = req.user.email;
    leave.actionedOn = new Date();
    await leave.save();

    // On approval — deduct from leave balance and mark attendance days as on_leave
    if (action === "approved") {
      const employee = await Employee.findOne({ employeeId: leave.employeeId });
      const from = new Date(leave.fromDate);
      const to   = new Date(leave.toDate);
      const days = Math.ceil((to - from) / (1000 * 60 * 60 * 24)) + 1;

      // Deduct from balance
      employee.leaveBalance[leave.type].used += leave.halfDay ? 0.5 : days;
      await employee.save();

      // Mark each day in the date range as on_leave in attendance
      for (let i = 0; i < days; i++) {
        const d = new Date(from);
        d.setDate(from.getDate() + i);
        const dateStr = d.toISOString().split("T")[0];

        await AttendanceRecord.findOneAndUpdate(
          { employeeId: leave.employeeId, date: dateStr },
          { $set: { status: "on_leave" } },
          { upsert: true }
        );
      }
    }

    res.json({ message: `Leave ${action}`, leave });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
