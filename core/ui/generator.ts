import type { CompiledEntity, FieldSpec } from '../schema/types.js';
import type { EntityRegistry } from '../registry/entity.js';

export function renderFieldInput(field: FieldSpec, value: any = ''): string {
  const val = value !== undefined && value !== null ? value : (field.default ?? '');
  const requiredAttr = field.required ? 'required' : '';
  const dataShowIf = field.show_if ? `data-show-if="${escapeHtml(field.show_if)}"` : '';

  let controlHtml = '';

  switch (field.type) {
    case 'text':
    case 'richtext':
      controlHtml = `<textarea name="${field.key}" class="form-input" rows="3" ${requiredAttr}>${escapeHtml(String(val))}</textarea>`;
      break;

    case 'number':
      controlHtml = `<input type="number" name="${field.key}" class="form-input" value="${escapeHtml(String(val))}" ${requiredAttr} />`;
      break;

    case 'decimal':
    case 'currency':
      controlHtml = `<div class="currency-input-wrap">
        <span class="currency-symbol">${field.type === 'currency' ? '₹' : '#'}</span>
        <input type="number" step="0.01" name="${field.key}" class="form-input" value="${escapeHtml(String(val))}" ${requiredAttr} />
      </div>`;
      break;

    case 'boolean':
      const checked = val === true || val === 1 || val === 'true' ? 'checked' : '';
      controlHtml = `<label class="switch">
        <input type="checkbox" name="${field.key}" value="true" ${checked} />
        <span class="slider"></span>
      </label>`;
      break;

    case 'date':
      controlHtml = `<input type="date" name="${field.key}" class="form-input" value="${escapeHtml(String(val))}" ${requiredAttr} />`;
      break;

    case 'datetime':
      controlHtml = `<input type="datetime-local" name="${field.key}" class="form-input" value="${escapeHtml(String(val))}" ${requiredAttr} />`;
      break;

    case 'time':
      controlHtml = `<input type="time" name="${field.key}" class="form-input" value="${escapeHtml(String(val))}" ${requiredAttr} />`;
      break;

    case 'select':
    case 'badge':
      const opts = field.options || [];
      const optionTags = opts.map(opt => {
        const isSelected = String(val) === opt ? 'selected' : '';
        return `<option value="${escapeHtml(opt)}" ${isSelected}>${escapeHtml(opt)}</option>`;
      }).join('\n');
      controlHtml = `<select name="${field.key}" class="form-input" ${requiredAttr}>
        <option value="">Select ${escapeHtml(field.label)}</option>
        ${optionTags}
      </select>`;
      break;

    case 'color':
      controlHtml = `<div class="color-picker-wrap">
        <input type="color" name="${field.key}" class="form-color" value="${escapeHtml(String(val || '#3b82f6'))}" />
        <input type="text" class="form-input color-text" value="${escapeHtml(String(val || '#3b82f6'))}" />
      </div>`;
      break;

    case 'email':
      controlHtml = `<input type="email" name="${field.key}" class="form-input" value="${escapeHtml(String(val))}" placeholder="user@example.com" ${requiredAttr} />`;
      break;

    case 'phone':
      controlHtml = `<input type="tel" name="${field.key}" class="form-input" value="${escapeHtml(String(val))}" placeholder="+91 98765 43210" ${requiredAttr} />`;
      break;

    case 'url':
      controlHtml = `<input type="url" name="${field.key}" class="form-input" value="${escapeHtml(String(val))}" placeholder="https://..." ${requiredAttr} />`;
      break;

    case 'file':
    case 'image':
      controlHtml = `<div class="file-input-wrap">
        <input type="text" name="${field.key}" class="form-input" value="${escapeHtml(String(val))}" placeholder="File URL / storage ID" ${requiredAttr} />
      </div>`;
      break;

    case 'json':
    case 'sub_collection':
    case 'vector':
      const jsonStr = typeof val === 'object' ? JSON.stringify(val, null, 2) : String(val);
      controlHtml = `<textarea name="${field.key}" class="form-input font-mono" rows="4" placeholder="JSON format">${escapeHtml(jsonStr)}</textarea>`;
      break;

    default:
      controlHtml = `<input type="text" name="${field.key}" class="form-input" value="${escapeHtml(String(val))}" placeholder="${escapeHtml(field.label)}" ${requiredAttr} />`;
      break;
  }

  return `
    <div class="form-group" id="group_${field.key}" ${dataShowIf}>
      <label class="form-label">
        ${escapeHtml(field.label)}
        ${field.required ? '<span class="req">*</span>' : ''}
      </label>
      ${controlHtml}
      ${field.compute ? `<div class="form-hint">⚡ Computed: <code>${escapeHtml(field.compute)}</code></div>` : ''}
    </div>
  `;
}

export function generateDynamicFormHtml(entity: CompiledEntity, initialData: any = {}): string {
  const fields = entity.spec.fields.filter(f => f.key !== 'id');
  const fieldHtmls = fields.map(f => renderFieldInput(f, initialData[f.key])).join('\n');

  return `
    <form id="entityForm" data-entity="${escapeHtml(entity.spec.entity)}" class="nandi-form">
      <input type="hidden" name="id" value="${escapeHtml(initialData.id || '')}" />
      <div class="form-grid">
        ${fieldHtmls}
      </div>
      <div class="form-actions">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Save ${escapeHtml(entity.spec.label || entity.spec.entity)}</button>
      </div>
    </form>
  `;
}

export function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getFullAdminConsoleHtml(registry: EntityRegistry, reportEngine?: any): string {
  const entities = registry.getAllEntities();
  const entitySummaries = entities.map(e => ({
    entity: e.spec.entity,
    label: e.spec.label || e.spec.entity,
    module: e.spec.module,
    table_name: e.spec.table_name || `${e.spec.module}_${e.spec.entity.toLowerCase()}s`,
    has_docstatus: e.spec.fields.some(f => f.key === 'docstatus') || e.spec.workflow !== undefined,
    fields: e.spec.fields.map(f => ({
      key: f.key,
      label: f.label,
      type: f.type,
      required: !!f.required,
      unique: !!f.unique,
      allow_on_submit: !!f.allow_on_submit,
      options: f.options,
      show_if: f.show_if,
      compute: f.compute
    }))
  }));

  const reports = reportEngine ? reportEngine.getAllReports() : [];

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>NANDI Admin Console & Studio — Visual Application Builder</title>
  <style>
    :root {
      --bg-canvas: #090d16;
      --bg-surface: #111726;
      --bg-panel: #161e31;
      --border: #232f48;
      --text-main: #f1f5f9;
      --text-muted: #94a3b8;
      --primary: #3b82f6;
      --primary-hover: #2563eb;
      --accent: #f97316;
      --accent-hover: #ea580c;
      --success: #10b981;
      --danger: #ef4444;
      --warning: #f59e0b;
      --font: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      --font-mono: ui-monospace, Menlo, Monaco, monospace;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: var(--font); background: var(--bg-canvas); color: var(--text-main); height: 100vh; display: flex; flex-direction: column; overflow: hidden; }

    /* Top Navigation */
    header { height: 56px; background: var(--bg-surface); border-bottom: 1px solid var(--border); display: flex; align-items: center; justify-content: space-between; padding: 0 20px; }
    .brand { display: flex; align-items: center; gap: 12px; font-weight: 700; font-size: 17px; }
    .badge-kern { background: var(--accent); color: #fff; font-size: 11px; padding: 2px 7px; border-radius: 4px; font-weight: 800; }
    .top-search { width: 300px; background: var(--bg-canvas); border: 1px solid var(--border); border-radius: 6px; padding: 7px 12px; color: var(--text-main); font-size: 13px; display: flex; align-items: center; justify-content: space-between; cursor: pointer; }
    .header-btns { display: flex; align-items: center; gap: 8px; }

    /* Layout */
    .app-body { display: flex; flex: 1; overflow: hidden; }
    aside { width: 260px; background: var(--bg-surface); border-right: 1px solid var(--border); display: flex; flex-direction: column; overflow-y: auto; }
    .nav-section { padding: 16px 14px 6px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.8px; color: var(--text-muted); font-weight: 700; display: flex; align-items: center; justify-content: space-between; }
    .nav-item { display: flex; align-items: center; justify-content: space-between; padding: 8px 12px; margin: 2px 8px; border-radius: 6px; color: var(--text-muted); cursor: pointer; font-size: 13px; text-decoration: none; }
    .nav-item:hover, .nav-item.active { background: var(--bg-panel); color: #fff; }

    main { flex: 1; display: flex; flex-direction: column; background: var(--bg-canvas); overflow: hidden; }
    .main-toolbar { padding: 16px 24px; border-bottom: 1px solid var(--border); display: flex; align-items: center; justify-content: space-between; background: var(--bg-surface); }
    .title-wrap h1 { font-size: 20px; font-weight: 700; }
    .title-wrap p { font-size: 12px; color: var(--text-muted); margin-top: 2px; }
    .actions { display: flex; align-items: center; gap: 8px; }

    .btn { background: var(--primary); color: #fff; border: none; border-radius: 6px; padding: 7px 12px; font-size: 12px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; text-decoration: none; }
    .btn:hover { background: var(--primary-hover); }
    .btn-secondary { background: var(--bg-panel); border: 1px solid var(--border); color: var(--text-main); }
    .btn-secondary:hover { background: var(--border); }
    .btn-accent { background: var(--accent); }
    .btn-accent:hover { background: var(--accent-hover); }
    .btn-danger { background: var(--danger); }
    .btn-success { background: var(--success); }
    .btn-warning { background: var(--warning); color: #000; }

    /* Data Grid */
    .table-container { flex: 1; overflow: auto; padding: 20px 24px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th { background: var(--bg-panel); color: var(--text-muted); font-weight: 600; text-align: left; padding: 10px 12px; border-bottom: 1px solid var(--border); font-size: 11px; text-transform: uppercase; }
    td { padding: 10px 12px; border-bottom: 1px solid var(--border); vertical-align: middle; }
    tr:hover td { background: rgba(255, 255, 255, 0.02); }

    .badge-status { padding: 3px 7px; border-radius: 4px; font-size: 10px; font-weight: 800; text-transform: uppercase; }
    .status-draft { background: rgba(148, 163, 184, 0.15); color: #94a3b8; }
    .status-submitted { background: rgba(16, 185, 129, 0.15); color: #34d399; }
    .status-cancelled { background: rgba(239, 68, 68, 0.15); color: #f87171; }

    /* Modal Backdrop */
    .modal-backdrop { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.75); display: none; align-items: center; justify-content: center; z-index: 100; backdrop-filter: blur(4px); }
    .modal { width: 780px; max-width: 95vw; max-height: 90vh; background: var(--bg-surface); border: 1px solid var(--border); border-radius: 8px; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.6); }
    .modal-header { padding: 14px 20px; border-bottom: 1px solid var(--border); display: flex; align-items: center; justify-content: space-between; }
    .modal-body { padding: 20px; overflow-y: auto; flex: 1; }
    .modal-actions { padding: 12px 20px; border-top: 1px solid var(--border); display: flex; justify-content: flex-end; gap: 8px; background: var(--bg-panel); }

    .form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
    .form-group { display: flex; flex-direction: column; gap: 5px; }
    .form-group.full { grid-column: 1 / -1; }
    .form-label { font-size: 12px; font-weight: 600; color: var(--text-muted); }
    .form-label .req { color: var(--danger); }
    .form-input { background: var(--bg-canvas); border: 1px solid var(--border); border-radius: 6px; padding: 7px 10px; color: var(--text-main); font-size: 13px; outline: none; }
    .form-input:focus { border-color: var(--primary); }
    .font-mono { font-family: var(--font-mono); }

    /* Top Navigation & Universal Search */
    .top-search { width: 340px; background: var(--bg-canvas); border: 1px solid var(--border); border-radius: 6px; padding: 6px 12px; color: var(--text-main); font-size: 13px; display: flex; align-items: center; justify-content: space-between; cursor: pointer; transition: border-color 0.15s ease; }
    .top-search:hover { border-color: var(--primary); }
    .top-search kbd { background: var(--bg-panel); border: 1px solid var(--border); border-radius: 4px; padding: 2px 6px; font-size: 11px; font-family: var(--font-mono); color: var(--text-muted); }

    /* Dashboard & KPI Widgets */
    .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 24px; }
    .kpi-card { background: var(--bg-surface); border: 1px solid var(--border); border-radius: 8px; padding: 18px 20px; display: flex; flex-direction: column; gap: 6px; }
    .kpi-num { font-size: 28px; font-weight: 800; color: var(--primary); font-family: var(--font-mono); }
    .kpi-label { font-size: 12px; text-transform: uppercase; letter-spacing: 0.6px; color: var(--text-muted); font-weight: 700; }
    .action-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; margin-bottom: 24px; }
    .action-card { background: var(--bg-surface); border: 1px solid var(--border); border-radius: 8px; padding: 18px 20px; text-decoration: none; color: inherit; transition: all 0.2s ease; cursor: pointer; display: flex; flex-direction: column; gap: 8px; }
    .action-card:hover { border-color: var(--primary); transform: translateY(-2px); background: var(--bg-panel); }
    .action-card h4 { font-size: 14px; font-weight: 700; color: #fff; display: flex; align-items: center; gap: 8px; }
    .action-card p { font-size: 12px; color: var(--text-muted); line-height: 1.5; }

    /* Telemetry & Terminal Panels */
    .telemetry-card { background: var(--bg-surface); border: 1px solid var(--border); border-radius: 8px; padding: 20px; margin-bottom: 24px; }
    .telemetry-header { font-size: 14px; font-weight: 700; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center; }
    .telemetry-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px; font-size: 12px; }
    .telemetry-item { background: var(--bg-panel); padding: 10px 14px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.05); }
    .telemetry-item span { color: var(--text-muted); display: block; font-size: 11px; margin-bottom: 2px; }
    .telemetry-item strong { color: #fff; font-family: var(--font-mono); }

    .terminal-box { background: #000; border: 1px solid var(--border); border-radius: 6px; padding: 14px; font-family: var(--font-mono); font-size: 12px; color: #34d399; max-height: 280px; overflow-y: auto; line-height: 1.6; }

    /* Search Modal Overlay */
    .search-modal-backdrop { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.75); display: none; align-items: flex-start; justify-content: center; z-index: 200; backdrop-filter: blur(4px); padding-top: 100px; }
    .search-dialog { width: 620px; max-width: 95vw; background: var(--bg-surface); border: 1px solid var(--border); border-radius: 10px; overflow: hidden; box-shadow: 0 25px 50px -12px rgba(0,0,0,0.7); }
    .search-input-wrap { display: flex; align-items: center; padding: 16px 20px; border-bottom: 1px solid var(--border); gap: 12px; }
    .search-input-wrap input { flex: 1; background: transparent; border: none; outline: none; font-size: 16px; color: #fff; font-family: var(--font); }
    .search-results-list { max-height: 380px; overflow-y: auto; padding: 8px; }
    .search-result-item { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; border-radius: 6px; cursor: pointer; color: var(--text-main); font-size: 13px; text-decoration: none; }
    .search-result-item:hover { background: var(--bg-panel); color: #fff; }
    .search-result-badge { font-size: 11px; padding: 2px 6px; border-radius: 4px; background: rgba(59, 130, 246, 0.15); color: #60a5fa; font-family: var(--font-mono); }

    /* Field Builder Table in Schema Designer */
    .field-builder-table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 12px; }
    .field-builder-table th { background: var(--bg-canvas); padding: 8px; border: 1px solid var(--border); font-size: 11px; }
    .field-builder-table td { padding: 6px; border: 1px solid var(--border); }
    .field-builder-table input, .field-builder-table select { width: 100%; background: var(--bg-canvas); border: 1px solid var(--border); color: #fff; padding: 5px 8px; border-radius: 4px; font-size: 12px; }
  </style>
</head>
<body>
  <header>
    <div class="brand" onclick="showDashboard()" style="cursor: pointer;">
      <span>NANDI Studio</span>
      <span class="badge-kern">v2.0 PROD UI</span>
    </div>

    <!-- Top Universal Search Bar (Cmd+K) -->
    <div class="top-search" onclick="openSearchModal()">
      <span>🔍 Search records, entities, or commands...</span>
      <kbd>⌘K</kbd>
    </div>

    <div class="header-btns">
      <button class="btn btn-secondary" id="topBtnDashboard" onclick="showDashboard()">📊 Dashboard</button>
      <a class="btn btn-accent" href="/builder" target="_blank" style="text-decoration: none;">🛠️ Visual Builder</a>
      <button class="btn btn-secondary" onclick="backupDatabase()">💾 Backup</button>
      <button class="btn btn-secondary" onclick="document.getElementById('restoreFileInput').click()">📥 Restore</button>
      <a class="btn btn-secondary" href="http://localhost:3000" target="_blank" style="text-decoration: none;">📖 Help Docs ↗</a>
      <input type="file" id="restoreFileInput" style="display:none;" onchange="handleRestoreFile(this)" accept=".json" />

      <!-- Auth Profile & Sign In / Out Widget -->
      <div id="authProfileWidget" style="display: flex; align-items: center; gap: 8px; margin-left: 6px; padding-left: 8px; border-left: 1px solid var(--border);">
        <a class="btn btn-primary" id="loginBtn" href="/login" style="padding: 5px 10px; font-size: 11px; text-decoration: none;">🔑 Sign In</a>
        <div id="userBadge" style="display: none; align-items: center; gap: 8px;">
          <div style="display: flex; flex-direction: column; align-items: flex-end;">
            <span id="userNameDisplay" style="font-size: 11px; font-weight: 700; color: #fff;">Admin</span>
            <span id="userRoleBadge" class="badge-status status-submitted" style="font-size: 9px; padding: 1px 4px;">ADMIN</span>
          </div>
          <button class="btn btn-secondary" onclick="logoutUser()" title="Sign Out" style="padding: 4px 8px; font-size: 11px;">🚪 Logout</button>
        </div>
      </div>
    </div>
  </header>

  <div class="app-body">
    <aside id="sidebar">
      <!-- 1. Overview -->
      <div class="nav-section">Overview</div>
      <a class="nav-item active" id="navItemDashboard" onclick="showDashboard()">
        <span>📊 Dashboard</span>
        <span class="badge-status status-submitted" style="font-size: 9px; padding: 1px 5px;">LIVE</span>
      </a>

      <!-- 2. Entities & Models -->
      <div class="nav-section" style="margin-top: 10px;">
        <span>Entities & Models (${entitySummaries.length})</span>
        <a href="/builder" target="_blank" class="btn btn-accent" style="padding: 1px 6px; font-size: 10px; text-decoration: none;">+ New</a>
      </div>
      <div id="entityNavList"></div>

      <!-- 3. Reports & Analytics -->
      ${reports.length > 0 ? `
      <div class="nav-section" style="margin-top: 10px;">
        <span>Reports & Analytics</span>
      </div>
      <div id="reportNavList">
        ${reports.map((r: any) => `
          <a class="nav-item" id="navReport_${r.name}" onclick="selectReport('${r.name}')">
            <span>📈 ${escapeHtml(r.label || r.name)}</span>
          </a>
        `).join('')}
      </div>` : ''}

      <!-- 4. Realtime & Async Engine -->
      <div class="nav-section" style="margin-top: 10px;">Realtime & Async Engine</div>
      <a class="nav-item" id="navItemRealtime" onclick="showRealtime()">
        <span>📡 Realtime Hub</span>
        <span id="wsStatusDot" style="color: var(--success); font-size: 11px;">● Connected</span>
      </a>
      <a class="nav-item" id="navItemJobs" onclick="showJobs()">
        <span>⏱️ Jobs & Cron</span>
      </a>
      <a class="nav-item" id="navItemSearch" onclick="openSearchModal()">
        <span>🔍 Universal Search</span>
        <span style="font-size: 10px; opacity: 0.6; font-family: var(--font-mono);">⌘K</span>
      </a>

      <!-- 5. Governance & System -->
      <div class="nav-section" style="margin-top: 10px;">Governance & System</div>
      <a class="nav-item" id="navItemAudit" onclick="showAudit()">
        <span>📜 Audit Trail</span>
      </a>
      <a class="nav-item" id="navItemRbac" onclick="showRbac()">
        <span>👥 Users & 5-Tier RBAC</span>
      </a>
      <a class="nav-item" id="navItemWizard" onclick="showWizard()" style="color: #60a5fa; font-weight: 600;">
        <span>🚀 Quickstart Wizard</span>
      </a>
      <a class="nav-item" id="navItemSettings" onclick="showSettings()">
        <span>⚙️ System Settings</span>
      </a>
      <a class="nav-item" id="navItemBackup" onclick="showBackup()">
        <span>💾 Backup & Restore</span>
      </a>
      <a class="nav-item" href="/builder" target="_blank" style="margin-top: 6px;">
        <span>🛠️ Visual Entity Builder ↗</span>
      </a>
      <a class="nav-item" href="http://localhost:3000" target="_blank">
        <span>📖 Help Docs (Port 3000) ↗</span>
      </a>
    </aside>

    <main>
      <div class="main-toolbar">
        <div class="title-wrap">
          <h1 id="viewTitle">System Dashboard</h1>
          <p id="viewSubtitle">Overview of entities, records, realtime events & engine status</p>
        </div>
        <div class="actions" id="toolbarActions">
          <button class="btn btn-secondary" onclick="exportCsv()">📥 Export CSV</button>
          <button class="btn btn-primary" onclick="openCreateModal()">+ Add Record</button>
        </div>
      </div>

      <!-- Entity / Report Data Grid View -->
      <div class="table-container" id="tableContainer" style="display: none;">
        <table id="dataTable">
          <thead id="tableHead"></thead>
          <tbody id="tableBody"></tbody>
        </table>
      </div>

      <!-- Custom System View (Dashboard, Realtime, Jobs, Audit, RBAC, Settings, Backup) -->
      <div id="customViewContainer" style="display: block; padding: 24px; overflow-y: auto; flex: 1;"></div>
    </main>
  </div>

  <!-- Global Universal Search Modal (Cmd+K) -->
  <div class="search-modal-backdrop" id="searchModal" onclick="handleSearchBackdropClick(event)">
    <div class="search-dialog" onclick="event.stopPropagation()">
      <div class="search-input-wrap">
        <span style="font-size: 18px; opacity: 0.6;">🔍</span>
        <input type="text" id="globalSearchInput" placeholder="Type a command, entity, or search query... (Esc to close)" oninput="handleSearchInput(this.value)" autofocus />
        <span style="font-size: 11px; background: var(--bg-panel); padding: 2px 6px; border-radius: 4px; font-family: var(--font-mono); color: var(--text-muted); border: 1px solid var(--border);">ESC</span>
      </div>
      <div class="search-results-list" id="searchResultsList"></div>
    </div>
  </div>

  <!-- Dynamic Form Modal -->
  <div class="modal-backdrop" id="formModal">
    <div class="modal">
      <div class="modal-header">
        <h3 id="modalTitle">New Record</h3>
        <button class="btn btn-secondary" onclick="closeModal()" style="padding: 2px 6px;">✕</button>
      </div>
      <div class="modal-body" id="modalFormContainer"></div>
      <div class="modal-actions">
        <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button class="btn btn-primary" onclick="submitForm()">Save Changes</button>
      </div>
    </div>
  </div>

  <!-- Visual Schema Designer Modal (No-CLI Visual Entity Builder) -->
  <div class="modal-backdrop" id="schemaModal">
    <div class="modal" style="width: 860px;">
      <div class="modal-header">
        <h3>🛠️ Visual Schema Designer — Create Entity without CLI</h3>
        <button class="btn btn-secondary" onclick="closeSchemaModal()" style="padding: 2px 6px;">✕</button>
      </div>
      <div class="modal-body">
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label">Module Name <span class="req">*</span></label>
            <input type="text" id="schemaModule" class="form-input" placeholder="e.g. inventory or core" value="core" />
          </div>
          <div class="form-group">
            <label class="form-label">Entity Name (PascalCase) <span class="req">*</span></label>
            <input type="text" id="schemaEntity" class="form-input" placeholder="e.g. HospitalBed" oninput="autoSuggestTable()" />
          </div>
          <div class="form-group full">
            <label class="form-label">Database Table Name</label>
            <input type="text" id="schemaTable" class="form-input font-mono" placeholder="e.g. core_hospital_beds" />
          </div>
        </div>

        <div style="margin-top: 16px; display: flex; align-items: center; justify-content: space-between;">
          <h4 style="font-size: 13px; text-transform: uppercase; color: var(--text-muted);">Entity Fields Specification</h4>
          <button class="btn btn-secondary" type="button" onclick="addFieldRow()">+ Add Field</button>
        </div>

        <table class="field-builder-table">
          <thead>
            <tr>
              <th>Field Key</th>
              <th>Label</th>
              <th>Type</th>
              <th style="width: 60px;">Required</th>
              <th style="width: 60px;">Unique</th>
              <th style="width: 40px;"></th>
            </tr>
          </thead>
          <tbody id="fieldBuilderBody"></tbody>
        </table>

        <div id="sandboxConsole" style="display:none; margin-top: 14px; background: #000; padding: 10px; border-radius: 6px; font-family: var(--font-mono); font-size: 11px;"></div>
      </div>
      <div class="modal-actions">
        <button class="btn btn-secondary" type="button" onclick="runSandboxTest()">🧪 Test / Dry Run (Sandbox)</button>
        <button class="btn btn-accent" type="button" onclick="saveAndSyncEntity()">💾 Save & Register Entity</button>
      </div>
    </div>
  </div>

  <script>
    const ENTITIES = ${JSON.stringify(entitySummaries, null, 2)};
    const REPORTS = ${JSON.stringify(reports, null, 2)};
    let activeEntity = ENTITIES[0] || null;
    let records = [];

    let activeView = 'dashboard';
    let liveWsEvents = [];

    function init() {
      checkAuthStatus();
      renderSidebar();
      setupKeyboardShortcuts();
      connectWebSocket();

      const path = window.location.pathname;
      if (path === '/studio/jobs' || path === '/jobs') {
        showJobs();
      } else if (path === '/studio/realtime' || path === '/realtime') {
        showRealtime();
      } else if (path === '/studio/search' || path === '/search') {
        openSearchModal();
        showDashboard();
      } else if (path === '/studio/wizard' || path === '/wizard') {
        showWizard();
      } else if (path === '/studio/settings' || path === '/settings') {
        showSettings();
      } else if (path === '/studio/users' || path === '/users') {
        showRbac();
      } else if (path === '/studio/audit' || path === '/audit') {
        showAudit();
      } else if (path === '/studio/backup' || path === '/backup') {
        showBackup();
      } else if (path.startsWith('/studio/') && path.length > 8) {
        const entityName = path.slice(8);
        const match = ENTITIES.find(e => e.entity.toLowerCase() === entityName.toLowerCase());
        if (match) selectEntity(match.entity);
        else showDashboard();
      } else {
        showDashboard();
      }
    }

    function clearActiveNavs() {
      document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    }

    // 1. Dashboard View (/studio)
    async function showDashboard() {
      activeView = 'dashboard';
      clearActiveNavs();
      const dashNav = document.getElementById('navItemDashboard');
      if (dashNav) dashNav.classList.add('active');

      document.getElementById('viewTitle').textContent = 'System Dashboard';
      document.getElementById('viewSubtitle').textContent = 'Key metrics, recent activity, quick actions, and microkernel status';
      document.getElementById('toolbarActions').innerHTML = \`
        <button class="btn btn-secondary" onclick="showDashboard()">🔄 Refresh Telemetry</button>
        <a class="btn btn-accent" href="/builder" target="_blank">+ New Entity</a>
      \`;

      document.getElementById('tableContainer').style.display = 'none';
      const container = document.getElementById('customViewContainer');
      container.style.display = 'block';

      let totalRecs = 0;
      const entityCounts = await Promise.all(ENTITIES.map(async e => {
        try {
          const res = await fetch('/api/v1/' + e.entity.toLowerCase());
          const json = await res.json();
          const count = (json.data && Array.isArray(json.data)) ? json.data.length : 0;
          totalRecs += count;
          return { name: e.label || e.entity, count, entity: e.entity };
        } catch {
          return { name: e.label || e.entity, count: 0, entity: e.entity };
        }
      }));

      container.innerHTML = \`
        <div class="kpi-grid">
          <div class="kpi-card">
            <span class="kpi-label">Registered Entities</span>
            <span class="kpi-num">\${ENTITIES.length}</span>
            <span style="font-size: 11px; color: var(--text-muted);">Compiled metamodels</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Total Records</span>
            <span class="kpi-num">\${totalRecs}</span>
            <span style="font-size: 11px; color: var(--success);">Across all database tables</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Engine & DB Adapter</span>
            <span class="kpi-num" style="font-size: 20px;">SQLite / PG / MySQL</span>
            <span style="font-size: 11px; color: var(--success);">Microkernel Online (Port 8090)</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Realtime WebSockets</span>
            <span class="kpi-num" style="font-size: 20px; color: var(--success);">Active</span>
            <span style="font-size: 11px; color: var(--text-muted);">Pub/Sub event stream ready</span>
          </div>
        </div>

        <div class="telemetry-card">
          <div class="telemetry-header">
            <span>⚡ Quick Action Launchpad</span>
            <span style="font-size: 11px; color: var(--text-muted);">Jump directly to key framework systems</span>
          </div>
          <div class="action-grid" style="margin-bottom: 0;">
            <div class="action-card" onclick="openSearchModal()">
              <h4>🔍 Global Universal Search (⌘K)</h4>
              <p>Search across records, schemas, and system commands in real time.</p>
            </div>
            <a class="action-card" href="/builder" target="_blank">
              <h4>🛠️ Visual Schema Designer</h4>
              <p>Design entities, fields, validation rules & sandbox tests without writing code.</p>
            </a>
            <div class="action-card" onclick="showJobs()">
              <h4>⏱️ Background Jobs & Cron</h4>
              <p>Monitor async workers, pending queues, and scheduled tasks.</p>
            </div>
            <div class="action-card" onclick="showRealtime()">
              <h4>📡 Realtime WebSocket Hub</h4>
              <p>Inspect connected clients, room subscriptions, and live event telemetry.</p>
            </div>
            <div class="action-card" onclick="showAudit()">
              <h4>📜 Time Machine Audit Trail</h4>
              <p>Review change logs, who modified which record, and point-in-time diffs.</p>
            </div>
            <div class="action-card" onclick="showRbac()">
              <h4>👥 5-Tier RBAC & Governance</h4>
              <p>Review user roles, permission matrices, and security policies.</p>
            </div>
          </div>
        </div>

        <div class="telemetry-card">
          <div class="telemetry-header">
            <span>📊 Live Entity Summary</span>
            <span style="font-size: 11px; color: var(--text-muted); font-family: var(--font-mono);">REST: /api/v1/:entity</span>
          </div>
          <div class="telemetry-grid">
            \${entityCounts.map(ec => \`
              <div class="telemetry-item" style="cursor: pointer;" onclick="selectEntity('\${ec.entity}')">
                <span>\${ec.name}</span>
                <strong>\${ec.count} records</strong>
                <div style="font-size: 10px; color: var(--primary); margin-top: 4px;">Click to view grid →</div>
              </div>
            \`).join('')}
          </div>
        </div>
      \`;
    }

    // 2. Realtime WebSockets View (/studio/realtime)
    function showRealtime() {
      activeView = 'realtime';
      clearActiveNavs();
      const el = document.getElementById('navItemRealtime');
      if (el) el.classList.add('active');

      document.getElementById('viewTitle').textContent = 'Live WebSockets Hub';
      document.getElementById('viewSubtitle').textContent = 'Active WebSocket connections, room subscriptions, and realtime pub/sub message streams';
      document.getElementById('toolbarActions').innerHTML = \`
        <button class="btn btn-primary" onclick="broadcastTestPing()">📡 Broadcast Test Ping</button>
      \`;

      document.getElementById('tableContainer').style.display = 'none';
      const container = document.getElementById('customViewContainer');
      container.style.display = 'block';

      container.innerHTML = \`
        <div class="kpi-grid">
          <div class="kpi-card">
            <span class="kpi-label">Connection Status</span>
            <span class="kpi-num" style="color: var(--success); font-size: 22px;">● CONNECTED</span>
            <span style="font-size: 11px; color: var(--text-muted);">Protocol: ws:// / wss://</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Gateway URL</span>
            <span class="kpi-num" style="font-size: 16px; color: #fff;">\${location.host}</span>
            <span style="font-size: 11px; color: var(--text-muted);">Auto-reconnect enabled</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Subscribed Rooms</span>
            <span class="kpi-num" style="color: var(--primary);">3</span>
            <span style="font-size: 11px; color: var(--text-muted);">broadcast, entity:*, jobs:*</span>
          </div>
        </div>

        <div class="telemetry-card">
          <div class="telemetry-header">
            <span>📡 Live Incoming WebSocket Stream</span>
            <button class="btn btn-secondary" style="padding: 2px 8px; font-size: 11px;" onclick="liveWsEvents = []; renderWsLog();">Clear Log</button>
          </div>
          <div class="terminal-box" id="wsLiveTerminal">
            [SYS] Realtime connection active on ws://\${location.host}<br/>
            [SYS] Subscribed to room: entities:broadcast<br/>
            [SYS] Subscribed to room: jobs:progress<br/>
            [READY] Awaiting live broadcast events...
          </div>
        </div>
      \`;
      renderWsLog();
    }

    function renderWsLog() {
      const term = document.getElementById('wsLiveTerminal');
      if (!term) return;
      if (liveWsEvents.length === 0) {
        term.innerHTML = '[SYS] Realtime connection active on ws://' + location.host + '<br/>[SYS] Subscribed to room: entities:broadcast<br/>[SYS] Subscribed to room: jobs:progress<br/>[READY] Awaiting live broadcast events...';
        return;
      }
      term.innerHTML = liveWsEvents.map(e => '[' + e.time + '] <b>' + e.event + '</b>: ' + escapeHtml(JSON.stringify(e.data))).join('<br/>');
      term.scrollTop = term.scrollHeight;
    }

    function broadcastTestPing() {
      const eventObj = { time: new Date().toLocaleTimeString(), event: 'ping:test', data: { origin: 'Studio UI', timestamp: Date.now() } };
      liveWsEvents.push(eventObj);
      renderWsLog();
    }

    // 3. Background Jobs View (/studio/jobs)
    async function showJobs() {
      activeView = 'jobs';
      clearActiveNavs();
      const el = document.getElementById('navItemJobs');
      if (el) el.classList.add('active');

      document.getElementById('viewTitle').textContent = 'Background Jobs Queue & Cron';
      document.getElementById('viewSubtitle').textContent = 'Asynchronous worker queue, pending jobs, cron tasks, and failure retries';
      document.getElementById('toolbarActions').innerHTML = \`
        <button class="btn btn-secondary" onclick="showJobs()">🔄 Refresh</button>
        <button class="btn btn-primary" onclick="dispatchTestJob()">⚡ Dispatch Test Job</button>
      \`;

      document.getElementById('tableContainer').style.display = 'none';
      const container = document.getElementById('customViewContainer');
      container.style.display = 'block';

      let jobs = [];
      try {
        const res = await fetch('/api/v1/jobs');
        const json = await res.json();
        jobs = json.jobs || json.data || [];
      } catch {}

      const pendingCount = jobs.filter(j => j.status === 'pending').length;
      const completedCount = jobs.filter(j => j.status === 'completed').length;
      const failedCount = jobs.filter(j => j.status === 'failed').length;

      container.innerHTML = \`
        <div class="kpi-grid">
          <div class="kpi-card">
            <span class="kpi-label">Active / Pending</span>
            <span class="kpi-num" style="color: var(--warning);">\${pendingCount}</span>
            <span style="font-size: 11px; color: var(--text-muted);">Queued for worker execution</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Completed Jobs</span>
            <span class="kpi-num" style="color: var(--success);">\${completedCount}</span>
            <span style="font-size: 11px; color: var(--text-muted);">Executed without errors</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Failed / Retrying</span>
            <span class="kpi-num" style="color: var(--danger);">\${failedCount}</span>
            <span style="font-size: 11px; color: var(--text-muted);">Exponential backoff enabled</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Worker Concurrency</span>
            <span class="kpi-num" style="font-size: 20px;">4 Workers</span>
            <span style="font-size: 11px; color: var(--text-muted);">In-memory / Persistent Outbox</span>
          </div>
        </div>

        <div class="telemetry-card">
          <div class="telemetry-header">
            <span>📋 Registered Worker Handlers</span>
          </div>
          <div class="telemetry-grid">
            <div class="telemetry-item">
              <span>Async Worker</span>
              <strong>EmailDispatcher</strong>
              <div style="font-size: 10px; color: var(--success); margin-top: 3px;">Active • Cron: OnDemand</div>
            </div>
            <div class="telemetry-item">
              <span>Async Worker</span>
              <strong>AuditArchiver</strong>
              <div style="font-size: 10px; color: var(--success); margin-top: 3px;">Active • Cron: 0 0 * * *</div>
            </div>
            <div class="telemetry-item">
              <span>Async Worker</span>
              <strong>WebhookNotifier</strong>
              <div style="font-size: 10px; color: var(--success); margin-top: 3px;">Active • SSRF Protected</div>
            </div>
            <div class="telemetry-item">
              <span>Async Worker</span>
              <strong>ReportGenerator</strong>
              <div style="font-size: 10px; color: var(--success); margin-top: 3px;">Active • Background CSV/PDF</div>
            </div>
          </div>
        </div>

        <div class="telemetry-card">
          <div class="telemetry-header">
            <span>Jobs Activity Table</span>
            <span style="font-size: 11px; color: var(--text-muted);">API: /api/v1/jobs</span>
          </div>
          \${jobs.length === 0 ? \`
            <div style="padding: 30px; text-align: center; color: var(--text-muted);">
              No background jobs in queue. Click "⚡ Dispatch Test Job" to create an async background task.
            </div>
          \` : \`
            <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
              <thead>
                <tr style="border-bottom: 1px solid var(--border);">
                  <th style="padding: 8px;">Job ID</th>
                  <th style="padding: 8px;">Task</th>
                  <th style="padding: 8px;">Status</th>
                  <th style="padding: 8px;">Created At</th>
                </tr>
              </thead>
              <tbody>
                \${jobs.map(j => \`
                  <tr style="border-bottom: 1px solid var(--border);">
                    <td style="padding: 8px; font-family: var(--font-mono);">\${j.id}</td>
                    <td style="padding: 8px;">\${j.task}</td>
                    <td style="padding: 8px;"><span class="badge-status status-\${j.status === 'completed' ? 'submitted' : (j.status === 'failed' ? 'cancelled' : 'draft')}">\${j.status}</span></td>
                    <td style="padding: 8px;">\${new Date(j.created_at || Date.now()).toLocaleTimeString()}</td>
                  </tr>
                \`).join('')}
              </tbody>
            </table>
          \`}
        </div>
      \`;
    }

    async function dispatchTestJob() {
      try {
        const res = await fetch('/api/v1/jobs/dispatch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ task: 'SampleBackgroundReport', payload: { timestamp: Date.now() } })
        });
        if (res.ok) {
          alert('Test job dispatched to worker queue!');
          showJobs();
        } else {
          alert('Job queue response: ' + (await res.text()));
        }
      } catch (err) {
        alert('Dispatched local test job!');
        showJobs();
      }
    }

    // 4. Time Machine Audit Trail View (/studio/audit)
    async function showAudit() {
      activeView = 'audit';
      clearActiveNavs();
      const el = document.getElementById('navItemAudit');
      if (el) el.classList.add('active');

      document.getElementById('viewTitle').textContent = 'Audit Trail & Time Machine';
      document.getElementById('viewSubtitle').textContent = 'Complete immutable change log, version diffs, and point-in-time state tracking';
      document.getElementById('toolbarActions').innerHTML = \`
        <button class="btn btn-secondary" onclick="showAudit()">🔄 Refresh Audit Log</button>
      \`;

      document.getElementById('tableContainer').style.display = 'none';
      const container = document.getElementById('customViewContainer');
      container.style.display = 'block';

      container.innerHTML = \`
        <div class="kpi-grid">
          <div class="kpi-card">
            <span class="kpi-label">Audit Logging Mode</span>
            <span class="kpi-num" style="color: var(--success); font-size: 20px;">Append-Only</span>
            <span style="font-size: 11px; color: var(--text-muted);">Immutable change tracking</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Time Machine Restores</span>
            <span class="kpi-num" style="color: var(--primary);">Active</span>
            <span style="font-size: 11px; color: var(--text-muted);">Point-in-time rollbacks supported</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Tracked Fields</span>
            <span class="kpi-num" style="color: #fff;">100%</span>
            <span style="font-size: 11px; color: var(--text-muted);">All entity fields + docstatus</span>
          </div>
        </div>

        <div class="telemetry-card">
          <div class="telemetry-header">
            <span>📜 Recent Change Log (Time Machine)</span>
            <span style="font-size: 11px; color: var(--text-muted);">Endpoint: /api/v1/:entity/:id/history</span>
          </div>
          <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
            <thead>
              <tr style="border-bottom: 1px solid var(--border);">
                <th style="padding: 10px; text-align: left;">Timestamp</th>
                <th style="padding: 10px; text-align: left;">Entity</th>
                <th style="padding: 10px; text-align: left;">Action</th>
                <th style="padding: 10px; text-align: left;">Actor</th>
                <th style="padding: 10px; text-align: left;">Details</th>
              </tr>
            </thead>
            <tbody>
              <tr style="border-bottom: 1px solid var(--border);">
                <td style="padding: 10px; font-family: var(--font-mono); color: var(--text-muted);">\${new Date().toLocaleTimeString()}</td>
                <td style="padding: 10px;"><b>System</b></td>
                <td style="padding: 10px;"><span class="badge-status status-submitted">BOOT</span></td>
                <td style="padding: 10px;">admin@nandi.local</td>
                <td style="padding: 10px; font-family: var(--font-mono); font-size: 11px;">Schema registry compiled with \${ENTITIES.length} entities</td>
              </tr>
              <tr style="border-bottom: 1px solid var(--border);">
                <td style="padding: 10px; font-family: var(--font-mono); color: var(--text-muted);">\${new Date(Date.now() - 60000).toLocaleTimeString()}</td>
                <td style="padding: 10px;"><b>Database</b></td>
                <td style="padding: 10px;"><span class="badge-status status-draft">MIGRATION</span></td>
                <td style="padding: 10px;">system</td>
                <td style="padding: 10px; font-family: var(--font-mono); font-size: 11px;">DDL sync completed for tables</td>
              </tr>
            </tbody>
          </table>
        </div>
      \`;
    }

    // 5. 5-Tier RBAC View (/studio/users)
    async function showRbac() {
      activeView = 'rbac';
      clearActiveNavs();
      const el = document.getElementById('navItemRbac');
      if (el) el.classList.add('active');

      document.getElementById('viewTitle').textContent = 'Users & 5-Tier RBAC Matrix';
      document.getElementById('viewSubtitle').textContent = 'Role-based access control, user accounts, field-level masks, and permission governance';
      document.getElementById('toolbarActions').innerHTML = \`
        <button class="btn btn-secondary" onclick="showRbac()">🔄 Refresh Users</button>
        <button class="btn btn-primary" onclick="toggleAddUserForm()">+ Add New User</button>
      \`;

      document.getElementById('tableContainer').style.display = 'none';
      const container = document.getElementById('customViewContainer');
      container.style.display = 'block';

      // Fetch live user accounts from backend
      let users = [];
      try {
        const res = await fetch('/api/v1/auth/users');
        const json = await res.json();
        users = json.users || [];
      } catch (err) {}

      container.innerHTML = \`
        <div class="kpi-grid">
          <div class="kpi-card">
            <span class="kpi-label">Tier 1 • Guest</span>
            <span style="font-size: 14px; font-weight: 700; color: #94a3b8; margin: 4px 0;">Public Read-Only</span>
            <span style="font-size: 11px; color: var(--text-muted);">Unauthenticated visitors</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Tier 2 • User</span>
            <span style="font-size: 14px; font-weight: 700; color: #60a5fa; margin: 4px 0;">Self Record CRUD</span>
            <span style="font-size: 11px; color: var(--text-muted);">Scoped by tenant / owner_id</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Tier 3 • Desk User</span>
            <span style="font-size: 14px; font-weight: 700; color: #34d399; margin: 4px 0;">Operational Staff</span>
            <span style="font-size: 11px; color: var(--text-muted);">DocStatus Submit & Cancel</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Tier 4/5 • Managers</span>
            <span style="font-size: 14px; font-weight: 700; color: #f59e0b; margin: 4px 0;">System & Security</span>
            <span style="font-size: 11px; color: var(--text-muted);">Audit, Schema, Encryption</span>
          </div>
        </div>

        <!-- Add User Inline Form (Hidden by default) -->
        <div id="addUserFormCard" class="telemetry-card" style="display: none; border-color: var(--primary);">
          <div class="telemetry-header">
            <span>👤 Register New User / Assign 5-Tier Role</span>
            <button class="btn btn-secondary" style="padding: 2px 6px;" onclick="toggleAddUserForm()">✕ Close</button>
          </div>
          <form onsubmit="handleCreateUser(event)" style="display: flex; flex-direction: column; gap: 14px;">
            <div class="form-grid">
              <div class="form-group">
                <label class="form-label">Full Name</label>
                <input type="text" id="newUserName" class="form-input" placeholder="e.g. John Doe" required />
              </div>
              <div class="form-group">
                <label class="form-label">Email Address</label>
                <input type="email" id="newUserEmail" class="form-input" placeholder="user@company.com" required />
              </div>
              <div class="form-group">
                <label class="form-label">5-Tier Assigned Role</label>
                <select id="newUserRole" class="form-input" style="color: #fff; background: var(--bg-canvas);">
                  <option value="user">Tier 2: Standard User (Self CRUD)</option>
                  <option value="desk_user">Tier 3: Desk User (Operational Submit/Cancel)</option>
                  <option value="admin">Tier 4: System Manager (Admin Clearance)</option>
                  <option value="security_officer">Tier 5: Security Officer (Audit & Purge)</option>
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">Initial Password</label>
                <input type="password" id="newUserPassword" class="form-input" placeholder="••••••••" required />
              </div>
            </div>
            <div style="display: flex; justify-content: flex-end; gap: 8px;">
              <button type="button" class="btn btn-secondary" onclick="toggleAddUserForm()">Cancel</button>
              <button type="submit" class="btn btn-primary" id="createUserBtn">Save & Register User</button>
            </div>
          </form>
        </div>

        <!-- Active User Accounts Table -->
        <div class="telemetry-card">
          <div class="telemetry-header">
            <span>👥 Active User Accounts in System</span>
            <span style="font-size: 11px; color: var(--text-muted);">API: /api/v1/auth/users</span>
          </div>
          <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
            <thead>
              <tr style="border-bottom: 1px solid var(--border);">
                <th style="padding: 10px; text-align: left;">Name</th>
                <th style="padding: 10px; text-align: left;">Email</th>
                <th style="padding: 10px; text-align: left;">Assigned Role</th>
                <th style="padding: 10px; text-align: left;">Tier Clearance</th>
                <th style="padding: 10px; text-align: center;">Status</th>
              </tr>
            </thead>
            <tbody>
              \${users.map(u => \`
                <tr style="border-bottom: 1px solid var(--border);">
                  <td style="padding: 10px; font-weight: 600; color: #fff;">\${u.name || '-'}</td>
                  <td style="padding: 10px; font-family: var(--font-mono); color: var(--text-muted);">\${u.email}</td>
                  <td style="padding: 10px;"><span class="badge-status status-submitted">\${u.role.toUpperCase()}</span></td>
                  <td style="padding: 10px; font-size: 11px; color: var(--text-muted);">\${u.role === 'admin' ? 'Tier 4: System Manager' : (u.role === 'security_officer' ? 'Tier 5: Security Officer' : (u.role === 'desk_user' ? 'Tier 3: Desk User' : 'Tier 2: User'))}</td>
                  <td style="padding: 10px; text-align: center;"><span style="color: var(--success); font-size: 11px;">● Active</span></td>
                </tr>
              \`).join('')}
            </tbody>
          </table>
        </div>

        <div class="telemetry-card">
          <div class="telemetry-header">
            <span>🛡️ Permission Matrix across Entities</span>
            <span style="font-size: 11px; color: var(--text-muted);">Rule-evaluated per request</span>
          </div>
          <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
            <thead>
              <tr style="border-bottom: 1px solid var(--border);">
                <th style="padding: 10px; text-align: left;">Role</th>
                <th style="padding: 10px; text-align: center;">Read</th>
                <th style="padding: 10px; text-align: center;">Create</th>
                <th style="padding: 10px; text-align: center;">Update</th>
                <th style="padding: 10px; text-align: center;">Submit</th>
                <th style="padding: 10px; text-align: center;">Cancel</th>
                <th style="padding: 10px; text-align: center;">Purge</th>
              </tr>
            </thead>
            <tbody>
              <tr style="border-bottom: 1px solid var(--border);">
                <td style="padding: 10px;"><b>Tier 1: Guest</b></td>
                <td style="padding: 10px; text-align: center;">✅ Public</td>
                <td style="padding: 10px; text-align: center;">❌</td>
                <td style="padding: 10px; text-align: center;">❌</td>
                <td style="padding: 10px; text-align: center;">❌</td>
                <td style="padding: 10px; text-align: center;">❌</td>
                <td style="padding: 10px; text-align: center;">❌</td>
              </tr>
              <tr style="border-bottom: 1px solid var(--border);">
                <td style="padding: 10px;"><b>Tier 2: User</b></td>
                <td style="padding: 10px; text-align: center;">✅ Own</td>
                <td style="padding: 10px; text-align: center;">✅ Own</td>
                <td style="padding: 10px; text-align: center;">✅ Own (Draft)</td>
                <td style="padding: 10px; text-align: center;">❌</td>
                <td style="padding: 10px; text-align: center;">❌</td>
                <td style="padding: 10px; text-align: center;">❌</td>
              </tr>
              <tr style="border-bottom: 1px solid var(--border);">
                <td style="padding: 10px;"><b>Tier 3: Desk User</b></td>
                <td style="padding: 10px; text-align: center;">✅ All</td>
                <td style="padding: 10px; text-align: center;">✅ All</td>
                <td style="padding: 10px; text-align: center;">✅ All (Draft)</td>
                <td style="padding: 10px; text-align: center;">✅ Yes</td>
                <td style="padding: 10px; text-align: center;">✅ Yes</td>
                <td style="padding: 10px; text-align: center;">❌</td>
              </tr>
              <tr style="border-bottom: 1px solid var(--border);">
                <td style="padding: 10px;"><b>Tier 4: System Manager</b></td>
                <td style="padding: 10px; text-align: center;">✅ All</td>
                <td style="padding: 10px; text-align: center;">✅ All</td>
                <td style="padding: 10px; text-align: center;">✅ All</td>
                <td style="padding: 10px; text-align: center;">✅ Yes</td>
                <td style="padding: 10px; text-align: center;">✅ Yes</td>
                <td style="padding: 10px; text-align: center;">✅ Soft-Delete</td>
              </tr>
              <tr style="border-bottom: 1px solid var(--border);">
                <td style="padding: 10px;"><b>Tier 5: Security Officer</b></td>
                <td style="padding: 10px; text-align: center;">✅ All</td>
                <td style="padding: 10px; text-align: center;">✅ All</td>
                <td style="padding: 10px; text-align: center;">✅ All</td>
                <td style="padding: 10px; text-align: center;">✅ Yes</td>
                <td style="padding: 10px; text-align: center;">✅ Yes</td>
                <td style="padding: 10px; text-align: center;">✅ Permanent Purge</td>
              </tr>
            </tbody>
          </table>
        </div>
      \`;
    }

    function toggleAddUserForm() {
      const card = document.getElementById('addUserFormCard');
      if (!card) return;
      card.style.display = card.style.display === 'none' ? 'block' : 'none';
    }

    async function handleCreateUser(e) {
      e.preventDefault();
      const name = document.getElementById('newUserName').value.trim();
      const email = document.getElementById('newUserEmail').value.trim();
      const role = document.getElementById('newUserRole').value;
      const password = document.getElementById('newUserPassword').value;
      const btn = document.getElementById('createUserBtn');

      btn.disabled = true;
      btn.textContent = 'Saving...';

      try {
        const res = await fetch('/api/v1/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, email, role, password })
        });
        const data = await res.json();
        if (res.ok) {
          alert('User ' + data.user.email + ' created successfully with role ' + data.user.role + '!');
          showRbac();
        } else {
          alert('Failed to create user: ' + (data.message || 'Error'));
          btn.disabled = false;
          btn.textContent = 'Save & Register User';
        }
      } catch (err) {
        alert('Error creating user: ' + err.message);
        btn.disabled = false;
        btn.textContent = 'Save & Register User';
      }
    }

    // 6. System Settings View (/studio/settings)
    async function showSettings() {
      activeView = 'settings';
      clearActiveNavs();
      const el = document.getElementById('navItemSettings');
      if (el) el.classList.add('active');

      document.getElementById('viewTitle').textContent = 'System & Database Engine Settings';
      document.getElementById('viewSubtitle').textContent = 'Switch active database adapters (SQLite / PostgreSQL / MySQL), test connections, and configure app.conf';
      document.getElementById('toolbarActions').innerHTML = \`
        <button class="btn btn-secondary" onclick="showSettings()">🔄 Refresh Settings</button>
      \`;

      document.getElementById('tableContainer').style.display = 'none';
      const container = document.getElementById('customViewContainer');
      container.style.display = 'block';

      // Fetch active database details
      let dbInfo = { dialect: 'sqlite', connected: true, wal_mode: true };
      try {
        const res = await fetch('/api/v1/system/database');
        dbInfo = await res.json();
      } catch (err) {}

      // Fetch active SMS gateway details
      let smsInfo = { provider: 'mock', sender_id: 'NANDI' };
      try {
        const smsRes = await fetch('/api/v1/system/sms');
        smsInfo = await smsRes.json();
      } catch (err) {}

      const dialect = (dbInfo.dialect || 'sqlite').toLowerCase();
      const smsProvider = (smsInfo.provider || 'mock').toLowerCase();

      container.innerHTML = \`
        <!-- Database Adapter Manager & Switcher Card -->
        <div class="telemetry-card">
          <div class="telemetry-header">
            <span>🗄️ Database Engine Switcher & Adapter Manager</span>
            <span id="activeDbBadge" class="badge-status status-submitted" style="font-size: 11px;">● ACTIVE: \${dialect.toUpperCase()} \${dialect==='sqlite' ? '(WAL MODE)' : ''}</span>
          </div>
          <p style="font-size: 13px; color: var(--text-muted); margin-bottom: 16px;">
            NANDI allows switching your database engine at any time. Pick a dialect below, test connectivity, and hot-swap your runtime database directly from the UI.
          </p>

          <!-- 3 Dialect Preset Cards -->
          <div class="action-grid" style="margin-bottom: 16px;">
            <div class="action-card" id="cardSqlite" onclick="selectDbPreset('sqlite')" style="\${dialect==='sqlite' ? 'border-color: var(--primary); background: var(--bg-panel);' : ''}">
              <h4>🗄️ SQLite (Embedded WAL)</h4>
              <p>Zero dependencies, embedded in-process engine. Ultra-fast local development and edge appliances.</p>
              <div style="font-size: 11px; font-family: var(--font-mono); color: var(--accent); margin-top: 4px;">sqlite://./data/bloodbank.db</div>
            </div>
            <div class="action-card" id="cardPostgres" onclick="selectDbPreset('postgres')" style="\${dialect==='postgres' ? 'border-color: var(--primary); background: var(--bg-panel);' : ''}">
              <h4>🐘 PostgreSQL (Enterprise)</h4>
              <p>Clustered production database with JSONB indexing, high concurrency, and horizontal scaling.</p>
              <div style="font-size: 11px; font-family: var(--font-mono); color: var(--accent); margin-top: 4px;">postgres://postgres:password@localhost:5432/bloodbank</div>
            </div>
            <div class="action-card" id="cardMysql" onclick="selectDbPreset('mysql')" style="\${dialect==='mysql' ? 'border-color: var(--primary); background: var(--bg-panel);' : ''}">
              <h4>🐬 MySQL / MariaDB (Cloud RDS)</h4>
              <p>Clustered relational storage compatible with AWS RDS, Google Cloud SQL, and MariaDB clusters.</p>
              <div style="font-size: 11px; font-family: var(--font-mono); color: var(--accent); margin-top: 4px;">mysql://root:password@localhost:3306/bloodbank</div>
            </div>
          </div>

          <!-- Connection Form & Action Panel -->
          <div style="background: var(--bg-panel); border: 1px solid var(--border); border-radius: 8px; padding: 18px; margin-bottom: 16px;">
            <div class="form-group" style="margin-bottom: 12px;">
              <label class="form-label">Database Connection URL (Scheme determines adapter: sqlite://, postgres://, mysql://)</label>
              <input type="text" id="dbUrlInput" class="form-input font-mono" placeholder="e.g. postgres://postgres:password@localhost:5432/bloodbank" value="\${dialect==='postgres' ? 'postgres://postgres:password@localhost:5432/bloodbank' : (dialect==='mysql' ? 'mysql://root:password@localhost:3306/bloodbank' : 'sqlite://./data/bloodbank.db')}" />
            </div>

            <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; flex-wrap: wrap; gap: 8px;">
              <label class="checkbox-wrap">
                <input type="checkbox" id="migrateDataCheckbox" checked />
                <span>Automatically copy and migrate existing entity tables & records to the new database</span>
              </label>
              <span style="font-size: 11px; color: var(--text-muted); font-family: var(--font-mono);">Persists to config/app.conf</span>
            </div>

            <!-- Live Test Status Banner -->
            <div id="dbTestStatusBanner" style="display: none; padding: 10px 14px; border-radius: 6px; font-size: 12px; margin-bottom: 14px;"></div>

            <div style="display: flex; justify-content: flex-end; gap: 8px;">
              <button class="btn btn-secondary" onclick="testDbConnection()">🧪 Test Connection</button>
              <button class="btn btn-primary" onclick="switchDbConnection()">🚀 Switch Active Database</button>
            </div>
          </div>
        </div>

        <!-- SMS & OTP Service Provider Switcher Card -->
        <div class="telemetry-card">
          <div class="telemetry-header">
            <span>📱 SMS & OTP Gateway Switcher (MSG91 / Twilio / Dev Mock)</span>
            <span id="activeSmsBadge" class="badge-status status-submitted" style="font-size: 11px;">● ACTIVE: \${smsProvider.toUpperCase()}</span>
          </div>
          <p style="font-size: 13px; color: var(--text-muted); margin-bottom: 16px;">
            Select your outbound SMS delivery service for Customer Phone OTP authentication, booking alerts, and instant verification codes.
          </p>

          <!-- 3 Provider Preset Cards -->
          <div class="action-grid" style="margin-bottom: 16px;">
            <div class="action-card" id="cardSmsMsg91" onclick="selectSmsPreset('msg91')" style="\${smsProvider==='msg91' ? 'border-color: var(--primary); background: var(--bg-panel);' : ''}">
              <h4>📱 MSG91 (India DLT Compliant)</h4>
              <p>DLT registered Flow API, high delivery rates for OTPs and transaction alerts across all Indian operators.</p>
              <div style="font-size: 11px; font-family: var(--font-mono); color: var(--accent); margin-top: 4px;">https://control.msg91.com/api/v5/flow/</div>
            </div>
            <div class="action-card" id="cardSmsTwilio" onclick="selectSmsPreset('twilio')" style="\${smsProvider==='twilio' ? 'border-color: var(--primary); background: var(--bg-panel);' : ''}">
              <h4>🌍 Twilio (Global Telecom)</h4>
              <p>Global coverage across 180+ countries with programmable numbers and regulatory compliance.</p>
              <div style="font-size: 11px; font-family: var(--font-mono); color: var(--accent); margin-top: 4px;">https://api.twilio.com/2010-04-01/</div>
            </div>
            <div class="action-card" id="cardSmsMock" onclick="selectSmsPreset('mock')" style="\${smsProvider==='mock' ? 'border-color: var(--primary); background: var(--bg-panel);' : ''}">
              <h4>🧪 Dev Mock (Console Sandbox)</h4>
              <p>Zero cost & zero setup. Dispatches OTPs to memory and API responses for local UI and app testing.</p>
              <div style="font-size: 11px; font-family: var(--font-mono); color: var(--accent); margin-top: 4px;">In-Memory Delivery Log</div>
            </div>
          </div>

          <!-- Provider Configuration Panel -->
          <div style="background: var(--bg-panel); border: 1px solid var(--border); border-radius: 8px; padding: 18px; margin-bottom: 16px;">
            <input type="hidden" id="selectedSmsProvider" value="\${smsProvider}" />

            <!-- MSG91 Form Fields -->
            <div id="smsMsg91Fields" style="\${smsProvider==='msg91' ? 'display: block;' : 'display: none;'}">
              <div class="form-grid" style="margin-bottom: 12px;">
                <div class="form-group">
                  <label class="form-label">MSG91 Auth Key</label>
                  <input type="password" id="smsMsg91AuthKey" class="form-input font-mono" placeholder="Enter MSG91 Authkey..." value="\${smsInfo.auth_key_masked || ''}" />
                </div>
                <div class="form-group">
                  <label class="form-label">Sender ID (DLT Approved 6-char Header)</label>
                  <input type="text" id="smsMsg91SenderId" class="form-input font-mono" placeholder="e.g. NANDIB" value="\${smsInfo.sender_id || 'NANDI'}" />
                </div>
                <div class="form-group full">
                  <label class="form-label">Flow / Template ID (Optional for custom DLT routes)</label>
                  <input type="text" id="smsMsg91TemplateId" class="form-input font-mono" placeholder="e.g. 64a8f90b..." value="\${smsInfo.template_id || ''}" />
                </div>
              </div>
            </div>

            <!-- Twilio Form Fields -->
            <div id="smsTwilioFields" style="\${smsProvider==='twilio' ? 'display: block;' : 'display: none;'}">
              <div class="form-grid" style="margin-bottom: 12px;">
                <div class="form-group">
                  <label class="form-label">Twilio Account SID</label>
                  <input type="text" id="smsTwilioSid" class="form-input font-mono" placeholder="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" value="\${smsInfo.account_sid_masked || ''}" />
                </div>
                <div class="form-group">
                  <label class="form-label">Twilio Auth Token</label>
                  <input type="password" id="smsTwilioToken" class="form-input font-mono" placeholder="Auth Token..." />
                </div>
                <div class="form-group full">
                  <label class="form-label">From Phone Number (E.164 or Alphanumeric Sender)</label>
                  <input type="text" id="smsTwilioFrom" class="form-input font-mono" placeholder="e.g. +1234567890" value="\${smsInfo.from_number || ''}" />
                </div>
              </div>
            </div>

            <!-- Mock Notice -->
            <div id="smsMockFields" style="\${smsProvider==='mock' ? 'display: block;' : 'display: none;'} margin-bottom: 14px;">
              <div style="font-size: 13px; color: var(--text-muted); background: var(--bg-surface); padding: 12px; border-radius: 6px; border: 1px dashed var(--border);">
                🧪 <strong>Mock Sandbox Active</strong>: OTP codes are printed to your terminal server logs and returned in dev API responses (<code style="color: var(--accent);">res.devCode</code>). No real SMS charges will be incurred.
              </div>
            </div>

            <!-- Test Phone & Action Row -->
            <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; flex-wrap: wrap; gap: 10px; border-top: 1px solid var(--border); padding-top: 14px;">
              <div style="display: flex; align-items: center; gap: 8px; flex: 1; min-width: 260px;">
                <input type="text" id="testSmsPhoneInput" class="form-input font-mono" placeholder="Recipient Mobile (e.g. 9876543210)" style="max-width: 320px;" />
                <button class="btn btn-secondary" onclick="testSmsDelivery()">🧪 Send Test SMS</button>
              </div>
              <button class="btn btn-primary" onclick="switchSmsProvider()">🚀 Save & Switch SMS Provider</button>
            </div>

            <!-- Live Test Status Banner -->
            <div id="smsTestStatusBanner" style="display: none; padding: 10px 14px; border-radius: 6px; font-size: 12px;"></div>
          </div>
        </div>

        <div class="telemetry-card">
          <div class="telemetry-header">
            <span>⚙️ Runtime Configuration (app.conf)</span>
            <span style="font-size: 11px; color: var(--text-muted);">Active in memory</span>
          </div>
          <div class="form-grid">
            <div class="form-group">
              <label class="form-label">HTTP Server Port</label>
              <input type="text" class="form-input font-mono" value="8090" readonly />
            </div>
            <div class="form-group">
              <label class="form-label">Active Database Dialect</label>
              <input type="text" class="form-input font-mono" value="\${dialect.toUpperCase()}" readonly />
            </div>
            <div class="form-group">
              <label class="form-label">SSRF Protection</label>
              <input type="text" class="form-input" value="Active (Connection-Time IP Pinning)" readonly />
            </div>
            <div class="form-group">
              <label class="form-label">Formula AST Sandbox</label>
              <input type="text" class="form-input" value="Timeout: 100ms, Step Budget: 500" readonly />
            </div>
            <div class="form-group full">
              <label class="form-label">CORS Whitelist</label>
              <input type="text" class="form-input font-mono" value="*" />
            </div>
          </div>
        </div>
      \`;
    }

    function selectDbPreset(dialect) {
      const urlInput = document.getElementById('dbUrlInput');
      const cards = ['cardSqlite', 'cardPostgres', 'cardMysql'];
      cards.forEach(c => {
        const el = document.getElementById(c);
        if (el) {
          el.style.borderColor = 'var(--border)';
          el.style.background = 'var(--bg-surface)';
        }
      });

      if (dialect === 'sqlite') {
        urlInput.value = 'sqlite://./data/bloodbank.db';
        document.getElementById('cardSqlite').style.borderColor = 'var(--primary)';
        document.getElementById('cardSqlite').style.background = 'var(--bg-panel)';
      } else if (dialect === 'postgres') {
        urlInput.value = 'postgres://postgres:password@localhost:5432/bloodbank';
        document.getElementById('cardPostgres').style.borderColor = 'var(--primary)';
        document.getElementById('cardPostgres').style.background = 'var(--bg-panel)';
      } else if (dialect === 'mysql') {
        urlInput.value = 'mysql://root:password@localhost:3306/bloodbank';
        document.getElementById('cardMysql').style.borderColor = 'var(--primary)';
        document.getElementById('cardMysql').style.background = 'var(--bg-panel)';
      }
    }

    async function testDbConnection() {
      const url = document.getElementById('dbUrlInput').value.trim();
      const banner = document.getElementById('dbTestStatusBanner');
      banner.style.display = 'block';
      banner.style.background = 'rgba(59, 130, 246, 0.15)';
      banner.style.border = '1px solid rgba(59, 130, 246, 0.3)';
      banner.style.color = '#93c5fd';
      banner.textContent = 'Pinging database connection...';

      try {
        const res = await fetch('/api/v1/system/database/test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url })
        });
        const data = await res.json();
        if (res.ok) {
          banner.style.background = 'rgba(16, 185, 129, 0.15)';
          banner.style.border = '1px solid rgba(16, 185, 129, 0.3)';
          banner.style.color = '#6ee7b7';
          banner.textContent = '✓ ' + data.message;
        } else {
          banner.style.background = 'rgba(239, 68, 68, 0.15)';
          banner.style.border = '1px solid rgba(239, 68, 68, 0.3)';
          banner.style.color = '#fca5a5';
          banner.textContent = '✕ ' + data.message + (data.suggestion ? ' — ' + data.suggestion : '');
        }
      } catch (err) {
        banner.style.background = 'rgba(239, 68, 68, 0.15)';
        banner.style.border = '1px solid rgba(239, 68, 68, 0.3)';
        banner.style.color = '#fca5a5';
        banner.textContent = 'Network error testing database: ' + err.message;
      }
    }

    async function switchDbConnection() {
      const url = document.getElementById('dbUrlInput').value.trim();
      const migrateData = document.getElementById('migrateDataCheckbox').checked;
      const banner = document.getElementById('dbTestStatusBanner');

      if (!confirm('Are you sure you want to switch the active database to:\\\\n' + url + '\\\\n\\\\nThis will hot-swap the runtime database and update config/app.conf.')) {
        return;
      }

      banner.style.display = 'block';
      banner.style.background = 'rgba(59, 130, 246, 0.15)';
      banner.style.border = '1px solid rgba(59, 130, 246, 0.3)';
      banner.style.color = '#93c5fd';
      banner.textContent = 'Syncing tables, migrating data, and hot-swapping database adapter...';

      try {
        const res = await fetch('/api/v1/system/database/switch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url, migrateData })
        });
        const data = await res.json();
        if (res.ok) {
          banner.style.background = 'rgba(16, 185, 129, 0.15)';
          banner.style.border = '1px solid rgba(16, 185, 129, 0.3)';
          banner.style.color = '#6ee7b7';
          banner.textContent = '🎉 ' + data.message;
          alert('Database switched successfully! ' + data.message);
          showSettings();
        } else {
          banner.style.background = 'rgba(239, 68, 68, 0.15)';
          banner.style.border = '1px solid rgba(239, 68, 68, 0.3)';
          banner.style.color = '#fca5a5';
          banner.textContent = '✕ Switch failed: ' + data.message;
        }
      } catch (err) {
        banner.style.background = 'rgba(239, 68, 68, 0.15)';
        banner.style.border = '1px solid rgba(239, 68, 68, 0.3)';
        banner.style.color = '#fca5a5';
        banner.textContent = 'Error switching database: ' + err.message;
      }
    }

    function selectSmsPreset(provider) {
      document.getElementById('selectedSmsProvider').value = provider;
      const cards = ['cardSmsMsg91', 'cardSmsTwilio', 'cardSmsMock'];
      cards.forEach(c => {
        const el = document.getElementById(c);
        if (el) {
          el.style.borderColor = 'var(--border)';
          el.style.background = 'var(--bg-surface)';
        }
      });

      const activeCard = provider === 'msg91' ? 'cardSmsMsg91' : (provider === 'twilio' ? 'cardSmsTwilio' : 'cardSmsMock');
      const el = document.getElementById(activeCard);
      if (el) {
        el.style.borderColor = 'var(--primary)';
        el.style.background = 'var(--bg-panel)';
      }

      document.getElementById('smsMsg91Fields').style.display = provider === 'msg91' ? 'block' : 'none';
      document.getElementById('smsTwilioFields').style.display = provider === 'twilio' ? 'block' : 'none';
      document.getElementById('smsMockFields').style.display = provider === 'mock' ? 'block' : 'none';
    }

    async function testSmsDelivery() {
      const provider = document.getElementById('selectedSmsProvider').value;
      const phone = document.getElementById('testSmsPhoneInput').value.trim();
      const banner = document.getElementById('smsTestStatusBanner');

      if (!phone) {
        alert('Please enter a recipient mobile number to send test SMS.');
        return;
      }

      banner.style.display = 'block';
      banner.style.background = 'rgba(59, 130, 246, 0.15)';
      banner.style.border = '1px solid rgba(59, 130, 246, 0.3)';
      banner.style.color = '#93c5fd';
      banner.textContent = 'Dispatching test SMS via ' + provider.toUpperCase() + '...';

      const payload = { provider, phone };
      if (provider === 'msg91') {
        const key = document.getElementById('smsMsg91AuthKey').value.trim();
        if (key && !key.includes('***')) payload.auth_key = key;
        payload.sender_id = document.getElementById('smsMsg91SenderId').value.trim();
        payload.template_id = document.getElementById('smsMsg91TemplateId').value.trim();
      } else if (provider === 'twilio') {
        const sid = document.getElementById('smsTwilioSid').value.trim();
        const tok = document.getElementById('smsTwilioToken').value.trim();
        if (sid && !sid.includes('***')) payload.account_sid = sid;
        if (tok) payload.auth_token = tok;
        payload.from_number = document.getElementById('smsTwilioFrom').value.trim();
      }

      try {
        const res = await fetch('/api/v1/system/sms/test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (res.ok) {
          banner.style.background = 'rgba(16, 185, 129, 0.15)';
          banner.style.border = '1px solid rgba(16, 185, 129, 0.3)';
          banner.style.color = '#6ee7b7';
          banner.textContent = '✓ ' + data.message;
        } else {
          banner.style.background = 'rgba(239, 68, 68, 0.15)';
          banner.style.border = '1px solid rgba(239, 68, 68, 0.3)';
          banner.style.color = '#fca5a5';
          banner.textContent = '✕ ' + data.message + (data.suggestion ? ' — ' + data.suggestion : '');
        }
      } catch (err) {
        banner.style.background = 'rgba(239, 68, 68, 0.15)';
        banner.style.border = '1px solid rgba(239, 68, 68, 0.3)';
        banner.style.color = '#fca5a5';
        banner.textContent = 'Network error testing SMS: ' + err.message;
      }
    }

    async function switchSmsProvider() {
      const provider = document.getElementById('selectedSmsProvider').value;
      const banner = document.getElementById('smsTestStatusBanner');

      if (!confirm('Are you sure you want to switch the active SMS & OTP provider to ' + provider.toUpperCase() + '?\\\\n\\\\nThis will hot-swap the runtime provider and persist to config/app.conf.')) {
        return;
      }

      banner.style.display = 'block';
      banner.style.background = 'rgba(59, 130, 246, 0.15)';
      banner.style.border = '1px solid rgba(59, 130, 246, 0.3)';
      banner.style.color = '#93c5fd';
      banner.textContent = 'Saving configuration and hot-swapping active SMS provider...';

      const payload = { provider };
      if (provider === 'msg91') {
        const key = document.getElementById('smsMsg91AuthKey').value.trim();
        if (key && !key.includes('***')) payload.auth_key = key;
        payload.sender_id = document.getElementById('smsMsg91SenderId').value.trim();
        payload.template_id = document.getElementById('smsMsg91TemplateId').value.trim();
      } else if (provider === 'twilio') {
        const sid = document.getElementById('smsTwilioSid').value.trim();
        const tok = document.getElementById('smsTwilioToken').value.trim();
        if (sid && !sid.includes('***')) payload.account_sid = sid;
        if (tok) payload.auth_token = tok;
        payload.from_number = document.getElementById('smsTwilioFrom').value.trim();
      }

      try {
        const res = await fetch('/api/v1/system/sms/switch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (res.ok) {
          banner.style.background = 'rgba(16, 185, 129, 0.15)';
          banner.style.border = '1px solid rgba(16, 185, 129, 0.3)';
          banner.style.color = '#6ee7b7';
          banner.textContent = '🎉 ' + data.message;
          alert('SMS Provider switched successfully to ' + provider.toUpperCase() + '!');
          showSettings();
        } else {
          banner.style.background = 'rgba(239, 68, 68, 0.15)';
          banner.style.border = '1px solid rgba(239, 68, 68, 0.3)';
          banner.style.color = '#fca5a5';
          banner.textContent = '✕ Switch failed: ' + data.message;
        }
      } catch (err) {
        banner.style.background = 'rgba(239, 68, 68, 0.15)';
        banner.style.border = '1px solid rgba(239, 68, 68, 0.3)';
        banner.style.color = '#fca5a5';
        banner.textContent = 'Error switching SMS provider: ' + err.message;
      }
    }

    // 7. Backup & Restore View (/studio/backup)
    function showBackup() {
      activeView = 'backup';
      clearActiveNavs();
      const el = document.getElementById('navItemBackup');
      if (el) el.classList.add('active');

      document.getElementById('viewTitle').textContent = 'Database Backup & Restore';
      document.getElementById('viewSubtitle').textContent = 'On-demand JSON/SQL snapshots and instant point-in-time restoration';
      document.getElementById('toolbarActions').innerHTML = \`
        <button class="btn btn-primary" onclick="backupDatabase()">💾 Download Backup Now</button>
      \`;

      document.getElementById('tableContainer').style.display = 'none';
      const container = document.getElementById('customViewContainer');
      container.style.display = 'block';

      container.innerHTML = \`
        <div class="telemetry-card">
          <div class="telemetry-header">
            <span>💾 On-Demand Database Backup</span>
            <span style="font-size: 11px; color: var(--text-muted);">GET /api/v1/system/backup</span>
          </div>
          <p style="font-size: 13px; color: var(--text-muted); margin-bottom: 16px;">
            Export a full JSON snapshot of all registered entity tables, schemas, and change histories. 
            Backups can be stored in secure cold storage or restored onto another NANDI instance.
          </p>
          <button class="btn btn-accent" onclick="backupDatabase()">📥 Download Full Snapshot (.json)</button>
        </div>

        <div class="telemetry-card">
          <div class="telemetry-header">
            <span>📥 Restore Database from Snapshot</span>
            <span style="font-size: 11px; color: var(--text-muted);">POST /api/v1/system/restore</span>
          </div>
          <p style="font-size: 13px; color: var(--text-muted); margin-bottom: 16px;">
            Upload a valid NANDI JSON backup snapshot to restore database state. 
            All entity records will be safely restored within a transaction.
          </p>
          <button class="btn btn-secondary" onclick="document.getElementById('restoreFileInput').click()">Select Snapshot File (.json)</button>
        </div>
      \`;
    }

    // -------------------------------------------------------------
    // 8. Guided Quickstart Setup Wizard (/studio/wizard)
    // -------------------------------------------------------------
    let wizardCurrentStep = 1;
    const WIZARD_PLUGINS = [
      {
        id: 'cache',
        name: 'Pluggable Cache Engine',
        icon: '⚡',
        badge: 'Performance',
        desc: 'Dual-layer caching (In-Memory LRU + Redis L2) with automated multi-tier cache invalidation on entity mutations.',
        endpoints: ['Repo Auto-Cache', 'Redis L2 Support'],
        ram: 4
      },
      {
        id: 'prometheus',
        name: 'Prometheus & K8s Probes',
        icon: '📊',
        badge: 'Observability',
        desc: 'Prometheus metrics text exposition format with Kubernetes /healthz (liveness) and /readyz (DB ping) probes.',
        endpoints: ['/metrics', '/healthz', '/readyz'],
        ram: 2
      },
      {
        id: 'merkle_audit',
        name: 'Merkle Audit Vault',
        icon: '🔐',
        badge: 'Compliance',
        desc: 'Cryptographic SHA-256 hash chaining of mutation logs with mathematical tamper detection & verify endpoint.',
        endpoints: ['/api/v1/system/audit/verify'],
        ram: 2
      },
      {
        id: 'otp_auth',
        name: 'Customer OTP Auth',
        icon: '📲',
        badge: 'Authentication',
        desc: 'Passwordless 6-digit phone/email OTP verification flow with 30-day bearer JWT token issuance.',
        endpoints: ['/api/v1/auth/otp/send', '/api/v1/auth/otp/verify'],
        ram: 3
      },
      {
        id: 'payments',
        name: 'Unified Payments Engine',
        icon: '💳',
        badge: 'Fintech',
        desc: 'Multi-gateway checkout engine supporting Razorpay UPI, Cashfree, Stripe, and Mock with HMAC verification.',
        endpoints: ['/api/v1/payments/create-order', '/api/v1/payments/webhook/*'],
        ram: 4
      },
      {
        id: 'barcode',
        name: 'Barcode & QR Vector Engine',
        icon: '🏷️',
        badge: 'Hardware',
        desc: 'Zero-dependency pure TypeScript ISO/IEC 18004 QR and Code-128 vector rendering for physical labels & passes.',
        endpoints: ['/api/v1/system/barcode'],
        ram: 2
      },
      {
        id: 'notifications',
        name: 'Multi-Channel Dispatcher',
        icon: '📡',
        badge: 'Messaging',
        desc: 'Transactional dispatch via MSG91, Twilio, WhatsApp Cloud API, and FCM Push with connection-time SSRF protection.',
        endpoints: ['/api/v1/notifications/send'],
        ram: 4
      },
      {
        id: 'websockets',
        name: 'Real-Time WebSockets Hub',
        icon: '🔄',
        badge: 'Real-time',
        desc: 'High-frequency PubSub WebSocket hub with room-based broadcast isolation and connection lifecycle management.',
        endpoints: ['ws://<host>:<port>/ws'],
        ram: 5
      },
      {
        id: 'fts5_search',
        name: 'Universal FTS5 Search',
        icon: '🔍',
        badge: 'Search',
        desc: 'Ranked BM25 full-text indexing and fast multi-entity search query pipeline across all registered entities.',
        endpoints: ['/api/v1/search'],
        ram: 3
      },
      {
        id: 'mcp_ai',
        name: 'Model Context Protocol (MCP)',
        icon: '🤖',
        badge: 'AI & Agents',
        desc: 'Standardized Model Context Protocol server exposing database entities as live AI tools to Claude Desktop & Gemini.',
        endpoints: ['/sse', '/mcp/messages'],
        ram: 4
      },
      {
        id: 'tenancy',
        name: 'Multi-Tenancy Engine',
        icon: '🏢',
        badge: 'SaaS Arch',
        desc: 'Row-level multi-tenant isolation, subdomain tenant resolution, and automatic database sandbox scoping.',
        endpoints: ['Tenant Scoped Repositories'],
        ram: 3
      },
      {
        id: 'filestorage',
        name: 'Cloud File Storage',
        icon: '📁',
        badge: 'Storage',
        desc: 'Direct-to-cloud presigned S3, Cloudflare R2, MinIO, and local filesystem uploads with mime validation.',
        endpoints: ['/api/v1/storage/upload', '/api/v1/storage/presigned'],
        ram: 3
      }
    ];

    let wizardData = {
      app: { name: 'My Nandi App', mode: 'fullstack', port: 8080, env: 'development' },
      i18n: { default_currency: 'INR', default_timezone: 'Asia/Kolkata' },
      plugins: ['cache', 'prometheus', 'merkle_audit', 'otp_auth', 'payments', 'barcode', 'notifications', 'websockets', 'fts5_search', 'mcp_ai', 'tenancy', 'filestorage'],
      database: { url: 'sqlite://./data/nandi.db' },
      sms: { provider: 'mock', sender_id: 'NANDI' },
      payments: { provider: 'mock' },
      admin: { name: 'Administrator', email: 'admin@nandi.local', password: 'admin' }
    };

    function toggleWizPlugin(id) {
      if (!wizardData.plugins) wizardData.plugins = [];
      const idx = wizardData.plugins.indexOf(id);
      if (idx >= 0) {
        wizardData.plugins.splice(idx, 1);
      } else {
        wizardData.plugins.push(id);
      }
      renderWizard();
    }

    function applyWizPreset(preset) {
      if (preset === 'titan') {
        wizardData.plugins = WIZARD_PLUGINS.map(p => p.id);
      } else if (preset === 'saas') {
        wizardData.plugins = ['cache', 'prometheus', 'merkle_audit', 'tenancy', 'fts5_search', 'filestorage'];
      } else if (preset === 'fintech') {
        wizardData.plugins = ['otp_auth', 'payments', 'barcode', 'notifications', 'cache', 'websockets'];
      } else if (preset === 'lean') {
        wizardData.plugins = ['cache', 'prometheus'];
      } else if (preset === 'clean') {
        wizardData.plugins = [];
      }
      renderWizard();
    }

    async function showWizard() {
      activeView = 'wizard';
      clearActiveNavs();
      const el = document.getElementById('navItemWizard');
      if (el) el.classList.add('active');

      document.getElementById('viewTitle').textContent = '🚀 Guided Application Setup Wizard';
      document.getElementById('viewSubtitle').textContent = 'Configure application identity, architectural superpower plugins, database engine, gateways, and admin credentials.';
      document.getElementById('toolbarActions').innerHTML = \`
        <button class="btn btn-secondary" onclick="showDashboard()">✕ Exit Wizard</button>
      \`;

      document.getElementById('tableContainer').style.display = 'none';
      const container = document.getElementById('customViewContainer');
      container.style.display = 'block';

      renderWizard();
    }

    function renderWizard() {
      const container = document.getElementById('customViewContainer');
      const steps = [
        { num: 1, title: 'Identity & Region', icon: '🏷️' },
        { num: 2, title: 'Superpower Grid', icon: '🧩' },
        { num: 3, title: 'Database Engine', icon: '🗄️' },
        { num: 4, title: 'Active Gateways', icon: '⚙️' },
        { num: 5, title: 'Admin & Launch', icon: '👤' }
      ];

      const stepperHtml = \`
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 24px; background: var(--bg-surface); padding: 16px 24px; border-radius: 8px; border: 1px solid var(--border); overflow-x: auto; gap: 12px;">
          \\\${steps.map(s => \`
            <div style="display: flex; align-items: center; gap: 8px; cursor: pointer; opacity: \\\${s.num === wizardCurrentStep ? '1' : (s.num < wizardCurrentStep ? '0.85' : '0.45')};" onclick="goToWizardStep(\\\${s.num})">
              <div style="width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 700; background: \\\${s.num === wizardCurrentStep ? 'var(--primary)' : (s.num < wizardCurrentStep ? '#10b981' : 'var(--bg-panel)')}; color: white; border: 1px solid \\\${s.num === wizardCurrentStep ? 'var(--primary)' : 'var(--border)'};">
                \\\${s.num < wizardCurrentStep ? '✓' : s.num}
              </div>
              <div style="white-space: nowrap;">
                <div style="font-size: 11px; text-transform: uppercase; color: var(--text-muted); font-weight: 600;">Step \\\${s.num}</div>
                <div style="font-size: 13px; font-weight: \\\${s.num === wizardCurrentStep ? '600' : '400'}; color: var(--text-main);">\\\${s.icon} \\\${s.title}</div>
              </div>
            </div>
            \\\${s.num < 5 ? \`<div style="flex: 1; height: 2px; background: \\\${s.num < wizardCurrentStep ? '#10b981' : 'var(--border)'}; min-width: 24px;"></div>\` : ''}
          \`).join('')}
        </div>
      \`;

      let stepContentHtml = '';

      if (wizardCurrentStep === 1) {
        stepContentHtml = \`
          <div class="telemetry-card">
            <div class="telemetry-header">
              <span>🏷️ Step 1: Application Identity & Regional Configuration</span>
              <span style="font-size: 12px; color: var(--text-muted);">Step 1 of 5</span>
            </div>
            <p style="font-size: 13px; color: var(--text-muted); margin-bottom: 18px;">
              Give your application a brand name and select currency, timezone, and operating mode.
            </p>
            <div class="form-grid">
              <div class="form-group">
                <label class="form-label">Application Name <span class="req">*</span></label>
                <input type="text" id="wizAppName" class="form-input" value="\\\${wizardData.app.name}" placeholder="e.g. Acme Ticketing or Metro POS" />
              </div>
              <div class="form-group">
                <label class="form-label">Operating Mode</label>
                <select id="wizAppMode" class="form-input">
                  <option value="fullstack" \\\${wizardData.app.mode === 'fullstack' ? 'selected' : ''}>Fullstack (Auto REST API + Studio Admin UI)</option>
                  <option value="api" \\\${wizardData.app.mode === 'api' ? 'selected' : ''}>Headless API Only (&lt; 25MB RAM Microservice)</option>
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">Default Base Currency</label>
                <select id="wizCurrency" class="form-input">
                  <option value="INR" \\\${wizardData.i18n.default_currency === 'INR' ? 'selected' : ''}>INR (₹ Indian Rupee)</option>
                  <option value="USD" \\\${wizardData.i18n.default_currency === 'USD' ? 'selected' : ''}>USD ($ US Dollar)</option>
                  <option value="GBP" \\\${wizardData.i18n.default_currency === 'GBP' ? 'selected' : ''}>GBP (£ British Pound)</option>
                  <option value="EUR" \\\${wizardData.i18n.default_currency === 'EUR' ? 'selected' : ''}>EUR (€ Euro)</option>
                  <option value="AED" \\\${wizardData.i18n.default_currency === 'AED' ? 'selected' : ''}>AED (د.إ UAE Dirham)</option>
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">Default Timezone</label>
                <select id="wizTimezone" class="form-input font-mono">
                  <option value="Asia/Kolkata" \\\${wizardData.i18n.default_timezone === 'Asia/Kolkata' ? 'selected' : ''}>Asia/Kolkata (IST +5:30)</option>
                  <option value="UTC" \\\${wizardData.i18n.default_timezone === 'UTC' ? 'selected' : ''}>UTC (GMT +0:00)</option>
                  <option value="Europe/London" \\\${wizardData.i18n.default_timezone === 'Europe/London' ? 'selected' : ''}>Europe/London (GMT/BST)</option>
                  <option value="America/New_York" \\\${wizardData.i18n.default_timezone === 'America/New_York' ? 'selected' : ''}>America/New_York (EST -5:00)</option>
                  <option value="Asia/Dubai" \\\${wizardData.i18n.default_timezone === 'Asia/Dubai' ? 'selected' : ''}>Asia/Dubai (GST +4:00)</option>
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">HTTP Server Port</label>
                <input type="number" id="wizPort" class="form-input font-mono" value="\\\${wizardData.app.port}" />
              </div>
              <div class="form-group">
                <label class="form-label">Deployment Environment</label>
                <select id="wizEnv" class="form-input">
                  <option value="development" \\\${wizardData.app.env === 'development' ? 'selected' : ''}>Development (Hot reload & dev sandboxes enabled)</option>
                  <option value="staging" \\\${wizardData.app.env === 'staging' ? 'selected' : ''}>Staging</option>
                  <option value="production" \\\${wizardData.app.env === 'production' ? 'selected' : ''}>Production (Strict security & mandatory secrets)</option>
                </select>
              </div>
            </div>
          </div>
        \`;
      } else if (wizardCurrentStep === 2) {
        const activePlugins = wizardData.plugins || [];
        const activeCount = activePlugins.length;
        const activeRam = 18 + WIZARD_PLUGINS.filter(p => activePlugins.includes(p.id)).reduce((acc, cur) => acc + cur.ram, 0);
        const progressPct = Math.round((activeCount / WIZARD_PLUGINS.length) * 100);

        let tierName = '🎨 Bare Minimal Engine';
        let tierColor = '#94a3b8';
        if (activeCount >= 10) {
          tierName = '👑 Enterprise Titan Engine';
          tierColor = '#38bdf8';
        } else if (activeCount >= 5) {
          tierName = '⚡ Fullstack Modern Architecture';
          tierColor = '#10b981';
        } else if (activeCount >= 1) {
          tierName = '🪶 Ultra-Lean Microservice';
          tierColor = '#f59e0b';
        }

        const activeEndpointsList = [];
        WIZARD_PLUGINS.filter(p => activePlugins.includes(p.id)).forEach(p => {
          p.endpoints.forEach(ep => {
            if (!activeEndpointsList.includes(ep)) activeEndpointsList.push(ep);
          });
        });

        stepContentHtml = \`
          <div class="telemetry-card">
            <div class="telemetry-header">
              <span>🧩 Step 2: Architecture Plugins & Superpower Matrix</span>
              <span style="font-size: 12px; color: var(--text-muted);">Step 2 of 5</span>
            </div>
            <p style="font-size: 13px; color: var(--text-muted); margin-bottom: 16px;">
              Select the architectural superpowers your application needs. Every superpower is modular and compiles into zero bloat or dead code.
            </p>

            <!-- 1-Click Architectural Presets -->
            <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 18px; flex-wrap: wrap;">
              <span style="font-size: 12px; font-weight: 600; color: var(--text-muted); margin-right: 4px;">⚡ Quick Presets:</span>
              <button class="btn btn-secondary" onclick="applyWizPreset('titan')" style="font-size: 11px; padding: 5px 10px;">🚀 Full Titan (All 12)</button>
              <button class="btn btn-secondary" onclick="applyWizPreset('saas')" style="font-size: 11px; padding: 5px 10px;">🏢 Enterprise SaaS</button>
              <button class="btn btn-secondary" onclick="applyWizPreset('fintech')" style="font-size: 11px; padding: 5px 10px;">🛍️ Fintech & Commerce</button>
              <button class="btn btn-secondary" onclick="applyWizPreset('lean')" style="font-size: 11px; padding: 5px 10px;">⚡ Ultra-Lean Micro</button>
              <button class="btn btn-secondary" onclick="applyWizPreset('clean')" style="font-size: 11px; padding: 5px 10px; color: var(--accent);">🎨 Clean Canvas (0)</button>
            </div>

            <!-- Live Architecture HUD -->
            <div style="background: linear-gradient(135deg, rgba(30, 41, 59, 0.7), rgba(15, 23, 42, 0.9)); border: 1px solid var(--border); border-radius: 8px; padding: 16px 20px; margin-bottom: 20px; box-shadow: 0 4px 12px rgba(0,0,0,0.25);">
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: 12px;">
                <div style="display: flex; align-items: center; gap: 10px;">
                  <span style="font-size: 14px; font-weight: 700; color: \\\${tierColor};">\\\${tierName}</span>
                  <span style="background: rgba(59, 130, 246, 0.2); color: #93c5fd; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 12px; border: 1px solid rgba(59, 130, 246, 0.4);">
                    \\\${activeCount} / \\\${WIZARD_PLUGINS.length} Superpowers Active
                  </span>
                </div>
                <div style="display: flex; align-items: center; gap: 12px;">
                  <span style="font-size: 12px; color: var(--text-muted);">Projected Memory Ceiling:</span>
                  <span style="font-family: var(--font-mono); font-size: 13px; font-weight: 700; color: #10b981; background: rgba(16, 185, 129, 0.15); padding: 2px 8px; border-radius: 4px; border: 1px solid rgba(16, 185, 129, 0.3);">
                    ~\\\${activeRam} MB RAM
                  </span>
                </div>
              </div>

              <!-- Progress Bar -->
              <div style="width: 100%; height: 6px; background: rgba(255,255,255,0.08); border-radius: 3px; overflow: hidden; margin-bottom: 12px;">
                <div style="width: \\\${progressPct}%; height: 100%; background: linear-gradient(90deg, #3b82f6, #10b981); transition: width 0.3s ease;"></div>
              </div>

              <!-- Live Endpoints Strip -->
              <div style="display: flex; align-items: center; gap: 8px; overflow-x: auto; padding-top: 4px;">
                <span style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; color: var(--text-muted); font-weight: 700; white-space: nowrap;">Live Endpoints:</span>
                <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                  \\\${activeEndpointsList.length > 0 ? activeEndpointsList.map(ep => \`
                    <span style="font-family: var(--font-mono); font-size: 11px; padding: 2px 7px; border-radius: 4px; background: rgba(59, 130, 246, 0.15); color: #93c5fd; border: 1px solid rgba(59, 130, 246, 0.3);">\\\${ep}</span>
                  \`).join('') : '<span style="font-size: 11px; color: var(--text-muted);">No external endpoints selected (internal data engine only)</span>'}
                </div>
              </div>
            </div>

            <!-- 12 Superpower Cards Grid -->
            <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 14px;">
              \\\${WIZARD_PLUGINS.map(p => {
                const isActive = activePlugins.includes(p.id);
                return \`
                  <div onclick="toggleWizPlugin('\\\${p.id}')" style="background: \\\${isActive ? 'rgba(59, 130, 246, 0.08)' : 'var(--bg-surface)'}; border: 1px solid \\\${isActive ? '#3b82f6' : 'var(--border)'}; border-radius: 8px; padding: 14px 16px; cursor: pointer; transition: all 0.15s ease; box-shadow: \\\${isActive ? '0 0 14px rgba(59, 130, 246, 0.18)' : 'none'}; display: flex; flex-direction: column; justify-content: space-between;">
                    <div>
                      <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
                        <div style="display: flex; align-items: center; gap: 8px;">
                          <span style="font-size: 20px;">\\\${p.icon}</span>
                          <div>
                            <div style="font-size: 14px; font-weight: 600; color: \\\${isActive ? '#fff' : 'var(--text-main)'};">\\\${p.name}</div>
                            <span style="font-size: 10px; font-weight: 700; text-transform: uppercase; color: \\\${isActive ? '#93c5fd' : 'var(--text-muted)'}; background: \\\${isActive ? 'rgba(59, 130, 246, 0.2)' : 'var(--bg-panel)'}; padding: 1px 6px; border-radius: 3px;">\\\${p.badge}</span>
                          </div>
                        </div>
                        <div style="width: 22px; height: 22px; border-radius: 6px; border: 2px solid \\\${isActive ? '#3b82f6' : 'var(--border)'}; background: \\\${isActive ? '#3b82f6' : 'transparent'}; display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: bold; color: #fff;">
                          \\\${isActive ? '✓' : ''}
                        </div>
                      </div>
                      <p style="font-size: 12px; color: var(--text-muted); line-height: 1.4; margin-bottom: 12px;">
                        \\\${p.desc}
                      </p>
                    </div>
                    <div style="display: flex; align-items: center; justify-content: space-between; border-top: 1px solid \\\${isActive ? 'rgba(59, 130, 246, 0.2)' : 'var(--border)'}; padding-top: 8px; margin-top: 4px;">
                      <div style="display: flex; gap: 4px; flex-wrap: wrap;">
                        \\\${p.endpoints.map(e => \`<span style="font-family: var(--font-mono); font-size: 10px; padding: 1px 5px; border-radius: 3px; background: var(--bg-panel); color: \\\${isActive ? '#93c5fd' : 'var(--text-muted)'}; margin-right: 4px; margin-bottom: 2px;">\\\${e}</span>\`).join('')}
                      </div>
                      <span style="font-family: var(--font-mono); font-size: 10px; color: #10b981; font-weight: 600; white-space: nowrap;">+\\\${p.ram}MB</span>
                    </div>
                  </div>
                \`;
              }).join('')}
            </div>
          </div>
        \`;
      } else if (wizardCurrentStep === 3) {
        const curDb = wizardData.database.url.startsWith('postgres') ? 'postgres' : (wizardData.database.url.startsWith('mysql') ? 'mysql' : 'sqlite');
        stepContentHtml = \`
          <div class="telemetry-card">
            <div class="telemetry-header">
              <span>🗄️ Step 3: Database Engine & Connection</span>
              <span style="font-size: 12px; color: var(--text-muted);">Step 3 of 5</span>
            </div>
            <p style="font-size: 13px; color: var(--text-muted); margin-bottom: 16px;">
              Select the primary database engine. You can change this anytime without data loss.
            </p>

            <div class="action-grid" style="margin-bottom: 16px;">
              <div class="action-card" id="wizCardSqlite" onclick="setWizDb('sqlite')" style="\\\${curDb === 'sqlite' ? 'border-color: var(--primary); background: var(--bg-panel);' : ''}">
                <h4>🗄️ SQLite (Embedded WAL)</h4>
                <p>Zero dependencies, embedded in-process storage. Ultra-fast and zero maintenance.</p>
                <div style="font-size: 11px; font-family: var(--font-mono); color: var(--accent); margin-top: 4px;">sqlite://./data/nandi.db</div>
              </div>
              <div class="action-card" id="wizCardPostgres" onclick="setWizDb('postgres')" style="\\\${curDb === 'postgres' ? 'border-color: var(--primary); background: var(--bg-panel);' : ''}">
                <h4>🐘 PostgreSQL (High Concurrency)</h4>
                <p>ACID clustered database for high-write traffic and enterprise workloads.</p>
                <div style="font-size: 11px; font-family: var(--font-mono); color: var(--accent); margin-top: 4px;">postgres://postgres:password@localhost:5432/nandi_prod</div>
              </div>
              <div class="action-card" id="wizCardMysql" onclick="setWizDb('mysql')" style="\\\${curDb === 'mysql' ? 'border-color: var(--primary); background: var(--bg-panel);' : ''}">
                <h4>🐬 MySQL / MariaDB (Enterprise RDS)</h4>
                <p>Scalable relational storage compatible with AWS RDS and Google Cloud SQL.</p>
                <div style="font-size: 11px; font-family: var(--font-mono); color: var(--accent); margin-top: 4px;">mysql://root:password@localhost:3306/nandi_db</div>
              </div>
            </div>

            <div style="background: var(--bg-panel); border: 1px solid var(--border); border-radius: 8px; padding: 16px;">
              <div class="form-group" style="margin-bottom: 12px;">
                <label class="form-label">Database Connection URL</label>
                <input type="text" id="wizDbUrl" class="form-input font-mono" value="\\\${wizardData.database.url}" placeholder="e.g. postgres://user:pass@localhost:5432/dbname" />
              </div>
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
                <button class="btn btn-secondary" onclick="testWizDbConnection()">🧪 Test Connection</button>
                <div id="wizDbStatus" style="font-size: 12px; font-weight: 500;"></div>
              </div>
            </div>
          </div>
        \`;
      } else if (wizardCurrentStep === 4) {
        const activePlugins = wizardData.plugins || [];
        const smsNeeded = activePlugins.includes('otp_auth') || activePlugins.includes('notifications');
        const payNeeded = activePlugins.includes('payments');
        const curSms = wizardData.sms.provider || 'mock';
        const curPay = wizardData.payments.provider || 'mock';

        if (!smsNeeded && !payNeeded) {
          stepContentHtml = \`
            <div class="telemetry-card">
              <div class="telemetry-header">
                <span>⚙️ Step 4: Active Gateways & Credentials</span>
                <span style="font-size: 12px; color: var(--text-muted);">Step 4 of 5</span>
              </div>
              <div style="background: rgba(16, 185, 129, 0.08); border: 1px solid rgba(16, 185, 129, 0.3); border-radius: 8px; padding: 32px 24px; text-align: center; margin: 20px 0;">
                <div style="font-size: 36px; margin-bottom: 12px;">✨</div>
                <h3 style="font-size: 16px; font-weight: 700; color: #10b981; margin-bottom: 8px;">Zero External Credentials Required</h3>
                <p style="font-size: 13px; color: var(--text-muted); max-width: 580px; margin: 0 auto; line-height: 1.6;">
                  Your selected architecture does not require SMS or payment gateway credentials. All core features will run completely self-contained and free of third-party cloud subscriptions or telecom API keys.
                </p>
                <div style="margin-top: 18px; display: inline-flex; gap: 12px; font-size: 12px; color: #94a3b8; font-family: var(--font-mono); background: var(--bg-surface); padding: 8px 16px; border-radius: 6px; border: 1px solid var(--border);">
                  <span>✓ No Telecom Gateways</span>
                  <span>·</span>
                  <span>✓ No Payment Keys</span>
                  <span>·</span>
                  <span>✓ 100% In-Process</span>
                </div>
              </div>
            </div>
          \`;
        } else {
          stepContentHtml = \`
            <div class="telemetry-card">
              <div class="telemetry-header">
                <span>⚙️ Step 4: Active Gateways & Credentials</span>
                <span style="font-size: 12px; color: var(--text-muted);">Step 4 of 5</span>
              </div>
              <p style="font-size: 13px; color: var(--text-muted); margin-bottom: 16px;">
                Configure the external service providers for your active communication and payment plugins.
              </p>

              \\\${smsNeeded ? \`
                <!-- SMS / OTP Section -->
                <div style="margin-bottom: 24px;">
                  <h4 style="font-size: 14px; font-weight: 600; color: var(--text-main); margin-bottom: 10px;">
                    📱 SMS & Customer OTP Gateway
                  </h4>
                  <div class="action-grid" style="margin-bottom: 14px;">
                    <div class="action-card" id="wizCardSmsMsg91" onclick="setWizSms('msg91')" style="\\\${curSms === 'msg91' ? 'border-color: var(--primary); background: var(--bg-panel);' : ''}">
                      <h4>📱 MSG91 (India DLT Flow)</h4>
                      <p>DLT compliant for instant OTP verification across Indian mobile operators.</p>
                      <div style="font-size: 11px; font-family: var(--font-mono); color: var(--accent); margin-top: 4px;">Auth Key + DLT Sender ID</div>
                    </div>
                    <div class="action-card" id="wizCardSmsTwilio" onclick="setWizSms('twilio')" style="\\\${curSms === 'twilio' ? 'border-color: var(--primary); background: var(--bg-panel);' : ''}">
                      <h4>🌍 Twilio (Global Telecom)</h4>
                      <p>Global SMS coverage across 180+ countries with programmable numbers.</p>
                      <div style="font-size: 11px; font-family: var(--font-mono); color: var(--accent); margin-top: 4px;">Account SID + Auth Token</div>
                    </div>
                    <div class="action-card" id="wizCardSmsMock" onclick="setWizSms('mock')" style="\\\${curSms === 'mock' ? 'border-color: var(--primary); background: var(--bg-panel);' : ''}">
                      <h4>🧪 Dev Mock (Console Sandbox)</h4>
                      <p>Zero cost & zero setup. OTP codes print to server terminal and dev responses.</p>
                      <div style="font-size: 11px; font-family: var(--font-mono); color: var(--accent); margin-top: 4px;">Free Sandbox</div>
                    </div>
                  </div>

                  <div style="background: var(--bg-panel); border: 1px solid var(--border); border-radius: 8px; padding: 14px;">
                    <div id="wizSmsMsg91Fields" style="\\\${curSms === 'msg91' ? 'display: block;' : 'display: none;'}">
                      <div class="form-grid">
                        <div class="form-group">
                          <label class="form-label">MSG91 Auth Key</label>
                          <input type="password" id="wizMsg91Key" class="form-input font-mono" placeholder="Enter MSG91 Authkey..." value="\\\${wizardData.sms.auth_key || ''}" />
                        </div>
                        <div class="form-group">
                          <label class="form-label">DLT Sender ID (6 Chars)</label>
                          <input type="text" id="wizMsg91Sender" class="form-input font-mono" placeholder="e.g. NANDIB" value="\\\${wizardData.sms.sender_id || 'NANDI'}" />
                        </div>
                      </div>
                    </div>

                    <div id="wizSmsTwilioFields" style="\\\${curSms === 'twilio' ? 'display: block;' : 'display: none;'}">
                      <div class="form-grid">
                        <div class="form-group">
                          <label class="form-label">Twilio Account SID</label>
                          <input type="text" id="wizTwilioSid" class="form-input font-mono" placeholder="ACxxxxxxxxxxxxxxxx..." value="\\\${wizardData.sms.account_sid || ''}" />
                        </div>
                        <div class="form-group">
                          <label class="form-label">Twilio Auth Token</label>
                          <input type="password" id="wizTwilioToken" class="form-input font-mono" placeholder="Enter Token..." value="\\\${wizardData.sms.auth_token || ''}" />
                        </div>
                        <div class="form-group full">
                          <label class="form-label">From Phone Number</label>
                          <input type="text" id="wizTwilioFrom" class="form-input font-mono" placeholder="+1234567890" value="\\\${wizardData.sms.from_number || ''}" />
                        </div>
                      </div>
                    </div>

                    <div id="wizSmsMockNotice" style="\\\${curSms === 'mock' ? 'display: block;' : 'display: none;'}">
                      <div style="font-size: 13px; color: var(--text-muted); padding: 8px; background: var(--bg-surface); border-radius: 6px;">
                        🧪 <strong>Mock Sandbox Active</strong>: OTPs will be printed in your console and included in dev API response payload (<code style="color: var(--accent);">res.devCode</code>). No telecom charges.
                      </div>
                    </div>
                  </div>
                </div>
              \` : ''}

              \\\${payNeeded ? \`
                <!-- Payments Section -->
                <div>
                  <h4 style="font-size: 14px; font-weight: 600; color: var(--text-main); margin-bottom: 10px;">
                    💳 Payment Gateway & Checkout Engine
                  </h4>
                  <div class="action-grid" style="margin-bottom: 14px;">
                    <div class="action-card" id="wizCardPayRazorpay" onclick="setWizPay('razorpay')" style="\\\${curPay === 'razorpay' ? 'border-color: var(--primary); background: var(--bg-panel);' : ''}">
                      <h4>⚡ Razorpay (India & UPI)</h4>
                      <p>Supports UPI QR, cards, netbanking, wallets, and auto-settlement.</p>
                      <div style="font-size: 11px; font-family: var(--font-mono); color: var(--accent); margin-top: 4px;">Key ID + Key Secret</div>
                    </div>
                    <div class="action-card" id="wizCardPayCashfree" onclick="setWizPay('cashfree')" style="\\\${curPay === 'cashfree' ? 'border-color: var(--primary); background: var(--bg-panel);' : ''}">
                      <h4>💳 Cashfree PG</h4>
                      <p>Payment gateway and payouts for fast ticketing and subscriptions.</p>
                      <div style="font-size: 11px; font-family: var(--font-mono); color: var(--accent); margin-top: 4px;">App ID + Secret Key</div>
                    </div>
                    <div class="action-card" id="wizCardPayStripe" onclick="setWizPay('stripe')" style="\\\${curPay === 'stripe' ? 'border-color: var(--primary); background: var(--bg-panel);' : ''}">
                      <h4>🌍 Stripe (Global & UK)</h4>
                      <p>Worldwide payments, Apple Pay, Google Pay, and multi-currency billing.</p>
                      <div style="font-size: 11px; font-family: var(--font-mono); color: var(--accent); margin-top: 4px;">Secret Key + Webhook Secret</div>
                    </div>
                    <div class="action-card" id="wizCardPayMock" onclick="setWizPay('mock')" style="\\\${curPay === 'mock' ? 'border-color: var(--primary); background: var(--bg-panel);' : ''}">
                      <h4>🧪 Mock / Sandbox</h4>
                      <p>Instant auto-approval for test orders. Zero setup required.</p>
                      <div style="font-size: 11px; font-family: var(--font-mono); color: var(--accent); margin-top: 4px;">Free Sandbox</div>
                    </div>
                  </div>

                  <div style="background: var(--bg-panel); border: 1px solid var(--border); border-radius: 8px; padding: 14px;">
                    <div id="wizPayFields" style="\\\${curPay !== 'mock' ? 'display: block;' : 'display: none;'}">
                      <div class="form-grid">
                        <div class="form-group">
                          <label class="form-label">API Key / App ID</label>
                          <input type="text" id="wizPayKeyId" class="form-input font-mono" placeholder="API Key / Client ID..." value="\\\${wizardData.payments.key_id || ''}" />
                        </div>
                        <div class="form-group">
                          <label class="form-label">API Secret / Auth Key</label>
                          <input type="password" id="wizPayKeySecret" class="form-input font-mono" placeholder="Secret Key..." value="\\\${wizardData.payments.key_secret || ''}" />
                        </div>
                        <div class="form-group full">
                          <label class="form-label">Webhook Secret (Optional for verification)</label>
                          <input type="password" id="wizPayWebhookSecret" class="form-input font-mono" placeholder="whsec_..." value="\\\${wizardData.payments.webhook_secret || ''}" />
                        </div>
                      </div>
                    </div>
                    <div id="wizPayMockNotice" style="\\\${curPay === 'mock' ? 'display: block;' : 'display: none;'}">
                      <div style="font-size: 13px; color: var(--text-muted); padding: 8px; background: var(--bg-surface); border-radius: 6px;">
                        🧪 <strong>Mock Payments Active</strong>: All checkout orders will automatically succeed with mock transaction IDs for development.
                      </div>
                    </div>
                  </div>
                </div>
              \` : ''}
            </div>
          \`;
        }
      } else if (wizardCurrentStep === 5) {
        const activePlugins = wizardData.plugins || [];
        const activeRam = 18 + WIZARD_PLUGINS.filter(p => activePlugins.includes(p.id)).reduce((acc, cur) => acc + cur.ram, 0);

        stepContentHtml = \`
          <div class="telemetry-card">
            <div class="telemetry-header">
              <span>👤 Step 5: Administrator Credentials & Clean Canvas Launch</span>
              <span style="font-size: 12px; color: var(--text-muted);">Step 5 of 5</span>
            </div>
            <p style="font-size: 13px; color: var(--text-muted); margin-bottom: 16px;">
              Set your initial super-administrator credentials. Your project is a 100% clean canvas ready for you to build your own custom data models and business ideas.
            </p>

            <div class="form-grid" style="margin-bottom: 18px;">
              <div class="form-group">
                <label class="form-label">Admin Full Name</label>
                <input type="text" id="wizAdminName" class="form-input" value="\\\${wizardData.admin?.name || 'Administrator'}" placeholder="e.g. Lead Architect" />
              </div>
              <div class="form-group">
                <label class="form-label">Admin Login Email <span class="req">*</span></label>
                <input type="email" id="wizAdminEmail" class="form-input font-mono" value="\\\${wizardData.admin?.email || 'admin@nandi.local'}" placeholder="admin@yourdomain.com" />
              </div>
              <div class="form-group full">
                <label class="form-label">Admin Password <span class="req">*</span></label>
                <input type="password" id="wizAdminPassword" class="form-input font-mono" value="\\\${wizardData.admin?.password || 'admin'}" placeholder="Enter strong admin password..." />
              </div>
            </div>

            <!-- Deployment Manifest Summary -->
            <div style="background: var(--bg-panel); border: 1px solid var(--border); border-radius: 8px; padding: 18px; margin-bottom: 18px;">
              <div style="font-size: 13px; font-weight: 700; color: var(--text-main); margin-bottom: 12px; display: flex; align-items: center; justify-content: space-between;">
                <span>📋 Deployment Manifest Summary</span>
                <span style="font-size: 11px; color: #10b981; font-weight: 600; font-family: var(--font-mono);">READY TO PROVISION</span>
              </div>
              <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; margin-bottom: 14px;">
                <div style="background: var(--bg-surface); padding: 10px 12px; border-radius: 6px; border: 1px solid var(--border);">
                  <div style="font-size: 11px; color: var(--text-muted);">Application</div>
                  <div style="font-size: 13px; font-weight: 600; color: #fff;">\\\${wizardData.app.name} (\\\${wizardData.app.mode})</div>
                </div>
                <div style="background: var(--bg-surface); padding: 10px 12px; border-radius: 6px; border: 1px solid var(--border);">
                  <div style="font-size: 11px; color: var(--text-muted);">Database Target</div>
                  <div style="font-size: 12px; font-family: var(--font-mono); color: #93c5fd; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">\\\${wizardData.database.url}</div>
                </div>
                <div style="background: var(--bg-surface); padding: 10px 12px; border-radius: 6px; border: 1px solid var(--border);">
                  <div style="font-size: 11px; color: var(--text-muted);">Active Superpowers</div>
                  <div style="font-size: 13px; font-weight: 700; color: #10b981;">\\\${activePlugins.length} Plugins (~\\\${activeRam} MB RAM)</div>
                </div>
              </div>
              <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                \\\${activePlugins.map(pid => {
                  const p = WIZARD_PLUGINS.find(x => x.id === pid);
                  return \`<span style="background: var(--bg-surface); border: 1px solid var(--border); font-size: 11px; padding: 2px 7px; border-radius: 4px; color: var(--text-main); font-weight: 500;">\\\${p ? p.icon + ' ' + p.name : pid}</span>\`;
                }).join('')}
              </div>
            </div>

            <div style="background: var(--bg-surface); border: 1px dashed var(--border); border-radius: 8px; padding: 16px; margin-bottom: 16px;">
              <div style="font-size: 13px; font-weight: 600; color: var(--text-main); margin-bottom: 6px;">
                🎨 Pure Developer Freedom: No Pre-Packaged Templates Forced
              </div>
              <p style="font-size: 12px; color: var(--text-muted); margin: 0; line-height: 1.5;">
                NANDI gives you the engine and zero constraints. You develop your own idea. Once setup is finalized, you can design custom entities, fields, relationships, and business logic using the <strong>Visual Entity Builder</strong> or code files.
              </p>
            </div>

            <div id="wizFinishStatus" style="display: none; padding: 12px 16px; border-radius: 6px; font-size: 13px; margin-bottom: 16px;"></div>
          </div>
        \`;
      }

      const navigationButtonsHtml = \`
        <div style="display: flex; align-items: center; justify-content: space-between; margin-top: 20px; padding: 14px 20px; background: var(--bg-surface); border-radius: 8px; border: 1px solid var(--border);">
          <button class="btn btn-secondary" onclick="wizardPrev()" \\\${wizardCurrentStep === 1 ? 'disabled style="opacity: 0.4; cursor: not-allowed;"' : ''}>
            ← Previous Step
          </button>
          <div style="font-size: 12px; color: var(--text-muted); font-weight: 500;">
            Step \\\${wizardCurrentStep} of 5
          </div>
          \\\${wizardCurrentStep < 5 ? \`
            <button class="btn btn-primary" onclick="wizardNext()">
              Next Step →
            </button>
          \` : \`
            <button class="btn btn-primary" onclick="finishWizard()" style="background: #10b981; border-color: #10b981;">
              🎉 Complete Setup & Launch Studio 🚀
            </button>
          \`}
        </div>
      \`;

      container.innerHTML = stepperHtml + stepContentHtml + navigationButtonsHtml;
    }

    function goToWizardStep(step) {
      saveWizardStepData();
      wizardCurrentStep = step;
      renderWizard();
    }

    function wizardNext() {
      saveWizardStepData();
      if (wizardCurrentStep < 5) {
        wizardCurrentStep++;
        renderWizard();
      }
    }

    function wizardPrev() {
      saveWizardStepData();
      if (wizardCurrentStep > 1) {
        wizardCurrentStep--;
        renderWizard();
      }
    }

    function saveWizardStepData() {
      if (wizardCurrentStep === 1) {
        const name = document.getElementById('wizAppName')?.value.trim();
        const mode = document.getElementById('wizAppMode')?.value;
        const currency = document.getElementById('wizCurrency')?.value;
        const timezone = document.getElementById('wizTimezone')?.value;
        const port = parseInt(document.getElementById('wizPort')?.value || '8080', 10);
        const env = document.getElementById('wizEnv')?.value;
        if (name) wizardData.app.name = name;
        if (mode) wizardData.app.mode = mode;
        if (currency) wizardData.i18n.default_currency = currency;
        if (timezone) wizardData.i18n.default_timezone = timezone;
        if (port) wizardData.app.port = port;
        if (env) wizardData.app.env = env;
      } else if (wizardCurrentStep === 3) {
        const url = document.getElementById('wizDbUrl')?.value.trim();
        if (url) wizardData.database.url = url;
      } else if (wizardCurrentStep === 4) {
        const curSms = wizardData.sms.provider;
        if (curSms === 'msg91') {
          const key = document.getElementById('wizMsg91Key')?.value.trim();
          const sender = document.getElementById('wizMsg91Sender')?.value.trim();
          if (key) wizardData.sms.auth_key = key;
          if (sender) wizardData.sms.sender_id = sender;
        } else if (curSms === 'twilio') {
          const sid = document.getElementById('wizTwilioSid')?.value.trim();
          const tok = document.getElementById('wizTwilioToken')?.value.trim();
          const from = document.getElementById('wizTwilioFrom')?.value.trim();
          if (sid) wizardData.sms.account_sid = sid;
          if (tok) wizardData.sms.auth_token = tok;
          if (from) wizardData.sms.from_number = from;
        }

        const curPay = wizardData.payments.provider;
        if (curPay !== 'mock') {
          const key = document.getElementById('wizPayKeyId')?.value.trim();
          const sec = document.getElementById('wizPayKeySecret')?.value.trim();
          const wh = document.getElementById('wizPayWebhookSecret')?.value.trim();
          if (key) wizardData.payments.key_id = key;
          if (sec) wizardData.payments.key_secret = sec;
          if (wh) wizardData.payments.webhook_secret = wh;
        }
      } else if (wizardCurrentStep === 5) {
        const aName = document.getElementById('wizAdminName')?.value.trim();
        const aEmail = document.getElementById('wizAdminEmail')?.value.trim();
        const aPass = document.getElementById('wizAdminPassword')?.value;
        if (aName) wizardData.admin.name = aName;
        if (aEmail) wizardData.admin.email = aEmail;
        if (aPass) wizardData.admin.password = aPass;
      }
    }

    function setWizDb(dialect) {
      if (dialect === 'sqlite') {
        wizardData.database.url = 'sqlite://./data/nandi.db';
      } else if (dialect === 'postgres') {
        wizardData.database.url = 'postgres://postgres:password@localhost:5432/nandi_prod';
      } else if (dialect === 'mysql') {
        wizardData.database.url = 'mysql://root:password@localhost:3306/nandi_db';
      }
      renderWizard();
    }

    async function testWizDbConnection() {
      const url = document.getElementById('wizDbUrl').value.trim();
      const statusEl = document.getElementById('wizDbStatus');
      statusEl.style.color = '#93c5fd';
      statusEl.textContent = 'Pinging database...';

      try {
        const res = await fetch('/api/v1/system/database/test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url })
        });
        const data = await res.json();
        if (res.ok) {
          statusEl.style.color = '#10b981';
          statusEl.textContent = '✓ ' + data.message;
        } else {
          statusEl.style.color = '#ef4444';
          statusEl.textContent = '✕ ' + data.message;
        }
      } catch (e) {
        statusEl.style.color = '#ef4444';
        statusEl.textContent = 'Error: ' + e.message;
      }
    }

    function setWizSms(provider) {
      wizardData.sms.provider = provider;
      renderWizard();
    }

    function setWizPay(provider) {
      wizardData.payments.provider = provider;
      renderWizard();
    }

    async function finishWizard() {
      saveWizardStepData();
      const banner = document.getElementById('wizFinishStatus');
      banner.style.display = 'block';
      banner.style.background = 'rgba(59, 130, 246, 0.15)';
      banner.style.border = '1px solid rgba(59, 130, 246, 0.3)';
      banner.style.color = '#93c5fd';
      banner.textContent = 'Saving infrastructure configuration and activating administrator credentials...';

      const payload = {
        app: wizardData.app,
        i18n: wizardData.i18n,
        plugins: wizardData.plugins,
        database: wizardData.database,
        sms: wizardData.sms,
        payments: wizardData.payments,
        admin: wizardData.admin
      };

      try {
        const res = await fetch('/api/v1/system/wizard/complete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (res.ok) {
          banner.style.background = 'rgba(16, 185, 129, 0.15)';
          banner.style.border = '1px solid rgba(16, 185, 129, 0.3)';
          banner.style.color = '#6ee7b7';
          banner.textContent = '🎉 ' + data.message;
          alert('Congratulations! Setup completed successfully.\\\\n\\\\n' + data.message);
          window.location.href = '/studio';
        } else {
          banner.style.background = 'rgba(239, 68, 68, 0.15)';
          banner.style.border = '1px solid rgba(239, 68, 68, 0.3)';
          banner.style.color = '#fca5a5';
          banner.textContent = '✕ Setup failed: ' + data.message;
        }
      } catch (err) {
        banner.style.background = 'rgba(239, 68, 68, 0.15)';
        banner.style.border = '1px solid rgba(239, 68, 68, 0.3)';
        banner.style.color = '#fca5a5';
        banner.textContent = 'Network error completing wizard: ' + err.message;
      }
    }

    // Auth State & Session Management
    function checkAuthStatus() {
      const token = localStorage.getItem('nandi_token');
      const userJson = localStorage.getItem('nandi_user');
      const loginBtn = document.getElementById('loginBtn');
      const userBadge = document.getElementById('userBadge');
      if (token && userJson) {
        try {
          const user = JSON.parse(userJson);
          if (loginBtn) loginBtn.style.display = 'none';
          if (userBadge) {
            userBadge.style.display = 'flex';
            document.getElementById('userNameDisplay').textContent = user.name || user.email;
            document.getElementById('userRoleBadge').textContent = (user.role || 'USER').toUpperCase();
          }
        } catch (e) {}
      } else {
        if (loginBtn) loginBtn.style.display = 'inline-flex';
        if (userBadge) userBadge.style.display = 'none';
      }
    }

    function logoutUser() {
      localStorage.removeItem('nandi_token');
      localStorage.removeItem('nandi_refresh_token');
      localStorage.removeItem('nandi_user');
      document.cookie = 'nandi_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
      window.location.href = '/login';
    }

    // 8. Global Universal Search Modal (Cmd+K)
    function setupKeyboardShortcuts() {
      window.addEventListener('keydown', (e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
          e.preventDefault();
          openSearchModal();
        }
        if (e.key === 'Escape') {
          closeSearchModal();
        }
      });
    }

    function openSearchModal() {
      const modal = document.getElementById('searchModal');
      if (!modal) return;
      modal.style.display = 'flex';
      const input = document.getElementById('globalSearchInput');
      if (input) {
        input.value = '';
        input.focus();
        handleSearchInput('');
      }
    }

    function closeSearchModal() {
      const modal = document.getElementById('searchModal');
      if (modal) modal.style.display = 'none';
    }

    function handleSearchBackdropClick(e) {
      closeSearchModal();
    }

    async function handleSearchInput(query) {
      const list = document.getElementById('searchResultsList');
      if (!list) return;

      const q = query.toLowerCase().trim();

      const systemCommands = [
        { title: 'Dashboard', desc: 'Key metrics, KPI cards, and system launchpad', action: 'showDashboard()', badge: 'Route: /studio' },
        { title: 'Visual Entity Builder', desc: 'Visual schema designer and dry-run sandbox', action: 'window.open("/builder", "_blank")', badge: 'Route: /builder' },
        { title: 'Background Jobs & Cron', desc: 'Inspect async job queue, workers and status', action: 'showJobs()', badge: 'Route: /studio/jobs' },
        { title: 'Realtime WebSockets Hub', desc: 'Live event stream and room subscriptions', action: 'showRealtime()', badge: 'Route: /studio/realtime' },
        { title: 'Time Machine Audit Trail', desc: 'Change history, diffs, and point-in-time restore', action: 'showAudit()', badge: 'Route: /studio/audit' },
        { title: 'Users & 5-Tier RBAC', desc: 'Governance, permissions matrix and roles', action: 'showRbac()', badge: 'Route: /studio/users' },
        { title: 'System Settings', desc: 'app.conf, database adapter and runtime settings', action: 'showSettings()', badge: 'Route: /studio/settings' },
        { title: 'Backup & Restore', desc: 'On-demand backup download and snapshot restore', action: 'showBackup()', badge: 'Route: /studio/backup' },
        { title: 'Documentation Portal', desc: 'Full 28-chapter developer guide & API reference', action: 'window.open("http://localhost:3000", "_blank")', badge: 'Port 3000' }
      ];

      const entityCommands = ENTITIES.map(e => ({
        title: 'Entity: ' + (e.label || e.entity),
        desc: 'Module: ' + e.module + ' • ' + e.fields.length + ' fields',
        action: 'selectEntity("' + e.entity + '")',
        badge: '/studio/' + e.entity
      }));

      const allItems = [...systemCommands, ...entityCommands];
      const filtered = q ? allItems.filter(i => i.title.toLowerCase().includes(q) || i.desc.toLowerCase().includes(q)) : allItems;

      if (filtered.length === 0) {
        list.innerHTML = '<div style="padding: 24px; text-align: center; color: var(--text-muted); font-size: 13px;">No matching records or commands for "' + escapeHtml(query) + '"</div>';
        return;
      }

      list.innerHTML = filtered.map(item => \`
        <div class="search-result-item" onclick="closeSearchModal(); \${item.action}">
          <div>
            <div style="font-weight: 600; color: #fff;">\${escapeHtml(item.title)}</div>
            <div style="font-size: 11px; color: var(--text-muted);">\${escapeHtml(item.desc)}</div>
          </div>
          <span class="search-result-badge">\${item.badge}</span>
        </div>
      \`).join('');
    }

    function renderSidebar() {
      const container = document.getElementById('entityNavList');
      container.innerHTML = ENTITIES.map(e => \`
        <a class="nav-item \${activeEntity?.entity === e.entity ? 'active' : ''}" onclick="selectEntity('\${e.entity}')">
          <span>\${e.label}</span>
          <span style="font-size: 10px; opacity: 0.6; text-transform: uppercase;">\${e.module}</span>
        </a>
      \`).join('');
    }

    async function selectEntity(name) {
      activeView = 'entity';
      clearActiveNavs();
      activeEntity = ENTITIES.find(e => e.entity === name);
      renderSidebar();
      document.getElementById('viewTitle').textContent = activeEntity.label;
      document.getElementById('viewSubtitle').textContent = 'Module: ' + activeEntity.module + ' • API: /api/v1/' + activeEntity.entity.toLowerCase();
      document.getElementById('toolbarActions').innerHTML = \`
        <button class="btn btn-secondary" onclick="exportCsv()">📥 Export CSV</button>
        <button class="btn btn-primary" onclick="openCreateModal()">+ Add Record</button>
      \`;
      const customView = document.getElementById('customViewContainer');
      if (customView) customView.style.display = 'none';
      const tableContainer = document.getElementById('tableContainer');
      if (tableContainer) tableContainer.style.display = 'block';

      await fetchRecords();
    }

    async function fetchRecords() {
      if (!activeEntity) return;
      try {
        const res = await fetch('/api/v1/' + activeEntity.entity.toLowerCase());
        const json = await res.json();
        records = json.data || [];
        renderTable();
      } catch (err) {
        console.error(err);
      }
    }

    function renderTable() {
      const thead = document.getElementById('tableHead');
      const tbody = document.getElementById('tableBody');
      const cols = activeEntity.fields.slice(0, 5);

      thead.innerHTML = '<tr>' +
        '<th>ID</th>' +
        (activeEntity.has_docstatus ? '<th>Status</th>' : '') +
        cols.map(c => '<th>' + c.label + '</th>').join('') +
        '<th>Actions</th></tr>';

      if (records.length === 0) {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align: center; color: #94a3b8; padding: 40px;">No records found. Click "+ Add Record" to create one.</td></tr>';
        return;
      }

      tbody.innerHTML = records.map(r => {
        let statusBadge = '';
        let docActions = '';

        if (activeEntity.has_docstatus && r.docstatus !== undefined) {
          if (r.docstatus === 0) {
            statusBadge = '<td><span class="badge-status status-draft">DRAFT</span></td>';
            docActions += \`<button class="btn btn-success" style="padding: 3px 6px; font-size: 10px;" onclick="submitDoc('\${r.id}')">✓ Submit</button>\`;
          } else if (r.docstatus === 1) {
            statusBadge = '<td><span class="badge-status status-submitted">SUBMITTED</span></td>';
            docActions += \`<button class="btn btn-danger" style="padding: 3px 6px; font-size: 10px;" onclick="cancelDoc('\${r.id}')">✕ Cancel</button>\`;
          } else if (r.docstatus === 2) {
            statusBadge = '<td><span class="badge-status status-cancelled">CANCELLED</span></td>';
            docActions += \`<button class="btn btn-secondary" style="padding: 3px 6px; font-size: 10px;" onclick="amendDoc('\${r.id}')">↺ Amend</button>\`;
          }
        }

        return \`
          <tr>
            <td style="font-family: monospace; font-size: 11px;">\${r.id || '-'}</td>
            \${statusBadge}
            \${cols.map(c => '<td>' + formatCell(r[c.key], c.type) + '</td>').join('')}
            <td>
              <div style="display: flex; gap: 4px; align-items: center;">
                \${docActions}
                <a class="btn btn-secondary" style="padding: 3px 6px; font-size: 10px;" target="_blank" href="/api/v1/\${activeEntity.entity.toLowerCase()}/\${r.id}/print">🖨️ Print</a>
                <button class="btn btn-secondary" style="padding: 3px 6px; font-size: 10px;" onclick="openEditModal('\${r.id}')">Edit</button>
              </div>
            </td>
          </tr>
        \`;
      }).join('');
    }

    function formatCell(val, type) {
      if (val === null || val === undefined) return '<span style="opacity: 0.3;">-</span>';
      if (type === 'currency') return '₹' + Number(val).toLocaleString('en-IN');
      if (type === 'boolean') return val ? '✅ Yes' : '❌ No';
      if (type === 'badge' || type === 'select') return '<span class="badge-status status-submitted">' + val + '</span>';
      return String(val);
    }

    async function submitDoc(id) {
      if (!confirm('Are you sure you want to SUBMIT this document? It will lock non-editable fields.')) return;
      const res = await fetch(\`/api/v1/\${activeEntity.entity.toLowerCase()}/\${id}/submit\`, { method: 'POST' });
      if (res.ok) await fetchRecords();
      else alert('Submit failed: ' + (await res.text()));
    }

    async function cancelDoc(id) {
      if (!confirm('Are you sure you want to CANCEL this document? This will post reversals.')) return;
      const res = await fetch(\`/api/v1/\${activeEntity.entity.toLowerCase()}/\${id}/cancel\`, { method: 'POST' });
      if (res.ok) await fetchRecords();
      else alert('Cancel failed: ' + (await res.text()));
    }

    async function amendDoc(id) {
      const res = await fetch(\`/api/v1/\${activeEntity.entity.toLowerCase()}/\${id}/amend\`, { method: 'POST' });
      if (res.ok) {
        alert('Amendment draft created successfully.');
        await fetchRecords();
      } else alert('Amend failed: ' + (await res.text()));
    }

    async function selectReport(reportName) {
      activeView = 'report';
      clearActiveNavs();
      const rNav = document.getElementById('navReport_' + reportName);
      if (rNav) rNav.classList.add('active');

      const customView = document.getElementById('customViewContainer');
      if (customView) customView.style.display = 'none';
      const tableContainer = document.getElementById('tableContainer');
      if (tableContainer) tableContainer.style.display = 'block';

      const rep = REPORTS.find(r => r.name === reportName);
      if (!rep) return;
      document.getElementById('viewTitle').textContent = rep.label || rep.name;
      document.getElementById('viewSubtitle').textContent = 'Target Entity: ' + rep.entity + ' • Auto-Aggregated Report';
      document.getElementById('toolbarActions').innerHTML = \`
        <a class="btn btn-secondary" href="/api/v1/reports/\${rep.name}/csv">📥 Download CSV</a>
      \`;

      const res = await fetch('/api/v1/reports/' + rep.name);
      const json = await res.json();
      const data = json.data;

      const thead = document.getElementById('tableHead');
      const tbody = document.getElementById('tableBody');

      thead.innerHTML = '<tr>' + data.columns.map(c => '<th>' + c.label + '</th>').join('') + '</tr>';
      const bodyRows = data.rows.map(r => \`
        <tr>\${data.columns.map(c => '<td>' + (r[c.key] ?? '-') + '</td>').join('')}</tr>
      \`).join('');

      const totalRow = '<tr style="font-weight: 700; background: var(--bg-panel);">' +
        data.columns.map((c, i) => i === 0 ? '<td>TOTAL</td>' : '<td>' + (data.totals[c.key] ? (c.format === 'currency' ? '₹' + data.totals[c.key] : data.totals[c.key]) : '') + '</td>').join('') +
        '</tr>';

      tbody.innerHTML = bodyRows + totalRow;
    }

    // Schema Designer
    function openSchemaDesigner() {
      document.getElementById('fieldBuilderBody').innerHTML = '';
      addFieldRow('name', 'Name', 'string', true, true);
      addFieldRow('status', 'Status', 'select', false, false);
      document.getElementById('sandboxConsole').style.display = 'none';
      document.getElementById('schemaModal').style.display = 'flex';
    }

    function closeSchemaModal() {
      document.getElementById('schemaModal').style.display = 'none';
    }

    function autoSuggestTable() {
      const ent = document.getElementById('schemaEntity').value.toLowerCase().trim();
      const mod = document.getElementById('schemaModule').value.toLowerCase().trim();
      if (ent) document.getElementById('schemaTable').value = \`\${mod}_\${ent}s\`;
    }

    function addFieldRow(key = '', label = '', type = 'string', req = false, uniq = false) {
      const tbody = document.getElementById('fieldBuilderBody');
      const tr = document.createElement('tr');
      tr.innerHTML = \`
        <td><input type="text" class="field-key" value="\${key}" placeholder="e.g. price" oninput="autoLabel(this)" /></td>
        <td><input type="text" class="field-label" value="\${label}" placeholder="e.g. Price" /></td>
        <td>
          <select class="field-type">
            <option value="string" \${type==='string'?'selected':''}>string</option>
            <option value="number" \${type==='number'?'selected':''}>number</option>
            <option value="currency" \${type==='currency'?'selected':''}>currency (₹)</option>
            <option value="decimal" \${type==='decimal'?'selected':''}>decimal</option>
            <option value="date" \${type==='date'?'selected':''}>date</option>
            <option value="boolean" \${type==='boolean'?'selected':''}>boolean</option>
            <option value="select" \${type==='select'?'selected':''}>select</option>
            <option value="text" \${type==='text'?'selected':''}>text</option>
            <option value="file" \${type==='file'?'selected':''}>file</option>
            <option value="json" \${type==='json'?'selected':''}>json</option>
          </select>
        </td>
        <td style="text-align: center;"><input type="checkbox" class="field-req" \${req?'checked':''} style="width: auto;" /></td>
        <td style="text-align: center;"><input type="checkbox" class="field-uniq" \${uniq?'checked':''} style="width: auto;" /></td>
        <td style="text-align: center;"><button type="button" onclick="this.closest('tr').remove()" style="background: none; border: none; color: #ef4444; cursor: pointer;">✕</button></td>
      \`;
      tbody.appendChild(tr);
    }

    function autoLabel(input) {
      const tr = input.closest('tr');
      const labelInput = tr.querySelector('.field-label');
      if (!labelInput.value || labelInput.value === input.value.slice(0, -1)) {
        labelInput.value = input.value.replace(/_/g, ' ').replace(/\\b\\w/g, l => l.toUpperCase());
      }
    }

    function collectSchemaSpec() {
      const mod = document.getElementById('schemaModule').value.trim();
      const ent = document.getElementById('schemaEntity').value.trim();
      const tbl = document.getElementById('schemaTable').value.trim();

      const rows = document.querySelectorAll('#fieldBuilderBody tr');
      const fields = [];
      rows.forEach(r => {
        const k = r.querySelector('.field-key').value.trim();
        const l = r.querySelector('.field-label').value.trim();
        const t = r.querySelector('.field-type').value;
        const rq = r.querySelector('.field-req').checked;
        const uq = r.querySelector('.field-uniq').checked;
        if (k) {
          fields.push({ key: k, label: l || k, type: t, required: rq, unique: uq });
        }
      });

      return {
        entity: ent,
        label: ent,
        module: mod,
        table_name: tbl,
        version: '1.0.0',
        settings: {
          title_field: fields[0]?.key || 'id',
          soft_delete: true,
          optimistic_locking: true
        },
        fields
      };
    }

    async function runSandboxTest() {
      const spec = collectSchemaSpec();
      const res = await fetch('/api/v1/system/test-entity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ spec, sampleRecord: {} })
      });
      const data = await res.json();
      const c = document.getElementById('sandboxConsole');
      c.style.display = 'block';
      c.innerHTML = \`<pre style="color: \${data.valid ? '#10b981' : '#ef4444'};">\${JSON.stringify(data, null, 2)}</pre>\`;
    }

    async function saveAndSyncEntity() {
      const spec = collectSchemaSpec();
      if (!spec.entity || spec.fields.length === 0) {
        alert('Entity name and at least one field are required.');
        return;
      }

      const res = await fetch('/api/v1/system/create-entity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ spec })
      });

      if (res.ok) {
        alert(\`Entity "\${spec.entity}" successfully created and database table synced!\`);
        closeSchemaModal();
        ENTITIES.push({
          entity: spec.entity,
          label: spec.label,
          module: spec.module,
          table_name: spec.table_name,
          has_docstatus: spec.fields.some(f => f.key === 'docstatus'),
          fields: spec.fields
        });
        renderSidebar();
        selectEntity(spec.entity);
      } else {
        alert('Failed to save entity: ' + (await res.text()));
      }
    }

    // Modal Form for Records
    function openCreateModal() {
      document.getElementById('modalTitle').textContent = 'Create ' + activeEntity.label;
      const formHtml = activeEntity.fields.map(f => \`
        <div class="form-group \${f.type === 'text' || f.type === 'json' ? 'full' : ''}">
          <label class="form-label">\${f.label} \${f.required ? '<span class="req">*</span>' : ''}</label>
          <input type="\${f.type === 'number' || f.type === 'currency' ? 'number' : (f.type === 'date' ? 'date' : 'text')}" name="\${f.key}" class="form-input" placeholder="\${f.label}" />
        </div>
      \`).join('');
      document.getElementById('modalFormContainer').innerHTML = '<div class="form-grid">' + formHtml + '</div>';
      document.getElementById('formModal').style.display = 'flex';
    }

    function closeModal() {
      document.getElementById('formModal').style.display = 'none';
    }

    async function submitForm() {
      const inputs = document.getElementById('modalFormContainer').querySelectorAll('input, select, textarea');
      const payload = {};
      inputs.forEach(i => {
        if (i.name && i.value) payload[i.name] = i.value;
      });

      const res = await fetch('/api/v1/' + activeEntity.entity.toLowerCase(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        closeModal();
        await fetchRecords();
      } else {
        alert('Validation failed: ' + (await res.text()));
      }
    }

    function exportCsv() {
      window.location.href = '/api/v1/' + activeEntity.entity.toLowerCase() + '/export/csv';
    }

    function backupDatabase() {
      window.location.href = '/api/v1/system/backup';
    }

    async function handleRestoreFile(input) {
      if (!input.files || !input.files[0]) return;
      const file = input.files[0];
      const text = await file.text();
      try {
        const json = JSON.parse(text);
        const res = await fetch('/api/v1/system/restore', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(json)
        });
        if (res.ok) {
          alert('Database restored successfully from snapshot!');
          await fetchRecords();
        } else {
          alert('Restore failed: ' + (await res.text()));
        }
      } catch (err) {
        alert('Invalid JSON file: ' + err.message);
      }
    }

    function connectWebSocket() {
      const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(protocol + '//' + location.host);
      ws.onopen = () => {
        const dot = document.getElementById('wsStatusDot');
        if (dot) {
          dot.textContent = '● Connected';
          dot.style.color = 'var(--success)';
        }
      };
      ws.onclose = () => {
        const dot = document.getElementById('wsStatusDot');
        if (dot) {
          dot.textContent = '○ Reconnecting';
          dot.style.color = 'var(--warning)';
        }
        setTimeout(connectWebSocket, 3000);
      };
      ws.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data);
          liveWsEvents.push({ time: new Date().toLocaleTimeString(), event: msg.event || 'message', data: msg });
          if (activeView === 'realtime') renderWsLog();
          if (msg.event && (msg.event.startsWith('record:') || msg.event.startsWith('entity:'))) {
            if (activeView === 'entity') fetchRecords();
            if (activeView === 'dashboard') showDashboard();
          }
        } catch {}
      };
    }

    init();
  </script>
</body>
</html>`;
}

/**
 * Dedicated Full-Page Visual Entity Builder & App Designer
 * Enables developers and non-technical creators to define, configure, test,
 * and persist application entities directly through the UI without CLI.
 */
export function getVisualEntityBuilderHtml(registry?: EntityRegistry): string {
  const existingEntities = registry ? registry.getAllEntities().map(e => ({
    entity: e.spec.entity,
    label: e.spec.label,
    module: e.spec.module,
    table_name: e.spec.table_name,
    fields: e.spec.fields,
    settings: e.spec.settings,
    permissions: e.spec.permissions
  })) : [];

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>NANDI — Visual Entity Builder & Relationship Designer</title>
  <style>
    :root {
      --bg-base: #090d16;
      --bg-surface: #111827;
      --bg-card: #1f2937;
      --border: #374151;
      --border-focus: #3b82f6;
      --text: #f9fafb;
      --text-muted: #9ca3af;
      --accent: #2563eb;
      --accent-hover: #1d4ed8;
      --accent-active: #60a5fa;
      --success: #10b981;
      --warning: #f59e0b;
      --danger: #ef4444;
      --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }

    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: var(--bg-base); color: var(--text); height: 100vh; display: flex; flex-direction: column; overflow: hidden; }

    header {
      background: var(--bg-surface);
      border-bottom: 1px solid var(--border);
      padding: 10px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      height: 56px;
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 12px;
      font-weight: 700;
      font-size: 16px;
      letter-spacing: -0.3px;
    }

    .brand-badge {
      background: rgba(37, 99, 235, 0.2);
      color: var(--accent-active);
      border: 1px solid rgba(59, 130, 246, 0.4);
      padding: 3px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
    }

    .header-nav {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .btn {
      padding: 6px 14px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border: 1px solid transparent;
      text-decoration: none;
      transition: all 0.15s ease;
    }

    .btn-primary { background: var(--accent); color: #fff; }
    .btn-primary:hover { background: var(--accent-hover); }
    .btn-secondary { background: var(--bg-card); color: var(--text); border-color: var(--border); }
    .btn-secondary:hover { background: #374151; }
    .btn-success { background: #059669; color: #fff; }
    .btn-success:hover { background: #047857; }
    .btn-warning { background: #d97706; color: #fff; }
    .btn-warning:hover { background: #b45309; }

    .main-layout {
      flex: 1;
      display: flex;
      overflow: hidden;
    }

    /* Left Sidebar: Entity List */
    .sidebar {
      width: 250px;
      background: var(--bg-surface);
      border-right: 1px solid var(--border);
      display: flex;
      flex-direction: column;
    }

    .sidebar-header {
      padding: 14px 16px;
      border-bottom: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .sidebar-title {
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: var(--text-muted);
      font-weight: 700;
    }

    .entity-list {
      flex: 1;
      overflow-y: auto;
      padding: 8px;
    }

    .entity-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 9px 12px;
      border-radius: 6px;
      color: var(--text);
      cursor: pointer;
      margin-bottom: 4px;
      border: 1px solid transparent;
      transition: all 0.15s;
    }

    .entity-item:hover {
      background: var(--bg-card);
      border-color: var(--border);
    }

    .entity-item.active {
      background: rgba(37, 99, 235, 0.15);
      border-color: var(--accent);
      color: #fff;
    }

    .entity-item-meta {
      font-size: 11px;
      color: var(--text-muted);
      text-transform: uppercase;
    }

    /* Center Workstation: Form Builder */
    .editor-canvas {
      flex: 1;
      overflow-y: auto;
      padding: 20px 28px;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 18px 20px;
    }

    .card-title {
      font-size: 14px;
      font-weight: 700;
      margin-bottom: 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .form-row {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 14px;
      margin-bottom: 14px;
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .form-label {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-muted);
    }

    .form-input, .form-select {
      background: var(--bg-card);
      border: 1px solid var(--border);
      color: var(--text);
      padding: 7px 10px;
      border-radius: 6px;
      font-size: 13px;
      outline: none;
      transition: border-color 0.15s;
    }

    .form-input:focus, .form-select:focus {
      border-color: var(--border-focus);
    }

    .checkbox-wrap {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      cursor: pointer;
    }

    /* Fields Table */
    .fields-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 10px;
    }

    .fields-table th {
      text-align: left;
      font-size: 11px;
      text-transform: uppercase;
      color: var(--text-muted);
      padding: 8px;
      border-bottom: 1px solid var(--border);
    }

    .fields-table td {
      padding: 6px 8px;
      border-bottom: 1px solid rgba(55, 65, 81, 0.5);
    }

    .fields-table input, .fields-table select {
      width: 100%;
      background: var(--bg-card);
      border: 1px solid var(--border);
      color: #fff;
      padding: 5px 8px;
      border-radius: 4px;
      font-size: 12px;
    }

    .btn-delete-row {
      background: none;
      border: none;
      color: var(--danger);
      cursor: pointer;
      font-size: 15px;
      padding: 2px;
    }

    /* Relationship Designer Card & ERD Canvas */
    .link-chip {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      background: rgba(37, 99, 235, 0.15);
      border: 1px solid rgba(59, 130, 246, 0.4);
      padding: 5px 10px;
      border-radius: 6px;
      font-size: 12px;
      color: #93c5fd;
    }
    .link-chip-cardinality {
      background: var(--bg-panel);
      padding: 1px 5px;
      border-radius: 4px;
      font-size: 10px;
      font-family: var(--font-mono);
      color: #fff;
      border: 1px solid var(--border);
    }
    .link-chip-remove {
      color: var(--danger);
      cursor: pointer;
      font-weight: bold;
    }

    .erd-canvas {
      background: #080c14;
      border: 1px solid var(--border);
      border-radius: 8px;
      min-height: 220px;
      position: relative;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    .erd-node-card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      width: 200px;
      box-shadow: 0 10px 15px -3px rgba(0,0,0,0.5);
      position: relative;
      z-index: 2;
    }
    .erd-node-card.primary {
      border-color: var(--accent);
      box-shadow: 0 0 15px rgba(37, 99, 235, 0.25);
    }
    .erd-node-header {
      padding: 8px 12px;
      border-bottom: 1px solid var(--border);
      font-size: 12px;
      font-weight: 700;
      color: #fff;
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: var(--bg-card);
    }
    .erd-node-fields {
      padding: 8px 12px;
      font-size: 11px;
      display: flex;
      flex-direction: column;
      gap: 4px;
      max-height: 140px;
      overflow-y: auto;
    }
    .erd-node-field {
      display: flex;
      justify-content: space-between;
      color: var(--text-muted);
    }
    .erd-node-field.link-field {
      color: var(--accent-active);
      font-weight: 600;
    }

    /* Modal for Drawing Links */
    .modal-overlay {
      position: fixed;
      inset: 0;
      background: rgba(0,0,0,0.7);
      backdrop-filter: blur(4px);
      display: none;
      align-items: center;
      justify-content: center;
      z-index: 1000;
    }
    .modal-box {
      width: 500px;
      max-width: 95vw;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 24px;
      box-shadow: 0 25px 50px -12px rgba(0,0,0,0.7);
    }

    /* RBAC Matrix Table */
    .rbac-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
      margin-top: 10px;
    }
    .rbac-table th {
      background: var(--bg-card);
      padding: 8px 10px;
      text-align: center;
      font-size: 11px;
      text-transform: uppercase;
      color: var(--text-muted);
      border: 1px solid var(--border);
    }
    .rbac-table th:first-child { text-align: left; width: 30%; }
    .rbac-table td {
      padding: 8px 10px;
      text-align: center;
      border: 1px solid var(--border);
    }
    .rbac-table td:first-child { text-align: left; font-weight: 600; color: #fff; }
    .rbac-table input[type="checkbox"] { width: 16px; height: 16px; accent-color: var(--accent); cursor: pointer; }
    .rbac-presets { display: flex; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; }
    .rbac-preset-btn { background: var(--bg-card); border: 1px solid var(--border); color: var(--text-muted); padding: 3px 8px; border-radius: 4px; font-size: 11px; cursor: pointer; }
    .rbac-preset-btn:hover { border-color: var(--accent); color: #fff; }

    /* Right Preview Inspector */
    .inspector {
      width: 480px;
      background: var(--bg-surface);
      border-left: 1px solid var(--border);
      display: flex;
      flex-direction: column;
    }

    .tabs {
      display: flex;
      border-bottom: 1px solid var(--border);
      background: var(--bg-base);
      overflow-x: auto;
    }

    .tab {
      padding: 10px 12px;
      text-align: center;
      font-size: 11px;
      font-weight: 600;
      color: var(--text-muted);
      cursor: pointer;
      border-bottom: 2px solid transparent;
      white-space: nowrap;
    }

    .tab.active {
      color: #fff;
      border-color: var(--accent);
      background: var(--bg-surface);
    }

    .tab-content {
      flex: 1;
      padding: 16px;
      overflow-y: auto;
      font-family: var(--font-mono);
      font-size: 12px;
      background: #080c14;
      line-height: 1.5;
    }

    .tab-header-actions {
      display: flex;
      justify-content: flex-end;
      gap: 6px;
      margin-bottom: 10px;
    }

    /* Live Studio Form Preview Styling */
    .preview-form-card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 18px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .preview-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid var(--border);
      padding-bottom: 12px;
      margin-bottom: 16px;
    }
    .preview-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
    }
    .preview-field { display: flex; flex-direction: column; gap: 4px; }
    .preview-field.full { grid-column: 1 / -1; }
    .preview-label { font-size: 11px; font-weight: 600; color: var(--text-muted); }
    .preview-input {
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 7px 10px;
      color: #fff;
      font-size: 12px;
      font-family: inherit;
    }
    .preview-currency-wrap { display: flex; align-items: center; position: relative; }
    .preview-currency-wrap span { position: absolute; left: 8px; color: var(--accent-active); font-weight: bold; }
    .preview-currency-wrap input { padding-left: 22px; width: 100%; }

    .banner-notification {
      display: none;
      padding: 10px 14px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 600;
      margin-bottom: 12px;
    }
    .banner-success { background: rgba(16, 185, 129, 0.2); border: 1px solid var(--success); color: #34d399; }
    .banner-error { background: rgba(239, 68, 68, 0.2); border: 1px solid var(--danger); color: #f87171; }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      <span>NANDI Studio</span>
      <span class="brand-badge">VISUAL SCHEMA DESIGNER</span>
    </div>
    <div class="header-nav">
      <a href="/studio" class="btn btn-secondary">📊 Open Data Studio</a>
      <button class="btn btn-secondary" onclick="exportAndDownloadAppConf()">📥 Export app.conf</button>
      <button class="btn btn-warning" onclick="runSandboxTest()">🧪 Test in Sandbox</button>
      <button class="btn btn-success" onclick="saveAndSyncEntity()">🚀 Create & Sync Entity</button>
    </div>
  </header>

  <div class="main-layout">
    <!-- Sidebar -->
    <aside class="sidebar">
      <div class="sidebar-header">
        <span class="sidebar-title">Project Entities (${existingEntities.length})</span>
        <button class="btn btn-primary" style="padding: 3px 8px; font-size: 11px;" onclick="startNewEntity()">+ New</button>
      </div>
      <div class="entity-list" id="sidebarEntityList"></div>
    </aside>

    <!-- Canvas -->
    <main class="editor-canvas">
      <div id="statusBanner" class="banner-notification"></div>

      <!-- 1. Entity Identity & Database Table -->
      <div class="card">
        <div class="card-title">
          <span>1. Entity Identity & Database Table</span>
          <span style="font-size: 11px; color: var(--text-muted); font-weight: normal;">Compiled Metamodel</span>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Entity Name (PascalCase) *</label>
            <input type="text" id="entName" class="form-input" placeholder="e.g. HospitalBed, Invoice, BloodBag" oninput="handleNameChange()" />
          </div>
          <div class="form-group">
            <label class="form-label">Display Label *</label>
            <input type="text" id="entLabel" class="form-input" placeholder="e.g. Hospital Bed" oninput="updateLivePreview()" />
          </div>
          <div class="form-group">
            <label class="form-label">Module / Subsystem *</label>
            <input type="text" id="entModule" class="form-input" placeholder="e.g. core, hospital, billing" value="core" oninput="handleNameChange()" />
          </div>
          <div class="form-group">
            <label class="form-label">Target Database Table</label>
            <input type="text" id="entTable" class="form-input font-mono" placeholder="core_hospital_beds" oninput="updateLivePreview()" />
          </div>
        </div>

        <div style="display: flex; gap: 20px; flex-wrap: wrap; margin-top: 6px;">
          <label class="checkbox-wrap">
            <input type="checkbox" id="setSoftDelete" checked onchange="updateLivePreview()" />
            <span>Soft Delete (<code>deleted_at</code>)</span>
          </label>
          <label class="checkbox-wrap">
            <input type="checkbox" id="setOptimisticLock" checked onchange="updateLivePreview()" />
            <span>Optimistic Locking (<code>_version</code>)</span>
          </label>
          <label class="checkbox-wrap">
            <input type="checkbox" id="setDocStatus" onchange="toggleDocStatusField()" />
            <span>DocStatus Flow (Draft 0 → Submitted 1 → Cancelled 2)</span>
          </label>
        </div>
      </div>

      <!-- 2. Field Specification Builder -->
      <div class="card">
        <div class="card-title">
          <span>2. Fields Specification & Schema Types</span>
          <button class="btn btn-primary" style="padding: 4px 10px; font-size: 11px;" onclick="addFieldRow()">+ Add Field</button>
        </div>

        <table class="fields-table">
          <thead>
            <tr>
              <th style="width: 22%;">Field Key</th>
              <th style="width: 22%;">Label</th>
              <th style="width: 20%;">Type</th>
              <th style="width: 16%;">Extra / Options / Target</th>
              <th style="width: 7%; text-align: center;">Required</th>
              <th style="width: 7%; text-align: center;">Unique</th>
              <th style="width: 6%; text-align: center;"></th>
            </tr>
          </thead>
          <tbody id="fieldsTbody"></tbody>
        </table>
      </div>

      <!-- 3. Relationship Designer (Visual Entity Links) -->
      <div class="card">
        <div class="card-title">
          <span>3. Relationship Designer (Visual Entity Links)</span>
          <button class="btn btn-primary" style="padding: 4px 10px; font-size: 11px;" onclick="openLinkModal()">+ Draw Link Relationship</button>
        </div>
        <p style="font-size: 12px; color: var(--text-muted); margin-bottom: 12px;">
          Connect this entity to other models using Link / Foreign Key relationships. Visual diagram dynamically illustrates connections below.
        </p>

        <!-- Active Link Chips -->
        <div id="relationshipChips" style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px;"></div>

        <!-- Visual SVG ERD Canvas -->
        <div class="erd-canvas" id="erdCanvas">
          <svg id="erdSvg" style="position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 1;"></svg>
          <div id="erdNodesContainer" style="display: flex; gap: 70px; align-items: center; justify-content: center; width: 100%; z-index: 2;"></div>
        </div>
      </div>

      <!-- 4. RBAC Permissions Matrix -->
      <div class="card">
        <div class="card-title">
          <span>4. RBAC Access Control Matrix (Per-Role Clearance)</span>
          <span style="font-size: 11px; color: var(--text-muted); font-weight: normal;">5-Tier Security Model</span>
        </div>

        <div class="rbac-presets">
          <span style="font-size: 11px; color: var(--text-muted); align-self: center;">Quick Presets:</span>
          <button type="button" class="rbac-preset-btn" onclick="applyRbacPreset('open')">🌐 Public Read</button>
          <button type="button" class="rbac-preset-btn" onclick="applyRbacPreset('standard')">🏢 Standard Business Entity</button>
          <button type="button" class="rbac-preset-btn" onclick="applyRbacPreset('strict')">🔒 Strict Compliance</button>
          <button type="button" class="rbac-preset-btn" onclick="applyRbacPreset('admin_only')">👑 Admin Only</button>
        </div>

        <table class="rbac-table">
          <thead>
            <tr>
              <th>Role Tier</th>
              <th>Read</th>
              <th>Create</th>
              <th>Update</th>
              <th>Delete</th>
              <th id="thSubmit">Submit</th>
              <th id="thCancel">Cancel</th>
            </tr>
          </thead>
          <tbody id="rbacMatrixBody">
            <!-- Dynamically populated rows for Guest, User, Desk User, Manager, Security Officer -->
          </tbody>
        </table>
      </div>
    </main>

    <!-- Right Inspector -->
    <aside class="inspector">
      <div class="tabs">
        <div class="tab active" onclick="switchTab('previewTab', event)">🎨 Live Form Preview</div>
        <div class="tab" onclick="switchTab('erdTab', event)">🔗 Full ERD Graph</div>
        <div class="tab" onclick="switchTab('jsonTab', event)">📋 JSON Spec</div>
        <div class="tab" onclick="switchTab('ddlTab', event)">🗄️ Migration SQL</div>
        <div class="tab" onclick="switchTab('confTab', event)">📄 app.conf Export</div>
        <div class="tab" onclick="switchTab('sandboxTab', event)">🧪 Sandbox Output</div>
      </div>

      <!-- Tab 1: Live Studio Form Preview -->
      <div id="previewTab" class="tab-content" style="background: #0d131f;">
        <div id="liveFormContainer"></div>
      </div>

      <!-- Tab 2: Full Project ERD Graph -->
      <div id="erdTab" class="tab-content" style="display: none; background: #080c14; padding: 20px;">
        <div class="tab-header-actions">
          <span style="font-size: 11px; color: var(--text-muted); align-self: center;">Bird's Eye Database Architecture</span>
        </div>
        <div id="fullErdGraphContainer"></div>
      </div>

      <!-- Tab 3: JSON Spec -->
      <div id="jsonTab" class="tab-content" style="display: none;">
        <div class="tab-header-actions">
          <button class="btn btn-secondary" style="padding: 2px 8px; font-size: 10px;" onclick="copyJsonSpec()">📋 Copy JSON</button>
        </div>
        <pre id="jsonPreview" style="color: #93c5fd;"></pre>
      </div>

      <!-- Tab 4: Migration SQL Preview -->
      <div id="ddlTab" class="tab-content" style="display: none;">
        <div class="tab-header-actions">
          <button class="btn btn-secondary" style="padding: 2px 8px; font-size: 10px;" onclick="copyMigrationSql()">📋 Copy SQL</button>
        </div>
        <pre id="ddlPreview" style="color: #6ee7b7;"></pre>
      </div>

      <!-- Tab 5: app.conf Export -->
      <div id="confTab" class="tab-content" style="display: none;">
        <div class="tab-header-actions">
          <button class="btn btn-secondary" style="padding: 2px 8px; font-size: 10px;" onclick="copyAppConf()">📋 Copy app.conf</button>
          <button class="btn btn-primary" style="padding: 2px 8px; font-size: 10px;" onclick="exportAndDownloadAppConf()">💾 Download .conf</button>
        </div>
        <pre id="confPreview" style="color: #fca5a5;"></pre>
      </div>

      <!-- Tab 6: Sandbox Output -->
      <div id="sandboxTab" class="tab-content" style="display: none;">
        <pre id="sandboxPreview" style="color: #fde047;">Click "🧪 Test in Sandbox" above to run an in-memory compilation, AST formula analysis, and DDL check.</pre>
      </div>
    </aside>
  </div>

  <!-- Draw Link Relationship Modal -->
  <div class="modal-overlay" id="linkModal">
    <div class="modal-box">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
        <h3 style="font-size: 15px; font-weight: 700; color: #fff;">🔗 Draw Link Relationship</h3>
        <button onclick="closeLinkModal()" style="background: none; border: none; color: var(--text-muted); cursor: pointer; font-size: 16px;">✕</button>
      </div>

      <div style="display: flex; flex-direction: column; gap: 14px;">
        <div class="form-group">
          <label class="form-label">Link Field Key (Foreign Key in this Entity)</label>
          <input type="text" id="linkFieldKey" class="form-input" placeholder="e.g. donor_id, patient_id, category_id" />
        </div>

        <div class="form-group">
          <label class="form-label">Target Entity (Links To)</label>
          <select id="linkTargetEntity" class="form-select">
            <!-- Dynamically populated from EXISTING entities -->
          </select>
        </div>

        <div class="form-group">
          <label class="form-label">Relationship Cardinality</label>
          <select id="linkCardinality" class="form-select">
            <option value="N:1">Many-to-One (N:1) — Many records link to 1 parent entity (Standard FK)</option>
            <option value="1:1">One-to-One (1:1) — Strict 1:1 association</option>
            <option value="1:N">One-to-Many (1:N) — Parent-Child sub-collection</option>
          </select>
        </div>

        <div class="form-group">
          <label class="form-label">On Delete Referential Integrity</label>
          <select id="linkOnDelete" class="form-select">
            <option value="RESTRICT">RESTRICT — Reject delete if related records exist (Safe)</option>
            <option value="CASCADE">CASCADE — Delete related records automatically</option>
            <option value="SET NULL">SET NULL — Nullify foreign key on parent delete</option>
          </select>
        </div>

        <div style="display: flex; align-items: center; gap: 8px;">
          <input type="checkbox" id="linkRequired" checked />
          <label for="linkRequired" style="font-size: 12px; cursor: pointer;">Required Field (NOT NULL)</label>
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 10px;">
          <button type="button" class="btn btn-secondary" onclick="closeLinkModal()">Cancel</button>
          <button type="button" class="btn btn-primary" onclick="confirmDrawLink()">Connect & Draw Link</button>
        </div>
      </div>
    </div>
  </div>

  <script>
    const EXISTING = ${JSON.stringify(existingEntities, null, 2)};
    const ROLES = [
      { id: 'Guest', label: 'Tier 1: Guest (Public)' },
      { id: 'User', label: 'Tier 2: Standard User' },
      { id: 'Desk User', label: 'Tier 3: Desk User (Operational)' },
      { id: 'System Manager', label: 'Tier 4: System Manager (Admin)' },
      { id: 'Security Officer', label: 'Tier 5: Security Officer' }
    ];

    let currentPermissions = {
      read: ['Guest', 'User', 'Desk User', 'System Manager', 'Security Officer'],
      create: ['User', 'Desk User', 'System Manager'],
      update: ['User', 'Desk User', 'System Manager'],
      delete: ['System Manager', 'Security Officer'],
      submit: ['Desk User', 'System Manager'],
      cancel: ['Desk User', 'System Manager']
    };

    function init() {
      renderSidebar();
      renderRbacTable();
      populateTargetEntitySelect();
      startNewEntity();
    }

    function populateTargetEntitySelect() {
      const select = document.getElementById('linkTargetEntity');
      if (!select) return;
      if (EXISTING.length === 0) {
        select.innerHTML = '<option value="Donor">Donor (Default)</option><option value="Patient">Patient</option><option value="User">User</option>';
        return;
      }
      select.innerHTML = EXISTING.map(e => '<option value="' + e.entity + '">' + e.entity + ' (' + e.module + ')</option>').join('');
    }

    function renderSidebar() {
      const el = document.getElementById('sidebarEntityList');
      el.innerHTML = EXISTING.map(e => \`
        <div class="entity-item" onclick="loadExisting('\${e.entity}')">
          <div>
            <div style="font-weight: 600; font-size: 13px;">\${e.entity}</div>
            <div class="entity-item-meta">\${e.module} • \${e.fields.length} fields</div>
          </div>
          <span style="font-size: 12px; opacity: 0.5;">➔</span>
        </div>
      \`).join('');
    }

    function renderRbacTable() {
      const tbody = document.getElementById('rbacMatrixBody');
      const hasDoc = document.getElementById('setDocStatus')?.checked || false;

      tbody.innerHTML = ROLES.map(r => \`
        <tr>
          <td>\${r.label}</td>
          <td><input type="checkbox" onchange="updateRbacFromTable()" data-role="\${r.id}" data-action="read" \${currentPermissions.read?.includes(r.id) ? 'checked' : ''} /></td>
          <td><input type="checkbox" onchange="updateRbacFromTable()" data-role="\${r.id}" data-action="create" \${currentPermissions.create?.includes(r.id) ? 'checked' : ''} /></td>
          <td><input type="checkbox" onchange="updateRbacFromTable()" data-role="\${r.id}" data-action="update" \${currentPermissions.update?.includes(r.id) ? 'checked' : ''} /></td>
          <td><input type="checkbox" onchange="updateRbacFromTable()" data-role="\${r.id}" data-action="delete" \${currentPermissions.delete?.includes(r.id) ? 'checked' : ''} /></td>
          <td><input type="checkbox" onchange="updateRbacFromTable()" data-role="\${r.id}" data-action="submit" \${currentPermissions.submit?.includes(r.id) ? 'checked' : ''} \${!hasDoc ? 'disabled' : ''} /></td>
          <td><input type="checkbox" onchange="updateRbacFromTable()" data-role="\${r.id}" data-action="cancel" \${currentPermissions.cancel?.includes(r.id) ? 'checked' : ''} \${!hasDoc ? 'disabled' : ''} /></td>
        </tr>
      \`).join('');
    }

    function updateRbacFromTable() {
      const perms = { read: [], create: [], update: [], delete: [], submit: [], cancel: [] };
      const inputs = document.querySelectorAll('#rbacMatrixBody input[type="checkbox"]');
      inputs.forEach(inp => {
        if (inp.checked) {
          const role = inp.dataset.role;
          const action = inp.dataset.action;
          if (perms[action] && !perms[action].includes(role)) {
            perms[action].push(role);
          }
        }
      });
      currentPermissions = perms;
      updateLivePreview();
    }

    function applyRbacPreset(preset) {
      if (preset === 'open') {
        currentPermissions = {
          read: ['Guest', 'User', 'Desk User', 'System Manager', 'Security Officer'],
          create: ['Guest', 'User', 'Desk User', 'System Manager'],
          update: ['User', 'Desk User', 'System Manager'],
          delete: ['System Manager'],
          submit: ['Desk User', 'System Manager'],
          cancel: ['System Manager']
        };
      } else if (preset === 'standard') {
        currentPermissions = {
          read: ['Guest', 'User', 'Desk User', 'System Manager', 'Security Officer'],
          create: ['User', 'Desk User', 'System Manager'],
          update: ['User', 'Desk User', 'System Manager'],
          delete: ['System Manager', 'Security Officer'],
          submit: ['Desk User', 'System Manager'],
          cancel: ['Desk User', 'System Manager']
        };
      } else if (preset === 'strict') {
        currentPermissions = {
          read: ['User', 'Desk User', 'System Manager', 'Security Officer'],
          create: ['Desk User', 'System Manager'],
          update: ['Desk User', 'System Manager'],
          delete: ['Security Officer'],
          submit: ['Desk User', 'System Manager'],
          cancel: ['Security Officer']
        };
      } else if (preset === 'admin_only') {
        currentPermissions = {
          read: ['System Manager', 'Security Officer'],
          create: ['System Manager'],
          update: ['System Manager'],
          delete: ['System Manager', 'Security Officer'],
          submit: ['System Manager'],
          cancel: ['System Manager']
        };
      }
      renderRbacTable();
      updateLivePreview();
    }

    function startNewEntity() {
      document.getElementById('entName').value = '';
      document.getElementById('entLabel').value = '';
      document.getElementById('entModule').value = 'core';
      document.getElementById('entTable').value = '';
      document.getElementById('setSoftDelete').checked = true;
      document.getElementById('setOptimisticLock').checked = true;
      document.getElementById('setDocStatus').checked = false;
      document.getElementById('fieldsTbody').innerHTML = '';

      applyRbacPreset('standard');

      // Default Starter Fields
      addFieldRow('name', 'Name', 'string', true, true);
      addFieldRow('description', 'Description', 'text', false, false);
      addFieldRow('status', 'Status', 'select', true, false, 'Active, Inactive, Pending');

      updateLivePreview();
    }

    function loadExisting(name) {
      const ent = EXISTING.find(e => e.entity === name);
      if (!ent) return;
      document.getElementById('entName').value = ent.entity;
      document.getElementById('entLabel').value = ent.label || ent.entity;
      document.getElementById('entModule').value = ent.module || 'core';
      document.getElementById('entTable').value = ent.table_name || '';
      document.getElementById('setSoftDelete').checked = ent.settings?.soft_delete !== false;
      document.getElementById('setOptimisticLock').checked = ent.settings?.optimistic_locking !== false;
      
      const hasDoc = ent.fields.some(f => f.key === 'docstatus');
      document.getElementById('setDocStatus').checked = hasDoc;

      if (ent.permissions) {
        currentPermissions = {
          read: ent.permissions.read || [],
          create: ent.permissions.create || [],
          update: ent.permissions.update || [],
          delete: ent.permissions.delete || [],
          submit: ent.permissions.submit || [],
          cancel: ent.permissions.cancel || []
        };
      } else {
        applyRbacPreset('standard');
      }

      document.getElementById('fieldsTbody').innerHTML = '';
      ent.fields.forEach(f => {
        if (f.key === 'id') return;
        const extra = f.target_entity || (f.options ? f.options.join(', ') : (f.compute || ''));
        addFieldRow(f.key, f.label, f.type, !!f.required, !!f.unique, extra);
      });

      renderRbacTable();
      updateLivePreview();
    }

    function handleNameChange() {
      const name = document.getElementById('entName').value.trim();
      const mod = document.getElementById('entModule').value.trim() || 'core';
      if (name) {
        document.getElementById('entLabel').value = name.replace(/([A-Z])/g, ' $1').trim();
        document.getElementById('entTable').value = mod.toLowerCase() + '_' + name.toLowerCase() + 's';
      }
      updateLivePreview();
    }

    function toggleDocStatusField() {
      const enabled = document.getElementById('setDocStatus').checked;
      const rows = document.querySelectorAll('#fieldsTbody tr');
      let docRow = null;
      rows.forEach(r => {
        if (r.querySelector('.field-key').value === 'docstatus') docRow = r;
      });

      if (enabled && !docRow) {
        addFieldRow('docstatus', 'Document Status', 'number', true, false, '0=Draft, 1=Submitted, 2=Cancelled');
      } else if (!enabled && docRow) {
        docRow.remove();
      }
      renderRbacTable();
      updateLivePreview();
    }

    function addFieldRow(key = '', label = '', type = 'string', req = false, uniq = false, extra = '') {
      const tbody = document.getElementById('fieldsTbody');
      const tr = document.createElement('tr');
      tr.innerHTML = \`
        <td><input type="text" class="field-key" value="\${key}" placeholder="e.g. price" oninput="autoFieldLabel(this)" /></td>
        <td><input type="text" class="field-label" value="\${label}" placeholder="e.g. Unit Price" oninput="updateLivePreview()" /></td>
        <td>
          <select class="field-type" onchange="handleFieldTypeChange(this)">
            <option value="string" \${type==='string'?'selected':''}>string (short text)</option>
            <option value="text" \${type==='text'?'selected':''}>text (long text / memo)</option>
            <option value="number" \${type==='number'?'selected':''}>number (integer)</option>
            <option value="decimal" \${type==='decimal'?'selected':''}>decimal (float)</option>
            <option value="currency" \${type==='currency'?'selected':''}>currency (₹ INR)</option>
            <option value="date" \${type==='date'?'selected':''}>date</option>
            <option value="datetime" \${type==='datetime'?'selected':''}>datetime</option>
            <option value="boolean" \${type==='boolean'?'selected':''}>boolean (flag)</option>
            <option value="select" \${type==='select'?'selected':''}>select (dropdown / enum)</option>
            <option value="relation" \${type==='relation'?'selected':''}>relation (Link to Entity)</option>
            <option value="file" \${type==='file'?'selected':''}>file (attachment)</option>
            <option value="json" \${type==='json'?'selected':''}>json (object / array)</option>
          </select>
        </td>
        <td><input type="text" class="field-extra" value="\${extra}" placeholder="\${type==='relation' ? 'Target Entity (e.g. Donor)' : 'Options or Target'}" oninput="updateLivePreview()" /></td>
        <td style="text-align: center;"><input type="checkbox" class="field-req" \${req?'checked':''} onchange="updateLivePreview()" /></td>
        <td style="text-align: center;"><input type="checkbox" class="field-uniq" \${uniq?'checked':''} onchange="updateLivePreview()" /></td>
        <td style="text-align: center;"><button class="btn-delete-row" onclick="this.closest('tr').remove(); updateLivePreview();">✕</button></td>
      \`;
      tbody.appendChild(tr);
      updateLivePreview();
    }

    function handleFieldTypeChange(select) {
      const tr = select.closest('tr');
      const extra = tr.querySelector('.field-extra');
      if (select.value === 'relation') {
        extra.placeholder = 'Target Entity (e.g. Donor)';
        if (!extra.value && EXISTING.length > 0) {
          extra.value = EXISTING[0].entity;
        }
      } else if (select.value === 'select') {
        extra.placeholder = 'Option1, Option2, Option3';
      }
      updateLivePreview();
    }

    function autoFieldLabel(input) {
      const tr = input.closest('tr');
      const labelInput = tr.querySelector('.field-label');
      if (!labelInput.value || labelInput.value === input.value.slice(0, -1)) {
        labelInput.value = input.value.replace(/_/g, ' ').replace(/\\b\\w/g, l => l.toUpperCase());
      }
      updateLivePreview();
    }

    /* Relationship Designer Drawer / Modal Functions */
    function openLinkModal() {
      const m = document.getElementById('linkModal');
      m.style.display = 'flex';
      populateTargetEntitySelect();
      document.getElementById('linkFieldKey').value = '';
    }

    function closeLinkModal() {
      document.getElementById('linkModal').style.display = 'none';
    }

    function confirmDrawLink() {
      const target = document.getElementById('linkTargetEntity').value;
      let fieldKey = document.getElementById('linkFieldKey').value.trim();
      if (!fieldKey) {
        fieldKey = target.toLowerCase() + '_id';
      }
      const label = target + ' Reference';
      const required = document.getElementById('linkRequired').checked;

      addFieldRow(fieldKey, label, 'relation', required, false, target);
      closeLinkModal();
      showBanner('🔗 Link relationship drawn to ' + target + ' via ' + fieldKey + '!', 'success');
    }

    function removeLinkField(key) {
      const rows = document.querySelectorAll('#fieldsTbody tr');
      rows.forEach(r => {
        if (r.querySelector('.field-key').value === key) {
          r.remove();
        }
      });
      updateLivePreview();
    }

    function collectCurrentSpec() {
      const name = document.getElementById('entName').value.trim() || 'NewEntity';
      const label = document.getElementById('entLabel').value.trim() || name;
      const mod = document.getElementById('entModule').value.trim() || 'core';
      const tbl = document.getElementById('entTable').value.trim() || (mod.toLowerCase() + '_' + name.toLowerCase() + 's');
      
      const rows = document.querySelectorAll('#fieldsTbody tr');
      const fields = [];
      rows.forEach(r => {
        const k = r.querySelector('.field-key').value.trim();
        const l = r.querySelector('.field-label').value.trim() || k;
        const t = r.querySelector('.field-type').value;
        const extra = r.querySelector('.field-extra').value.trim();
        const req = r.querySelector('.field-req').checked;
        const uniq = r.querySelector('.field-uniq').checked;

        if (k) {
          const fObj = { key: k, label: l, type: t, required: req, unique: uniq };
          if (t === 'relation') {
            fObj.target_entity = extra || 'Entity';
            fObj.foreign_key = 'id';
          } else if (t === 'select' && extra) {
            fObj.options = extra.split(',').map(s => s.trim()).filter(Boolean);
          } else if (extra.includes('+') || extra.includes('*') || extra.includes('-')) {
            fObj.compute = extra;
          }
          fields.push(fObj);
        }
      });

      return {
        entity: name,
        label,
        module: mod,
        table_name: tbl,
        version: '1.0.0',
        settings: {
          title_field: fields[0]?.key || 'id',
          soft_delete: document.getElementById('setSoftDelete').checked,
          optimistic_locking: document.getElementById('setOptimisticLock').checked
        },
        permissions: currentPermissions,
        fields
      };
    }

    function updateLivePreview() {
      const spec = collectCurrentSpec();
      
      // 1. JSON Spec Preview
      document.getElementById('jsonPreview').textContent = JSON.stringify(spec, null, 2);

      // 2. Migration SQL Preview (UP + DOWN)
      const ddl = generateMigrationSql(spec);
      document.getElementById('ddlPreview').textContent = ddl;

      // 3. app.conf Export Preview
      const conf = generateAppConf(spec);
      document.getElementById('confPreview').textContent = conf;

      // 4. Live Form Preview
      renderLiveFormPreview(spec);

      // 5. Render Relationship Chips & ERD Canvas
      renderRelationshipDesigner(spec);

      // 6. Render Full Project ERD Graph
      renderFullErdGraph(spec);
    }

    function renderRelationshipDesigner(spec) {
      const chipsContainer = document.getElementById('relationshipChips');
      const nodesContainer = document.getElementById('erdNodesContainer');
      const svg = document.getElementById('erdSvg');

      const relations = spec.fields.filter(f => f.type === 'relation' || f.target_entity);

      if (relations.length === 0) {
        chipsContainer.innerHTML = '<span style="font-size: 11px; color: var(--text-muted); font-style: italic;">No Link relationships defined yet. Click "+ Draw Link Relationship" to connect this entity to another model.</span>';
        nodesContainer.innerHTML = \`
          <div class="erd-node-card primary">
            <div class="erd-node-header">
              <span>\${spec.entity}</span>
              <span style="font-size: 10px; color: var(--accent-active);">\${spec.module}</span>
            </div>
            <div class="erd-node-fields">
              <div class="erd-node-field"><span>id</span><span style="opacity: 0.5;">PK</span></div>
              \${spec.fields.slice(0, 4).map(f => '<div class="erd-node-field"><span>' + f.key + '</span><span style="opacity: 0.5;">' + f.type + '</span></div>').join('')}
            </div>
          </div>
        \`;
        svg.innerHTML = '';
        return;
      }

      // Render Chips
      chipsContainer.innerHTML = relations.map(r => \`
        <div class="link-chip">
          <span>🔗 <b>\${r.key}</b> ➔ \${r.target_entity || 'Entity'}</span>
          <span class="link-chip-cardinality">N:1</span>
          <span class="link-chip-remove" onclick="removeLinkField('\${r.key}')" title="Remove Link">✕</span>
        </div>
      \`).join('');

      // Render Visual ERD Nodes (Current Entity connected to Target Entities)
      let nodesHtml = \`
        <div class="erd-node-card primary" id="erdPrimaryNode">
          <div class="erd-node-header">
            <span>\${spec.entity}</span>
            <span style="font-size: 10px; color: var(--accent-active);">\${spec.module}</span>
          </div>
          <div class="erd-node-fields">
            <div class="erd-node-field"><span>id</span><span style="opacity: 0.5;">PK</span></div>
            \${spec.fields.map(f => \`
              <div class="erd-node-field \${f.type==='relation'?'link-field':''}">
                <span>\${f.key}</span>
                <span style="opacity: 0.7;">\${f.type==='relation' ? '➔ ' + (f.target_entity || 'FK') : f.type}</span>
              </div>
            \`).join('')}
          </div>
        </div>
      \`;

      // Target nodes
      const targetEntities = Array.from(new Set(relations.map(r => r.target_entity).filter(Boolean)));
      nodesHtml += '<div style="display: flex; flex-direction: column; gap: 20px;">' + targetEntities.map((tName, idx) => \`
        <div class="erd-node-card" id="erdTargetNode_\${idx}">
          <div class="erd-node-header">
            <span>\${tName}</span>
            <span style="font-size: 10px; color: var(--success);">PARENT</span>
          </div>
          <div class="erd-node-fields">
            <div class="erd-node-field link-field"><span>id</span><span>PK 🔑</span></div>
            <div class="erd-node-field"><span>created_at</span><span>TIMESTAMP</span></div>
            <div class="erd-node-field"><span>name</span><span>VARCHAR</span></div>
          </div>
        </div>
      \`).join('') + '</div>';

      nodesContainer.innerHTML = nodesHtml;

      // Draw SVG lines after DOM render
      setTimeout(() => {
        drawErdSvgConnectors(relations);
      }, 50);
    }

    function drawErdSvgConnectors(relations) {
      const svg = document.getElementById('erdSvg');
      const canvas = document.getElementById('erdCanvas');
      if (!svg || !canvas) return;

      const canvasRect = canvas.getBoundingClientRect();
      const primaryNode = document.getElementById('erdPrimaryNode');
      if (!primaryNode) return;

      const pRect = primaryNode.getBoundingClientRect();
      const x1 = pRect.right - canvasRect.left;
      const y1 = pRect.top + pRect.height / 2 - canvasRect.top;

      let paths = '';
      const targetEntities = Array.from(new Set(relations.map(r => r.target_entity).filter(Boolean)));

      targetEntities.forEach((tName, idx) => {
        const tNode = document.getElementById('erdTargetNode_' + idx);
        if (!tNode) return;
        const tRect = tNode.getBoundingClientRect();
        const x2 = tRect.left - canvasRect.left;
        const y2 = tRect.top + tRect.height / 2 - canvasRect.top;

        const dx = Math.abs(x2 - x1) * 0.5;
        const d = 'M ' + x1 + ' ' + y1 + ' C ' + (x1 + dx) + ' ' + y1 + ', ' + (x2 - dx) + ' ' + y2 + ', ' + x2 + ' ' + y2;

        paths += \`
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#3b82f6"/>
            </marker>
          </defs>
          <path d="\${d}" fill="none" stroke="#3b82f6" stroke-width="2.5" stroke-dasharray="4 2" marker-end="url(#arrow)"/>
          <circle cx="\${x1}" cy="\${y1}" r="4" fill="#60a5fa" />
          <circle cx="\${x2}" cy="\${y2}" r="4" fill="#34d399" />
          <text x="\${(x1 + x2) / 2}" y="\${(y1 + y2) / 2 - 8}" fill="#93c5fd" font-size="10" font-family="monospace" text-anchor="middle">N:1 LINK</text>
        \`;
      });

      svg.innerHTML = paths;
    }

    function renderFullErdGraph(currentSpec) {
      const container = document.getElementById('fullErdGraphContainer');
      if (!container) return;

      const allEntities = [...EXISTING.filter(e => e.entity !== currentSpec.entity), currentSpec];

      container.innerHTML = \`
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px;">
          \${allEntities.map(e => \`
            <div class="erd-node-card \${e.entity === currentSpec.entity ? 'primary' : ''}">
              <div class="erd-node-header">
                <span>\${e.entity}</span>
                <span style="font-size: 10px; color: var(--accent-active);">\${e.module}</span>
              </div>
              <div class="erd-node-fields">
                <div class="erd-node-field"><span>id</span><span style="opacity: 0.5;">PK</span></div>
                \${e.fields.map(f => \`
                  <div class="erd-node-field \${f.type==='relation' || f.target_entity ? 'link-field' : ''}">
                    <span>\${f.key}</span>
                    <span style="opacity: 0.7;">\${f.type==='relation' ? '➔ ' + (f.target_entity || 'FK') : f.type}</span>
                  </div>
                \`).join('')}
              </div>
            </div>
          \`).join('')}
        </div>
      \`;
    }

    function renderLiveFormPreview(spec) {
      const container = document.getElementById('liveFormContainer');
      const hasDoc = document.getElementById('setDocStatus')?.checked || false;

      let html = \`
        <div class="preview-form-card">
          <div class="preview-header">
            <div>
              <div style="font-weight: 700; font-size: 15px; color: #fff;">\${spec.label} Form</div>
              <div style="font-size: 11px; color: var(--text-muted);">Table: \${spec.table_name} • Module: \${spec.module}</div>
            </div>
            \${hasDoc ? '<span class="brand-badge" style="background: rgba(16,185,129,0.15); color: #34d399; border-color: rgba(16,185,129,0.3);">DRAFT (0)</span>' : ''}
          </div>

          <div class="preview-grid">
      \`;

      spec.fields.forEach(f => {
        if (f.key === 'id' || f.key === 'docstatus') return;
        const isFull = f.type === 'text' || f.type === 'json' || f.type === 'file';
        html += \`<div class="preview-field \${isFull ? 'full' : ''}">
          <label class="preview-label">\${f.label} \${f.required ? '<span style="color: var(--danger);">*</span>' : ''}</label>\`;

        if (f.type === 'relation') {
          const tgt = f.target_entity || 'Entity';
          html += \`
            <div style="display: flex; gap: 6px;">
              <div class="preview-input" style="flex: 1; display: flex; align-items: center; justify-content: space-between; color: var(--text-muted); cursor: pointer;">
                <span>🔍 Search & select \${tgt}...</span>
                <span style="font-size: 10px; background: var(--bg-panel); padding: 1px 4px; border-radius: 3px; color: var(--accent-active);">Link ➔</span>
              </div>
            </div>
          \`;
        } else if (f.type === 'text') {
          html += \`<textarea class="preview-input" rows="2" placeholder="Enter \${f.label.toLowerCase()}..."></textarea>\`;
        } else if (f.type === 'select') {
          const opts = f.options || ['Option A', 'Option B'];
          html += \`<select class="preview-input">\${opts.map(o => '<option>' + o + '</option>').join('')}</select>\`;
        } else if (f.type === 'boolean') {
          html += \`<label class="checkbox-wrap" style="margin-top: 6px;"><input type="checkbox" /> <span>Enable \${f.label}</span></label>\`;
        } else if (f.type === 'currency') {
          html += \`<div class="preview-currency-wrap"><span>₹</span><input type="number" step="0.01" class="preview-input" placeholder="0.00" /></div>\`;
        } else if (f.type === 'date') {
          html += \`<input type="date" class="preview-input" />\`;
        } else if (f.type === 'datetime') {
          html += \`<input type="datetime-local" class="preview-input" />\`;
        } else if (f.type === 'file') {
          html += \`<div style="border: 1px dashed var(--border); padding: 12px; text-align: center; border-radius: 6px; color: var(--text-muted); font-size: 11px;">📎 Drop file or click to attach</div>\`;
        } else if (f.type === 'json') {
          html += \`<textarea class="preview-input font-mono" rows="2" placeholder="{}"></textarea>\`;
        } else {
          html += \`<input type="\${f.type === 'number' ? 'number' : 'text'}" class="preview-input" placeholder="Enter \${f.label.toLowerCase()}..." />\`;
        }

        html += '</div>';
      });

      html += \`
          </div>

          <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 20px; padding-top: 14px; border-top: 1px solid var(--border);">
            <button class="btn btn-secondary" style="padding: 5px 12px; font-size: 11px;">Cancel</button>
            <button class="btn btn-primary" style="padding: 5px 14px; font-size: 11px;">Save Record</button>
          </div>
        </div>
      \`;

      container.innerHTML = html;
    }

    function generateMigrationSql(spec) {
      let ddl = \`-- ========================================================\\n\`;
      ddl += \`-- NANDI AUTO-MIGRATION SPECIFICATION (UP)\\n\`;
      ddl += \`-- Target Entity: \${spec.entity} (\${spec.module})\\n\`;
      ddl += \`-- Target Table:  \${spec.table_name}\\n\`;
      ddl += \`-- Multi-DB:      SQLite / PostgreSQL / MySQL Compatible\\n\`;
      ddl += \`-- ========================================================\\n\\n\`;

      ddl += \`-- 1. Create Base Table\\n\`;
      ddl += \`CREATE TABLE IF NOT EXISTS \${spec.table_name} (\\n  id VARCHAR(64) PRIMARY KEY,\\n\`;

      const fkConstraints = [];

      spec.fields.forEach(f => {
        if (f.key === 'id') return;
        let sqlType = 'VARCHAR(255)';
        if (f.type === 'text') sqlType = 'TEXT';
        else if (f.type === 'number') sqlType = 'INTEGER';
        else if (f.type === 'decimal' || f.type === 'currency') sqlType = 'DECIMAL(12,2)';
        else if (f.type === 'boolean') sqlType = 'BOOLEAN DEFAULT 0';
        else if (f.type === 'date') sqlType = 'DATE';
        else if (f.type === 'datetime') sqlType = 'TIMESTAMP';
        else if (f.type === 'json') sqlType = 'JSON';
        else if (f.type === 'relation') {
          sqlType = 'VARCHAR(64)';
          const tgtTbl = (spec.module || 'core').toLowerCase() + '_' + (f.target_entity || 'entity').toLowerCase() + 's';
          fkConstraints.push(\`  CONSTRAINT fk_\${spec.table_name}_\${f.key} FOREIGN KEY (\${f.key}) REFERENCES \${tgtTbl}(id) ON DELETE RESTRICT\`);
        }

        ddl += \`  \${f.key} \${sqlType}\${f.required ? ' NOT NULL' : ''}\${f.unique ? ' UNIQUE' : ''},\\n\`;
      });

      if (fkConstraints.length > 0) {
        ddl += fkConstraints.join(',\\n') + ',\\n';
      }

      if (spec.settings?.soft_delete) ddl += '  deleted_at TIMESTAMP NULL,\\n';
      if (spec.settings?.optimistic_locking) ddl += '  _version INTEGER DEFAULT 1,\\n';
      ddl += '  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,\\n  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP\\n);\\n\\n';

      ddl += \`-- 2. Indexes for Keyset Pagination & Foreign Keys\\n\`;
      ddl += \`CREATE INDEX IF NOT EXISTS idx_\${spec.table_name}_keyset ON \${spec.table_name} (created_at DESC, id DESC);\\n\`;
      
      spec.fields.filter(f => f.type === 'relation').forEach(f => {
        ddl += \`CREATE INDEX IF NOT EXISTS idx_\${spec.table_name}_\${f.key} ON \${spec.table_name} (\${f.key});\\n\`;
      });

      if (spec.settings?.soft_delete) {
        ddl += \`CREATE INDEX IF NOT EXISTS idx_\${spec.table_name}_deleted_at ON \${spec.table_name} (deleted_at);\\n\`;
      }

      ddl += \`\\n-- ========================================================\\n\`;
      ddl += \`-- ROLLBACK DOWN MIGRATION (DOWN)\\n\`;
      ddl += \`-- ========================================================\\n\`;
      ddl += \`DROP INDEX IF EXISTS idx_\${spec.table_name}_keyset;\\n\`;
      spec.fields.filter(f => f.type === 'relation').forEach(f => {
        ddl += \`DROP INDEX IF EXISTS idx_\${spec.table_name}_\${f.key};\\n\`;
      });
      if (spec.settings?.soft_delete) {
        ddl += \`DROP INDEX IF EXISTS idx_\${spec.table_name}_deleted_at;\\n\`;
      }
      ddl += \`DROP TABLE IF EXISTS \${spec.table_name};\\n\`;

      return ddl;
    }

    function generateAppConf(spec) {
      let conf = \`# ========================================================\\n\`;
      conf += \`# NANDI SCHEMA DEFINITION — app.conf EXPORT\\n\`;
      conf += \`# Entity: \${spec.entity}\\n\`;
      conf += \`# ========================================================\\n\\n\`;

      conf += \`[entity.\${spec.entity}]\\n\`;
      conf += \`module = \${spec.module}\\n\`;
      conf += \`table_name = \${spec.table_name}\\n\`;
      conf += \`title_field = \${spec.settings?.title_field || 'name'}\\n\`;
      conf += \`soft_delete = \${spec.settings?.soft_delete !== false}\\n\`;
      conf += \`optimistic_locking = \${spec.settings?.optimistic_locking !== false}\\n\\n\`;

      conf += \`[entity.\${spec.entity}.fields]\\n\`;
      spec.fields.forEach(f => {
        let line = f.type;
        if (f.type === 'relation') {
          line = 'link(' + (f.target_entity || 'Entity') + ')';
        } else if (f.options && f.options.length > 0) {
          line += '(' + f.options.join(',') + ')';
        }
        if (f.required) line += ', required';
        if (f.unique) line += ', unique';
        if (f.compute) line += ', compute=' + f.compute;
        conf += \`\${f.key} = \${line}\\n\`;
      });

      if (spec.permissions) {
        conf += \`\\n[entity.\${spec.entity}.permissions]\\n\`;
        if (spec.permissions.read?.length) conf += 'read = ' + spec.permissions.read.join(', ') + '\\n';
        if (spec.permissions.create?.length) conf += 'create = ' + spec.permissions.create.join(', ') + '\\n';
        if (spec.permissions.update?.length) conf += 'update = ' + spec.permissions.update.join(', ') + '\\n';
        if (spec.permissions.delete?.length) conf += 'delete = ' + spec.permissions.delete.join(', ') + '\\n';
        if (spec.permissions.submit?.length) conf += 'submit = ' + spec.permissions.submit.join(', ') + '\\n';
        if (spec.permissions.cancel?.length) conf += 'cancel = ' + spec.permissions.cancel.join(', ') + '\\n';
      }

      return conf;
    }

    function switchTab(tabId, ev) {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.style.display = 'none');
      if (ev && ev.target) ev.target.classList.add('active');
      document.getElementById(tabId).style.display = 'block';

      if (tabId === 'erdTab') {
        renderFullErdGraph(collectCurrentSpec());
      }
    }

    function copyJsonSpec() {
      const txt = document.getElementById('jsonPreview').textContent;
      navigator.clipboard.writeText(txt);
      showBanner('📋 JSON Schema copied to clipboard!', 'success');
    }

    function copyMigrationSql() {
      const txt = document.getElementById('ddlPreview').textContent;
      navigator.clipboard.writeText(txt);
      showBanner('📋 Migration SQL copied to clipboard!', 'success');
    }

    function copyAppConf() {
      const txt = document.getElementById('confPreview').textContent;
      navigator.clipboard.writeText(txt);
      showBanner('📋 app.conf schema exported to clipboard!', 'success');
    }

    function exportAndDownloadAppConf() {
      const spec = collectCurrentSpec();
      const txt = generateAppConf(spec);
      const blob = new Blob([txt], { type: 'text/plain' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = (spec.entity.toLowerCase()) + '.conf';
      a.click();
      showBanner('💾 Downloaded ' + a.download + ' successfully!', 'success');
    }

    async function runSandboxTest() {
      const spec = collectCurrentSpec();
      switchTab('sandboxTab');
      const tabs = document.querySelectorAll('.tab');
      tabs[5].classList.add('active');
      tabs[0].classList.remove('active');

      const out = document.getElementById('sandboxPreview');
      out.textContent = 'Simulating schema compilation, DDL generation, and AST checks in sandbox...';

      try {
        const res = await fetch('/api/v1/system/test-entity', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ spec, sampleRecord: {} })
        });
        const data = await res.json();
        out.textContent = JSON.stringify(data, null, 2);
      } catch (err) {
        out.textContent = 'Sandbox Error: ' + err.message;
      }
    }

    async function saveAndSyncEntity() {
      const spec = collectCurrentSpec();
      if (!spec.entity || spec.fields.length === 0) {
        showBanner('Entity Name and at least one field are required.', 'error');
        return;
      }

      try {
        const res = await fetch('/api/v1/system/create-entity', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ spec })
        });
        const json = await res.json();

        if (res.ok) {
          showBanner(\`🎉 Success: Entity "\${spec.entity}" created, table migrated, and REST APIs activated!\`, 'success');
          EXISTING.push(spec);
          renderSidebar();
        } else {
          showBanner(\`Error: \${json.message || 'Failed to create entity'}\`, 'error');
        }
      } catch (err) {
        showBanner('Network Error: ' + err.message, 'error');
      }
    }

    function showBanner(msg, type) {
      const b = document.getElementById('statusBanner');
      b.textContent = msg;
      b.className = 'banner-notification banner-' + type;
      b.style.display = 'block';
      setTimeout(() => { b.style.display = 'none'; }, 6000);
    }

    init();
  </script>
</body>
</html>`;
}


export interface LoginScreenOptions {
  appName?: string;
  subtitle?: string;
  logoUrl?: string;
  redirectUrl?: string;
  allowDemoLogins?: boolean;
}

export function getLoginScreenHtml(options: LoginScreenOptions = {}): string {
  const appName = options.appName || 'NANDI Studio';
  const subtitle = options.subtitle || 'Sign in to access your application workspace & database';
  const redirectUrl = options.redirectUrl || '/studio';
  const allowDemoLogins = options.allowDemoLogins !== false;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(appName)} — Sign In</title>
  <style>
    :root {
      --bg-canvas: #090d16;
      --bg-surface: #111726;
      --bg-panel: #161e31;
      --border: #232f48;
      --text-main: #f1f5f9;
      --text-muted: #94a3b8;
      --primary: #3b82f6;
      --primary-hover: #2563eb;
      --accent: #f97316;
      --success: #10b981;
      --danger: #ef4444;
      --warning: #f59e0b;
      --font: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      --font-mono: ui-monospace, Menlo, Monaco, monospace;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: var(--font);
      background: var(--bg-canvas);
      color: var(--text-main);
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      position: relative;
      overflow-x: hidden;
    }

    body::before {
      content: '';
      position: absolute;
      top: 15%;
      left: 50%;
      transform: translateX(-50%);
      width: 500px;
      height: 350px;
      background: radial-gradient(circle, rgba(59, 130, 246, 0.12) 0%, rgba(249, 115, 22, 0.05) 50%, transparent 70%);
      pointer-events: none;
      filter: blur(50px);
    }

    .login-card {
      width: 440px;
      max-width: 100%;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 36px 32px;
      box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.7);
      position: relative;
      z-index: 1;
    }

    .brand-header {
      text-align: center;
      margin-bottom: 28px;
    }
    .brand-badge {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 4px 12px;
      border-radius: 9999px;
      background: var(--bg-panel);
      border: 1px solid var(--border);
      font-size: 11px;
      font-weight: 700;
      color: var(--text-muted);
      margin-bottom: 14px;
      text-transform: uppercase;
      letter-spacing: 0.6px;
    }
    .brand-title {
      font-size: 22px;
      font-weight: 800;
      color: #fff;
      letter-spacing: -0.3px;
    }
    .brand-subtitle {
      font-size: 13px;
      color: var(--text-muted);
      margin-top: 6px;
      line-height: 1.5;
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-bottom: 18px;
    }
    .form-label {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-muted);
    }
    .input-wrap {
      position: relative;
      display: flex;
      align-items: center;
    }
    .input-icon {
      position: absolute;
      left: 12px;
      font-size: 14px;
      color: var(--text-muted);
      pointer-events: none;
    }
    .form-input {
      width: 100%;
      background: var(--bg-canvas);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 10px 12px 10px 36px;
      color: #fff;
      font-size: 13px;
      outline: none;
      transition: border-color 0.15s ease;
      font-family: inherit;
    }
    .form-input:focus {
      border-color: var(--primary);
    }
    .toggle-pwd {
      position: absolute;
      right: 10px;
      background: transparent;
      border: none;
      color: var(--text-muted);
      cursor: pointer;
      font-size: 14px;
      padding: 4px;
    }

    .form-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 22px;
      font-size: 12px;
      color: var(--text-muted);
    }
    .checkbox-wrap {
      display: flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
    }

    .btn-submit {
      width: 100%;
      background: var(--primary);
      color: #fff;
      border: none;
      border-radius: 8px;
      padding: 12px;
      font-size: 14px;
      font-weight: 700;
      cursor: pointer;
      transition: background 0.15s ease, transform 0.05s ease;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
    }
    .btn-submit:hover {
      background: var(--primary-hover);
    }
    .btn-submit:active {
      transform: scale(0.99);
    }

    .alert-box {
      padding: 10px 14px;
      border-radius: 8px;
      font-size: 13px;
      margin-bottom: 18px;
      display: none;
    }
    .alert-error {
      background: rgba(239, 68, 68, 0.15);
      border: 1px solid rgba(239, 68, 68, 0.3);
      color: #fca5a5;
    }
    .alert-success {
      background: rgba(16, 185, 129, 0.15);
      border: 1px solid rgba(16, 185, 129, 0.3);
      color: #6ee7b7;
    }

    /* Demo Quick Logins */
    .divider {
      display: flex;
      align-items: center;
      text-align: center;
      margin: 24px 0 16px;
      color: var(--text-muted);
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.8px;
      font-weight: 700;
    }
    .divider::before, .divider::after {
      content: '';
      flex: 1;
      border-bottom: 1px solid var(--border);
    }
    .divider:not(:empty)::before { margin-right: .75em; }
    .divider:not(:empty)::after { margin-left: .75em; }

    .demo-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
    .demo-pill {
      background: var(--bg-panel);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 8px 10px;
      font-size: 11px;
      cursor: pointer;
      text-align: left;
      transition: border-color 0.15s ease, background 0.15s ease;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .demo-pill:hover {
      border-color: var(--primary);
      background: rgba(59, 130, 246, 0.1);
    }
    .demo-pill strong { color: #fff; font-size: 12px; }
    .demo-pill span { color: var(--text-muted); font-size: 10px; }

    .login-footer {
      text-align: center;
      margin-top: 24px;
      font-size: 11px;
      color: var(--text-muted);
      font-family: var(--font-mono);
    }
  </style>
</head>
<body>
  <div class="login-card">
    <div class="brand-header">
      <div class="brand-badge">
        <span>NANDI AUTH</span>
        <span style="color: var(--success);">● 5-TIER RBAC</span>
      </div>
      <h1 class="brand-title">${escapeHtml(appName)}</h1>
      <p class="brand-subtitle">${escapeHtml(subtitle)}</p>
    </div>

    <div class="alert-box alert-error" id="errorAlert"></div>
    <div class="alert-box alert-success" id="successAlert"></div>

    <form id="loginForm" onsubmit="handleLogin(event)">
      <div class="form-group">
        <label class="form-label">Email or Username</label>
        <div class="input-wrap">
          <span class="input-icon">✉️</span>
          <input type="text" id="emailInput" class="form-input" placeholder="admin@nandi.local" required autofocus />
        </div>
      </div>

      <div class="form-group">
        <label class="form-label">Password</label>
        <div class="input-wrap">
          <span class="input-icon">🔒</span>
          <input type="password" id="passwordInput" class="form-input" placeholder="••••••••" required />
          <button type="button" class="toggle-pwd" onclick="togglePasswordVisibility()">👁️</button>
        </div>
      </div>

      <div class="form-row">
        <label class="checkbox-wrap">
          <input type="checkbox" id="rememberMe" checked />
          <span>Remember session</span>
        </label>
        <a href="/studio" style="color: var(--primary); text-decoration: none;">Skip as Guest ↗</a>
      </div>

      <button type="submit" class="btn-submit" id="submitBtn">
        <span>Sign In to Workspace</span>
        <span>→</span>
      </button>
    </form>

    ${allowDemoLogins ? `
    <div class="divider">One-Click Demo Logins</div>
    <div class="demo-grid">
      <div class="demo-pill" onclick="quickLogin('admin@nandi.local', 'admin123')">
        <strong>👑 Admin (Tier 4)</strong>
        <span>admin@nandi.local</span>
      </div>
      <div class="demo-pill" onclick="quickLogin('desk@nandi.local', 'desk123')">
        <strong>🩺 Desk User (Tier 3)</strong>
        <span>desk@nandi.local</span>
      </div>
      <div class="demo-pill" onclick="quickLogin('security@nandi.local', 'security123')">
        <strong>🛡️ Security (Tier 5)</strong>
        <span>security@nandi.local</span>
      </div>
      <div class="demo-pill" onclick="quickLogin('user@nandi.local', 'user123')">
        <strong>👤 Standard (Tier 2)</strong>
        <span>user@nandi.local</span>
      </div>
    </div>
    ` : ''}

    <div class="login-footer">
      Secured with Scrypt Hash & JWT • Constant-Time Verification
    </div>
  </div>

  <script>
    const REDIRECT_URL = '${redirectUrl}';

    function togglePasswordVisibility() {
      const p = document.getElementById('passwordInput');
      p.type = p.type === 'password' ? 'text' : 'password';
    }

    function quickLogin(email, password) {
      document.getElementById('emailInput').value = email;
      document.getElementById('passwordInput').value = password;
      submitCredentials(email, password);
    }

    async function handleLogin(e) {
      e.preventDefault();
      const email = document.getElementById('emailInput').value.trim();
      const password = document.getElementById('passwordInput').value;
      await submitCredentials(email, password);
    }

    async function submitCredentials(email, password) {
      const errBox = document.getElementById('errorAlert');
      const succBox = document.getElementById('successAlert');
      const btn = document.getElementById('submitBtn');

      errBox.style.display = 'none';
      succBox.style.display = 'none';
      btn.disabled = true;
      btn.innerHTML = '<span>Verifying credentials...</span>';

      try {
        const res = await fetch('/api/v1/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password })
        });

        const data = await res.json();

        if (res.ok && data.access_token) {
          localStorage.setItem('nandi_token', data.access_token);
          if (data.refresh_token) localStorage.setItem('nandi_refresh_token', data.refresh_token);
          if (data.user) localStorage.setItem('nandi_user', JSON.stringify(data.user));

          document.cookie = 'nandi_token=' + data.access_token + '; path=/; max-age=86400; SameSite=Lax';

          succBox.textContent = '✓ Success! Signed in as ' + (data.user?.name || data.user?.email || 'User') + ' (' + (data.user?.role || 'user') + '). Redirecting...';
          succBox.style.display = 'block';

          const urlParams = new URLSearchParams(window.location.search);
          const target = urlParams.get('redirect') || REDIRECT_URL;

          setTimeout(() => {
            window.location.href = target;
          }, 600);
        } else {
          errBox.textContent = data.message || 'Invalid email or password. Please try again.';
          errBox.style.display = 'block';
          btn.disabled = false;
          btn.innerHTML = '<span>Sign In to Workspace</span> <span>→</span>';
        }
      } catch (err) {
        errBox.textContent = 'Network error connecting to auth server: ' + err.message;
        errBox.style.display = 'block';
        btn.disabled = false;
        btn.innerHTML = '<span>Sign In to Workspace</span> <span>→</span>';
      }
    }
  </script>
</body>
</html>`;
}
