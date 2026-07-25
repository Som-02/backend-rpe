// Uses OpenStreetMap Nominatim — free, no API key needed
// Rate limit: 1 request per second, fine for our use case
const getAddressFromCoords = async (lat, lng) => {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`;
    const response = await fetch(url, {
      headers: {
        // Nominatim requires a User-Agent identifying your app
        "User-Agent": "AttendoApp/1.0 (contact@yourcompany.com)",
      },
    });

    if (!response.ok) return "Address unavailable";

    const data = await response.json();
    // Returns a short, readable address like "HSR Layout, Bengaluru, Karnataka"
    const { road, suburb, city, town, state } = data.address || {};
    const parts = [road || suburb, city || town, state].filter(Boolean);
    return parts.join(", ") || data.display_name || "Unknown location";
  } catch {
    return "Address unavailable";
  }
};

// Forward geocoding: address string → lat/lng (used when admin adds a branch)
const getCoordsFromAddress = async (address) => {
  try {
    const encoded = encodeURIComponent(address);
    const url = `https://nominatim.openstreetmap.org/search?q=${encoded}&format=json&limit=1`;
    const response = await fetch(url, {
      headers: { "User-Agent": "AttendoApp/1.0 (contact@yourcompany.com)" },
    });

    if (!response.ok) return null;

    const data = await response.json();
    if (!data.length) return null;

    return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
  } catch {
    return null;
  }
};

module.exports = { getAddressFromCoords, getCoordsFromAddress };
