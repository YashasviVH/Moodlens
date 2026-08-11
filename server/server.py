import os
import csv
import ast
import math
import re
from fastapi import FastAPI, HTTPException, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
import uvicorn

app = FastAPI(title="Moodlens Backend")

# Enable CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

FILMS = []
TV_SHOWS = []

# Base directory path
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Helper to convert hex to RGB
def hex_to_rgb(hex_str: str):
    hex_str = hex_str.lstrip('#')
    if len(hex_str) == 3:
        hex_str = ''.join([c*2 for c in hex_str])
    if len(hex_str) != 6:
        return None
    try:
        return (
            int(hex_str[0:2], 16),
            int(hex_str[2:4], 16),
            int(hex_str[4:6], 16)
        )
    except ValueError:
        return None

# Euclidean color distance
def color_distance(c1, c2):
    return math.sqrt(
        (c1[0] - c2[0])**2 +
        (c1[1] - c2[1])**2 +
        (c1[2] - c2[2])**2
    )

# Min distance to a poster palette
def min_distance_to_palette(target_rgb, palette):
    min_dist = float('inf')
    for color_hex in palette:
        rgb = hex_to_rgb(color_hex)
        if not rgb:
            continue
        dist = color_distance(target_rgb, rgb)
        if dist < min_dist:
            min_dist = dist
    return min_dist

# Palette-to-palette similarity (symmetric average Hausdorff distance)
def palette_to_palette_distance(palette_a, palette_b):
    rgb_a = [hex_to_rgb(h) for h in palette_a if hex_to_rgb(h)]
    rgb_b = [hex_to_rgb(h) for h in palette_b if hex_to_rgb(h)]

    if not rgb_a or not rgb_b:
        return float('inf')

    # Directed A -> B
    sum_a_to_b = 0
    for ca in rgb_a:
        min_d = float('inf')
        for cb in rgb_b:
            d = color_distance(ca, cb)
            if d < min_d:
                min_d = d
        sum_a_to_b += min_d
    avg_a_to_b = sum_a_to_b / len(rgb_a)

    # Directed B -> A
    sum_b_to_a = 0
    for cb in rgb_b:
        min_d = float('inf')
        for ca in rgb_a:
            d = color_distance(ca, cb)
            if d < min_d:
                min_d = d
        sum_b_to_a += min_d
    avg_b_to_a = sum_b_to_a / len(rgb_b)

    return (avg_a_to_b + avg_b_to_a) / 2.0

# Recommend 5 items matching palette, saturation and brightness
def get_recommendations(item, all_items, limit=5):
    recs = []
    for other in all_items:
        if other['rank'] == item['rank'] and other['title'] == item['title']:
            continue
        pal_dist = palette_to_palette_distance(item['palette'], other['palette'])
        sat_diff = abs(item['saturation'] - other['saturation'])
        bright_diff = abs(item['brightness'] - other['brightness'])
        # Combine similarity score: palette distance plus weighted sat/bright diff
        total_score = pal_dist + (sat_diff * 150.0) + (bright_diff * 150.0)
        recs.append((other, total_score))
    
    recs.sort(key=lambda x: x[1])
    return [x[0] for x in recs[:limit]]

# Load and parse CSV datasets
def load_data():
    global FILMS, TV_SHOWS
    films_path = os.path.join(BASE_DIR, 'data', 'processed', 'processed_films.csv')
    tv_path = os.path.join(BASE_DIR, 'data', 'processed', 'processed_tv_shows.csv')

    print("Loading CSV datasets...")

    # Load Films
    if os.path.exists(films_path):
        seen_titles = set()
        with open(films_path, mode='r', encoding='utf-8') as f:
            reader = csv.DictReader(f)
            for row in reader:
                title = row['Film Title'].strip()
                title_lower = title.lower()
                if title_lower in seen_titles:
                    continue
                seen_titles.add(title_lower)
                
                try:
                    palette = ast.literal_eval(row['Palette'])
                    if not isinstance(palette, list):
                        palette = re.findall(r'#[a-fA-F0-9]{6}', str(palette))
                except Exception:
                    palette = re.findall(r'#[a-fA-F0-9]{6}', row['Palette'])
                palette = [color for color in palette if re.match(r'^#[a-fA-F0-9]{6}$', color)]
                
                FILMS.append({
                    'rank': int(row['Rank']),
                    'title': title,
                    'year': row['Release Year'],
                    'director': row.get('Director(s)', 'N/A'),
                    'decade': row.get('Decade', 'N/A'),
                    'poster_url': row['Poster_URL'],
                    'palette': palette,
                    'saturation': float(row['Saturation']) if row['Saturation'] else 0.0,
                    'brightness': float(row['Brightness']) if row['Brightness'] else 0.0
                })
        print(f"Loaded {len(FILMS)} films.")
    else:
        print(f"Films dataset not found at {films_path}")

    # Load TV Shows
    if os.path.exists(tv_path):
        seen_titles = set()
        with open(tv_path, mode='r', encoding='utf-8') as f:
            reader = csv.DictReader(f)
            for row in reader:
                title = row['Show Title'].strip()
                title_lower = title.lower()
                if title_lower in seen_titles:
                    continue
                seen_titles.add(title_lower)
                
                try:
                    palette = ast.literal_eval(row['Palette'])
                    if not isinstance(palette, list):
                        palette = re.findall(r'#[a-fA-F0-9]{6}', str(palette))
                except Exception:
                    palette = re.findall(r'#[a-fA-F0-9]{6}', row['Palette'])
                palette = [color for color in palette if re.match(r'^#[a-fA-F0-9]{6}$', color)]

                TV_SHOWS.append({
                    'rank': int(row['Rank']),
                    'title': title,
                    'yearsActive': row['Years Active'],
                    'year': row['Start Year'],
                    'status': row.get('Status', 'Ended'),
                    'decade': row.get('Decade Started', 'N/A'),
                    'poster_url': row['Poster_URL'],
                    'palette': palette,
                    'saturation': float(row['Saturation']) if row['Saturation'] else 0.0,
                    'brightness': float(row['Brightness']) if row['Brightness'] else 0.0
                })
        print(f"Loaded {len(TV_SHOWS)} TV shows.")
    else:
        print(f"TV Shows dataset not found at {tv_path}")

load_data()

# API: Search and Filter media list
@app.get('/api/media')
def get_media(
    response: Response,
    type: str = Query(..., pattern="^(films|tv)$"),
    color: str = None,
    sat_min: float = 0.0,
    sat_max: float = 1.0,
    bright_min: float = 0.0,
    bright_max: float = 1.0
):
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
    items = FILMS if type == 'films' else TV_SHOWS
    
    # Filter by saturation and brightness
    filtered = [
        item for item in items
        if sat_min <= item['saturation'] <= sat_max and
           bright_min <= item['brightness'] <= bright_max
    ]

    # Rank by color similarity if color parameter is present
    if color:
        target_rgb = hex_to_rgb(color)
        if not target_rgb:
            raise HTTPException(status_code=400, detail="Invalid hex color format.")
        
        ranked = []
        for item in filtered:
            dist = min_distance_to_palette(target_rgb, item['palette'])
            ranked.append({**item, '_distance': dist})
        
        # Sort by distance (ascending)
        ranked.sort(key=lambda x: x['_distance'])
        return ranked
    else:
        # Default: Sort by Rank
        filtered.sort(key=lambda x: x['rank'])
        return filtered

# API: Detail view matching query param syntax
@app.get('/api/media/{id}')
def get_media_detail(id: int, response: Response, type: str = Query(..., pattern="^(films|tv)$")):
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
    items = FILMS if type == 'films' else TV_SHOWS
    item = next((i for i in items if i['rank'] == id), None)
    if not item:
        raise HTTPException(status_code=404, detail="Media item not found.")
    
    recommendations = get_recommendations(item, items, 5)
    return {
        **item,
        'recommendations': recommendations
    }

# API: Detail view matching path parameter syntax
@app.get('/api/media/{type}/{id}')
def get_media_detail_path(type: str, id: int, response: Response):
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
    if type not in ('films', 'tv'):
        raise HTTPException(status_code=400, detail="Type must be 'films' or 'tv'.")
    items = FILMS if type == 'films' else TV_SHOWS
    item = next((i for i in items if i['rank'] == id), None)
    if not item:
        raise HTTPException(status_code=404, detail="Media item not found.")
    
    recommendations = get_recommendations(item, items, 5)
    return {
        **item,
        'recommendations': recommendations
    }

# Root serving index.html
@app.get('/')
def read_root():
    return FileResponse(os.path.join(BASE_DIR, 'client', 'index.html'))

# Mount static files at /
app.mount("/", StaticFiles(directory=os.path.join(BASE_DIR, 'client')), name="client")

if __name__ == "__main__":
    uvicorn.run("server:app", host="127.0.0.1", port=3000, log_level="info")
