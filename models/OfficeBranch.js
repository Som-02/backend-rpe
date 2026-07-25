const mongoose = require("mongoose");

const officeBranchSchema = new mongoose.Schema({
  name:         { type: String, required: true },
  address:      { type: String, required: true },
  lat:          { type: Number, required: true },
  lng:          { type: Number, required: true },
  radiusMeters: { type: Number, default: 200  },
  officeStart:  { type: String, default: "09:00" }, // "HH:MM" 24hr
  officeEnd:    { type: String, default: "18:00" }, // "HH:MM" 24hr
  graceMinutes: { type: Number, default: 30 },       // late after start + grace
}, { timestamps: true });

module.exports = mongoose.model("OfficeBranch", officeBranchSchema);
