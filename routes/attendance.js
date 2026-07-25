const express = require("express");
const router = express.Router();

const AttendanceRecord = require("../models/AttendanceRecord");
const LeaveRequest = require("../models/LeaveRequest");
const Employee = require("../models/Employee");
const OfficeBranch = require("../models/OfficeBranch");
const { protect, adminOnly } = require("../middleware/authMiddleware");
const { getDistanceMeters } = require("../utils/haversine");
const { getAddressFromCoords } = require("../utils/geocoding");

const getTodayString = () =>
  new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Kolkata",
  }); // "YYYY-MM-DD"

// Checks if a given time (Date object) is late based on branch config
// Returns { isLate, branch } where branch is the matched OfficeBranch or null
const checkLateStatus = (branches, now, tag) => {
  // For remote employees use first branch as the default timing reference
  const refBranch = branches[0];
  if (!refBranch) return { isLate: false, branch: null };

  const [startH, startM] = refBranch.officeStart.split(":").map(Number);
  const lateMinutes = startH * 60 + startM + refBranch.graceMinutes;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  return { isLate: nowMinutes > lateMinutes, branch: refBranch };
};

// POST /api/attendance/checkin
router.post("/checkin", protect, async (req, res) => {
  try {
    if (req.user.role !== "employee")
      return res.status(403).json({ message: "Employees only" });

    const { lat, lng, device, applyHalfDay, halfDayLeaveType } = req.body;
    if (!lat || !lng) return res.status(400).json({ message: "Location required" });

    const employee = await Employee.findById(req.user.id);
    if (!employee) return res.status(404).json({ message: "Employee not found" });

    const today = getTodayString();
    const now = new Date();

    // Check if already checked in today
    const existing = await AttendanceRecord.findOne({
      employeeId: employee.employeeId, date: today,
    });
    if (existing?.checkIn?.time)
      return res.status(400).json({ message: "Already checked in today" });

    // Reverse geocode the coordinates to a readable address
    const address = await getAddressFromCoords(lat, lng);

    // Compare against every branch — first match wins
    const branches = await OfficeBranch.find();
    let tag = "remote";
    let matchedBranch = null;

    for (const branch of branches) {
      const dist = getDistanceMeters(lat, lng, branch.lat, branch.lng);
      if (dist <= branch.radiusMeters) {
        tag = "in_office";
        matchedBranch = branch;
        break;
      }
    }

    // Determine the timing reference for late check
    const timingBranch = matchedBranch || branches[0];
    let isLate = false;

    if (timingBranch) {
      const [startH, startM] = timingBranch.officeStart.split(":").map(Number);
      const lateThresholdMins = startH * 60 + startM + timingBranch.graceMinutes;
      const nowMins = now.getHours() * 60 + now.getMinutes();
      isLate = nowMins > lateThresholdMins;
    }

    // If late and employee hasn't agreed to apply half-day leave, block check-in
    if (isLate && !applyHalfDay) {
      return res.status(200).json({
        requiresHalfDay: true,
        message: "You are late. You must apply for a half-day leave to check in.",
      });
    }

    // If late and employee agreed — auto-create a half-day leave request (approved immediately)
    if (isLate && applyHalfDay) {
      const leaveType = halfDayLeaveType || "casual";
      const leaveKey = leaveType;

      // Check they have remaining leave
      const remaining =
        employee.leaveBalance[leaveKey].total - employee.leaveBalance[leaveKey].used;
      if (remaining < 0.5)
        return res.status(400).json({ message: `Not enough ${leaveType} leave balance` });

      // Create and approve the half-day leave in one step
      await LeaveRequest.create({
        employeeId: employee.employeeId,
        type: leaveType,
        halfDay: true,
        fromDate: today,
        toDate: today,
        reason: "Late check-in — half day auto-applied",
        status: "approved",
        actionedBy: "system",
        actionedOn: now,
      });

      // Deduct 0.5 from leave balance
      employee.leaveBalance[leaveKey].used += 0.5;
      await employee.save();
    }

    // Write the attendance record
    const record = await AttendanceRecord.findOneAndUpdate(
      { employeeId: employee.employeeId, date: today },
      {
        $set: {
          "checkIn.time":    now,
          "checkIn.lat":     lat,
          "checkIn.lng":     lng,
          "checkIn.address": address,
          "checkIn.tag":     tag,
          "checkIn.branch":  matchedBranch?.name || null,
          "checkIn.device":  device || "mobile",
          status: isLate ? "half_day_leave" : "present",
        },
      },
      { upsert: true, new: true }
    );

    res.json({
      message: "Checked in successfully",
      checkIn: record.checkIn,
      status: record.status,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/attendance/checkout
router.post("/checkout", protect, async (req, res) => {
  try {
    if (req.user.role !== "employee")
      return res.status(403).json({ message: "Employees only" });

    const { lat, lng, device } = req.body;
    if (!lat || !lng) return res.status(400).json({ message: "Location required" });

    const employee = await Employee.findById(req.user.id);
    const today = getTodayString();
    const now = new Date();

    const record = await AttendanceRecord.findOne({
      employeeId: employee.employeeId, date: today,
    });

    if (!record?.checkIn?.time)
      return res.status(400).json({ message: "Please check in first" });
    if (record?.checkOut?.time)
      return res.status(400).json({ message: "Already checked out today" });

    const address = await getAddressFromCoords(lat, lng);
    const branches = await OfficeBranch.find();
    let tag = "remote";
    let matchedBranch = null;

    for (const branch of branches) {
      const dist = getDistanceMeters(lat, lng, branch.lat, branch.lng);
      if (dist <= branch.radiusMeters) {
        tag = "in_office";
        matchedBranch = branch;
        break;
      }
    }

    record.checkOut = { time: now, lat, lng, address, tag, branch: matchedBranch?.name || null, device: device || "mobile" };
    await record.save();

    res.json({ message: "Checked out successfully", checkOut: record.checkOut });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/attendance/today
// Employee gets their own today's record
router.get("/today", protect, async (req, res) => {
  try {
    const employee = await Employee.findById(req.user.id);
    const today = getTodayString();
    const record = await AttendanceRecord.findOne({
      employeeId: employee.employeeId, date: today,
    });
    res.json(record || { employeeId: employee.employeeId, date: today, status: "absent" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/attendance/history?month=2026-07
// Employee gets their own monthly history
router.get("/history", protect, async (req, res) => {
  try {
    const employee = await Employee.findById(req.user.id);
    const { month } = req.query; // "YYYY-MM"
    const prefix = month || getTodayString().slice(0, 7);

    const records = await AttendanceRecord.find({
      employeeId: employee.employeeId,
      date: { $regex: `^${prefix}` },
    }).sort({ date: -1 });

    res.json(records);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/attendance/admin/today
// Admin sees all employees' attendance for today (or a given date)
router.get("/admin/today", protect, adminOnly, async (req, res) => {
  try {
    const date = req.query.date || getTodayString();
    const records = await AttendanceRecord.find({ date }).lean();

    // Get all active employees to also show those who haven't checked in
    const employees = await Employee.find({ isActive: true }).select("employeeId name email");

    const result = employees.map((emp) => {
      const rec = records.find((r) => r.employeeId === emp.employeeId);
      return {
        employeeId: emp.employeeId,
        name: emp.name,
        email: emp.email,
        status: rec?.status || "absent",
        checkIn: rec?.checkIn || null,
        checkOut: rec?.checkOut || null,
      };
    });

    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/attendance/admin/summary/:employeeId?month=2026-07
// Admin gets monthly summary for a specific employee
router.get("/admin/summary/:employeeId", protect, adminOnly, async (req, res) => {
  try {
    const { month } = req.query;
    const prefix = month || getTodayString().slice(0, 7);

    const records = await AttendanceRecord.find({
      employeeId: req.params.employeeId.toUpperCase(),
      date: { $regex: `^${prefix}` },
    });

    const summary = {
      present: 0, absent: 0, onLeave: 0, halfDay: 0, remote: 0, inOffice: 0,
    };

    records.forEach((r) => {
      if (r.status === "present") summary.present++;
      else if (r.status === "absent") summary.absent++;
      else if (r.status === "on_leave") summary.onLeave++;
      else if (r.status === "half_day_leave") summary.halfDay++;
      if (r.checkIn?.tag === "remote") summary.remote++;
      if (r.checkIn?.tag === "in_office") summary.inOffice++;
    });

    res.json({ month: prefix, ...summary, records });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
