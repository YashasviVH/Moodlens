// ==========================================================================
// Moodlens Frontend Client Code
// ==========================================================================

// Global Application State
const state = {
    type: 'films',          // 'films' | 'tv'
    color: null,            // Hex string (e.g. '#ff0000') or null
    satMin: 0.0,
    satMax: 1.0,
    brightMin: 0.0,
    brightMax: 1.0,
    yearMin: 1920,
    yearMax: 2026,
    search: '',             // Search text query
    loadedData: []          // Raw results fetched from the server
};

// DOM Cache
const dom = {
    btnFilms: document.getElementById('btn-films'),
    btnTv: document.getElementById('btn-tv'),
    searchInput: document.getElementById('search-input'),
    colorPicker: document.getElementById('color-picker'),
    colorOrbPreview: document.getElementById('color-orb-preview'),
    activeColorHex: document.getElementById('active-color-hex'),
    clearColorBtn: document.getElementById('clear-color'),
    sliderYearMin: document.getElementById('slider-year-min'),
    sliderYearMax: document.getElementById('slider-year-max'),
    valYearMin: document.getElementById('val-year-min'),
    valYearMax: document.getElementById('val-year-max'),
    valYearSpan: document.getElementById('val-year-span'),
    decadeBtns: document.querySelectorAll('.decade-btn'),
    sliderSatMin: document.getElementById('slider-sat-min'),
    sliderSatMax: document.getElementById('slider-sat-max'),
    sliderBrightMin: document.getElementById('slider-bright-min'),
    sliderBrightMax: document.getElementById('slider-bright-max'),
    valSatMin: document.getElementById('val-sat-min'),
    valSatMax: document.getElementById('val-sat-max'),
    valBrightMin: document.getElementById('val-bright-min'),
    valBrightMax: document.getElementById('val-bright-max'),
    resetAllBtn: document.getElementById('reset-all'),
    resultsCount: document.getElementById('results-count'),
    sortingIndicator: document.getElementById('sorting-indicator'),
    mediaGrid: document.getElementById('media-grid'),
    detailModal: document.getElementById('detail-modal'),
    modalClose: document.getElementById('modal-close'),
    modalContentBody: document.getElementById('modal-content-body'),
    presetBtns: document.querySelectorAll('.preset-btn'),
    toast: document.getElementById('toast')
};

// Debounce Timer for Slider Inputs
let debounceTimer = null;

// Initialize Application
function init() {
    registerEventListeners();
    fetchMedia();
}

// Helper to Safely Parse Palette Arrays
function parsePalette(palette) {
    if (Array.isArray(palette)) return palette;
    if (typeof palette === 'string') {
        try {
            const parsed = JSON.parse(palette.replace(/'/g, '"'));
            if (Array.isArray(parsed)) return parsed;
        } catch (e) {
            // Fallback for single or unformatted string values
            const match = palette.match(/#[a-fA-F0-9]{6}/g);
            if (match) return match;
        }
    }
    return ['#333333', '#666666', '#999999'];
}

// Register Listeners
function registerEventListeners() {
    // Films / TV Toggle
    if (dom.btnFilms) dom.btnFilms.addEventListener('click', () => switchMediaType('films'));
    if (dom.btnTv) dom.btnTv.addEventListener('click', () => switchMediaType('tv'));

    // Title Search Input - Filters local array in real time
    if (dom.searchInput) {
        dom.searchInput.addEventListener('input', (e) => {
            state.search = e.target.value;
            filterAndRenderGrid();
        });
    }

    // Color Picker Input
    if (dom.colorPicker) {
        dom.colorPicker.addEventListener('input', (e) => {
            const hex = e.target.value;
            setActiveColor(hex);
            triggerDebouncedSearch();
        });
    }

    // Clear Color Filter
    if (dom.clearColorBtn) {
        dom.clearColorBtn.addEventListener('click', () => {
            clearColorFilter();
            fetchMedia();
        });
    }

    // Preset Swatches
    dom.presetBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            dom.presetBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            const color = btn.getAttribute('data-color');
            const sMin = parseFloat(btn.getAttribute('data-sat-min'));
            const sMax = parseFloat(btn.getAttribute('data-sat-max'));
            const bMin = parseFloat(btn.getAttribute('data-bright-min'));
            const bMax = parseFloat(btn.getAttribute('data-bright-max'));

            setActiveColor(color);
            setSliders(sMin, sMax, bMin, bMax);
            fetchMedia();
        });
    });

    // Release Year Quick Decade Presets
    dom.decadeBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const yMin = parseInt(btn.getAttribute('data-year-min'), 10);
            const yMax = parseInt(btn.getAttribute('data-year-max'), 10);
            setYearSliders(yMin, yMax);
            updateDecadeButtonActiveState();
            fetchMedia();
        });
    });

    // Release Year Dual Sliders
    if (dom.sliderYearMin) {
        dom.sliderYearMin.addEventListener('input', (e) => {
            state.yearMin = parseInt(e.target.value, 10);
            if (dom.valYearMin) dom.valYearMin.textContent = state.yearMin;
            if (state.yearMin > state.yearMax) {
                state.yearMax = state.yearMin;
                if (dom.sliderYearMax) dom.sliderYearMax.value = state.yearMin;
                if (dom.valYearMax) dom.valYearMax.textContent = state.yearMin;
            }
            updateYearSpanLabel();
            updateDecadeButtonActiveState();
            triggerDebouncedSearch();
        });
    }

    if (dom.sliderYearMax) {
        dom.sliderYearMax.addEventListener('input', (e) => {
            state.yearMax = parseInt(e.target.value, 10);
            if (dom.valYearMax) dom.valYearMax.textContent = state.yearMax;
            if (state.yearMax < state.yearMin) {
                state.yearMin = state.yearMax;
                if (dom.sliderYearMin) dom.sliderYearMin.value = state.yearMax;
                if (dom.valYearMin) dom.valYearMin.textContent = state.yearMax;
            }
            updateYearSpanLabel();
            updateDecadeButtonActiveState();
            triggerDebouncedSearch();
        });
    }

    // Saturation Sliders
    if (dom.sliderSatMin) {
        dom.sliderSatMin.addEventListener('input', (e) => {
            state.satMin = parseFloat(e.target.value);
            if (dom.valSatMin) dom.valSatMin.textContent = state.satMin.toFixed(2);
            if (state.satMin > state.satMax) {
                state.satMax = state.satMin;
                if (dom.sliderSatMax) dom.sliderSatMax.value = state.satMin;
                if (dom.valSatMax) dom.valSatMax.textContent = state.satMin.toFixed(2);
            }
            clearPresetActives();
            triggerDebouncedSearch();
        });
    }

    if (dom.sliderSatMax) {
        dom.sliderSatMax.addEventListener('input', (e) => {
            state.satMax = parseFloat(e.target.value);
            if (dom.valSatMax) dom.valSatMax.textContent = state.satMax.toFixed(2);
            if (state.satMax < state.satMin) {
                state.satMin = state.satMax;
                if (dom.sliderSatMin) dom.sliderSatMin.value = state.satMax;
                if (dom.valSatMin) dom.valSatMin.textContent = state.satMax.toFixed(2);
            }
            clearPresetActives();
            triggerDebouncedSearch();
        });
    }

    // Brightness Sliders
    if (dom.sliderBrightMin) {
        dom.sliderBrightMin.addEventListener('input', (e) => {
            state.brightMin = parseFloat(e.target.value);
            if (dom.valBrightMin) dom.valBrightMin.textContent = state.brightMin.toFixed(2);
            if (state.brightMin > state.brightMax) {
                state.brightMax = state.brightMin;
                if (dom.sliderBrightMax) dom.sliderBrightMax.value = state.brightMin;
                if (dom.valBrightMax) dom.valBrightMax.textContent = state.brightMin.toFixed(2);
            }
            clearPresetActives();
            triggerDebouncedSearch();
        });
    }

    if (dom.sliderBrightMax) {
        dom.sliderBrightMax.addEventListener('input', (e) => {
            state.brightMax = parseFloat(e.target.value);
            if (dom.valBrightMax) dom.valBrightMax.textContent = state.brightMax.toFixed(2);
            if (state.brightMax < state.brightMin) {
                state.brightMin = state.brightMax;
                if (dom.sliderBrightMin) dom.sliderBrightMin.value = state.brightMax;
                if (dom.valBrightMin) dom.valBrightMin.textContent = state.brightMax.toFixed(2);
            }
            clearPresetActives();
            triggerDebouncedSearch();
        });
    }

    // Reset All Filters
    if (dom.resetAllBtn) dom.resetAllBtn.addEventListener('click', resetAllFilters);

    // Modal Close
    if (dom.modalClose) dom.modalClose.addEventListener('click', closeModal);
    if (dom.detailModal) {
        dom.detailModal.addEventListener('click', (e) => {
            if (e.target === dom.detailModal) closeModal();
        });
    }

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && dom.detailModal && dom.detailModal.classList.contains('open')) {
            closeModal();
        }
    });
}

// Media Switch: Films <-> TV
function switchMediaType(type) {
    if (state.type === type) return;
    state.type = type;

    if (type === 'films') {
        if (dom.btnFilms) dom.btnFilms.classList.add('active');
        if (dom.btnTv) dom.btnTv.classList.remove('active');
    } else {
        if (dom.btnTv) dom.btnTv.classList.add('active');
        if (dom.btnFilms) dom.btnFilms.classList.remove('active');
    }

    fetchMedia();
}

// Set active color preview
function setActiveColor(hex) {
    state.color = hex;
    if (dom.colorPicker) dom.colorPicker.value = hex;
    if (dom.colorOrbPreview) dom.colorOrbPreview.style.backgroundColor = hex;
    if (dom.activeColorHex) dom.activeColorHex.textContent = hex.toUpperCase();
    if (dom.clearColorBtn) dom.clearColorBtn.style.display = 'flex';
}

// Clear color preview and selection
function clearColorFilter() {
    state.color = null;
    if (dom.colorOrbPreview) dom.colorOrbPreview.style.backgroundColor = '#1f1f2e';
    if (dom.activeColorHex) dom.activeColorHex.textContent = 'NONE';
    if (dom.clearColorBtn) dom.clearColorBtn.style.display = 'none';
    clearPresetActives();
}

// Dynamic Year Span Label Updater
function updateYearSpanLabel() {
    if (dom.valYearSpan) {
        if (state.yearMin === 1920 && state.yearMax === 2026) {
            dom.valYearSpan.textContent = '1920 – 2026';
        } else if (state.yearMin === state.yearMax) {
            dom.valYearSpan.textContent = `${state.yearMin}`;
        } else {
            dom.valYearSpan.textContent = `${state.yearMin} – ${state.yearMax}`;
        }
    }
}

// Sync Decade Presets active indicator
function updateDecadeButtonActiveState() {
    dom.decadeBtns.forEach(btn => {
        const bMin = parseInt(btn.getAttribute('data-year-min'), 10);
        const bMax = parseInt(btn.getAttribute('data-year-max'), 10);
        if (state.yearMin === bMin && state.yearMax === bMax) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });
}

// Set Year sliders manually
function setYearSliders(yMin, yMax) {
    state.yearMin = yMin;
    state.yearMax = yMax;

    if (dom.sliderYearMin) dom.sliderYearMin.value = yMin;
    if (dom.valYearMin) dom.valYearMin.textContent = yMin;

    if (dom.sliderYearMax) dom.sliderYearMax.value = yMax;
    if (dom.valYearMax) dom.valYearMax.textContent = yMax;

    updateYearSpanLabel();
}

// Sync sliders configuration manually
function setSliders(sMin, sMax, bMin, bMax) {
    state.satMin = sMin;
    state.satMax = sMax;
    state.brightMin = bMin;
    state.brightMax = bMax;

    if (dom.sliderSatMin) dom.sliderSatMin.value = sMin;
    if (dom.valSatMin) dom.valSatMin.textContent = sMin.toFixed(2);

    if (dom.sliderSatMax) dom.sliderSatMax.value = sMax;
    if (dom.valSatMax) dom.valSatMax.textContent = sMax.toFixed(2);

    if (dom.sliderBrightMin) dom.sliderBrightMin.value = bMin;
    if (dom.valBrightMin) dom.valBrightMin.textContent = bMin.toFixed(2);

    if (dom.sliderBrightMax) dom.sliderBrightMax.value = bMax;
    if (dom.valBrightMax) dom.valBrightMax.textContent = bMax.toFixed(2);
}

// Clear presets selection indicators
function clearPresetActives() {
    dom.presetBtns.forEach(b => b.classList.remove('active'));
}

// Reset filters back to default
function resetAllFilters() {
    clearColorFilter();
    setSliders(0.0, 1.0, 0.0, 1.0);
    setYearSliders(1920, 2026);
    updateDecadeButtonActiveState();
    state.search = '';
    if (dom.searchInput) dom.searchInput.value = '';
    fetchMedia();
}

// Debounce filtering queries
function triggerDebouncedSearch() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
        fetchMedia();
    }, 200);
}

// Render skeleton shimmer screen
function renderShimmers() {
    if (!dom.mediaGrid) return;
    dom.mediaGrid.innerHTML = '';
    for (let i = 0; i < 12; i++) {
        const shimmer = document.createElement('div');
        shimmer.className = 'shimmer-card';
        shimmer.innerHTML = `<div class="shimmer-poster"></div>`;
        dom.mediaGrid.appendChild(shimmer);
    }
}

// Fetch Media Items from Backend API
async function fetchMedia() {
    renderShimmers();

    let url = `/api/media?type=${state.type}`;
    url += `&sat_min=${state.satMin}&sat_max=${state.satMax}`;
    url += `&bright_min=${state.brightMin}&bright_max=${state.brightMax}`;
    url += `&year_min=${state.yearMin}&year_max=${state.yearMax}`;
    if (state.color) {
        url += `&color=${encodeURIComponent(state.color)}`;
    }

    if (dom.sortingIndicator) {
        if (state.color) {
            dom.sortingIndicator.textContent = 'Sorted by Aesthetic Similarity';
            dom.sortingIndicator.style.background = 'rgba(168, 85, 247, 0.1)';
            dom.sortingIndicator.style.borderColor = 'rgba(168, 85, 247, 0.25)';
            dom.sortingIndicator.style.color = '#c084fc';
        } else {
            dom.sortingIndicator.textContent = 'Sorted by Classic Rank';
            dom.sortingIndicator.style.background = 'rgba(99, 102, 241, 0.1)';
            dom.sortingIndicator.style.borderColor = 'rgba(99, 102, 241, 0.2)';
            dom.sortingIndicator.style.color = '#818cf8';
        }
    }

    try {
        const response = await fetch(url);
        if (!response.ok) throw new Error('Failed to fetch from API');
        const data = await response.json();

        // Clean Title Deduplication
        const seenTitles = new Set();
        const deduplicated = [];
        for (const item of data) {
            const rawTitle = item['Film Title'] || item['Show Title'] || item.title || item.Title || '';
            const normalizedTitle = rawTitle.toLowerCase().trim();
            if (normalizedTitle && !seenTitles.has(normalizedTitle)) {
                seenTitles.add(normalizedTitle);
                deduplicated.push(item);
            }
        }

        state.loadedData = deduplicated;
        filterAndRenderGrid();
    } catch (error) {
        console.error('Error fetching media grid:', error);
        if (dom.mediaGrid) {
            dom.mediaGrid.innerHTML = `
                <div class="empty-state">
                    <i class="fa-solid fa-circle-exclamation" style="color: #ef4444;"></i>
                    <h3>Error Loading Results</h3>
                    <p>Could not connect to the backend server. Please verify the server is running on port 3000.</p>
                </div>
            `;
        }
        if (dom.resultsCount) dom.resultsCount.textContent = 'Error';
    }
}

// Filter current cached data locally and update UI
function filterAndRenderGrid() {
    let filtered = [...state.loadedData];
    if (state.search) {
        const query = state.search.toLowerCase().trim();
        filtered = filtered.filter(item => {
            const title = item['Film Title'] || item['Show Title'] || item['Title'] || item['title'] || '';
            return title.toLowerCase().includes(query);
        });
    }
    renderGrid(filtered);
}

// Render grid cards with full, prominent posters
function renderGrid(items) {
    if (!dom.mediaGrid) return;
    dom.mediaGrid.innerHTML = '';

    if (dom.resultsCount) {
        dom.resultsCount.textContent = `${items.length} ${state.type === 'films' ? 'Films' : 'TV Shows'} found`;
    }

    if (items.length === 0) {
        dom.mediaGrid.innerHTML = `
            <div class="empty-state">
                <i class="fa-solid fa-wand-magic-slash"></i>
                <h3>No Matches Found</h3>
                <p>Try widening your saturation or brightness ranges, or pick a different aesthetic anchor color.</p>
            </div>
        `;
        return;
    }

    items.forEach(item => {
        const card = document.createElement('div');
        card.className = 'media-card';
        const rankVal = item.rank !== undefined ? item.rank : item.Rank;
        
        card.setAttribute('data-rank', rankVal);
        card.setAttribute('tabindex', '0');
        card.setAttribute('role', 'button');
        card.setAttribute('aria-label', `View details for ${item.title}`);

        // Click or Keyboard Enter/Space to open full detail modal
        card.addEventListener('click', () => openDetail(rankVal));
        card.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openDetail(rankVal);
            }
        });

        const displayMeta = state.type === 'films' ? (item.year || '') : (item.yearsActive || item.year || '');
        const directorMeta = state.type === 'films' && item.director ? `Dir: ${item.director}` : (item.status ? `Status: ${item.status}` : '');

        card.innerHTML = `
            <div class="poster-wrapper">
                <img src="${item.poster_url}" alt="${escapeHtml(item.title)}" class="poster-img" loading="lazy" onerror="this.src='https://via.placeholder.com/300x450?text=Poster+Unavailable'" />
                <div class="rank-badge">#<span>${rankVal}</span></div>
                <div class="card-overlay">
                    <div class="overlay-content">
                        <h4 class="overlay-title">${escapeHtml(item.title)}</h4>
                        <div class="overlay-meta-info">
                            ${displayMeta ? `<span class="overlay-year">${escapeHtml(displayMeta)}</span>` : ''}
                            ${directorMeta ? `<span class="overlay-sub">${escapeHtml(directorMeta)}</span>` : ''}
                        </div>
                        <div class="overlay-metrics-mini">
                            <span><i class="fa-solid fa-droplet"></i> ${((item.saturation || 0) * 100).toFixed(0)}%</span>
                            <span><i class="fa-solid fa-sun"></i> ${((item.brightness || 0) * 100).toFixed(0)}%</span>
                        </div>
                        <div class="overlay-action-btn">
                            <i class="fa-solid fa-expand"></i> Full Details
                        </div>
                    </div>
                </div>
            </div>
        `;

        dom.mediaGrid.appendChild(card);
    });
}

// Open Detail View Modal
async function openDetail(rankId) {
    if (!dom.modalContentBody || !dom.detailModal) return;

    dom.modalContentBody.innerHTML = `
        <div style="display: flex; justify-content: center; align-items: center; min-height: 250px; width: 100%;">
            <i class="fa-solid fa-circle-notch fa-spin" style="font-size: 2.5rem; color: var(--primary);"></i>
        </div>
    `;
    dom.detailModal.classList.add('open');

    try {
        const response = await fetch(`/api/media/${rankId}?type=${state.type}`);
        if (!response.ok) throw new Error('Details lookup failed');
        const detail = await response.json();
        renderModalContent(detail);
    } catch (e) {
        console.error('Error fetching detail item:', e);
        dom.modalContentBody.innerHTML = `
            <div style="padding: 2rem; text-align: center;">
                <i class="fa-solid fa-triangle-exclamation" style="font-size: 2rem; color: #ef4444; margin-bottom: 1rem;"></i>
                <h4>Failed to load detailed metadata</h4>
                <p>Could not retrieve record information from server.</p>
            </div>
        `;
    }
}

// Render detailed view in modal
function renderModalContent(detail) {
    const swatchesHtml = detail.palette.map(color => `
        <div class="palette-block" style="background-color: ${color};" title="Click to copy ${color}" data-hex="${color}">
            <span class="palette-block-hex">${color.toUpperCase()}</span>
        </div>
    `).join('');

    const mediaLabel = state.type === 'films' ? 'Movie' : 'TV Show';
    const detailTitle = detail.title || 'Unknown Title';
    const detailYear = detail.year || 'N/A';
    const detailRank = detail.rank !== undefined ? detail.rank : detail.Rank;
    const detailPoster = detail.poster_url || '';
    const satVal = detail.saturation !== undefined ? detail.saturation : 0;
    const brightVal = detail.brightness !== undefined ? detail.brightness : 0;
    
    // Metadata configurations
    const metaDetails = state.type === 'films' 
        ? `
        <div class="modal-meta-item"><i class="fa-solid fa-clapperboard"></i> <strong>Director:</strong> ${escapeHtml(detail.director || 'N/A')}</div>
        <div class="modal-meta-item"><i class="fa-solid fa-calendar"></i> <strong>Released:</strong> ${detailYear}</div>
        <div class="modal-meta-item"><i class="fa-solid fa-hashtag"></i> <strong>Decade:</strong> ${detail.decade || 'N/A'}</div>
        `
        : `
        <div class="modal-meta-item"><i class="fa-solid fa-calendar"></i> <strong>Years Active:</strong> ${escapeHtml(detail.yearsActive || 'N/A')}</div>
        <div class="modal-meta-item"><i class="fa-solid fa-circle-info"></i> <strong>Status:</strong> ${detail.status || 'N/A'}</div>
        <div class="modal-meta-item"><i class="fa-solid fa-hashtag"></i> <strong>Started:</strong> ${detail.decade || 'N/A'}</div>
        `;

    // Recommendations Html
    let recommendationsHtml = '';
    if (detail.recommendations && detail.recommendations.length > 0) {
        recommendationsHtml = detail.recommendations.map(rec => {
            const recPoster = rec.poster_url || '';
            const recTitle = rec.title || 'Unknown Title';
            const recYear = rec.year || 'N/A';
            const recRank = rec.rank !== undefined ? rec.rank : rec.Rank;
            return `
                <div class="rec-card" data-rank="${recRank}" title="${escapeHtml(recTitle)} (${recYear})">
                    <div class="rec-poster">
                        <img src="${recPoster}" onerror="this.src='https://via.placeholder.com/300x450?text=Poster+Unavailable'" alt="${escapeHtml(recTitle)} poster">
                    </div>
                    <div class="rec-title">${escapeHtml(recTitle)}</div>
                </div>
            `;
        }).join('');
    } else {
        recommendationsHtml = `<p style="grid-column: 1/-1; color: var(--text-muted); font-size: 0.85rem;">No visual matches discovered.</p>`;
    }

    dom.modalContentBody.innerHTML = `
        <div class="modal-grid">
            <div class="modal-poster-side">
                <div class="modal-poster-wrapper">
                    <img class="modal-poster-img" src="${detailPoster}" onerror="this.src='https://via.placeholder.com/300x450?text=Poster+Unavailable'" alt="${escapeHtml(detailTitle)} large poster">
                </div>
            </div>
            <div class="modal-details-side">
                <div class="modal-header-meta">
                    <span class="modal-type-badge">${mediaLabel}</span>
                    <span class="modal-rank-badge">Class Rank: <span>#${detailRank}</span></span>
                </div>
                <h2 class="modal-title">${escapeHtml(detailTitle)}</h2>
                
                <div class="modal-meta-row">
                    ${metaDetails}
                </div>

                <h3 class="modal-section-title">Aesthetic Metrics</h3>
                <div class="metrics-container">
                    <div class="metric-card">
                        <div class="metric-info">
                            <span class="metric-name">Saturation</span>
                            <span class="metric-value">${(parseFloat(satVal) * 100).toFixed(0)}%</span>
                        </div>
                        <div class="metric-bar-bg">
                            <div class="metric-bar-fill sat" style="width: ${parseFloat(satVal) * 100}%;"></div>
                        </div>
                    </div>
                    <div class="metric-card">
                        <div class="metric-info">
                            <span class="metric-name">Brightness</span>
                            <span class="metric-value">${(parseFloat(brightVal) * 100).toFixed(0)}%</span>
                        </div>
                        <div class="metric-bar-bg">
                            <div class="metric-bar-fill bright" style="width: ${parseFloat(brightVal) * 100}%;"></div>
                        </div>
                    </div>
                </div>

                <h3 class="modal-section-title">Dominant Palette (Click to Copy)</h3>
                <div class="palette-breakdown">
                    ${swatchesHtml}
                </div>

                <h3 class="modal-section-title">Similar Aesthetic Discovery</h3>
                <div class="recommendations-row">
                    ${recommendationsHtml}
                </div>
            </div>
        </div>
    `;

    dom.modalContentBody.querySelectorAll('.palette-block').forEach(block => {
        block.addEventListener('click', () => {
            const hex = block.getAttribute('data-hex');
            copyToClipboard(hex);
        });
    });

    dom.modalContentBody.querySelectorAll('.rec-card').forEach(rec => {
        rec.addEventListener('click', () => {
            const rId = rec.getAttribute('data-rank');
            openDetail(rId);
        });
    });
}

// Close Modal
function closeModal() {
    if (dom.detailModal) dom.detailModal.classList.remove('open');
}

// Copy to clipboard utility
function copyToClipboard(text) {
    if (!text) return;
    navigator.clipboard.writeText(text).then(() => {
        showToast(`Copied ${text.toUpperCase()} to clipboard!`);
    }).catch(err => {
        console.error('Could not copy color hex:', err);
    });
}

// Show Toast alert
function showToast(message) {
    if (!dom.toast) return;
    dom.toast.textContent = message;
    dom.toast.classList.add('show');
    setTimeout(() => {
        dom.toast.classList.remove('show');
    }, 2500);
}

// Simple HTML escaping helper to prevent XSS
function escapeHtml(unsafe) {
    if (!unsafe) return '';
    return String(unsafe)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// Fire initial setup on DOM ready
document.addEventListener('DOMContentLoaded', init);