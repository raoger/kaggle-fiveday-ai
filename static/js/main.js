// State management
let allReleases = []; // Holds raw parsed feed entries
let parsedUpdates = []; // Holds atomic sub-updates (Feature, Change, Deprecation, etc.)
let selectedUpdates = []; // Holds IDs of selected sub-updates
let currentFilter = 'all';
let searchQuery = '';

// DOM Elements
const btnRefresh = document.getElementById('btn-refresh');
const spinnerIcon = document.getElementById('spinner-icon');
const btnThemeToggle = document.getElementById('btn-theme-toggle');
const searchInput = document.getElementById('search-input');
const btnClearSearch = document.getElementById('btn-clear-search');
const filterBadges = document.querySelectorAll('.filter-badge');
const loadingState = document.getElementById('loading-state');
const errorState = document.getElementById('error-state');
const emptyState = document.getElementById('empty-state');
const btnRetry = document.getElementById('btn-retry');
const releasesList = document.getElementById('releases-list');

// Selection Bar Elements
const selectionBar = document.getElementById('selection-bar');
const selectedCountBadge = document.getElementById('selected-count-badge');
const btnClearSelection = document.getElementById('btn-clear-selection');
const btnTweetSelected = document.getElementById('btn-tweet-selected');

// Modal Elements
const tweetModal = document.getElementById('tweet-modal');
const tweetTextarea = document.getElementById('tweet-text');
const charCountSpan = document.getElementById('char-count');
const btnCloseModal = document.getElementById('btn-close-modal');
const btnCancelTweet = document.getElementById('btn-cancel-tweet');
const btnPublishTweet = document.getElementById('btn-publish-tweet');

// Toast Elements
const toast = document.getElementById('toast');
const toastMessage = document.getElementById('toast-message');

// Initialize Lucide Icons
document.addEventListener('DOMContentLoaded', () => {
    lucide.createIcons();
    initTheme();
    fetchReleases();
    setupEventListeners();
});

// Theme Management
function initTheme() {
    const savedTheme = localStorage.getItem('theme') || 'dark';
    document.documentElement.setAttribute('data-theme', savedTheme);
    updateThemeToggleIcons();
}

function toggleTheme() {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('theme', newTheme);
    updateThemeToggleIcons();
}

function updateThemeToggleIcons() {
    // Lucide updates the icons dynamically if we call createIcons
    lucide.createIcons();
}

// Fetch Release Notes from backend
async function fetchReleases(forceRefresh = false) {
    showLoading();
    hideError();
    hideEmpty();
    
    // Clear selections
    selectedUpdates = [];
    updateSelectionBar();
    
    try {
        const url = `/api/releases${forceRefresh ? '?refresh=true' : ''}`;
        const response = await fetch(url);
        const result = await response.json();
        
        if (result.success && result.data) {
            allReleases = result.data;
            processReleases();
            renderReleases();
            
            if (forceRefresh) {
                showToast('Release notes successfully updated!');
            }
        } else {
            showError();
        }
    } catch (e) {
        console.error("Fetch error: ", e);
        showError();
    } finally {
        hideLoading();
    }
}

// Process entries into sub-updates
function processReleases() {
    parsedUpdates = [];
    
    allReleases.forEach(entry => {
        const subItems = parseEntryContent(entry);
        parsedUpdates.push(...subItems);
    });
}

// Parse feed content HTML into sub-updates based on <h3> headings
function parseEntryContent(entry) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(entry.content, 'text/html');
    
    // Google Cloud release notes use <h3> for sections (e.g. <h3>Change</h3>, <h3>Feature</h3>)
    const headings = doc.querySelectorAll('h3');
    const subUpdates = [];
    
    if (headings.length === 0) {
        // Fallback: whole content is one update
        const plainText = doc.body.textContent || doc.body.innerText || '';
        subUpdates.push({
            id: entry.id,
            date: entry.title,
            link: entry.link,
            category: 'notice', // Default to notice/general
            html: entry.content,
            text: cleanText(plainText)
        });
        return subUpdates;
    }
    
    headings.forEach((heading, index) => {
        const categoryText = heading.textContent.trim().toLowerCase();
        let category = 'notice'; // Default fallback
        
        if (categoryText.includes('feature')) category = 'feature';
        else if (categoryText.includes('change')) category = 'change';
        else if (categoryText.includes('deprecation')) category = 'deprecation';
        else if (categoryText.includes('notice') || categoryText.includes('security') || categoryText.includes('general')) category = 'notice';
        
        // Find all sibling elements until the next h3
        let sibling = heading.nextElementSibling;
        const siblings = [];
        while (sibling && sibling.tagName.toLowerCase() !== 'h3') {
            siblings.push(sibling);
            sibling = sibling.nextElementSibling;
        }
        
        let subHtml = '';
        let subText = '';
        
        if (siblings.length > 0) {
            const tempContainer = document.createElement('div');
            siblings.forEach(sib => tempContainer.appendChild(sib.cloneNode(true)));
            subHtml = tempContainer.innerHTML;
            subText = tempContainer.textContent || tempContainer.innerText || '';
        } else {
            subHtml = '<p>No details specified.</p>';
            subText = '';
        }
        
        subUpdates.push({
            id: `${entry.id}#sub-${index}`,
            date: entry.title,
            link: entry.link,
            category: category,
            html: subHtml,
            text: cleanText(subText)
        });
    });
    
    return subUpdates;
}

// Strip extra whitespace from text
function cleanText(text) {
    return text.replace(/\s+/g, ' ').trim();
}

// Render filtered cards grouped by date
function renderReleases() {
    releasesList.innerHTML = '';
    
    // Apply filters
    const filtered = parsedUpdates.filter(update => {
        // Category Filter
        if (currentFilter !== 'all' && update.category !== currentFilter) {
            return false;
        }
        
        // Search Filter
        if (searchQuery) {
            const query = searchQuery.toLowerCase();
            const matchesText = update.text.toLowerCase().includes(query);
            const matchesCategory = update.category.toLowerCase().includes(query);
            const matchesDate = update.date.toLowerCase().includes(query);
            return matchesText || matchesCategory || matchesDate;
        }
        
        return true;
    });
    
    if (filtered.length === 0) {
        showEmpty();
        return;
    }
    
    hideEmpty();
    
    // Group updates by date
    const groups = {};
    filtered.forEach(update => {
        if (!groups[update.date]) {
            groups[update.date] = [];
        }
        groups[update.date].push(update);
    });
    
    // Render grouped updates
    for (const date in groups) {
        const dateGroup = document.createElement('div');
        dateGroup.className = 'date-group';
        
        const dateHeader = document.createElement('div');
        dateHeader.className = 'date-header';
        dateHeader.innerHTML = `
            <div class="date-title">
                <i data-lucide="calendar"></i>
                <span>${date}</span>
            </div>
            <div class="date-line"></div>
        `;
        dateGroup.appendChild(dateHeader);
        
        groups[date].forEach(update => {
            const card = document.createElement('div');
            const isSelected = selectedUpdates.includes(update.id);
            card.className = `update-card ${isSelected ? 'selected' : ''}`;
            card.dataset.id = update.id;
            
            // Format category badge text
            let catBadgeLabel = update.category;
            if (catBadgeLabel === 'notice') catBadgeLabel = 'Notice';
            else if (catBadgeLabel === 'feature') catBadgeLabel = 'Feature';
            else if (catBadgeLabel === 'change') catBadgeLabel = 'Change';
            else if (catBadgeLabel === 'deprecation') catBadgeLabel = 'Deprecation';
            
            card.innerHTML = `
                <div class="card-left">
                    <div class="card-meta">
                        <span class="badge-category ${update.category}">
                            ${catBadgeLabel}
                        </span>
                        <a href="${update.link}" target="_blank" class="card-link" onclick="event.stopPropagation();">
                            <span>Release docs</span>
                            <i data-lucide="external-link"></i>
                        </a>
                    </div>
                    <div class="card-body">
                        ${update.html}
                    </div>
                </div>
                <div class="card-right">
                    <div class="selection-indicator">
                        <i data-lucide="check"></i>
                    </div>
                </div>
            `;
            
            // Card selection click event
            card.addEventListener('click', () => toggleCardSelection(update.id));
            dateGroup.appendChild(card);
        });
        
        releasesList.appendChild(dateGroup);
    }
    
    // Re-create icons for newly injected HTML
    lucide.createIcons();
}

// Toggle card selection state
function toggleCardSelection(updateId) {
    const idx = selectedUpdates.indexOf(updateId);
    if (idx > -1) {
        selectedUpdates.splice(idx, 1);
    } else {
        selectedUpdates.push(updateId);
    }
    
    // Update card class list
    const cardEl = document.querySelector(`.update-card[data-id="${CSS.escape(updateId)}"]`);
    if (cardEl) {
        cardEl.classList.toggle('selected');
    }
    
    updateSelectionBar();
}

// Update floating selection bar state
function updateSelectionBar() {
    const count = selectedUpdates.length;
    selectedCountBadge.textContent = count;
    
    if (count > 0) {
        selectionBar.classList.add('active');
    } else {
        selectionBar.classList.remove('active');
    }
}

// Event Listeners setup
function setupEventListeners() {
    // Refresh button event
    btnRefresh.addEventListener('click', () => {
        spinnerIcon.classList.add('spinning');
        btnRefresh.disabled = true;
        
        fetchReleases(true).finally(() => {
            spinnerIcon.classList.remove('spinning');
            btnRefresh.disabled = false;
        });
    });
    
    // Theme toggle button
    btnThemeToggle.addEventListener('click', toggleTheme);
    
    // Retry button on error
    btnRetry.addEventListener('click', () => fetchReleases(true));
    
    // Search input typing handler
    searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value.trim();
        
        if (searchQuery.length > 0) {
            btnClearSearch.style.display = 'flex';
        } else {
            btnClearSearch.style.display = 'none';
        }
        
        renderReleases();
    });
    
    // Clear search input button
    btnClearSearch.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        btnClearSearch.style.display = 'none';
        renderReleases();
        searchInput.focus();
    });
    
    // Category filter badges
    filterBadges.forEach(badge => {
        badge.addEventListener('click', () => {
            filterBadges.forEach(b => b.classList.remove('active'));
            badge.classList.add('active');
            currentFilter = badge.dataset.filter;
            renderReleases();
        });
    });
    
    // Selection Bar clear actions
    btnClearSelection.addEventListener('click', () => {
        selectedUpdates = [];
        updateSelectionBar();
        document.querySelectorAll('.update-card').forEach(c => c.classList.remove('selected'));
    });
    
    // Tweet selected button trigger modal
    btnTweetSelected.addEventListener('click', openTweetComposer);
    
    // Modal actions
    btnCloseModal.addEventListener('click', closeTweetComposer);
    btnCancelTweet.addEventListener('click', closeTweetComposer);
    
    // Real-time character counter in modal composer
    tweetTextarea.addEventListener('input', (e) => {
        const text = e.target.value;
        updateCharCounter(text.length);
    });
    
    // Publish tweet
    btnPublishTweet.addEventListener('click', publishTweet);
}

// Open Tweet composer modal
function openTweetComposer() {
    const tweetText = generateTweetText();
    tweetTextarea.value = tweetText;
    updateCharCounter(tweetText.length);
    tweetModal.style.display = 'flex';
    tweetTextarea.focus();
}

function closeTweetComposer() {
    tweetModal.style.display = 'none';
}

function updateCharCounter(length) {
    charCountSpan.textContent = length;
    if (length >= 265) {
        charCountSpan.parentElement.classList.add('warning');
    } else {
        charCountSpan.parentElement.classList.remove('warning');
    }
}

// Generate X / Twitter preview text
function generateTweetText() {
    if (selectedUpdates.length === 0) return '';
    
    // Find all selected sub-update objects
    const selectedObjects = parsedUpdates.filter(u => selectedUpdates.includes(u.id));
    
    // Max characters in tweet = 280
    // A link is counted as 23 characters on X.
    // Hashtags: "\n#BigQuery #GoogleCloud" counts as 23 characters.
    // Total static additions = 23 (link) + 23 (hashtags) + 2 (newlines) = 48 characters.
    // Available length for description content: 280 - 48 = 232 characters.
    
    let contentLimit = 232;
    let detailsLink = 'https://cloud.google.com/bigquery/docs/release-notes';
    
    if (selectedObjects.length === 1) {
        const item = selectedObjects[0];
        // If single item, use its specific header date link if available
        if (item.link) detailsLink = item.link;
        
        let categoryLabel = item.category.toUpperCase();
        let date = item.date;
        
        let prefix = `BigQuery Update (${date}) — [${categoryLabel}]:\n`;
        let textLimit = contentLimit - prefix.length;
        
        let descText = item.text;
        if (descText.length > textLimit) {
            descText = descText.substring(0, textLimit - 3) + '...';
        }
        
        return `${prefix}${descText}\n\nDetails: ${detailsLink}\n#BigQuery #GoogleCloud`;
    } else {
        // Multiple items selected
        let prefix = `BigQuery Updates (${selectedObjects.length} items):\n`;
        let remainingLength = contentLimit - prefix.length;
        
        let tweetBody = prefix;
        let stopAdding = false;
        
        selectedObjects.forEach((item, index) => {
            if (stopAdding) return;
            
            let categoryLabel = item.category.toUpperCase();
            let dateShort = item.date.split(',')[0]; // E.g. "June 25" from "June 25, 2026"
            let itemText = `• ${dateShort} [${categoryLabel}]: ${item.text}`;
            
            // Limit each item text to stay concise
            if (itemText.length > 70) {
                itemText = itemText.substring(0, 67) + '...';
            }
            
            const prospectiveText = tweetBody + itemText + '\n';
            
            // Check if it fits
            if (prospectiveText.length <= contentLimit) {
                tweetBody = prospectiveText;
            } else {
                // If it doesn't fit, append a count of remaining items if possible
                let remainingCount = selectedObjects.length - index;
                let fallbackSuffix = `• ... and ${remainingCount} more updates\n`;
                
                if ((tweetBody + fallbackSuffix).length <= contentLimit) {
                    tweetBody += fallbackSuffix;
                } else {
                    tweetBody += `• ... +${remainingCount} more\n`;
                }
                stopAdding = true;
            }
        });
        
        return `${tweetBody}\nDetails: ${detailsLink}\n#BigQuery #GoogleCloud`;
    }
}

// Redirect/Open X Tweet Web Intent
function publishTweet() {
    const text = tweetTextarea.value.trim();
    if (!text) return;
    
    const tweetUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(text)}`;
    window.open(tweetUrl, '_blank', 'width=550,height=420');
    
    closeTweetComposer();
    showToast('Tweet composer opened in a new tab!');
}

// Loading state indicators
function showLoading() {
    loadingState.style.display = 'block';
    releasesList.style.display = 'none';
}

function hideLoading() {
    loadingState.style.display = 'none';
    releasesList.style.display = 'flex';
}

// Error state indicators
function showError() {
    errorState.style.display = 'flex';
    releasesList.style.display = 'none';
}

function hideError() {
    errorState.style.display = 'none';
}

// Empty state indicators
function showEmpty() {
    emptyState.style.display = 'flex';
}

function hideEmpty() {
    emptyState.style.display = 'none';
}

// Toast notification trigger
function showToast(message) {
    toastMessage.textContent = message;
    toast.classList.add('active');
    
    setTimeout(() => {
        toast.classList.remove('active');
    }, 3000);
}
