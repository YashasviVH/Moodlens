import os
import urllib.request
import urllib.parse
import json
import re
import time
import pandas as pd
import cv2
import numpy as np
from sklearn.cluster import KMeans

# 🔑 TMDB API Key (v3)
TMDB_API_KEY = "4ebfd1c46c8b3c5d44085c9411725db1"

TEMP_DIR = "temp_posters"
os.makedirs(TEMP_DIR, exist_ok=True)
os.makedirs("data/processed", exist_ok=True)

def fetch_poster_url_tmdb(title, year=None, media_type="movie"):
    """Fetch poster URL from TMDB API with multi-stage fallback & release year matching."""
    clean_title = str(title).replace("’", "'").strip()
    
    # Clean year string if present
    clean_year = None
    if year and pd.notna(year):
        year_str = str(year).strip()
        match = re.search(r'\b(19|20)\d{2}\b', year_str)
        if match:
            clean_year = match.group(1) + match.group(0)[2:]

    base_title = re.split(r'[:\-–—]', clean_title)[0].strip()
    queries = [clean_title]
    if base_title != clean_title and len(base_title) > 2:
        queries.append(base_title)

    endpoint = "tv" if media_type == "tv" else "movie"
    year_param = "first_air_date_year" if media_type == "tv" else "primary_release_year"

    for query in queries:
        encoded_query = urllib.parse.quote(query)
        
        # Strategy A: Query with Release Year constraint
        urls = []
        if clean_year:
            urls.append(f"https://api.themoviedb.org/3/search/{endpoint}?api_key={TMDB_API_KEY}&query={encoded_query}&{year_param}={clean_year}")
        # Strategy B: Open query without year
        urls.append(f"https://api.themoviedb.org/3/search/{endpoint}?api_key={TMDB_API_KEY}&query={encoded_query}")
        
        for url in urls:
            try:
                req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
                resp = urllib.request.urlopen(req)
                data = json.loads(resp.read().decode('utf-8'))
                
                if data.get('results'):
                    for result in data['results']:
                        poster_path = result.get('poster_path')
                        if poster_path:
                            return f"https://image.tmdb.org/t/p/w500{poster_path}"
            except Exception:
                pass
            time.sleep(0.05) # Gentle rate limiter

    # Strategy C: Multi-search fallback
    try:
        encoded_title = urllib.parse.quote(clean_title)
        multi_url = f"https://api.themoviedb.org/3/search/multi?api_key={TMDB_API_KEY}&query={encoded_title}"
        req = urllib.request.Request(multi_url, headers={'User-Agent': 'Mozilla/5.0'})
        resp = urllib.request.urlopen(req)
        data = json.loads(resp.read().decode('utf-8'))
        
        if data.get('results'):
            for result in data['results']:
                poster_path = result.get('poster_path')
                if poster_path:
                    return f"https://image.tmdb.org/t/p/w500{poster_path}"
    except Exception as e:
        print(f"  ❌ Fallback search failed for '{title}': {e}")

    return None

def extract_aesthetic(image_path, num_colors=5):
    """Extracts dominant hex colors, saturation, and brightness using OpenCV & K-Means."""
    image = cv2.imread(image_path)
    if image is None:
        return None
    
    image = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
    image = cv2.resize(image, (150, 200), interpolation=cv2.INTER_AREA)
    
    pixels = image.reshape(-1, 3)
    kmeans = KMeans(n_clusters=num_colors, init='k-means++', n_init=5, random_state=42)
    kmeans.fit(pixels)
    dominant_colors = kmeans.cluster_centers_.astype(int)
    
    hsv_image = cv2.cvtColor(image, cv2.COLOR_RGB2HSV)
    avg_sat = float(np.mean(hsv_image[:, :, 1])) / 255.0
    avg_bright = float(np.mean(hsv_image[:, :, 2])) / 255.0
    
    hex_colors = [f"#{r:02x}{g:02x}{b:02x}" for r, g, b in dominant_colors]
    
    return {
        "palette": hex_colors,
        "saturation": round(avg_sat, 3),
        "brightness": round(avg_bright, 3)
    }

def process_dataset(csv_file, title_col, year_col, output_name, media_type="movie"):
    print(f"\n==========================================")
    print(f"🎬 Processing ({media_type.upper()}): {csv_file}")
    print(f"==========================================")
    
    if not os.path.exists(csv_file):
        print(f"⚠️ File not found: {csv_file}")
        return

    df = pd.read_csv(csv_file)
    results = []
    skipped = []
    
    for idx, row in df.iterrows():
        title = row[title_col]
        year = row[year_col] if year_col and year_col in row else None
        
        print(f"[{idx+1}/{len(df)}] Fetching poster for: {title} ({year if year else 'N/A'})...")
        
        poster_url = fetch_poster_url_tmdb(title, year=year, media_type=media_type)
        if not poster_url:
            print(f"  ⚠️ Skipping '{title}': Poster image not found on TMDB.")
            skipped.append(f"{title} ({year})")
            continue
            
        temp_file = os.path.join(TEMP_DIR, f"temp_{idx}.jpg")
        try:
            req = urllib.request.Request(poster_url, headers={'User-Agent': 'Mozilla/5.0'})
            with urllib.request.urlopen(req) as resp, open(temp_file, 'wb') as out_file:
                out_file.write(resp.read())
            
            aesthetic = extract_aesthetic(temp_file)
            if aesthetic:
                record = row.to_dict()
                record['Poster_URL'] = poster_url
                record['Palette'] = aesthetic['palette']
                record['Saturation'] = aesthetic['saturation']
                record['Brightness'] = aesthetic['brightness']
                results.append(record)
                print(f"  ✅ Palette: {aesthetic['palette']}")
                
            if os.path.exists(temp_file):
                os.remove(temp_file)
        except Exception as e:
            print(f"  ❌ Failed processing '{title}': {e}")
            skipped.append(f"{title} ({year})")
            
    out_path = f"data/processed/{output_name}"
    pd.DataFrame(results).to_csv(out_path, index=False)
    print(f"🎉 Saved {len(results)}/{len(df)} entries to: {out_path}")
    if skipped:
        print(f"⚠️ Total skipped ({len(skipped)}): {skipped[:5]}...")
    print("\n")

def find_file(possible_paths):
    for path in possible_paths:
        if os.path.exists(path):
            return path
    return None

if __name__ == "__main__":
    tv_paths = [
        "data/imdb_top_500_tv_shows.csv",
        "imdb_top_500_tv_shows.csv",
        "data/IMDb_Top_250_TV_Shows.csv",
        "IMDb_Top_250_TV_Shows.csv"
    ]
    
    film_paths = [
        "data/letterboxd_top_500_films.csv",
        "letterboxd_top_500_films.csv",
        "data/Letterboxd_Top_500_Narrative_Films.csv",
        "Letterboxd_Top_500_Narrative_Films.csv"
    ]

    tv_file = find_file(tv_paths)
    film_file = find_file(film_paths)

    if tv_file:
        df_tv = pd.read_csv(tv_file, nrows=1)
        tv_col = next((col for col in ['Show Title', 'Series Title', 'Title'] if col in df_tv.columns), df_tv.columns[1])
        year_col = next((col for col in ['Start Year', 'Release Year', 'Year'] if col in df_tv.columns), None)
        process_dataset(csv_file=tv_file, title_col=tv_col, year_col=year_col, output_name="processed_tv_shows.csv", media_type="tv")

    if film_file:
        df_film = pd.read_csv(film_file, nrows=1)
        film_col = next((col for col in ['Film Title', 'Title', 'Film'] if col in df_film.columns), df_film.columns[1])
        film_year_col = next((col for col in ['Release Year', 'Year'] if col in df_film.columns), None)
        process_dataset(csv_file=film_file, title_col=film_col, year_col=film_year_col, output_name="processed_films.csv", media_type="movie")