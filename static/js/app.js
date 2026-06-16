// State Management
let releaseNotes = [];
let filteredNotes = [];
let activeFilter = 'all';
let searchQuery = '';
let currentTweetData = null;

// DOM Elements
const elements = {
    themeToggle: document.getElementById('theme-toggle'),
    refreshBtn: document.getElementById('refresh-btn'),
    refreshSpinner: document.getElementById('refresh-spinner'),
    syncStatusText: document.querySelector('#sync-status .status-text'),
    syncStatusDot: document.querySelector('#sync-status .pulse-dot'),
    searchInput: document.getElementById('search-input'),
    clearSearch: document.getElementById('clear-search'),
    filterPills: document.getElementById('filter-pills'),
    feedTimeline: document.getElementById('feed-timeline'),
    loadingState: document.getElementById('loading-state'),
    errorState: document.getElementById('error-state'),
    errorMessage: document.getElementById('error-message'),
    retryBtn: document.getElementById('retry-btn'),
    emptyState: document.getElementById('empty-state'),
    clearFiltersBtn: document.getElementById('clear-filters-btn'),
    resultsMeta: document.getElementById('results-meta'),
    resultsCount: document.getElementById('results-count'),
    resetFilters: document.getElementById('reset-filters'),
    
    // Modal elements
    tweetModal: document.getElementById('tweet-modal'),
    closeModal: document.getElementById('close-modal'),
    cancelTweetBtn: document.getElementById('cancel-tweet-btn'),
    submitTweetBtn: document.getElementById('submit-tweet-btn'),
    tweetTextarea: document.getElementById('tweet-textarea'),
    tweetPreviewText: document.getElementById('tweet-preview-text'),
    currentCharCount: document.getElementById('current-char-count'),
    charWarning: document.getElementById('char-warning'),
    charCounterContainer: document.getElementById('char-counter'),
    
    // Toast notification
    toast: document.getElementById('toast-notification'),
    toastMessage: document.getElementById('toast-message')
};

// Initialize Theme
function initTheme() {
    const savedTheme = localStorage.getItem('theme') || 'dark';
    document.documentElement.setAttribute('data-theme', savedTheme);
}

// Toggle Theme
function toggleTheme() {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('theme', newTheme);
}

// Format Unix Timestamp to Readable String
function formatLastFetched(timestamp) {
    if (!timestamp) return 'Never';
    const date = new Date(timestamp * 1000);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

// Show Toast Notification
function showToast(message, isSuccess = true) {
    elements.toastMessage.textContent = message;
    const icon = elements.toast.querySelector('.toast-icon');
    if (isSuccess) {
        icon.className = 'fas fa-check-circle toast-icon';
        icon.style.color = 'var(--type-feature)';
    } else {
        icon.className = 'fas fa-exclamation-circle toast-icon';
        icon.style.color = 'var(--type-issue)';
    }
    
    elements.toast.classList.add('active');
    setTimeout(() => {
        elements.toast.classList.remove('active');
    }, 2500);
}

// Fetch Release Notes from Backend
async function fetchReleaseNotes(forceRefresh = false) {
    // Show loading state
    elements.loadingState.style.display = 'flex';
    elements.feedTimeline.style.display = 'none';
    elements.errorState.style.display = 'none';
    elements.emptyState.style.display = 'none';
    
    // Start spinner spin
    elements.refreshSpinner.classList.add('spinning');
    elements.refreshBtn.disabled = true;
    elements.syncStatusText.textContent = 'Syncing...';
    
    try {
        const url = `/api/release-notes${forceRefresh ? '?refresh=true' : ''}`;
        const response = await fetch(url);
        
        if (!response.ok) {
            throw new Error(`Server returned status ${response.status}`);
        }
        
        const payload = await response.json();
        
        if (payload.status === 'error') {
            throw new Error(payload.message);
        }
        
        releaseNotes = payload.data || [];
        
        // Update Sync Status Text
        const lastFetchedStr = formatLastFetched(payload.last_fetched);
        if (payload.status === 'warning') {
            elements.syncStatusText.textContent = `Sync warning: ${lastFetchedStr}`;
            showToast(payload.message, false);
        } else {
            elements.syncStatusText.textContent = `Last synced: ${lastFetchedStr}`;
            if (forceRefresh) {
                showToast('Release notes synced successfully!');
            }
        }
        
        applyFiltersAndSearch();
        
    } catch (error) {
        console.error('Fetch Error:', error);
        elements.errorMessage.textContent = error.message || 'Failed to connect to the server.';
        elements.errorState.style.display = 'flex';
        elements.loadingState.style.display = 'none';
        elements.syncStatusText.textContent = 'Sync failed';
    } finally {
        // Stop spinner spin
        elements.refreshSpinner.classList.remove('spinning');
        elements.refreshBtn.disabled = false;
    }
}

// Map database tags to specific categories
function normalizeType(typeStr) {
    const lower = typeStr.toLowerCase();
    if (lower.includes('feature')) return 'feature';
    if (lower.includes('issue') || lower.includes('bug')) return 'issue';
    if (lower.includes('change') || lower.includes('update')) return 'changed';
    if (lower.includes('deprecat')) return 'deprecation';
    return 'other';
}

// Filter and Search Logic
function applyFiltersAndSearch() {
    filteredNotes = [];
    
    let totalUpdatesCount = 0;
    let matchingUpdatesCount = 0;
    
    releaseNotes.forEach(entry => {
        const matchingUpdates = [];
        
        entry.updates.forEach(update => {
            totalUpdatesCount++;
            
            const normalizedType = normalizeType(update.type);
            
            // 1. Check Filter Pill
            const matchesFilter = activeFilter === 'all' || normalizedType === activeFilter;
            
            // 2. Check Search Input
            const searchText = `${entry.date} ${update.type} ${update.text}`.toLowerCase();
            const matchesSearch = !searchQuery || searchText.includes(searchQuery.toLowerCase());
            
            if (matchesFilter && matchesSearch) {
                matchingUpdates.push(update);
                matchingUpdatesCount++;
            }
        });
        
        if (matchingUpdates.length > 0) {
            filteredNotes.push({
                ...entry,
                updates: matchingUpdates
            });
        }
    });
    
    // Update metadata banner
    if (activeFilter !== 'all' || searchQuery) {
        elements.resultsMeta.style.display = 'flex';
        elements.resultsCount.textContent = `Found ${matchingUpdatesCount} of ${totalUpdatesCount} updates matching your criteria.`;
        elements.resetFilters.style.display = 'inline-block';
    } else {
        elements.resultsMeta.style.display = 'none';
        elements.resetFilters.style.display = 'none';
    }
    
    renderFeed(matchingUpdatesCount);
}

// Render the Timeline Feed HTML
function renderFeed(count) {
    elements.loadingState.style.display = 'none';
    
    if (count === 0) {
        elements.feedTimeline.style.display = 'none';
        elements.emptyState.style.display = 'flex';
        return;
    }
    
    elements.emptyState.style.display = 'none';
    elements.feedTimeline.style.display = 'flex';
    
    let feedHTML = '';
    
    filteredNotes.forEach(entry => {
        // Group Container
        feedHTML += `
        <div class="timeline-group">
            <div class="timeline-date-container">
                <div class="timeline-date">
                    <i class="far fa-calendar-alt"></i>
                    <span>${entry.date}</span>
                </div>
            </div>
            <div class="timeline-updates-list">
        `;
        
        // Update Cards
        entry.updates.forEach(update => {
            const typeNorm = normalizeType(update.type);
            const badgeClass = `badge-${typeNorm}`;
            const indicatorColor = getIndicatorColor(typeNorm);
            
            // Build the card
            feedHTML += `
                <div class="update-card" style="--type-bg-indicator: ${indicatorColor}">
                    <div class="card-header">
                        <span class="type-badge ${badgeClass}">
                            ${getTypeIcon(typeNorm)} ${update.type}
                        </span>
                    </div>
                    <div class="card-body">
                        ${update.html}
                    </div>
                    <div class="card-footer">
                        <button class="btn-card-action" onclick="copyUpdateText('${update.id}')" title="Copy text description">
                            <i class="far fa-copy"></i> Copy Text
                        </button>
                        <button class="btn-card-action" onclick="copyUpdateLink('${entry.link}')" title="Copy source documentation link">
                            <i class="fas fa-link"></i> Link
                        </button>
                        <button class="btn-card-action btn-card-tweet" onclick="openTweetComposer('${entry.date}', '${update.type}', '${update.id}')" title="Tweet this update">
                            <i class="fab fa-x-twitter"></i> Tweet
                        </button>
                    </div>
                </div>
            `;
        });
        
        feedHTML += `
            </div>
        </div>
        `;
    });
    
    elements.feedTimeline.innerHTML = feedHTML;
}

// Helper: Get badge icons based on category
function getTypeIcon(normalizedType) {
    switch(normalizedType) {
        case 'feature': return '<i class="fas fa-magic"></i>';
        case 'issue': return '<i class="fas fa-bug"></i>';
        case 'changed': return '<i class="fas fa-exchange-alt"></i>';
        case 'deprecation': return '<i class="fas fa-ban"></i>';
        default: return '<i class="fas fa-info-circle"></i>';
    }
}

// Helper: Get hex boundary color for card indicators
function getIndicatorColor(normalizedType) {
    switch(normalizedType) {
        case 'feature': return 'var(--type-feature)';
        case 'issue': return 'var(--type-issue)';
        case 'changed': return 'var(--type-changed)';
        case 'deprecation': return 'var(--type-deprecation)';
        default: return 'var(--type-other)';
    }
}

// Copy Text to Clipboard
window.copyUpdateText = function(updateId) {
    const update = findUpdateById(updateId);
    if (!update) return;
    
    navigator.clipboard.writeText(update.text)
        .then(() => showToast('Update text copied to clipboard!'))
        .catch(err => console.error('Failed to copy text: ', err));
};

// Copy Documentation Link to Clipboard
window.copyUpdateLink = function(url) {
    navigator.clipboard.writeText(url)
        .then(() => showToast('Source documentation link copied!'))
        .catch(err => console.error('Failed to copy link: ', err));
};

// Find specific update within loaded releaseNotes
function findUpdateById(id) {
    for (const entry of releaseNotes) {
        for (const update of entry.updates) {
            if (update.id === id) {
                return {
                    date: entry.date,
                    link: entry.link,
                    ...update
                };
            }
        }
    }
    return null;
}

// Format Auto Tweet Draft (Keeps it within X character limits)
function generateDefaultTweet(date, type, text, url) {
    const hashtags = ' #BigQuery #GoogleCloud';
    const link = `\nSource: ${url}`;
    const prefix = `📢 BigQuery Update (${date}) [${type}]:\n`;
    
    // Total character count available for the content text
    const overhead = prefix.length + link.length + hashtags.length;
    const maxTextLen = 280 - overhead;
    
    let processedText = text;
    if (text.length > maxTextLen) {
        processedText = text.substring(0, maxTextLen - 3) + '...';
    }
    
    return `${prefix}${processedText}${link}${hashtags}`;
}

// Tweet Modal Operations
window.openTweetComposer = function(date, type, updateId) {
    const update = findUpdateById(updateId);
    if (!update) return;
    
    currentTweetData = update;
    
    // Generate default text template
    const defaultText = generateDefaultTweet(date, type, update.text, update.link);
    elements.tweetTextarea.value = defaultText;
    
    updateTweetComposerState(defaultText);
    
    // Display Modal
    elements.tweetModal.style.display = 'flex';
    elements.tweetTextarea.focus();
};

function closeTweetComposer() {
    elements.tweetModal.style.display = 'none';
    currentTweetData = null;
}

function updateTweetComposerState(text) {
    // Render Markdown or Preview Text (HTML linebreaks)
    elements.tweetPreviewText.textContent = text;
    
    const charCount = text.length;
    elements.currentCharCount.textContent = charCount;
    
    // Manage warnings based on X character limits
    if (charCount > 280) {
        elements.currentCharCount.style.color = 'var(--type-issue)';
        elements.charWarning.style.display = 'flex';
        elements.submitTweetBtn.disabled = true;
        elements.submitTweetBtn.style.opacity = 0.5;
    } else {
        elements.submitTweetBtn.disabled = false;
        elements.submitTweetBtn.style.opacity = 1;
        elements.charWarning.style.display = 'none';
        
        if (charCount > 250) {
            elements.currentCharCount.style.color = 'var(--type-deprecation)';
        } else {
            elements.currentCharCount.style.color = 'var(--text-secondary)';
        }
    }
}

// Send tweet text to X/Twitter Web Intent
function submitTweet() {
    const tweetText = elements.tweetTextarea.value;
    if (tweetText.length > 280) {
        showToast('Cannot post: Tweet text exceeds 280 characters limit!', false);
        return;
    }
    
    const shareUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetText)}`;
    window.open(shareUrl, '_blank', 'noopener,noreferrer');
    closeTweetComposer();
    showToast('Redirected to Twitter/X!');
}

// Event Listeners Configuration
function setupEventListeners() {
    // Theme Toggle
    elements.themeToggle.addEventListener('click', toggleTheme);
    
    // Refresh Button Click
    elements.refreshBtn.addEventListener('click', () => fetchReleaseNotes(true));
    
    // Retry Button (Error State)
    elements.retryBtn.addEventListener('click', () => fetchReleaseNotes(true));
    
    // Search input
    elements.searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value;
        if (searchQuery) {
            elements.clearSearch.style.display = 'block';
        } else {
            elements.clearSearch.style.display = 'none';
        }
        applyFiltersAndSearch();
    });
    
    // Clear Search Action
    elements.clearSearch.addEventListener('click', () => {
        elements.searchInput.value = '';
        searchQuery = '';
        elements.clearSearch.style.display = 'none';
        applyFiltersAndSearch();
        elements.searchInput.focus();
    });
    
    // Filter Pills Click Events
    elements.filterPills.addEventListener('click', (e) => {
        const pill = e.target.closest('.pill');
        if (!pill) return;
        
        // Remove active class from all pills
        elements.filterPills.querySelectorAll('.pill').forEach(p => p.classList.remove('active'));
        
        // Make clicked pill active
        pill.classList.add('active');
        activeFilter = pill.dataset.filter;
        applyFiltersAndSearch();
    });
    
    // Reset Filters
    elements.resetFilters.addEventListener('click', resetAllFilters);
    elements.clearFiltersBtn.addEventListener('click', resetAllFilters);
    
    // Modal Event listeners
    elements.closeModal.addEventListener('click', closeTweetComposer);
    elements.cancelTweetBtn.addEventListener('click', closeTweetComposer);
    elements.submitTweetBtn.addEventListener('click', submitTweet);
    
    // Close modal on background click
    elements.tweetModal.addEventListener('click', (e) => {
        if (e.target === elements.tweetModal) {
            closeTweetComposer();
        }
    });
    
    // Live composition updates
    elements.tweetTextarea.addEventListener('input', (e) => {
        updateTweetComposerState(e.target.value);
    });
}

// Reset Filters Function
function resetAllFilters() {
    elements.searchInput.value = '';
    searchQuery = '';
    elements.clearSearch.style.display = 'none';
    
    elements.filterPills.querySelectorAll('.pill').forEach(p => {
        p.classList.remove('active');
        if (p.dataset.filter === 'all') {
            p.classList.add('active');
        }
    });
    activeFilter = 'all';
    
    applyFiltersAndSearch();
}

// Document Load Entrypoint
document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    setupEventListeners();
    fetchReleaseNotes(false); // standard load tries cached version first
});
