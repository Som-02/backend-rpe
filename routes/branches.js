const express = require("express");
const router = express.Router();

const OfficeBranch = require("../models/OfficeBranch");
const { protect, adminOnly } = require("../middleware/authMiddleware");
const { getCoordsFromAddress } = require("../utils/geocoding");

// GET /api/branches
// Get all office branches
router.get("/", protect, async (req, res) => {
  try {
    const branches = await OfficeBranch.find().sort({ createdAt: 1 });
    res.json(branches);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/branches
// Admin adds a new branch
// If lat/lng not provided, auto-fetches from address via Nominatim
router.post("/", protect, adminOnly, async (req, res) => {
  try {
    let { name, address, lat, lng, radiusMeters, officeStart, officeEnd, graceMinutes } = req.body;

    if (!name || !address)
      return res.status(400).json({ message: "Name and address required" });

    // Auto-geocode if coords not provided
    if (!lat || !lng) {
      const coords = await getCoordsFromAddress(address);
      if (!coords)
        return res.status(400).json({ message: "Could not find coordinates for that address. Try a more specific address." });
      lat = coords.lat;
      lng = coords.lng;
    }

    const branch = await OfficeBranch.create({
      name, address, lat, lng,
      radiusMeters: radiusMeters || 200,
      officeStart:  officeStart  || "09:00",
      officeEnd:    officeEnd    || "18:00",
      graceMinutes: graceMinutes || 30,
    });

    res.status(201).json(branch);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// PUT /api/branches/:id
// Admin updates a branch
router.put("/:id", protect, adminOnly, async (req, res) => {
  try {
    let { name, address, lat, lng, radiusMeters, officeStart, officeEnd, graceMinutes } = req.body;

    // Re-geocode if address changed but no coords provided
    if (address && (!lat || !lng)) {
      const coords = await getCoordsFromAddress(address);
      if (coords) { lat = coords.lat; lng = coords.lng; }
    }

    const branch = await OfficeBranch.findByIdAndUpdate(
      req.params.id,
      { name, address, lat, lng, radiusMeters, officeStart, officeEnd, graceMinutes },
      { new: true }
    );

    if (!branch) return res.status(404).json({ message: "Branch not found" });
    res.json(branch);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// DELETE /api/branches/:id
router.delete("/:id", protect, adminOnly, async (req, res) => {
  try {
    await OfficeBranch.findByIdAndDelete(req.params.id);
    res.json({ message: "Branch deleted" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
