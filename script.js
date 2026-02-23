/* ═══════════════════════════════════════════════════════════════════════════
   NOTESVAULT PRO - MAIN APPLICATION JAVASCRIPT
   Author: Your Name
   Version: 2.0
   Description: Cloud-based notes application with Firebase integration
   
   TABLE OF CONTENTS:
   1. Firebase Configuration
   2. Application State
   3. Utility Functions
   4. Authentication Functions
   5. Notes CRUD Operations
   6. UI Rendering Functions
   7. Modal Functions
   8. Sidebar & Theme Functions
   9. Form Validation
   10. Event Listeners
   11. Initialize App
   ═══════════════════════════════════════════════════════════════════════════ */

// ═══════════════════════════════════════════════════════════════════════════
// 1. FIREBASE CONFIGURATION
// Replace these values with your own Firebase project credentials
// ═══════════════════════════════════════════════════════════════════════════

const firebaseConfig = {
    apiKey: "AIzaSyDWT5VP6EZSTZbjIRCyn1JMxgbx5RD1FDk",
    authDomain: "notes-4a0db.firebaseapp.com",
    projectId: "notes-4a0db",
    storageBucket: "notes-4a0db.firebasestorage.app",
    messagingSenderId: "494590520130",
    appId: "1:494590520130:web:b88e02158ffd0ca1eab6db",
    measurementId: "G-76KG8QT6YV"
};

// Initialize Firebase
firebase.initializeApp(firebaseConfig);

// Get Firebase services
const auth = firebase.auth();
const db = firebase.firestore();

// Enable offline persistence for better user experience
db.enablePersistence().catch(err => {
    console.log('Persistence error:', err.code);
});

// ═══════════════════════════════════════════════════════════════════════════
// 2. APPLICATION STATE
// Central state management for the entire application
// ═══════════════════════════════════════════════════════════════════════════

const state = {
    user: null,              // Currently logged in user
    notes: [],               // Array of all user notes
    currentFilter: 'all',    // Current category filter
    searchQuery: '',         // Current search query
    editingNoteId: null,     // ID of note being edited (null if creating new)
    noteToDelete: null,      // ID of note pending deletion
    isDarkMode: false,       // Dark mode preference
    isOnline: navigator.onLine, // Online/offline status
    unsubscribe: null        // Firestore listener unsubscribe function
};

// ═══════════════════════════════════════════════════════════════════════════
// 3. UTILITY FUNCTIONS
// Helper functions used throughout the application
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Show toast notification to user
 * @param {string} message - Message to display
 * @param {string} type - Type of toast: 'success', 'error', or 'info'
 */
function showToast(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    const icons = { 
        success: '✅', 
        error: '❌', 
        info: 'ℹ️' 
    };
    
    toast.innerHTML = `<span>${icons[type]}</span><span>${message}</span>`;
    container.appendChild(toast);
    
    // Auto-remove toast after 4 seconds
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(20px)';
        setTimeout(() => toast.remove(), 300);
    }, 4000);
}

/**
 * Format timestamp to human-readable relative time
 * @param {firebase.firestore.Timestamp} timestamp - Firestore timestamp
 * @returns {string} Formatted time string
 */
function formatDate(timestamp) {
    if (!timestamp) return 'Just now';
    
    const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
    const now = new Date();
    const diff = now - date;
    
    // Less than 1 minute
    if (diff < 60000) return 'Just now';
    // Less than 1 hour
    if (diff < 3600000) return `${Math.floor(diff / 60000)} min ago`;
    // Less than 1 day
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
    // Less than 1 week
    if (diff < 604800000) return `${Math.floor(diff / 86400000)} days ago`;
    
    // More than 1 week - show date
    return date.toLocaleDateString('en-US', { 
        month: 'short', 
        day: 'numeric',
        year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
    });
}

/**
 * Escape HTML to prevent XSS attacks
 * @param {string} text - Raw text to escape
 * @returns {string} Escaped HTML-safe string
 */
function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

/**
 * Debounce function to limit function execution rate
 * Useful for search and auto-save features
 * @param {Function} func - Function to debounce
 * @param {number} wait - Wait time in milliseconds
 * @returns {Function} Debounced function
 */
function debounce(func, wait) {
    let timeout;
    return function(...args) {
        clearTimeout(timeout);
        timeout = setTimeout(() => func.apply(this, args), wait);
    };
}

// ═══════════════════════════════════════════════════════════════════════════
// 4. AUTHENTICATION FUNCTIONS
// Handle user signup, login, logout, and session management
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Firebase Auth State Observer
 * Automatically called when user signs in or out
 */
auth.onAuthStateChanged(async (user) => {
    // Hide loading screen
    document.getElementById('loadingScreen').classList.add('hidden');
    
    if (user) {
        // User is signed in
        state.user = {
            id: user.uid,
            name: user.displayName || user.email.split('@')[0],
            email: user.email
        };
        
        // Show dashboard and load notes
        showDashboard();
        loadNotes();
        showToast(`Welcome back, ${state.user.name}! ☁️`, 'success');
    } else {
        // User is signed out
        state.user = null;
        showAuth();
    }
});

/**
 * Handle new user registration
 * @param {string} name - User's full name
 * @param {string} email - User's email
 * @param {string} password - User's password
 */
async function handleSignup(name, email, password) {
    try {
        // Create user in Firebase Auth
        const userCredential = await auth.createUserWithEmailAndPassword(email, password);
        
        // Update user profile with display name
        await userCredential.user.updateProfile({ displayName: name });
        
        // Create user document in Firestore for additional data
        await db.collection('users').doc(userCredential.user.uid).set({
            name: name,
            email: email,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        
        showToast('Account created successfully! ☁️', 'success');
    } catch (error) {
        throw formatFirebaseError(error);
    }
}

/**
 * Handle user login
 * @param {string} email - User's email
 * @param {string} password - User's password
 */
async function handleLogin(email, password) {
    try {
        await auth.signInWithEmailAndPassword(email, password);
        // Auth state observer will handle the rest
    } catch (error) {
        throw formatFirebaseError(error);
    }
}

/**
 * Handle user logout
 */
async function handleLogout() {
    // Unsubscribe from Firestore listener
    if (state.unsubscribe) {
        state.unsubscribe();
    }
    
    await auth.signOut();
    state.notes = [];
    showToast('Logged out successfully', 'success');
}

/**
 * Format Firebase error codes to user-friendly messages
 * @param {Error} error - Firebase error object
 * @returns {string} Human-readable error message
 */
function formatFirebaseError(error) {
    const messages = {
        'auth/email-already-in-use': 'This email is already registered',
        'auth/invalid-email': 'Please enter a valid email',
        'auth/weak-password': 'Password must be at least 6 characters',
        'auth/user-not-found': 'No account found with this email',
        'auth/wrong-password': 'Incorrect password',
        'auth/too-many-requests': 'Too many attempts. Please try again later',
        'auth/network-request-failed': 'Network error. Please check your connection'
    };
    return messages[error.code] || error.message;
}

// ═══════════════════════════════════════════════════════════════════════════
// 5. NOTES CRUD OPERATIONS
// Create, Read, Update, Delete operations for notes
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Load all notes for current user (real-time listener)
 * Uses Firestore onSnapshot for real-time updates
 */
function loadNotes() {
    state.unsubscribe = db.collection('notes')
        .where('userId', '==', state.user.id)
        .onSnapshot(
            (snapshot) => {
                // Convert Firestore documents to array
                state.notes = snapshot.docs.map(doc => ({
                    id: doc.id,
                    ...doc.data()
                }));
                
                // Sort on client-side (newest first)
                state.notes.sort((a, b) => {
                    const timeA = a.updatedAt?.toMillis?.() || 0;
                    const timeB = b.updatedAt?.toMillis?.() || 0;
                    return timeB - timeA;
                });
                
                // Update UI
                renderNotes();
                updateCategoryCounts();
            },
            (error) => {
                console.error('Firestore error:', error);
                showToast('Error loading notes', 'error');
            }
        );
}

/**
 * Create a new note
 * @param {Object} noteData - Note data object
 */
async function createNote(noteData) {
    const note = {
        userId: state.user.id,
        title: noteData.title,
        content: noteData.content,
        category: noteData.category,
        pinned: noteData.pinned,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };
    
    await db.collection('notes').add(note);
}

/**
 * Update an existing note
 * @param {string} noteId - ID of note to update
 * @param {Object} updates - Fields to update
 */
async function updateNote(noteId, updates) {
    updates.updatedAt = firebase.firestore.FieldValue.serverTimestamp();
    await db.collection('notes').doc(noteId).update(updates);
}

/**
 * Delete a note
 * @param {string} noteId - ID of note to delete
 */
async function deleteNote(noteId) {
    await db.collection('notes').doc(noteId).delete();
}

/**
 * Toggle pin status of a note
 * @param {string} noteId - ID of note to toggle
 */
async function togglePin(noteId) {
    const note = state.notes.find(n => n.id === noteId);
    if (note) {
        await updateNote(noteId, { pinned: !note.pinned });
        showToast(note.pinned ? 'Note unpinned' : 'Note pinned! 📌', 'success');
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// 6. UI RENDERING FUNCTIONS
// Functions to update the user interface
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Show authentication screen
 */
function showAuth() {
    document.getElementById('authSection').classList.add('active');
    document.getElementById('dashboard').classList.remove('active');
}

/**
 * Show main dashboard
 */
function showDashboard() {
    document.getElementById('authSection').classList.remove('active');
    document.getElementById('dashboard').classList.add('active');
    updateUserInfo();
}

/**
 * Update user information in sidebar
 */
function updateUserInfo() {
    if (!state.user) return;
    document.getElementById('userName').textContent = state.user.name;
    document.getElementById('userEmail').textContent = state.user.email;
    document.getElementById('userAvatar').textContent = state.user.name.charAt(0).toUpperCase();
}

/**
 * Render notes grid based on current filter and search query
 */
function renderNotes() {
    const grid = document.getElementById('notesGrid');
    const emptyState = document.getElementById('emptyState');
    
    let filtered = [...state.notes];
    
    // Apply category filter
    if (state.currentFilter !== 'all') {
        if (state.currentFilter === 'pinned') {
            filtered = filtered.filter(n => n.pinned);
        } else {
            filtered = filtered.filter(n => n.category === state.currentFilter);
        }
    }
    
    // Apply search filter
    if (state.searchQuery) {
        const query = state.searchQuery.toLowerCase();
        filtered = filtered.filter(n =>
            (n.title && n.title.toLowerCase().includes(query)) ||
            (n.content && n.content.toLowerCase().includes(query))
        );
    }
    
    // Sort: pinned notes first
    filtered.sort((a, b) => {
        if (a.pinned && !b.pinned) return -1;
        if (!a.pinned && b.pinned) return 1;
        return 0;
    });
    
    // Show empty state if no notes
    if (filtered.length === 0) {
        grid.innerHTML = '';
        emptyState.classList.add('show');
        return;
    }
    
    emptyState.classList.remove('show');
    
    // Render note cards
    grid.innerHTML = filtered.map((note, index) => `
        <div class="note-card ${note.pinned ? 'pinned' : ''}" 
             onclick="openNoteModal('${note.id}')"
             style="animation-delay: ${index * 0.05}s">
            <div class="note-header">
                <h3 class="note-title">${escapeHtml(note.title) || 'Untitled Note'}</h3>
                ${note.pinned ? '<span class="pin-indicator">📌</span>' : ''}
            </div>
            <p class="note-content">${escapeHtml(note.content) || 'No content'}</p>
            <div class="note-footer">
                <div class="note-meta">
                    <span class="note-category ${note.category}">${note.category}</span>
                    <span class="note-time">${formatDate(note.updatedAt)}</span>
                </div>
                <div class="note-actions">
                    <button class="note-action-btn pin" onclick="event.stopPropagation(); togglePin('${note.id}')" title="Toggle pin">
                        📌
                    </button>
                    <button class="note-action-btn delete" onclick="event.stopPropagation(); confirmDelete('${note.id}')" title="Delete note">
                        🗑️
                    </button>
                </div>
            </div>
        </div>
    `).join('');
}

/**
 * Update category counts in sidebar
 */
function updateCategoryCounts() {
    const counts = {
        all: state.notes.length,
        work: state.notes.filter(n => n.category === 'work').length,
        personal: state.notes.filter(n => n.category === 'personal').length,
        study: state.notes.filter(n => n.category === 'study').length,
        ideas: state.notes.filter(n => n.category === 'ideas').length,
        pinned: state.notes.filter(n => n.pinned).length
    };
    
    Object.entries(counts).forEach(([key, count]) => {
        const el = document.getElementById(`count${key.charAt(0).toUpperCase() + key.slice(1)}`);
        if (el) el.textContent = count;
    });
}

/**
 * Filter notes by category
 * @param {string} filter - Category to filter by
 */
function filterNotes(filter) {
    state.currentFilter = filter;
    
    // Update active state in navigation
    document.querySelectorAll('.nav-link').forEach(link => {
        link.classList.toggle('active', link.dataset.filter === filter);
    });
    
    // Update page title
    const titles = {
        all: '📋 All Notes',
        work: '🔴 Work Notes',
        personal: '🟢 Personal Notes',
        study: '🔵 Study Notes',
        ideas: '🟡 Ideas',
        pinned: '📌 Pinned Notes'
    };
    document.getElementById('pageTitle').textContent = titles[filter] || 'Notes';
    
    renderNotes();
    
    // Close sidebar on mobile
    if (window.innerWidth <= 768) {
        closeSidebar();
    }
}

/**
 * Search notes with debounce
 */
const searchNotes = debounce((query) => {
    state.searchQuery = query;
    renderNotes();
}, 300);

// ═══════════════════════════════════════════════════════════════════════════
// 7. MODAL FUNCTIONS
// Handle note creation/editing modal and delete confirmation
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Open note modal for creating or editing
 * @param {string|null} noteId - Note ID to edit, or null for new note
 */
function openNoteModal(noteId = null) {
    const modal = document.getElementById('noteModal');
    const title = document.getElementById('modalTitle');
    const noteTitle = document.getElementById('noteTitle');
    const noteContent = document.getElementById('noteContent');
    const noteCategory = document.getElementById('noteCategory');
    const notePinned = document.getElementById('notePinned');
    
    if (noteId) {
        // Edit existing note
        const note = state.notes.find(n => n.id === noteId);
        if (note) {
            state.editingNoteId = noteId;
            title.textContent = '✏️ Edit Note';
            noteTitle.value = note.title || '';
            noteContent.value = note.content || '';
            noteCategory.value = note.category;
            notePinned.checked = note.pinned;
        }
    } else {
        // Create new note
        state.editingNoteId = null;
        title.textContent = '✨ New Note';
        noteTitle.value = '';
        noteContent.value = '';
        noteCategory.value = 'personal';
        notePinned.checked = false;
    }
    
    modal.classList.add('active');
    noteTitle.focus();
}

/**
 * Close note modal
 */
function closeNoteModal() {
    document.getElementById('noteModal').classList.remove('active');
    state.editingNoteId = null;
}

/**
 * Save note (create or update)
 */
async function saveNote() {
    const title = document.getElementById('noteTitle').value.trim();
    const content = document.getElementById('noteContent').value.trim();
    const category = document.getElementById('noteCategory').value;
    const pinned = document.getElementById('notePinned').checked;
    
    // Validate
    if (!title && !content) {
        showToast('Please add a title or content', 'error');
        return;
    }
    
    const btn = document.getElementById('saveNoteBtn');
    btn.disabled = true;
    btn.textContent = 'Saving...';
    
    try {
        if (state.editingNoteId) {
            await updateNote(state.editingNoteId, { title, content, category, pinned });
            showToast('Note updated! ☁️', 'success');
        } else {
            await createNote({ title, content, category, pinned });
            showToast('Note created! ☁️', 'success');
        }
        closeNoteModal();
    } catch (error) {
        console.error('Save error:', error);
        showToast('Failed to save note', 'error');
    } finally {
        btn.disabled = false;
        btn.textContent = '💾 Save Note';
    }
}

/**
 * Auto-save functionality with debounce
 */
const autoSave = debounce(async () => {
    if (!state.editingNoteId) return;
    
    const title = document.getElementById('noteTitle').value.trim();
    const content = document.getElementById('noteContent').value.trim();
    const category = document.getElementById('noteCategory').value;
    const pinned = document.getElementById('notePinned').checked;
    
    try {
        await updateNote(state.editingNoteId, { title, content, category, pinned });
        const status = document.getElementById('autoSaveStatus');
        status.classList.remove('hidden');
        setTimeout(() => status.classList.add('hidden'), 2000);
    } catch (error) {
        console.error('Auto-save error:', error);
    }
}, 1500);

/**
 * Show delete confirmation modal
 * @param {string} noteId - ID of note to delete
 */
function confirmDelete(noteId) {
    state.noteToDelete = noteId;
    document.getElementById('deleteModal').classList.add('active');
}

/**
 * Close delete confirmation modal
 */
function closeDeleteModal() {
    document.getElementById('deleteModal').classList.remove('active');
    state.noteToDelete = null;
}

/**
 * Handle note deletion after confirmation
 */
async function handleDelete() {
    if (!state.noteToDelete) return;
    
    const btn = document.getElementById('confirmDeleteBtn');
    btn.disabled = true;
    btn.textContent = 'Deleting...';
    
    try {
        await deleteNote(state.noteToDelete);
        closeDeleteModal();
        showToast('Note deleted', 'success');
    } catch (error) {
        console.error('Delete error:', error);
        showToast('Failed to delete', 'error');
    } finally {
        btn.disabled = false;
        btn.textContent = '🗑️ Delete';
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// 8. SIDEBAR & THEME FUNCTIONS
// Handle sidebar toggle and dark mode
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Toggle sidebar visibility (mobile)
 */
function toggleSidebar() {
    document.getElementById('sidebar').classList.toggle('open');
    document.getElementById('sidebarBackdrop').classList.toggle('active');
}

/**
 * Close sidebar (mobile)
 */
function closeSidebar() {
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebarBackdrop').classList.remove('active');
}

/**
 * Toggle dark/light theme
 */
function toggleTheme() {
    state.isDarkMode = !state.isDarkMode;
    document.documentElement.setAttribute('data-theme', state.isDarkMode ? 'dark' : 'light');
    document.getElementById('themeToggle').classList.toggle('active', state.isDarkMode);
    localStorage.setItem('notesVault_theme', state.isDarkMode ? 'dark' : 'light');
}

/**
 * Load saved theme preference
 */
function loadTheme() {
    const saved = localStorage.getItem('notesVault_theme');
    state.isDarkMode = saved === 'dark';
    document.documentElement.setAttribute('data-theme', state.isDarkMode ? 'dark' : 'light');
    document.getElementById('themeToggle').classList.toggle('active', state.isDarkMode);
}

// ═══════════════════════════════════════════════════════════════════════════
// 9. FORM VALIDATION
// Validate user input before submission
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Validate auth form fields
 * @param {string} type - Form type: 'signup' or 'login'
 * @returns {boolean} Whether form is valid
 */
function validateForm(type) {
    let isValid = true;
    const errors = {};
    
    if (type === 'signup') {
        const name = document.getElementById('signupName').value.trim();
        const email = document.getElementById('signupEmail').value.trim();
        const password = document.getElementById('signupPassword').value;
        
        if (!name) {
            errors.signupName = 'Name is required';
            isValid = false;
        }
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            errors.signupEmail = 'Valid email is required';
            isValid = false;
        }
        if (password.length < 6) {
            errors.signupPassword = 'Password must be at least 6 characters';
            isValid = false;
        }
    } else {
        const email = document.getElementById('loginEmail').value.trim();
        const password = document.getElementById('loginPassword').value;
        
        if (!email) {
            errors.loginEmail = 'Email is required';
            isValid = false;
        }
        if (!password) {
            errors.loginPassword = 'Password is required';
            isValid = false;
        }
    }
    
    // Clear previous errors
    document.querySelectorAll('.form-error').forEach(el => el.classList.remove('show'));
    document.querySelectorAll('.form-input').forEach(el => el.classList.remove('error'));
    
    // Show errors
    Object.entries(errors).forEach(([field, message]) => {
        const errorEl = document.getElementById(`${field}Error`);
        const inputEl = document.getElementById(field);
        if (errorEl) {
            errorEl.textContent = message;
            errorEl.classList.add('show');
        }
        if (inputEl) {
            inputEl.classList.add('error');
        }
    });
    
    return isValid;
}

/**
 * Show alert message in auth section
 * @param {string} message - Message to display
 * @param {string} type - Alert type: 'error' or 'success'
 */
function showAlert(message, type) {
    const alert = document.getElementById('authAlert');
    alert.className = `alert alert-${type} show`;
    alert.querySelector('.alert-icon').textContent = type === 'error' ? '⚠️' : '✅';
    alert.querySelector('.alert-message').textContent = message;
    setTimeout(() => alert.classList.remove('show'), 5000);
}

// ═══════════════════════════════════════════════════════════════════════════
// 10. EVENT LISTENERS
// Set up all event handlers
// ═══════════════════════════════════════════════════════════════════════════

function setupEventListeners() {
    // ─────────────────────────────────────────
    // AUTH FORM SWITCHING
    // ─────────────────────────────────────────
    document.getElementById('showSignupLink').addEventListener('click', (e) => {
        e.preventDefault();
        document.getElementById('loginForm').style.display = 'none';
        document.getElementById('signupForm').style.display = 'flex';
        document.getElementById('authAlert').classList.remove('show');
    });
    
    document.getElementById('showLoginLink').addEventListener('click', (e) => {
        e.preventDefault();
        document.getElementById('signupForm').style.display = 'none';
        document.getElementById('loginForm').style.display = 'flex';
        document.getElementById('authAlert').classList.remove('show');
    });
    
    // ─────────────────────────────────────────
    // SIGNUP FORM SUBMISSION
    // ─────────────────────────────────────────
    document.getElementById('signupForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!validateForm('signup')) return;
        
        const name = document.getElementById('signupName').value.trim();
        const email = document.getElementById('signupEmail').value.trim();
        const password = document.getElementById('signupPassword').value;
        
        const btn = document.getElementById('signupBtn');
        btn.disabled = true;
        btn.innerHTML = '⏳ Creating account...';
        
        try {
            await handleSignup(name, email, password);
        } catch (error) {
            showAlert(error, 'error');
        } finally {
            btn.disabled = false;
            btn.innerHTML = '✨ Create Free Account';
        }
    });
    
    // ─────────────────────────────────────────
    // LOGIN FORM SUBMISSION
    // ─────────────────────────────────────────
    document.getElementById('loginForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!validateForm('login')) return;
        
        const email = document.getElementById('loginEmail').value.trim();
        const password = document.getElementById('loginPassword').value;
        
        const btn = document.getElementById('loginBtn');
        btn.disabled = true;
        btn.innerHTML = '⏳ Signing in...';
        
        try {
            await handleLogin(email, password);
        } catch (error) {
            showAlert(error, 'error');
        } finally {
            btn.disabled = false;
            btn.innerHTML = '🚀 Sign In';
        }
    });
    
    // ─────────────────────────────────────────
    // PASSWORD VISIBILITY TOGGLE
    // ─────────────────────────────────────────
    document.querySelectorAll('.password-toggle').forEach(btn => {
        btn.addEventListener('click', () => {
            const input = document.getElementById(btn.dataset.target);
            const isPassword = input.type === 'password';
            input.type = isPassword ? 'text' : 'password';
            btn.textContent = isPassword ? '🙈' : '👁️';
        });
    });
    
    // ─────────────────────────────────────────
    // LOGOUT
    // ─────────────────────────────────────────
    document.getElementById('logoutBtn').addEventListener('click', handleLogout);
    
    // ─────────────────────────────────────────
    // NAVIGATION FILTERS
    // ─────────────────────────────────────────
    document.querySelectorAll('.nav-link[data-filter]').forEach(link => {
        link.addEventListener('click', () => filterNotes(link.dataset.filter));
    });
    
    // ─────────────────────────────────────────
    // SEARCH
    // ─────────────────────────────────────────
    document.getElementById('searchInput').addEventListener('input', (e) => {
        searchNotes(e.target.value);
    });
    
    // ─────────────────────────────────────────
    // FLOATING ACTION BUTTON & EMPTY STATE
    // ─────────────────────────────────────────
    document.getElementById('fabBtn').addEventListener('click', () => openNoteModal());
    document.getElementById('emptyCreateBtn').addEventListener('click', () => openNoteModal());
    
    // ─────────────────────────────────────────
    // NOTE MODAL
    // ─────────────────────────────────────────
    document.getElementById('modalClose').addEventListener('click', closeNoteModal);
    document.getElementById('cancelNoteBtn').addEventListener('click', closeNoteModal);
    document.getElementById('saveNoteBtn').addEventListener('click', saveNote);
    document.getElementById('noteModal').addEventListener('click', (e) => {
        if (e.target.id === 'noteModal') closeNoteModal();
    });
    
    // Auto-save on input (for existing notes)
    document.getElementById('noteTitle').addEventListener('input', autoSave);
    document.getElementById('noteContent').addEventListener('input', autoSave);
    
    // ─────────────────────────────────────────
    // DELETE MODAL
    // ─────────────────────────────────────────
    document.getElementById('cancelDeleteBtn').addEventListener('click', closeDeleteModal);
    document.getElementById('confirmDeleteBtn').addEventListener('click', handleDelete);
    document.getElementById('deleteModal').addEventListener('click', (e) => {
        if (e.target.id === 'deleteModal') closeDeleteModal();
    });
    
    // ─────────────────────────────────────────
    // SIDEBAR (MOBILE)
    // ─────────────────────────────────────────
    document.getElementById('mobileMenuBtn').addEventListener('click', toggleSidebar);
    document.getElementById('sidebarBackdrop').addEventListener('click', closeSidebar);
    
    // ─────────────────────────────────────────
    // THEME TOGGLE
    // ─────────────────────────────────────────
    document.getElementById('themeToggle').addEventListener('click', toggleTheme);
    
    // ─────────────────────────────────────────
    // KEYBOARD SHORTCUTS
    // ─────────────────────────────────────────
    document.addEventListener('keydown', (e) => {
        // Escape to close modals
        if (e.key === 'Escape') {
            closeNoteModal();
            closeDeleteModal();
            closeSidebar();
        }
        
        // Ctrl/Cmd + N for new note
        if ((e.ctrlKey || e.metaKey) && e.key === 'n' && state.user) {
            e.preventDefault();
            openNoteModal();
        }
    });
    
    // ─────────────────────────────────────────
    // ONLINE/OFFLINE STATUS
    // ─────────────────────────────────────────
    window.addEventListener('online', () => {
        state.isOnline = true;
        const status = document.getElementById('connectionStatus');
        status.className = 'connection-status online show';
        status.textContent = '✅ Back online - syncing your notes...';
        setTimeout(() => status.classList.remove('show'), 3000);
    });
    
    window.addEventListener('offline', () => {
        state.isOnline = false;
        const status = document.getElementById('connectionStatus');
        status.className = 'connection-status offline show';
        status.textContent = '⚠️ You are offline - changes will sync when connected';
    });
}

// ═══════════════════════════════════════════════════════════════════════════
// 11. INITIALIZE APPLICATION
// Entry point - runs when DOM is ready
// ═══════════════════════════════════════════════════════════════════════════

document.addEventListener('DOMContentLoaded', () => {
    // Load saved theme preference
    loadTheme();
    
    // Set up all event listeners
    setupEventListeners();
    
    console.log('🚀 NotesVault Pro initialized successfully!');
});
