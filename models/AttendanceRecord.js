const mongoose = require("mongoose");

const locationSchema = new mongoose.Schema({
  time:    { type: Date,   default: null },
  lat:     { type: Number, default: null },
  lng:     { type: Number, default: null },
  address: { type: String, default: null },
  tag:     { type: String, enum: ["in_office", "remote"], default: null },
  branch:  { type: String, default: null },
  device:  { type: String, enum: ["mobile", "desktop"],  default: null },
}, { _id: false });

const attendanceSchema = new mongoose.Schema({
  employeeId: { type: String, required: true },
  date:       { type: String, required: true }, // "YYYY-MM-DD"
  checkIn:    { type: locationSchema, default: () => ({}) },
  checkOut:   { type: locationSchema, default: () => ({}) },
  status: {
    type: String,
    enum: ["present", "absent", "on_leave", "half_day_leave"],
    default: "absent",
  },
}, { timestamps: true });

// Guarantees one record per employee per day, and makes date-range queries fast
attendanceSchema.index({ employeeId: 1, date: 1 }, { unique: true });

module.exports = mongoose.model("AttendanceRecord", attendanceSchema);
