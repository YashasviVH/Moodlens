const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Serve static frontend assets
app.use(express.static(path.join(__dirname, '../client')));

// CSV Row Parser to handle quotes and commas properly
function parseCSVRow(rowText) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < rowText.length; i++) {
    const char = rowText[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

// Function to parse a complete CSV file
function parseCSV(filePath) {
  if (!fs.existsSync(filePath)) {
    console.error(`CSV file not found: ${filePath}`);
    return [];
  }
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split(/\r?\n/);
  if (lines.length === 0 || !lines[0]) return [];

  const headers = parseCSVRow(lines[0]);
  const data = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const values = parseCSVRow(line);
    if (values.length < headers.length) continue;

    const obj = {};
    headers.forEach((header, index) => {
      obj[header] = values[index];
    });
    data.push(obj);
  }
  return data;
}

// Helper to convert hex to RGB
function hexToRgb(hex) {
  const shorthandRegex = /^#?([a-f\d])([a-f\d])([a-f\d])$/i;
  const fullHex = hex.replace(shorthandRegex, (m, r, g, b) => r + r + g + g + b + b);
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(fullHex);
  return result ? {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16)
  } : null;
}

// Euclidean distance between two RGB colors
function colorDistance(rgb1, rgb2) {
  return Math.sqrt(
    Math.pow(rgb1.r - rgb2.r, 2) +
    Math.pow(rgb1.g - rgb2.g, 2) +
    Math.pow(rgb1.b - rgb2.b, 2)
  );
}

// Find minimum Euclidean distance from target RGB to a poster's hex palette colors
function minDistanceToPalette(targetRgb, palette) {
  let minDistance = Infinity;
  for (const colorHex of palette) {
    const rgb = hexToRgb(colorHex);
    if (!rgb) continue;
    const dist = colorDistance(targetRgb, rgb);
    if (dist < minDistance) {
      minDistance = dist;
    }
  }
  return minDistance;
}

// Palette-to-palette similarity (symmetric average Hausdorff distance)
function paletteToPaletteDistance(paletteA, paletteB) {
  const rgbA = paletteA.map(h => hexToRgb(h)).filter(Boolean);
  const rgbB = paletteB.map(h => hexToRgb(h)).filter(Boolean);

  if (rgbA.length === 0 || rgbB.length === 0) return Infinity;

  // Directed A -> B
  let sumDirAtoB = 0;
  for (const colorA of rgbA) {
    let minDist = Infinity;
    for (const colorB of rgbB) {
      const d = colorDistance(colorA, colorB);
      if (d < minDist) minDist = d;
    }
    sumDirAtoB += minDist;
  }
  const avgDirAtoB = sumDirAtoB / rgbA.length;

  // Directed B -> A
  let sumDirBtoA = 0;
  for (const colorB of rgbB) {
    let minDist = Infinity;
    for (const colorA of rgbA) {
      const d = colorDistance(colorA, colorB);
      if (d < minDist) minDist = d;
    }
    sumDirBtoA += minDist;
  }
  const avgDirBtoA = sumDirBtoA / rgbB.length;

  return (avgDirAtoB + avgDirBtoA) / 2;
}

// Recommend 5 items matching palette, saturation and brightness
function getRecommendations(item, allItems, limit = 5) {
  return allItems
    .filter(other => other.rank !== item.rank || other.title !== item.title)
    .map(other => {
      const palDist = paletteToPaletteDistance(item.palette, other.palette);
      const satDiff = Math.abs(item.saturation - other.saturation);
      const brightDiff = Math.abs(item.brightness - other.brightness);
      // Combine: palette distance (max 441.67) and sat/bright (0 to 1 scale * 150 weight)
      const totalScore = palDist + (satDiff * 150) + (brightDiff * 150);
      return { item: other, score: totalScore };
    })
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map(entry => entry.item);
}

// Load and parse the datasets
console.log('Loading datasets...');
let data = { films: [], tvShows: [] };

try {
  const filmsPath = path.join(__dirname, '../data/processed/processed_films.csv');
  const tvPath = path.join(__dirname, '../data/processed/processed_tv_shows.csv');

  const rawFilms = parseCSV(filmsPath);
  const rawTv = parseCSV(tvPath);

  const seenFilms = new Set();
  data.films = rawFilms.map(item => {
    let palette = [];
    try {
      palette = JSON.parse(item.Palette.replace(/'/g, '"'));
    } catch (e) {
      // Fallback parser if JSON parse fails due to formatting differences
      const colors = item.Palette.match(/#[a-fA-F0-9]{6}/g);
      if (colors) palette = colors;
    }
    palette = palette.filter(color => /^#[a-fA-F0-9]{6}$/.test(color));
    return {
      rank: parseInt(item.Rank, 10),
      title: item['Film Title'] ? item['Film Title'].trim() : '',
      year: item['Release Year'],
      director: item['Director(s)'] || 'N/A',
      decade: item.Decade,
      poster_url: item.Poster_URL,
      palette: palette,
      saturation: parseFloat(item.Saturation) || 0.0,
      brightness: parseFloat(item.Brightness) || 0.0
    };
  }).filter(film => {
    const titleKey = film.title ? film.title.trim().toLowerCase() : '';
    if (seenFilms.has(titleKey)) return false;
    seenFilms.add(titleKey);
    return true;
  });

  const seenTv = new Set();
  data.tvShows = rawTv.map(item => {
    let palette = [];
    try {
      palette = JSON.parse(item.Palette.replace(/'/g, '"'));
    } catch (e) {
      const colors = item.Palette.match(/#[a-fA-F0-9]{6}/g);
      if (colors) palette = colors;
    }
    palette = palette.filter(color => /^#[a-fA-F0-9]{6}$/.test(color));
    return {
      rank: parseInt(item.Rank, 10),
      title: item['Show Title'] ? item['Show Title'].trim() : '',
      yearsActive: item['Years Active'],
      year: item['Start Year'],
      status: item.Status || 'Ended',
      decade: item['Decade Started'],
      poster_url: item.Poster_URL,
      palette: palette,
      saturation: parseFloat(item.Saturation) || 0.0,
      brightness: parseFloat(item.Brightness) || 0.0
    };
  }).filter(show => {
    const titleKey = show.title ? show.title.trim().toLowerCase() : '';
    if (seenTv.has(titleKey)) return false;
    seenTv.add(titleKey);
    return true;
  });

  console.log(`Loaded ${data.films.length} films and ${data.tvShows.length} TV shows.`);
} catch (error) {
  console.error('Error loading data:', error);
}

// API Endpoint: Get filtered and ranked media list
app.get('/api/media', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const { type, color, sat_min, sat_max, bright_min, bright_max } = req.query;

  if (!type || (type !== 'films' && type !== 'tv')) {
    return res.status(400).json({ error: 'Invalid or missing type parameter. Must be "films" or "tv".' });
  }

  const items = type === 'films' ? data.films : data.tvShows;
  let filtered = [...items];

  // Saturation and Brightness filters
  const sMin = sat_min !== undefined ? parseFloat(sat_min) : 0.0;
  const sMax = sat_max !== undefined ? parseFloat(sat_max) : 1.0;
  const bMin = bright_min !== undefined ? parseFloat(bright_min) : 0.0;
  const bMax = bright_max !== undefined ? parseFloat(bright_max) : 1.0;

  filtered = filtered.filter(item => 
    item.saturation >= sMin && item.saturation <= sMax &&
    item.brightness >= bMin && item.brightness <= bMax
  );

  // Sorting/ranking
  if (color) {
    const targetRgb = hexToRgb(color);
    if (targetRgb) {
      filtered = filtered.map(item => {
        const dist = minDistanceToPalette(targetRgb, item.palette);
        return { ...item, _distance: dist };
      });
      // Sort by Euclidean distance to target color (ascending)
      filtered.sort((a, b) => a._distance - b._distance);
    } else {
      return res.status(400).json({ error: 'Invalid hex color format.' });
    }
  } else {
    // Default: Sort by Rank ascending
    filtered.sort((a, b) => a.rank - b.rank);
  }

  res.json(filtered);
});

// API Endpoint: Detail view (accepts /api/media/:id?type=films|tv)
app.get('/api/media/:id', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const id = parseInt(req.params.id, 10);
  const type = req.query.type;

  if (isNaN(id)) {
    return res.status(400).json({ error: 'Invalid ID. Must be integer.' });
  }

  if (!type || (type !== 'films' && type !== 'tv')) {
    return res.status(400).json({ error: 'Missing or invalid type parameter. Must be "films" or "tv".' });
  }

  const items = type === 'films' ? data.films : data.tvShows;
  const item = items.find(i => i.rank === id);

  if (!item) {
    return res.status(404).json({ error: 'Item not found.' });
  }

  const recommendations = getRecommendations(item, items, 5);

  res.json({
    ...item,
    recommendations
  });
});

// Alternate route format /api/media/:type/:id for convenience
app.get('/api/media/:type/:id', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const { type, id } = req.params;
  const itemId = parseInt(id, 10);

  if (isNaN(itemId)) {
    return res.status(400).json({ error: 'Invalid ID. Must be integer.' });
  }

  if (type !== 'films' && type !== 'tv') {
    return res.status(400).json({ error: 'Invalid type parameter. Must be "films" or "tv".' });
  }

  const items = type === 'films' ? data.films : data.tvShows;
  const item = items.find(i => i.rank === itemId);

  if (!item) {
    return res.status(404).json({ error: 'Item not found.' });
  }

  const recommendations = getRecommendations(item, items, 5);

  res.json({
    ...item,
    recommendations
  });
});

// Start Express server
app.listen(PORT, () => {
  console.log(`Moodlens server running at http://localhost:${PORT}`);
});
