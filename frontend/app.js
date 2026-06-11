// ============================================================================
// SAPS iLodge - Frontend Database Connector
// Replaces localStorage with API calls to the backend
// ============================================================================

// ----------------------------------------------------------------------------
// API Client Configuration
// ----------------------------------------------------------------------------
const API_BASE_URL = 'http://localhost:3001/api';
let authToken = localStorage.getItem('saps_token');
let currentUser = JSON.parse(localStorage.getItem('saps_user') || 'null');

// Helper function for API calls
async function apiCall(endpoint, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers,
  };

  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  if (response.status === 401) {
    // Token expired or invalid
    logout();
    throw new Error('Session expired. Please login again.');
  }

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'API request failed');
  }
  return data;
}

// ----------------------------------------------------------------------------
// Authentication Functions
// ----------------------------------------------------------------------------
async function apiLogin(email, password, role) {
  const data = await apiCall('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password, role }),
  });

  authToken = data.token;
  currentUser = data.user;
  localStorage.setItem('saps_token', authToken);
  localStorage.setItem('saps_user', JSON.stringify(currentUser));
  return data;
}

async function apiRegister(fullName, email, password, role, idNumber = null, phoneNumber = null, stationId = null) {
  return await apiCall('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ fullName, email, password, role, idNumber, phoneNumber, stationId }),
  });
}

function logout() {
  authToken = null;
  currentUser = null;
  localStorage.removeItem('saps_token');
  localStorage.removeItem('saps_user');
}

// ----------------------------------------------------------------------------
// Ticket Functions
// ----------------------------------------------------------------------------
async function apiGetTickets() {
  return await apiCall('/tickets');
}

async function apiCreateTicket(stationId, description, priority = 'Medium') {
  return await apiCall('/tickets', {
    method: 'POST',
    body: JSON.stringify({ stationId, description, priority }),
  });
}

async function apiUpdateTicketStatus(ticketNumber, status) {
  return await apiCall(`/tickets/${ticketNumber}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

async function apiAddComment(ticketNumber, comment, isInternal = false) {
  return await apiCall(`/tickets/${ticketNumber}/comments`, {
    method: 'POST',
    body: JSON.stringify({ comment, isInternal }),
  });
}

// ----------------------------------------------------------------------------
// Admin Functions
// ----------------------------------------------------------------------------
async function apiGetUsers() {
  return await apiCall('/admin/users');
}

async function apiDeleteUser(userId) {
  return await apiCall(`/admin/users/${userId}`, { method: 'DELETE' });
}

async function apiGetDashboardStats() {
  return await apiCall('/dashboard/stats');
}

// ----------------------------------------------------------------------------
// Master Data Functions
// ----------------------------------------------------------------------------
async function apiGetStations() {
  const cached = localStorage.getItem('saps_stations');
  const cacheTime = localStorage.getItem('saps_stations_time');

  if (cached && cacheTime && Date.now() - parseInt(cacheTime) < 3600000) {
    return JSON.parse(cached);
  }

  const stations = await apiCall('/stations');
  localStorage.setItem('saps_stations', JSON.stringify(stations));
  localStorage.setItem('saps_stations_time', Date.now().toString());
  return stations;
}

// ----------------------------------------------------------------------------
// Database Service (Unified Interface)
// ----------------------------------------------------------------------------
const DB_SERVICE = {
  login: apiLogin,
  register: apiRegister,
  logout: logout,
  isAuthenticated: () => !!authToken,
  getCurrentUser: () => currentUser,

  getTickets: apiGetTickets,
  createTicket: apiCreateTicket,
  updateTicketStatus: apiUpdateTicketStatus,
  addComment: apiAddComment,

  getUsers: apiGetUsers,
  deleteUser: apiDeleteUser,
  getDashboardStats: apiGetDashboardStats,

  getStations: apiGetStations,

  async getStationName(stationId) {
    const stations = await this.getStations();
    const station = stations.find((s) => s.id === stationId);
    return station ? station.station_name : 'Unknown Station';
  },
};

// ============================================================================
// UI State and Rendering
// ============================================================================

const POLICE_STATIONS = [
  'Soweto SAPS',
  'Pretoria Central SAPS',
  'Johannesburg Central SAPS',
  'Cape Town Central SAPS',
  'Durban Central SAPS',
  'Port Elizabeth SAPS',
  'Bloemfontein SAPS',
  'Mthatha SAPS',
  'Nelspruit SAPS',
  'Kimberley SAPS',
  'Polokwane SAPS',
  'Rustenburg SAPS',
  'George SAPS',
  'Vereeniging SAPS',
  "Mitchells Plain SAPS",
  'Soshanguve SAPS',
  'Tembisa SAPS',
];

const STATUS = { PENDING: 'Pending', IN_PROGRESS: 'In Progress', RESOLVED: 'Resolved', CLOSED: 'Closed' };

let showLogin = true;
let activeRole = 'external';
let citizenActiveTab = 'lodge';
let citizenStatusTab = 'all';
let staffActiveTab = 'lodge';
let staffStatusTab = 'all';
let adminActiveTab = 'tickets';
let openTicketTabs = new Set();

const app = document.getElementById('app');

function showLoading(msg = 'Loading…') {
  const ov = document.getElementById('loadingOverlay');
  if (ov) {
    ov.querySelector('p').textContent = msg;
    ov.style.display = 'flex';
  }
}

function hideLoading() {
  const ov = document.getElementById('loadingOverlay');
  if (ov) ov.style.display = 'none';
}

function statusClass(s) {
  const classes = {
    Pending: 'status-Pending',
    'In Progress': 'status-InProgress',
    Resolved: 'status-Resolved',
    Closed: 'status-Closed',
  };
  return classes[s] || 'status-Pending';
}

function statusEmoji(s) {
  const emojis = { Pending: '⏳', 'In Progress': '🔵', Resolved: '✅', Closed: '🔒' };
  return emojis[s] || '⏳';
}

function nextActions(s) {
  if (s === STATUS.PENDING)
    return [{ label: 'Open Ticket', next: STATUS.IN_PROGRESS, cls: 'btn-open' }];
  if (s === STATUS.IN_PROGRESS)
    return [
      { label: 'Mark Resolved', next: STATUS.RESOLVED, cls: 'btn-resolve' },
      { label: 'Close Ticket', next: STATUS.CLOSED, cls: 'btn-close-ticket' },
    ];
  if (s === STATUS.RESOLVED)
    return [{ label: 'Close Ticket', next: STATUS.CLOSED, cls: 'btn-close-ticket' }];
  return [];
}

function eyeSVG(visible) {
  return visible
    ? `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
}

function chevronSVG() {
  return `<svg class="chevron" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>`;
}

function avatarLetter(name) {
  return (name || '?')[0].toUpperCase();
}

function roleColor(role) {
  const colors = { admin: '#7c3aed', staff: '#1e3a3a', external: '#10b981' };
  return colors[role] || '#64748b';
}

function roleLabel(role) {
  const labels = { admin: 'Admin', staff: 'Staff', external: 'Citizen' };
  return labels[role] || role;
}

function statusCounts(tickets) {
  return {
    all: tickets.length,
    pending: tickets.filter((t) => t.status === STATUS.PENDING).length,
    inProgress: tickets.filter((t) => t.status === STATUS.IN_PROGRESS).length,
    resolved: tickets.filter((t) => t.status === STATUS.RESOLVED).length,
    closed: tickets.filter((t) => t.status === STATUS.CLOSED).length,
  };
}

function buildStatusTabs(counts, activeTab, setter) {
  const tabs = [
    { key: 'all', label: 'All', emoji: '📋', count: counts.all },
    { key: 'pending', label: 'Pending', emoji: '⏳', count: counts.pending },
    { key: 'inProgress', label: 'In Progress', emoji: '🔵', count: counts.inProgress },
    { key: 'resolved', label: 'Resolved', emoji: '✅', count: counts.resolved },
    { key: 'closed', label: 'Closed', emoji: '🔒', count: counts.closed },
  ];
  return tabs
    .map(
      (t) => `
        <button class="sub-tab ${activeTab === t.key ? 'sub-tab-active' : ''}" onclick="${setter}('${t.key}')">
            ${t.emoji} ${t.label} <span class="sub-tab-count">${t.count}</span>
        </button>`
    )
    .join('');
}

function userProfileCard(user, ticketCount) {
  const rc = roleColor(user.role);
  return `
        <div class="user-profile-card">
            <div class="user-avatar">${avatarLetter(user.name)}</div>
            <div class="user-info">
                <div class="user-name">${user.name}</div>
                <div class="user-meta"><span style="background:${rc}40;color:${rc};padding:2px 8px;border-radius:10px;font-size:0.72rem;font-weight:700;">${roleLabel(user.role)}</span> &nbsp;•&nbsp; ${ticketCount} ticket${ticketCount !== 1 ? 's' : ''}</div>
                <div class="user-id">ID: ${user.id}</div>
            </div>
            <div class="db-indicator"><span class="db-dot"></span>DB Synced</div>
        </div>`;
}

function displaySimpleTickets(tickets, containerId) {
  const c = document.getElementById(containerId);
  if (!c) return;
  if (tickets.length === 0) {
    c.innerHTML = '<div style="text-align:center;padding:40px;color:#64748b;">No tickets found.</div>';
    return;
  }
  c.innerHTML = tickets
    .map((t) => {
      const priColor =
        t.priority === 'High'
          ? '#fee2e2;color:#b91c1c'
          : t.priority === 'Medium'
          ? '#fff3e3;color:#ea6c00'
          : '#d1fae5;color:#065f46';
      return `
        <div class="ticket-item priority-${t.priority}">
            <div class="ticket-item-header">
                <span class="ticket-id">🎫 ${t.ticket_number}</span>
                <span class="priority-pill" style="background:${priColor}">${t.priority}</span>
                <span class="status-pill ${statusClass(t.status)}">${statusEmoji(t.status)} ${t.status}</span>
            </div>
            <div style="font-size:0.9rem;display:grid;gap:6px;">
                <div><strong>📍 Station:</strong> ${t.station_name}</div>
                <div><strong>📂 Department:</strong> ${t.department_name}</div>
                <div><strong>📝 Issue:</strong> ${t.description.substring(0, 120)}${t.description.length > 120 ? '...' : ''}</div>
                <div><strong>🤖 AI:</strong> ${t.ai_reason || 'Keyword matched'}</div>
                <div style="font-size:0.75rem;color:#64748b;">📅 ${new Date(t.opened_at).toLocaleString('en-ZA')}</div>
            </div>
        </div>`;
    })
    .join('');
}

function applyAndDisplay(allTickets, statusTab, searchInputId, listId) {
  const statusMap = {
    pending: STATUS.PENDING,
    inProgress: STATUS.IN_PROGRESS,
    resolved: STATUS.RESOLVED,
    closed: STATUS.CLOSED,
  };
  const filter = (t) => {
    const q = (document.getElementById(searchInputId)?.value || '').toLowerCase();
    const matchQ =
      !q ||
      [t.ticket_number, t.station_name, t.description, t.department_name].some((v) =>
        (v || '').toLowerCase().includes(q)
      );
    const matchS = statusTab === 'all' || t.status === statusMap[statusTab];
    return matchQ && matchS;
  };
  displaySimpleTickets(allTickets.filter(filter), listId);
  document.getElementById(searchInputId)?.addEventListener('input', () => {
    displaySimpleTickets(allTickets.filter(filter), listId);
  });
}

// Render Functions
function renderAuth() {
  app.innerHTML = `
        <div class="role-selector">
            <button class="role-btn ${activeRole === 'external' ? 'active' : ''}" onclick="window.setRole('external')">👤 Citizen</button>
            <button class="role-btn ${activeRole === 'staff' ? 'active' : ''}" onclick="window.setRole('staff')">👮 Staff</button>
            <button class="role-btn ${activeRole === 'admin' ? 'active' : ''}" onclick="window.setRole('admin')">🔑 Admin</button>
        </div>
        <div class="auth-grid">
            <div class="card ${showLogin ? '' : 'hidden'}">
                <h2 style="margin-bottom:24px;">🔐 Login</h2>
                <div class="form-group"><input type="email" id="loginEmail" placeholder="Email address"></div>
                <div class="form-group">
                    <div class="password-wrapper">
                        <input type="password" id="loginPassword" placeholder="Password">
                        <button class="eye-btn" id="eyeLogin" onclick="window.togglePwd('loginPassword','eyeLogin')" type="button">${eyeSVG(false)}</button>
                    </div>
                </div>
                <button class="btn btn-primary" onclick="window.handleLogin()">Sign In</button>
                ${activeRole !== 'admin' ? `<div class="toggle-link"><a onclick="window.toggleAuth()">Don't have an account? Create one →</a></div>` : ''}
                <div id="loginMsg"></div>
            </div>
            <div class="card ${!showLogin ? '' : 'hidden'}">
                <h2 style="margin-bottom:24px;">📝 Create Account</h2>
                <div class="form-group"><input type="text"  id="signupName"     placeholder="Full Name"></div>
                <div class="form-group"><input type="email" id="signupEmail"    placeholder="Email address"></div>
                <div class="form-group">
                    <div class="password-wrapper">
                        <input type="password" id="signupPassword" placeholder="Password">
                        <button class="eye-btn" id="eyeSignup" onclick="window.togglePwd('signupPassword','eyeSignup')" type="button">${eyeSVG(false)}</button>
                    </div>
                </div>
                <button class="btn btn-secondary" onclick="window.handleSignup()">Create Account</button>
                <div class="toggle-link"><a onclick="window.toggleAuth()">← Back to Login</a></div>
                <div id="signupMsg"></div>
            </div>
        </div>
        <div class="card" style="background:#f8fafc;margin-top:16px;">
            <p style="text-align:center;color:#64748b;font-size:0.85rem;">
                <strong>Demo Credentials:</strong><br>
                Citizen: citizen@example.com / citizen123 &nbsp;|&nbsp;
                Staff: staff@saps.gov.za / staff123 &nbsp;|&nbsp;
                Admin: admin@saps.gov.za / admin123
            </p>
        </div>`;
}

async function renderExternalDashboard() {
  const tickets = await DB_SERVICE.getTickets();
  const myTickets = tickets.filter((t) => t.user_id === currentUser.id);
  app.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:24px;flex-wrap:wrap;gap:12px;">
            <h2>👋 Welcome, ${currentUser.name}</h2>
            <button class="btn btn-outline btn-small" onclick="window.logout()" style="width:auto;">🚪 Logout</button>
        </div>
        ${userProfileCard(currentUser, myTickets.length)}
        <div class="tabs">
            <button class="tab ${citizenActiveTab === 'lodge' ? 'active' : ''}" onclick="window.setCitizenTab('lodge')">📢 Lodge Complaint</button>
            <button class="tab ${citizenActiveTab === 'mytickets' ? 'active' : ''}" onclick="window.setCitizenTab('mytickets')">📋 My Tickets (${myTickets.length})</button>
        </div>
        <div id="citizenContent"></div>`;
  if (citizenActiveTab === 'lodge') {
    renderCitizenLodgeForm();
  } else {
    renderCitizenMyTickets();
  }
}

function renderCitizenLodgeForm() {
  const c = document.getElementById('citizenContent');
  if (!c) return;
  c.innerHTML = `
        <div class="card">
            <h3 style="margin-bottom:20px;">📢 Lodge New Complaint</h3>
            <div class="form-group">
                <label>Police Station</label>
                <select id="stationSelect">${POLICE_STATIONS.map((s) => `<option>${s}</option>`).join('')}</select>
            </div>
            <div class="form-group">
                <label>Complaint Description</label>
                <textarea id="complaintDesc" placeholder="Describe your issue in detail..."></textarea>
            </div>
            <div class="form-group">
                <label>Priority</label>
                <select id="prioritySelect">
                    <option value="High">High 🔴</option>
                    <option value="Medium">Medium 🟡</option>
                    <option value="Low">Low 🟢</option>
                </select>
            </div>
            <button class="btn btn-primary" onclick="window.submitTicket()">✅ Submit Ticket</button>
            <div id="ticketMsg"></div>
        </div>`;
}

async function renderCitizenMyTickets() {
  const c = document.getElementById('citizenContent');
  if (!c) return;
  const tickets = await DB_SERVICE.getTickets();
  const myTickets = tickets.filter((t) => t.user_id === currentUser.id);
  const counts = statusCounts(myTickets);
  c.innerHTML = `
        <div class="sub-tabs">${buildStatusTabs(counts, citizenStatusTab, 'window.setCitizenStatusTab')}</div>
        <div class="ticket-section" style="margin-top:0;">
            <div class="search-bar">
                <input type="text" id="citizenSearch" placeholder="🔍 Search tickets...">
                <button class="btn btn-outline btn-small" onclick="window.renderCitizenMyTickets()" style="width:auto;">Clear</button>
            </div>
            <div id="citizenTicketList" class="ticket-list"></div>
        </div>`;
  applyAndDisplay(myTickets, citizenStatusTab, 'citizenSearch', 'citizenTicketList');
}

async function renderStaffDashboard() {
  const tickets = await DB_SERVICE.getTickets();
  const myTickets = tickets.filter((t) => t.user_id === currentUser.id);
  app.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:24px;flex-wrap:wrap;gap:12px;">
            <h2>👮 Staff Dashboard — ${currentUser.name}</h2>
            <button class="btn btn-outline btn-small" onclick="window.logout()" style="width:auto;">🚪 Logout</button>
        </div>
        ${userProfileCard(currentUser, myTickets.length)}
        <div class="tabs">
            <button class="tab ${staffActiveTab === 'lodge' ? 'active' : ''}" onclick="window.setStaffTab('lodge')">📝 Lodge New Ticket</button>
            <button class="tab ${staffActiveTab === 'mytickets' ? 'active' : ''}" onclick="window.setStaffTab('mytickets')">📋 My Tickets (${myTickets.length})</button>
        </div>
        <div id="staffContent"></div>`;
  if (staffActiveTab === 'lodge') {
    renderStaffLodgeForm();
  } else {
    renderStaffMyTickets();
  }
}

function renderStaffLodgeForm() {
  const c = document.getElementById('staffContent');
  if (!c) return;
  c.innerHTML = `
        <div class="card">
            <h3 style="margin-bottom:20px;">📝 Lodge Ticket as Staff Member</h3>
            <div class="form-group">
                <label>Police Station</label>
                <select id="staffStationSelect">${POLICE_STATIONS.map((s) => `<option>${s}</option>`).join('')}</select>
            </div>
            <div class="form-group">
                <label>Complaint Description</label>
                <textarea id="staffComplaintDesc" rows="4" placeholder="Describe the issue in detail..."></textarea>
            </div>
            <div class="form-group">
                <label>Priority</label>
                <select id="staffPrioritySelect">
                    <option value="High">High 🔴</option>
                    <option value="Medium">Medium 🟡</option>
                    <option value="Low">Low 🟢</option>
                </select>
            </div>
            <button class="btn btn-primary" onclick="window.submitStaffTicket()">✅ Submit Ticket</button>
            <div id="staffTicketMsg"></div>
        </div>`;
}

async function renderStaffMyTickets() {
  const c = document.getElementById('staffContent');
  if (!c) return;
  const tickets = await DB_SERVICE.getTickets();
  const myTickets = tickets.filter((t) => t.user_id === currentUser.id);
  const counts = statusCounts(myTickets);
  c.innerHTML = `
        <div class="sub-tabs">${buildStatusTabs(counts, staffStatusTab, 'window.setStaffStatusTab')}</div>
        <div class="ticket-section" style="margin-top:0;">
            <div class="search-bar">
                <input type="text" id="staffMySearch" placeholder="🔍 Search my tickets...">
                <button class="btn btn-outline btn-small" onclick="window.renderStaffMyTickets()" style="width:auto;">Clear</button>
            </div>
            <div id="staffMyTicketList" class="ticket-list"></div>
        </div>`;
  applyAndDisplay(myTickets, staffStatusTab, 'staffMySearch', 'staffMyTicketList');
}

async function renderAdminDashboard() {
  try {
    const stats = await DB_SERVICE.getDashboardStats();
    const tickets = await DB_SERVICE.getTickets();

    app.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:24px;flex-wrap:wrap;gap:12px;">
                <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
                    <h2>🔑 Admin Dashboard</h2>
                    <span class="admin-header-badge">Supervisor</span>
                    <span class="db-indicator"><span class="db-dot"></span>Live Database</span>
                </div>
                <button class="btn btn-outline btn-small" onclick="window.logout()" style="width:auto;">🚪 Logout</button>
            </div>
            ${userProfileCard(currentUser, stats.stats.total_tickets)}
            <div class="stats-grid">
                <div class="stat-card admin-stat">  <div class="stat-number">${stats.stats.total_tickets}</div>      <div class="stat-label">Total Tickets</div></div>
                <div class="stat-card pending-stat"> <div class="stat-number">${stats.stats.pending}</div>    <div class="stat-label">⏳ Pending</div></div>
                <div class="stat-card progress-stat"><div class="stat-number">${stats.stats.in_progress}</div> <div class="stat-label">🔵 In Progress</div></div>
                <div class="stat-card resolved-stat"><div class="stat-number">${stats.stats.resolved}</div>   <div class="stat-label">✅ Resolved</div></div>
                <div class="stat-card">              <div class="stat-number">${stats.stats.closed}</div>     <div class="stat-label">🔒 Closed</div></div>
            </div>
            <div class="stats-grid" style="margin-bottom:24px;">
                <div class="stat-card" style="background:linear-gradient(135deg,#0f172a,#1e293b);">
                    <div class="stat-number">${stats.stats.avg_resolution_hours || 0}</div>
                    <div class="stat-label">Avg Resolution (Hours)</div>
                </div>
                ${stats.departmentStats.map((d) => `
                    <div class="stat-card" style="background:linear-gradient(135deg,#2d3748,#1a202c);">
                        <div class="stat-number">${d.closure_rate || 0}%</div>
                        <div class="stat-label">${d.dept_name} Closure Rate</div>
                    </div>
                `).join('')}
            </div>
            <div class="tabs">
                <button class="tab admin-tab ${adminActiveTab === 'tickets' ? 'active' : ''}" onclick="window.setAdminTab('tickets')">🎟️ All Tickets</button>
                <button class="tab admin-tab ${adminActiveTab === 'users' ? 'active' : ''}" onclick="window.setAdminTab('users')">👥 Manage Users</button>
            </div>
            <div id="adminContent"></div>`;

    if (adminActiveTab === 'tickets') {
      renderAdminTickets(tickets);
    } else {
      renderAdminUsers();
    }
  } catch (error) {
    console.error('Failed to load admin dashboard:', error);
    app.innerHTML = `<div class="alert alert-error">Failed to load dashboard: ${error.message}</div>`;
  }
}

function renderAdminTickets(tickets) {
  const c = document.getElementById('adminContent');
  if (!c) return;
  c.innerHTML = `
        <div class="ticket-section" style="margin-top:0;">
            <div class="search-bar">
                <input type="text" id="adminSearch" placeholder="🔍 Search by ID, station, department, person...">
                <select id="adminStatusFilter">
                    <option value="">All Statuses</option>
                    <option>Pending</option>
                    <option>In Progress</option>
                    <option>Resolved</option>
                    <option>Closed</option>
                </select>
                <button class="btn btn-outline btn-small" onclick="window.clearAdminSearch()" style="width:auto;">Clear</button>
            </div>
            <div id="adminTicketList" class="ticket-accordion"></div>
        </div>`;
  displayAdminTickets(tickets);

  const applyFilter = () => {
    const q = document.getElementById('adminSearch').value.toLowerCase();
    const st = document.getElementById('adminStatusFilter').value;
    displayAdminTickets(
      tickets.filter(
        (t) =>
          (!q ||
            [t.ticket_number, t.station_name, t.department_name, t.full_name, t.description].some((v) =>
              (v || '').toLowerCase().includes(q)
            )) && (!st || t.status === st)
      )
    );
  };
  document.getElementById('adminSearch').addEventListener('input', applyFilter);
  document.getElementById('adminStatusFilter').addEventListener('change', applyFilter);
}

function displayAdminTickets(tickets) {
  const c = document.getElementById('adminTicketList');
  if (!c) return;
  if (tickets.length === 0) {
    c.innerHTML = '<div style="text-align:center;padding:40px;color:#64748b;">No tickets found.</div>';
    return;
  }
  const order = { Pending: 0, 'In Progress': 1, Resolved: 2, Closed: 3 };
  const sorted = [...tickets].sort((a, b) => (order[a.status] ?? 99) - (order[b.status] ?? 99));

  c.innerHTML = sorted
    .map((t) => {
      const isOpen = openTicketTabs.has(t.ticket_number);
      const priColor =
        t.priority === 'High'
          ? '#fee2e2;color:#b91c1c'
          : t.priority === 'Medium'
          ? '#fff3e3;color:#ea6c00'
          : '#d1fae5;color:#065f46';
      const actions = nextActions(t.status);
      return `
        <div class="ticket-tab priority-${t.priority} ${isOpen ? 'expanded' : ''}" id="tab-${t.ticket_number}">
            <div class="ticket-tab-header" onclick="window.toggleTab('${t.ticket_number}')">
                <div class="ticket-tab-left">
                    <span class="ticket-id">🎫 ${t.ticket_number}</span>
                    <span class="priority-pill" style="background:${priColor}">${t.priority}</span>
                    <span class="status-pill ${statusClass(t.status)}">${statusEmoji(t.status)} ${t.status}</span>
                    <span style="font-size:0.82rem;color:#64748b;">📂 ${t.department_name} &nbsp;·&nbsp; 👤 ${t.full_name}</span>
                </div>
                <div class="ticket-tab-right">
                    <span style="font-size:0.75rem;color:#94a3b8;">${new Date(t.opened_at).toLocaleDateString('en-ZA')}</span>
                    ${chevronSVG()}
                </div>
            </div>
            <div class="ticket-tab-body ${isOpen ? 'open' : ''}">
                <div class="ticket-body-grid">
                    <div>
                        <div class="field-label">📍 Station</div>
                        <div class="field-value">${t.station_name}</div>
                    </div>
                    <div>
                        <div class="field-label">🗓 Date Lodged</div>
                        <div class="field-value">${new Date(t.opened_at).toLocaleString('en-ZA')}</div>
                    </div>
                    <div class="full-width">
                        <div class="field-label">📝 Description</div>
                        <div class="field-value">${t.description}</div>
                    </div>
                    <div class="full-width">
                        <div class="field-label">🤖 AI Routing Reason</div>
                        <div class="field-value">${t.ai_reason || 'Keyword matched'}</div>
                    </div>
                    ${t.opened_at ? `<div><div class="field-label">🔵 Opened At</div><div class="field-value">${new Date(t.opened_at).toLocaleString('en-ZA')}</div></div>` : ''}
                    ${t.resolved_at ? `<div><div class="field-label">✅ Resolved At</div><div class="field-value">${new Date(t.resolved_at).toLocaleString('en-ZA')}</div></div>` : ''}
                    ${t.closed_at ? `<div><div class="field-label">🔒 Closed At</div><div class="field-value">${new Date(t.closed_at).toLocaleString('en-ZA')}</div></div>` : ''}
                </div>
                ${actions.length
                  ? `
                <div class="ticket-actions">
                    <span class="action-label">Move to:</span>
                    ${actions.map((a) => `<button class="${a.cls}" onclick="window.advanceStatus('${t.ticket_number}','${a.next}')">${a.label}</button>`).join('')}
                </div>`
                  : `<div style="margin-top:14px;font-size:0.82rem;color:#64748b;font-weight:600;">🔒 Ticket is closed — no further actions available.</div>`}
            </div>
        </div>`;
    })
    .join('');
}

async function renderAdminUsers() {
  const c = document.getElementById('adminContent');
  if (!c) return;
  const users = await DB_SERVICE.getUsers();
  const tickets = await DB_SERVICE.getTickets();
  c.innerHTML = `
        <div class="card">
            <h3 style="margin-bottom:20px;">👥 Registered Users (${users.length})</h3>
            <div style="overflow-x:auto;">
                <table class="user-table">
                    <thead>
                        <tr>
                            <th>Avatar</th>
                            <th>Name</th>
                            <th>Email</th>
                            <th>Role</th>
                            <th>Tickets</th>
                            <th>Joined</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${users
                          .map((u) => {
                            const count = tickets.filter((t) => t.user_id === u.id).length;
                            const rc = roleColor(u.role);
                            const joined = u.created_at ? new Date(u.created_at).toLocaleDateString('en-ZA') : '—';
                            return `<tr>
                                <td><div style="width:36px;height:36px;border-radius:50%;background:${rc};display:flex;align-items:center;justify-content:center;font-weight:700;color:white;font-size:0.9rem;">${avatarLetter(u.full_name)}</div></td>
                                <td style="font-weight:600;">${u.full_name}</td>
                                <td style="color:#64748b;">${u.email}</td>
                                <td><span class="role-tag" style="background:${rc}20;color:${rc};">${roleLabel(u.role)}</span></td>
                                <td>${count}</td>
                                <td style="font-size:0.82rem;color:#94a3b8;">${joined}</td>
                                <td>${u.id !== currentUser.id ? `<button class="btn-danger" onclick="window.deleteUser('${u.id}')">🗑 Delete</button>` : '<span style="font-size:0.75rem;color:#94a3b8;">(you)</span>'}</td>
                            </tr>`;
                          })
                          .join('')}
                    </tbody>
                </table>
            </div>
        </div>`;
}

// Global Event Handlers
window.setRole = (r) => {
  activeRole = r;
  renderAuth();
};

window.toggleAuth = () => {
  showLogin = !showLogin;
  renderAuth();
};

window.setCitizenTab = (t) => {
  citizenActiveTab = t;
  renderExternalDashboard();
};

window.setCitizenStatusTab = (t) => {
  citizenStatusTab = t;
  renderCitizenMyTickets();
};

window.setStaffTab = (t) => {
  staffActiveTab = t;
  renderStaffDashboard();
};

window.setStaffStatusTab = (t) => {
  staffStatusTab = t;
  renderStaffMyTickets();
};

window.setAdminTab = (t) => {
  adminActiveTab = t;
  renderAdminDashboard();
};

window.renderCitizenMyTickets = renderCitizenMyTickets;
window.renderStaffMyTickets = renderStaffMyTickets;

window.togglePwd = (inputId, btnId) => {
  const inp = document.getElementById(inputId);
  const btn = document.getElementById(btnId);
  const hidden = inp.type === 'password';
  inp.type = hidden ? 'text' : 'password';
  btn.innerHTML = eyeSVG(hidden);
};

window.toggleTab = (ticketId) => {
  if (openTicketTabs.has(ticketId)) {
    openTicketTabs.delete(ticketId);
  } else {
    openTicketTabs.add(ticketId);
  }
  const tab = document.getElementById(`tab-${ticketId}`);
  const body = tab.querySelector('.ticket-tab-body');
  tab.classList.toggle('expanded', openTicketTabs.has(ticketId));
  body.classList.toggle('open', openTicketTabs.has(ticketId));
};

window.advanceStatus = async (ticketNumber, newStatus) => {
  showLoading('💾 Saving to database…');
  try {
    await DB_SERVICE.updateTicketStatus(ticketNumber, newStatus);
    if (newStatus === STATUS.CLOSED) openTicketTabs.delete(ticketNumber);
    hideLoading();
    renderAdminDashboard();
  } catch (error) {
    hideLoading();
    alert('Failed to update status: ' + error.message);
  }
};

window.clearAdminSearch = async () => {
  document.getElementById('adminSearch').value = '';
  document.getElementById('adminStatusFilter').value = '';
  const tickets = await DB_SERVICE.getTickets();
  displayAdminTickets(tickets);
};

window.handleLogin = async () => {
  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;
  showLoading('🔐 Authenticating with secure database...');

  try {
    await DB_SERVICE.login(email, password, activeRole);
    currentUser = DB_SERVICE.getCurrentUser();
    staffActiveTab = 'lodge';
    citizenActiveTab = 'lodge';
    citizenStatusTab = 'all';
    staffStatusTab = 'all';
    adminActiveTab = 'tickets';
    openTicketTabs.clear();
    render();
    hideLoading();
  } catch (error) {
    hideLoading();
    document.getElementById('loginMsg').innerHTML = `<div class="alert alert-error">❌ ${error.message}</div>`;
  }
};

window.handleSignup = async () => {
  const name = document.getElementById('signupName').value.trim();
  const email = document.getElementById('signupEmail').value.trim();
  const password = document.getElementById('signupPassword').value;

  if (!name || !email || !password) {
    document.getElementById('signupMsg').innerHTML = '<div class="alert alert-error">Please fill in all fields</div>';
    return;
  }

  showLoading('💾 Creating your account in the database...');

  try {
    await DB_SERVICE.register(name, email, password, activeRole);
    hideLoading();
    document.getElementById('signupMsg').innerHTML =
      '<div class="alert alert-success">✅ Account created and saved to database! Please login.</div>';
    setTimeout(() => {
      showLogin = true;
      renderAuth();
    }, 1800);
  } catch (error) {
    hideLoading();
    document.getElementById('signupMsg').innerHTML = `<div class="alert alert-error">❌ ${error.message}</div>`;
  }
};

window.submitTicket = async () => {
  const stationSelect = document.getElementById('stationSelect');
  const stationName = stationSelect.value;
  const description = document.getElementById('complaintDesc').value.trim();
  const priority = document.getElementById('prioritySelect').value;

  if (!description) {
    document.getElementById('ticketMsg').innerHTML = '<div class="alert alert-error">Please describe your complaint</div>';
    return;
  }

  const msgDiv = document.getElementById('ticketMsg');
  msgDiv.innerHTML = '<div class="alert ai-loading">🤖 AI is analyzing your complaint and routing to the correct department...</div>';

  try {
    // Get station ID from name (simplified - in production, you'd map this)
    const stations = await DB_SERVICE.getStations();
    const station = stations.find((s) => s.station_name === stationName);
    const stationId = station ? station.id : 1;

    const result = await DB_SERVICE.createTicket(stationId, description, priority);
    msgDiv.innerHTML = `<div class="alert alert-success">✅ Ticket ${result.ticketNumber} lodged and saved! Routed to ${result.department}. Status: ⏳ Pending — awaiting admin review.</div>`;
    document.getElementById('complaintDesc').value = '';
    setTimeout(() => {
      citizenActiveTab = 'mytickets';
      citizenStatusTab = 'all';
      renderExternalDashboard();
    }, 2500);
  } catch (error) {
    msgDiv.innerHTML = `<div class="alert alert-error">❌ Failed to submit ticket: ${error.message}</div>`;
  }
};

window.submitStaffTicket = async () => {
  const stationSelect = document.getElementById('staffStationSelect');
  const stationName = stationSelect.value;
  const description = document.getElementById('staffComplaintDesc').value.trim();
  const priority = document.getElementById('staffPrioritySelect').value;

  if (!description) {
    document.getElementById('staffTicketMsg').innerHTML = '<div class="alert alert-error">Please describe the complaint</div>';
    return;
  }

  const msgDiv = document.getElementById('staffTicketMsg');
  msgDiv.innerHTML = '<div class="alert ai-loading">🤖 AI is analyzing and routing to the correct department...</div>';

  try {
    const stations = await DB_SERVICE.getStations();
    const station = stations.find((s) => s.station_name === stationName);
    const stationId = station ? station.id : 1;

    const result = await DB_SERVICE.createTicket(stationId, description, priority);
    msgDiv.innerHTML = `<div class="alert alert-success">✅ Ticket ${result.ticketNumber} lodged and saved! Status: ⏳ Pending — awaiting admin review.</div>`;
    document.getElementById('staffComplaintDesc').value = '';
    setTimeout(() => {
      staffActiveTab = 'mytickets';
      renderStaffDashboard();
    }, 2500);
  } catch (error) {
    msgDiv.innerHTML = `<div class="alert alert-error">❌ Failed to submit ticket: ${error.message}</div>`;
  }
};

window.deleteUser = async (userId) => {
  if (!confirm('Delete this user and all their tickets from the database?')) return;
  showLoading('🗑 Removing user from database…');
  try {
    await DB_SERVICE.deleteUser(userId);
    hideLoading();
    renderAdminDashboard();
  } catch (error) {
    hideLoading();
    alert('Failed to delete user: ' + error.message);
  }
};

window.logout = () => {
  DB_SERVICE.logout();
  currentUser = null;
  citizenActiveTab = 'lodge';
  citizenStatusTab = 'all';
  staffActiveTab = 'lodge';
  staffStatusTab = 'all';
  openTicketTabs.clear();
  render();
};

async function render() {
  if (!currentUser) {
    renderAuth();
  } else if (currentUser.role === 'admin') {
    await renderAdminDashboard();
  } else if (currentUser.role === 'staff') {
    await renderStaffDashboard();
  } else {
    await renderExternalDashboard();
  }
}