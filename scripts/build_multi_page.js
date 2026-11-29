/**
 * NANDI Framework — Multi-Page Documentation Builder
 * Generates 7 beautiful HTML pages from scratch.
 * Run: node build_multipage.js
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PUBLIC_DIR = '/Users/anoop/Documents/nandiframwork/public';
const CSS_FILE   = path.join(PUBLIC_DIR, 'app.css');

// Read and inline the CSS
const rawCSS = fs.readFileSync(CSS_FILE, 'utf8');

// ─────────────────────────────────────────────────────────────────────────────
// SHARED HELPERS
// ─────────────────────────────────────────────────────────────────────────────

const NAV_PAGES = [
  { href: '/',                    label: 'Home',          short: 'Home' },
  { href: '/getting-started',     label: 'Getting Started', short: 'Start' },
  { href: '/entities-ui',         label: 'Entities & UI', short: 'Entities' },
  { href: '/storage-security',    label: 'Storage & Security', short: 'Security' },
  { href: '/async-realtime',      label: 'Async & Realtime', short: 'Async' },
  { href: '/data-tools',          label: 'Data & Tools',  short: 'Data' },
  { href: '/reports-ai',          label: 'Reports & AI',  short: 'Reports' },
];

function topNav(activePage) {
  const links = NAV_PAGES.map(p => {
    const active = p.href === activePage || (activePage === '/' && p.href === '/');
    return `<a href="${p.href}" class="topnav-link${active ? ' active' : ''}">${p.label}</a>`;
  }).join('');
  return links;
}

function codeBlock(lang, code) {
  return `<div class="code-wrapper">
    <div class="code-header"><span class="code-lang">${lang}</span><button class="copy-button">Copy</button></div>
    <pre><code>${code.replace(/</g,'&lt;').replace(/>/g,'&gt;')}</code></pre>
  </div>`;
}

function badge(text, variant='blue') {
  const colors = {
    blue:   'background:#dbeafe;color:#1e40af',
    green:  'background:#dcfce7;color:#166534',
    amber:  'background:#fef3c7;color:#92400e',
    red:    'background:#fee2e2;color:#991b1b',
    purple: 'background:#f3e8ff;color:#6b21a8',
    slate:  'background:#f1f5f9;color:#334155',
  };
  return `<span class="badge" style="${colors[variant]||colors.blue};padding:2px 8px;border-radius:4px;font-size:0.75rem;font-weight:600;">${text}</span>`;
}

function alert(type, content) {
  const icons = { tip:'💡', note:'ℹ️', warning:'⚠️', caution:'🚨', important:'🔑' };
  const colors = { tip:'#dcfce7:#166534:#16a34a', note:'#dbeafe:#1e40af:#2563eb', warning:'#fef3c7:#92400e:#d97706', caution:'#fee2e2:#991b1b:#ef4444', important:'#f3e8ff:#6b21a8:#9333ea' };
  const [bg, text, border] = (colors[type]||colors.note).split(':');
  return `<div class="alert-box" style="background:${bg};color:${text};border-left:4px solid ${border};padding:1rem 1.25rem;border-radius:0 var(--radius-md) var(--radius-md) 0;margin:1.25rem 0;">
    <strong>${icons[type]||'ℹ️'} ${type.charAt(0).toUpperCase()+type.slice(1)}</strong><br>${content}
  </div>`;
}

function methodTable(rows) {
  const header = `<tr><th>Method Signature</th><th>Parameters</th><th>Return Type</th><th>Description</th></tr>`;
  const body = rows.map(([sig,params,ret,desc]) =>
    `<tr><td><span class="method-badge">${sig}</span></td><td>${params}</td><td><span class="type-badge">${ret}</span></td><td>${desc}</td></tr>`
  ).join('');
  return `<div class="table-wrapper"><table class="ref-table"><thead>${header}</thead><tbody>${body}</tbody></table></div>`;
}

function section(id, title, breadcrumb, content) {
  return `
<section id="${id}" class="doc-section">
  <div class="breadcrumb-bar">${breadcrumb}</div>
  <h2>${title}</h2>
  ${content}
</section>`;
}

function pageTemplate({ title, description, activePage, sidebar, content, toc, prevPage, nextPage }) {
  const prevBtn = prevPage
    ? `<a href="${prevPage.href}" class="page-nav-link"><span class="page-nav-dir">← Previous</span><span class="page-nav-title">${prevPage.label}</span></a>`
    : `<span></span>`;
  const nextBtn = nextPage
    ? `<a href="${nextPage.href}" class="page-nav-link" style="text-align:right"><span class="page-nav-dir">Next →</span><span class="page-nav-title">${nextPage.label}</span></a>`
    : `<span></span>`;

  return `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title} — NANDI Framework</title>
  <meta name="description" content="${description}">
  <link rel="stylesheet" href="/app.css">
  <style id="inlined-app-styles">${rawCSS}
/* ── Multi-page extra styles ────────────────────────────────────────── */
.topnav { display:flex; gap:0.25rem; align-items:center; }
.topnav-link {
  padding: 0.35rem 0.85rem;
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--text-secondary);
  text-decoration: none;
  border-radius: var(--radius-sm);
  transition: all 0.15s;
  white-space: nowrap;
}
.topnav-link:hover { background: var(--bg-secondary); color: var(--text-primary); }
.topnav-link.active { background: rgba(59,130,246,0.1); color: var(--nandi-blue); font-weight:600; }

/* Hero section for landing */
.hero-section {
  background: linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #0c1445 100%);
  color: #f8fafc;
  padding: 5rem 2rem 4rem;
  text-align: center;
  position: relative;
  overflow: hidden;
}
.hero-section::before {
  content: '';
  position: absolute; inset: 0;
  background: radial-gradient(ellipse 70% 60% at 50% 0%, rgba(59,130,246,0.18) 0%, transparent 70%);
  pointer-events: none;
}
.hero-badge-row { display:flex; gap:0.6rem; justify-content:center; flex-wrap:wrap; margin-bottom:2rem; }
.hero-badge {
  display:inline-flex; align-items:center; gap:6px;
  padding:5px 14px; border-radius:9999px;
  font-size:0.8rem; font-weight:600;
  border:1px solid rgba(255,255,255,0.15);
  background:rgba(255,255,255,0.06);
  color:#e2e8f0;
}
.hero-title {
  font-size: clamp(2.5rem, 6vw, 4.5rem);
  font-weight: 900;
  letter-spacing: -0.04em;
  line-height: 1.1;
  margin-bottom: 1rem;
  background: linear-gradient(135deg, #ffffff 0%, #93c5fd 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}
.hero-subtitle {
  font-size: 1.25rem;
  color: #94a3b8;
  max-width: 640px;
  margin: 0 auto 2.5rem;
  line-height: 1.6;
}
.hero-cta-row { display:flex; gap:1rem; justify-content:center; flex-wrap:wrap; }
.hero-btn {
  display:inline-flex; align-items:center; gap:8px;
  padding: 0.75rem 1.75rem;
  border-radius: var(--radius-md);
  font-size: 0.95rem; font-weight: 600;
  text-decoration: none;
  transition: all 0.2s;
}
.hero-btn-primary { background:#3b82f6; color:#fff; }
.hero-btn-primary:hover { background:#2563eb; transform:translateY(-2px); box-shadow:0 8px 24px rgba(59,130,246,0.35); }
.hero-btn-outline { background:rgba(255,255,255,0.06); color:#e2e8f0; border:1px solid rgba(255,255,255,0.2); }
.hero-btn-outline:hover { background:rgba(255,255,255,0.12); transform:translateY(-2px); }

/* Feature cards grid */
.feature-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 1.5rem;
  margin: 2rem 0;
}
.feature-card {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 1.75rem;
  text-decoration: none;
  color: inherit;
  transition: all 0.2s ease;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
.feature-card:hover {
  border-color: var(--nandi-blue-light);
  box-shadow: 0 8px 24px rgba(59,130,246,0.12);
  transform: translateY(-3px);
}
.feature-card-icon {
  width: 48px; height: 48px;
  border-radius: var(--radius-md);
  display:flex; align-items:center; justify-content:center;
  font-size:1.5rem;
}
.feature-card-title { font-size:1.1rem; font-weight:700; color:var(--text-primary); }
.feature-card-desc { font-size:0.875rem; color:var(--text-secondary); line-height:1.55; }
.feature-card-tags { display:flex; flex-wrap:wrap; gap:0.4rem; margin-top:auto; }
.feature-card-tag {
  font-size:0.72rem; font-weight:500; padding:2px 8px;
  border-radius:4px; background:var(--bg-secondary);
  color:var(--text-muted); border:1px solid var(--border);
}

/* Stats strip */
.stats-strip {
  display: flex;
  gap: 0;
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  overflow: hidden;
  margin: 2rem 0;
}
.stat-item {
  flex: 1;
  padding: 1.5rem 1rem;
  text-align: center;
  border-right: 1px solid var(--border);
}
.stat-item:last-child { border-right: none; }
.stat-value { font-size: 2rem; font-weight: 800; color: var(--nandi-blue); letter-spacing:-0.04em; }
.stat-label { font-size: 0.8rem; color: var(--text-muted); margin-top:2px; }

/* Page hero (sub-pages) */
.page-hero {
  padding: 3.5rem 2.5rem 3rem;
  background: linear-gradient(135deg, rgba(30, 64, 175, 0.05) 0%, rgba(248, 250, 252, 0.95) 100%);
  border-bottom: 1px solid var(--border);
  position: relative;
  overflow: hidden;
}
[data-theme="dark"] .page-hero {
  background: linear-gradient(135deg, rgba(15, 23, 42, 0.95) 0%, rgba(30, 27, 75, 0.45) 100%);
}
.page-hero-container {
  max-width: 1400px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: 1.15fr 1fr;
  gap: 2.5rem;
  align-items: center;
}
.page-hero-content { display: flex; flex-direction: column; gap: 0.75rem; }
.page-hero-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.76rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--nandi-blue);
  background: rgba(59, 130, 246, 0.08);
  border: 1px solid rgba(59, 130, 246, 0.2);
  padding: 3px 10px;
  border-radius: 9999px;
  width: fit-content;
}
.page-hero-title { font-size: clamp(2rem, 4vw, 3rem); font-weight: 900; letter-spacing: -0.035em; color: var(--text-primary); line-height: 1.15; }
.page-hero-subtitle { font-size: 1.05rem; color: var(--text-secondary); line-height: 1.6; max-width: 680px; }
.page-hero-actions { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 0.5rem; }
.hero-action-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0.55rem 1.15rem;
  border-radius: var(--radius-sm);
  font-size: 0.85rem;
  font-weight: 600;
  text-decoration: none;
  transition: all 0.15s ease;
}
.hero-action-primary { background: var(--nandi-blue); color: #fff; }
.hero-action-primary:hover { opacity: 0.9; transform: translateY(-1px); }
.hero-action-secondary { background: var(--bg-card); color: var(--text-primary); border: 1px solid var(--border); }
.hero-action-secondary:hover { background: var(--bg-secondary); border-color: var(--nandi-blue); transform: translateY(-1px); }

.hero-chapter-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 0.75rem;
}
.hero-chapter-card {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 0.9rem 1rem;
  text-decoration: none;
  color: inherit;
  transition: all 0.2s ease;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}
.hero-chapter-card:hover {
  border-color: var(--nandi-blue);
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(59, 130, 246, 0.08);
  background: var(--bg-secondary);
}
.hero-chapter-card .num {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--nandi-blue);
  font-family: var(--font-mono);
}
.hero-chapter-card .title {
  font-size: 0.88rem;
  font-weight: 700;
  color: var(--text-primary);
}
.hero-chapter-card .desc {
  font-size: 0.75rem;
  color: var(--text-muted);
  line-height: 1.4;
}

@media (max-width: 1024px) {
  .page-hero-container { grid-template-columns: 1fr; gap: 2rem; }
}

/* Doc section */
.doc-section { padding: 2.5rem 0; border-bottom: 1px solid var(--border); }
.doc-section:last-child { border-bottom: none; }
.doc-section h2 { font-size:1.75rem; font-weight:800; letter-spacing:-0.025em; margin-bottom:1rem; color:var(--text-primary); }
.doc-section h3 { font-size:1.2rem; font-weight:700; margin:1.5rem 0 0.75rem; color:var(--text-primary); }
.doc-section h4 { font-size:1rem; font-weight:700; margin:1.25rem 0 0.5rem; color:var(--text-primary); }
.doc-section p { color:var(--text-secondary); line-height:1.75; margin-bottom:0.85rem; }
.doc-section ul, .doc-section ol { padding-left:1.5rem; color:var(--text-secondary); line-height:1.75; margin-bottom:0.85rem; }
.doc-section li { margin-bottom:0.3rem; }
.doc-section table { width:100%; border-collapse:collapse; }
.doc-section th { text-align:left; font-size:0.8rem; text-transform:uppercase; letter-spacing:0.05em; color:var(--text-muted); padding:0.6rem 0.75rem; border-bottom:2px solid var(--border); background:var(--bg-secondary); }
.doc-section td { padding:0.65rem 0.75rem; border-bottom:1px solid var(--border); font-size:0.9rem; vertical-align:top; }
.doc-section tr:last-child td { border-bottom:none; }
code { font-family:var(--font-mono); font-size:0.875em; background:var(--bg-secondary); padding:2px 6px; border-radius:4px; border:1px solid var(--border); color:var(--nandi-blue); }
.ref-table { font-size:0.875rem; }
.ref-table th, .ref-table td { padding:0.55rem 0.75rem; }
.table-wrapper { overflow-x:auto; border:1px solid var(--border); border-radius:var(--radius-md); margin:1rem 0; }

/* Docs layout */
.docs-layout { display:flex; min-height:calc(100vh - var(--header-height)); }
.docs-sidebar {
  width:var(--sidebar-width); flex-shrink:0;
  background:var(--bg-sidebar); border-right:1px solid var(--border);
  position:sticky; top:var(--header-height); height:calc(100vh - var(--header-height));
  overflow-y:auto; padding:1.5rem 0;
}
.docs-main { flex:1; max-width:calc(100% - var(--sidebar-width) - var(--toc-width)); padding:0 2.5rem 4rem; min-width:0; }
.docs-toc {
  width:var(--toc-width); flex-shrink:0;
  position:sticky; top:var(--header-height); height:calc(100vh - var(--header-height));
  overflow-y:auto; padding:1.5rem 1rem;
  border-left:1px solid var(--border);
}
.toc-title { font-size:0.72rem; font-weight:700; text-transform:uppercase; letter-spacing:0.08em; color:var(--text-muted); margin-bottom:0.75rem; padding:0 0.5rem; }
.toc-link {
  display:block; padding:0.3rem 0.5rem; font-size:0.83rem; color:var(--text-muted);
  text-decoration:none; border-radius:4px; transition:all 0.15s; border-left:2px solid transparent; margin-bottom:2px;
}
.toc-link:hover { color:var(--text-primary); background:var(--bg-secondary); }
.toc-link.active { color:var(--nandi-blue); border-left-color:var(--nandi-blue); background:rgba(59,130,246,0.05); }
.toc-link.toc-h3 { padding-left:1.25rem; font-size:0.8rem; }
.sidebar-group { margin-bottom:1.5rem; }
.sidebar-title { font-size:0.72rem; font-weight:700; text-transform:uppercase; letter-spacing:0.08em; color:var(--text-muted); padding:0 1.25rem; margin-bottom:0.5rem; }
.sidebar-link {
  display:flex; align-items:center; gap:8px;
  padding:0.45rem 1.25rem; font-size:0.875rem; color:var(--text-secondary);
  text-decoration:none; transition:all 0.15s; border-left:2px solid transparent;
}
.sidebar-link:hover { color:var(--text-primary); background:var(--bg-secondary); border-left-color:var(--border); }
.sidebar-link.active { color:var(--nandi-blue); background:rgba(59,130,246,0.06); border-left-color:var(--nandi-blue); font-weight:600; }
.sidebar-num { font-size:0.72rem; font-weight:700; color:var(--text-muted); min-width:20px; }

@media (max-width:1024px) {
  .docs-toc { display:none; }
  .docs-main { max-width:100%; }
}
@media (max-width:768px) {
  .docs-sidebar { display:none; }
  .docs-sidebar.open { display:block; position:fixed; z-index:200; top:var(--header-height); left:0; bottom:0; box-shadow:var(--shadow-lg); }
  .docs-main { padding:0 1rem 4rem; }
  .topnav { display:none; }
  .stats-strip { flex-wrap:wrap; }
  .stat-item { min-width:120px; }
}
</style>
</head>
<body>
<header class="site-header">
  <a href="/" class="brand-wrapper">
    <img src="/assets/logo-light.jpg" class="brand-logo-img" id="brand-logo" alt="NANDI">
    <div class="brand-text">
      <span class="brand-title">NANDI <span class="brand-version">v2.0</span></span>
      <span style="font-size:0.72rem;color:var(--text-muted);">Framework for TypeScript</span>
    </div>
  </a>
  <div class="header-center">
    <nav class="topnav">${topNav(activePage)}</nav>
  </div>
  <div class="header-actions">
    <button class="theme-toggle-btn" id="theme-toggle" title="Toggle theme">🌙</button>
    <a href="http://localhost:8090/studio" target="_blank" class="github-btn">Studio ↗</a>
    <button class="icon-btn" id="menu-toggle" title="Menu" style="display:none">☰</button>
  </div>
</header>

${content}

<footer style="background:var(--bg-secondary);border-top:1px solid var(--border);padding:2rem;text-align:center;color:var(--text-muted);font-size:0.85rem;">
  <div style="max-width:640px;margin:0 auto;">
    <strong style="color:var(--text-primary);">NANDI Framework</strong> v2.0 &nbsp;·&nbsp;
    TypeScript &nbsp;·&nbsp; Node.js Native &nbsp;·&nbsp; SQLite / PostgreSQL / MySQL &nbsp;·&nbsp;
    <a href="http://localhost:8090" target="_blank" style="color:var(--nandi-blue);">Blood Bank Demo ↗</a> &nbsp;·&nbsp;
    <a href="http://localhost:8090/api/v1/openapi.json" target="_blank" style="color:var(--nandi-blue);">OpenAPI ↗</a>
    <br><br>
    Open Source under the <strong>MIT License</strong>. Built with minimal core dependencies (zod only; database drivers optional).
  </div>
</footer>

<script src="/app.js"></script>
<script>
// Multi-page active sidebar link
(function(){
  document.querySelectorAll('.sidebar-link').forEach(function(link){
    if(link.getAttribute('href') === window.location.hash || link.getAttribute('href') === window.location.pathname+window.location.hash) {
      link.classList.add('active');
    }
  });
  // Logo theme sync
  const stored = localStorage.getItem('nandi_docs_theme') || (window.matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');
  const logo = document.getElementById('brand-logo');
  if(logo) logo.src = stored==='dark'?'/assets/logo-dark.jpg':'/assets/logo-light.jpg';
})();
</script>
</body>
</html>`;
}

// ─────────────────────────────────────────────────────────────────────────────
// PAGE 1: HOME / LANDING PAGE
// ─────────────────────────────────────────────────────────────────────────────
function buildHomePage() {
  const content = `
<main>
  <!-- HERO -->
  <section class="hero-section">
    <div class="hero-badge-row">
      <span class="hero-badge">🚀 TypeScript Native</span>
      <span class="hero-badge">⚡ Minimal Core Dependencies</span>
      <span class="hero-badge">🔒 5-Level RBAC Built-in</span>
      <span class="hero-badge">🏥 Production at Blood Banks</span>
      <span class="hero-badge">📦 Node.js 18+</span>
    </div>
    <h1 class="hero-title">NANDI Framework</h1>
    <p class="hero-subtitle">The metadata-driven TypeScript application framework that gives you DocStatus workflows, immutable schemas, fixed-point math, enterprise RBAC, real-time WebSockets, and 28 production-ready systems — all without a single external runtime dependency.</p>
    <div class="hero-cta-row">
      <a href="/getting-started" class="hero-btn hero-btn-primary">📖 Read the Docs</a>
      <a href="/getting-started#quickstart" class="hero-btn hero-btn-outline">⚡ 2-Min Quickstart</a>
      <a href="http://localhost:8090/studio" target="_blank" class="hero-btn hero-btn-outline">🧪 Open Studio ↗</a>
    </div>
  </section>

  <!-- STATS -->
  <div style="max-width:1100px;margin:0 auto;padding:2rem 2rem 0;">
    <div class="stats-strip">
      <div class="stat-item"><div class="stat-value">28</div><div class="stat-label">Production Systems</div></div>
      <div class="stat-item"><div class="stat-value">0</div><div class="stat-label">External Runtime Deps</div></div>
      <div class="stat-item"><div class="stat-value">5</div><div class="stat-label">RBAC Trust Levels</div></div>
      <div class="stat-item"><div class="stat-value">FTS5</div><div class="stat-label">Full-Text Search</div></div>
      <div class="stat-item"><div class="stat-value">3</div><div class="stat-label">DB Adapters (SQLite/PG/MySQL)</div></div>
      <div class="stat-item"><div class="stat-value">MCP</div><div class="stat-label">AI Model Context Protocol</div></div>
    </div>
  </div>

  <!-- DOCUMENTATION SECTIONS GRID -->
  <div style="max-width:1100px;margin:0 auto;padding:2rem;">
    <h2 style="font-size:1.5rem;font-weight:800;margin-bottom:0.5rem;letter-spacing:-0.025em;">Documentation</h2>
    <p style="color:var(--text-secondary);margin-bottom:1.5rem;">Six comprehensive guides covering every aspect of the framework. Built in the CodeIgniter style — easy to read, easy to follow.</p>

    <div class="feature-grid">
      <a href="/getting-started" class="feature-card">
        <div class="feature-card-icon" style="background:#dbeafe;">🚀</div>
        <div class="feature-card-title">Getting Started</div>
        <div class="feature-card-desc">Philosophy, 2-minute quickstart, CLI reference, step-by-step Hospital App tutorial, and the complete <code>app.conf</code> configuration reference.</div>
        <div class="feature-card-tags">
          <span class="feature-card-tag">Chapter 1–5</span>
          <span class="feature-card-tag">Tutorial</span>
          <span class="feature-card-tag">CLI</span>
          <span class="feature-card-tag">Config</span>
        </div>
      </a>

      <a href="/entities-ui" class="feature-card">
        <div class="feature-card-icon" style="background:#f3e8ff;">🏗️</div>
        <div class="feature-card-title">Entities & UI</div>
        <div class="feature-card-desc">Entity Metamodels, Visual Builder at <code>/builder</code>, Studio Console at <code>/studio</code>, DocStatus lifecycle, Workflow State Machine, and NandiDecimal math.</div>
        <div class="feature-card-tags">
          <span class="feature-card-tag">Chapter 6–11</span>
          <span class="feature-card-tag">Metamodels</span>
          <span class="feature-card-tag">Workflow</span>
          <span class="feature-card-tag">DocStatus</span>
        </div>
      </a>

      <a href="/storage-security" class="feature-card">
        <div class="feature-card-icon" style="background:#dcfce7;">🔒</div>
        <div class="feature-card-title">Storage & Security</div>
        <div class="feature-card-desc">Database adapters with keyset pagination, SSRF/AST protection, 5-tier Auth+RBAC, DPDP outbox compliance, and audit trail with time-travel queries.</div>
        <div class="feature-card-tags">
          <span class="feature-card-tag">Chapter 12–16</span>
          <span class="feature-card-tag">RBAC</span>
          <span class="feature-card-tag">SSRF Guard</span>
          <span class="feature-card-tag">Audit</span>
        </div>
      </a>

      <a href="/async-realtime" class="feature-card">
        <div class="feature-card-icon" style="background:#fef3c7;">⚡</div>
        <div class="feature-card-title">Async & Realtime</div>
        <div class="feature-card-desc">Job queues, cron scheduler, WebSocket pub/sub rooms, and Universal Search powered by SQLite FTS5 with ranking, snippets, and multi-table federation.</div>
        <div class="feature-card-tags">
          <span class="feature-card-tag">Chapter 17–19</span>
          <span class="feature-card-tag">Cron</span>
          <span class="feature-card-tag">WebSockets</span>
          <span class="feature-card-tag">FTS5</span>
        </div>
      </a>

      <a href="/data-tools" class="feature-card">
        <div class="feature-card-icon" style="background:#ffe4e6;">🗄️</div>
        <div class="feature-card-title">Data & Tools</div>
        <div class="feature-card-desc">Multi-tenancy with row-level isolation, i18n translations, backup/restore/CSV export, Testing Sandbox with fake data, and S3-compatible file storage.</div>
        <div class="feature-card-tags">
          <span class="feature-card-tag">Chapter 20–23</span>
          <span class="feature-card-tag">Multi-Tenant</span>
          <span class="feature-card-tag">Backup</span>
          <span class="feature-card-tag">Testing</span>
        </div>
      </a>

      <a href="/reports-ai" class="feature-card">
        <div class="feature-card-icon" style="background:#ecfdf5;">📊</div>
        <div class="feature-card-title">Reports & AI</div>
        <div class="feature-card-desc">Print formats with Jinja-style templates, analytics with pivots and charts, MCP AI Server for Gemini/Claude tool calls, Blood Bank case study, and OpenAPI 3.0.</div>
        <div class="feature-card-tags">
          <span class="feature-card-tag">Chapter 24–28</span>
          <span class="feature-card-tag">MCP AI</span>
          <span class="feature-card-tag">OpenAPI</span>
          <span class="feature-card-tag">Blood Bank</span>
        </div>
      </a>
    </div>
  </div>

  <!-- 2-MIN QUICKSTART TEASER -->
  <div style="max-width:1100px;margin:0 auto;padding:0 2rem 2rem;">
    <div style="background:var(--bg-secondary);border:1px solid var(--border);border-radius:var(--radius-lg);padding:2rem;">
      <h3 style="font-size:1.2rem;font-weight:800;margin-bottom:1rem;">⚡ 2-Minute Quickstart</h3>
      <div class="code-wrapper">
        <div class="code-header"><span class="code-lang">bash</span><button class="copy-button">Copy</button></div>
        <pre><code># 1. Install NANDI CLI
npm install -g @nandi/cli

# 2. Create a new project
nandi new my-clinic --template=healthcare
cd my-clinic

# 3. Define your first entity (Patient)
nandi make:entity Patient \\
  --fields="name:string,dob:date,blood_group:BloodGroup,status:DocStatus"

# 4. Start the dev server
nandi dev
# → http://localhost:8090
# → http://localhost:8090/studio   (Visual Studio Console)
# → http://localhost:8090/builder  (Entity Builder UI)</code></pre>
      </div>
      <p style="color:var(--text-secondary);font-size:0.875rem;margin-top:0.75rem;">That's it. NANDI auto-generates REST endpoints, Studio UI, OpenAPI docs, RBAC guards, and audit trail. <a href="/getting-started#quickstart" style="color:var(--nandi-blue);font-weight:600;">Full tutorial →</a></p>
    </div>
  </div>

  <!-- ARCHITECTURE OVERVIEW -->
  <div style="max-width:1100px;margin:0 auto;padding:0 2rem 3rem;">
    <h2 style="font-size:1.5rem;font-weight:800;margin-bottom:0.5rem;letter-spacing:-0.025em;">How NANDI Works</h2>
    <p style="color:var(--text-secondary);margin-bottom:1.5rem;">Every application is built from composable, metadata-driven layers.</p>

    <div class="architecture-flow">
      <div class="flow-step-card">
        <div class="flow-step-num">1</div>
        <h4>Define Schema (app.conf)</h4>
        <p>Declare entities, fields, field types, DocStatus, and relationships in a human-readable TOML/JSON config.</p>
        <ul class="flow-step-features">
          <li>Immutable, version-controlled schemas</li>
          <li>Automatic migration generation</li>
          <li>Custom NandiDecimal field types</li>
        </ul>
      </div>
      <div class="flow-step-card">
        <div class="flow-step-num">2</div>
        <h4>Repository + Service Layer</h4>
        <p>NANDI generates a strongly-typed BaseRepository and Service with full CRUD, keyset pagination, and streaming.</p>
        <ul class="flow-step-features">
          <li>Zero SQL boilerplate</li>
          <li>Keyset pagination (no OFFSET)</li>
          <li>Streaming large datasets</li>
        </ul>
      </div>
      <div class="flow-step-card">
        <div class="flow-step-num">3</div>
        <h4>DocStatus Workflow</h4>
        <p>Every document follows a strict lifecycle: Draft → Submitted → Amended → Cancelled, with transition hooks and audit trails.</p>
        <ul class="flow-step-features">
          <li>Immutable Audited DocStatus</li>
          <li>Workflow State Machine</li>
          <li>Immutable submitted records</li>
        </ul>
      </div>
      <div class="flow-step-card">
        <div class="flow-step-num">4</div>
        <h4>RBAC + Studio UI</h4>
        <p>5-tier RBAC (System Administrator, Manager, User, Read Only, Guest) with per-DocType permissions and a beautiful Studio console.</p>
        <ul class="flow-step-features">
          <li>JWT + Session auth</li>
          <li>Field-level read/write control</li>
          <li>Studio at /studio</li>
        </ul>
      </div>
      <div class="flow-step-card">
        <div class="flow-step-num">5</div>
        <h4>REST API + OpenAPI</h4>
        <p>Every entity gets auto-generated REST endpoints following OpenAPI 3.0, with validation, error handling, and rate limiting.</p>
        <ul class="flow-step-features">
          <li>GET, POST, PUT, DELETE</li>
          <li>OpenAPI 3.0 spec at /api/v1/openapi.json</li>
          <li>Request validation built-in</li>
        </ul>
      </div>
      <div class="flow-step-card">
        <div class="flow-step-num">6</div>
        <h4>Observability + AI</h4>
        <p>Structured audit logs, time-travel queries, MCP AI server for Gemini/Claude integration, and FTS5 full-text search.</p>
        <ul class="flow-step-features">
          <li>Every change audited</li>
          <li>Time-travel: AS OF queries</li>
          <li>AI tool call protocol (MCP)</li>
        </ul>
      </div>
    </div>
  </div>
</main>`;

  return pageTemplate({
    title: 'Home',
    description: 'NANDI — The Metadata-Driven TypeScript Application Framework. Minimal core dependencies, DocStatus workflows, 5-tier RBAC, WebSockets, FTS5 Search, and MCP AI.',
    activePage: '/',
    content,
    sidebar: '',
    toc: '',
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// PAGE 2: GETTING STARTED (Chapters 1–5)
// ─────────────────────────────────────────────────────────────────────────────
function buildGettingStartedPage() {
  const sidebar = `
<nav class="docs-sidebar" id="docs-sidebar">
  <div class="sidebar-group">
    <div class="sidebar-title">Getting Started</div>
    <a href="#philosophy" class="sidebar-link"><span class="sidebar-num">01</span> Philosophy</a>
    <a href="#quickstart" class="sidebar-link"><span class="sidebar-num">02</span> Quickstart</a>
    <a href="#cli" class="sidebar-link"><span class="sidebar-num">03</span> CLI Reference</a>
    <a href="#tutorial" class="sidebar-link"><span class="sidebar-num">04</span> Tutorial</a>
    <a href="#appconf" class="sidebar-link"><span class="sidebar-num">05</span> app.conf Reference</a>
  </div>
  <div class="sidebar-group">
    <div class="sidebar-title">Other Sections</div>
    <a href="/entities-ui" class="sidebar-link">🏗️ Entities & UI</a>
    <a href="/storage-security" class="sidebar-link">🔒 Storage & Security</a>
    <a href="/async-realtime" class="sidebar-link">⚡ Async & Realtime</a>
    <a href="/data-tools" class="sidebar-link">🗄️ Data & Tools</a>
    <a href="/reports-ai" class="sidebar-link">📊 Reports & AI</a>
  </div>
</nav>`;

  const toc = `
<aside class="docs-toc">
  <div class="toc-title">On this page</div>
  <a href="#philosophy" class="toc-link">1. Philosophy</a>
  <a href="#design-principles" class="toc-link toc-h3">Design Principles</a>
  <a href="#quickstart" class="toc-link">2. Quickstart</a>
  <a href="#install" class="toc-link toc-h3">Installation</a>
  <a href="#first-app" class="toc-link toc-h3">First Application</a>
  <a href="#day1-cheatsheet" class="toc-link toc-h3">Day-1 Cheat Sheet</a>
  <a href="#cli" class="toc-link">3. CLI Reference</a>
  <a href="#tutorial" class="toc-link">4. Tutorial</a>
  <a href="#appconf" class="toc-link">5. app.conf Reference</a>
</aside>`;

  const main = `
<div class="docs-main">
  ${section('philosophy', '1. Philosophy — Why NANDI?', '<a href="/">Home</a> › Getting Started › Philosophy', `
    <p>NANDI is a <strong>metadata-driven TypeScript application framework</strong> built on Node.js native primitives. The core design mandate: every feature you'd need in a production business application must be available without installing a single external runtime dependency.</p>

    <h3 id="design-principles">Design Principles</h3>
    <ul>
      <li><strong>Metadata-first:</strong> Define your schema once in <code>app.conf</code>. NANDI derives your DB schema, REST API, UI forms, validation rules, audit trail, and RBAC permissions from that single source of truth.</li>
      <li><strong>DocStatus lifecycle:</strong> Native document governance state machine. Every document has a strict lifecycle (Draft → Submitted → Amended → Cancelled). Submitted records are immutable — no accidental overwrites in production data.</li>
      <li><strong>Minimal core dependencies:</strong> Uses Node.js built-ins + SQLite (via built-in node:sqlite) and zod. No Express, no Prisma, no Passport, no Redis, no external auth libs.</li>
      <li><strong>Fixed-point math:</strong> All monetary and clinical values use <code>NandiDecimal</code> — no floating-point errors in blood unit quantities or financial calculations.</li>
      <li><strong>5-Tier RBAC from day one:</strong> System Administrator, Manager, User, Read Only, Guest — with field-level and DocType-level permissions enforced in every layer.</li>
    </ul>

    ${alert('tip', 'If you have built enterprise database applications before, NANDI will feel immediately familiar. The key advantage: NANDI is written in modern TypeScript, uses zero-dependency SQLite by default, and ships with a built-in Studio console, WebSocket hub, FTS5 search, and MCP AI server.')}

    <h3>What NANDI Replaces</h3>
    <div class="table-wrapper">
    <table class="ref-table">
      <thead><tr><th>You Used to Need</th><th>NANDI Provides</th></tr></thead>
      <tbody>
        <tr><td>Express + Fastify</td><td>Built-in HTTP server with routing</td></tr>
        <tr><td>Passport.js + JWT lib</td><td>core/auth/ — JWT + Argon2 + Sessions</td></tr>
        <tr><td>Prisma / Drizzle ORM</td><td>BaseRepository with keyset pagination</td></tr>
        <tr><td>Bull / BullMQ</td><td>core/jobs/ — async job queue + cron</td></tr>
        <tr><td>Socket.io</td><td>core/realtime/ — WebSocket hub + pub/sub</td></tr>
        <tr><td>Elasticsearch / Meilisearch</td><td>core/search/ — SQLite FTS5</td></tr>
        <tr><td>Casbin / custom RBAC</td><td>core/auth/rbac.ts — 5-tier built-in</td></tr>
        <tr><td>node-cron</td><td>core/jobs/cron.ts — built-in cron scheduler</td></tr>
        <tr><td>OpenAPI codegen</td><td>Auto-generated from entity metadata</td></tr>
      </tbody>
    </table>
    </div>
  `)}

  ${section('quickstart', '2. Two-Minute Quickstart', '<a href="/">Home</a> › Getting Started › Quickstart', `
    <h3 id="install">Installation</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">bash</span><button class="copy-button">Copy</button></div>
      <pre><code># Install the NANDI CLI globally
npm install -g @nandi/cli

# Verify installation
nandi --version
# → NANDI CLI v2.0.0  (Node.js 18.x required)</code></pre>
    </div>

    <h3 id="first-app">Create Your First Application</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">bash</span><button class="copy-button">Copy</button></div>
      <pre><code># Create a new project (use --template for presets)
nandi new my-clinic --template=healthcare
cd my-clinic

# Define an entity
nandi make:entity Patient \\
  --fields="name:string,dob:date,blood_group:BloodGroup,status:DocStatus"

# Run migrations
nandi db:migrate

# Start development server
nandi dev
# ✓ Server:  http://localhost:8090
# ✓ Studio:  http://localhost:8090/studio
# ✓ Builder: http://localhost:8090/builder
# ✓ OpenAPI: http://localhost:8090/api/v1/openapi.json</code></pre>
    </div>

    <h3 id="day1-cheatsheet">Day-1 Cheat Sheet — Most-Used API Patterns</h3>
    <div class="day-one-grid">
      <div class="day-one-card">
        <div class="day-one-header">
          <span class="day-one-title">Create a Record</span>
          <span class="vs-badge-new">Repository</span>
        </div>
        <pre><code><span class="code-keyword">const</span> donor = <span class="code-keyword">await</span> repo.<span class="code-fn">create</span>({
  <span class="code-prop">name</span>: <span class="code-string">'Rajan Mehta'</span>,
  <span class="code-prop">blood_group</span>: <span class="code-string">'O+'</span>,
  <span class="code-prop">status</span>: DocStatus.<span class="code-fn">Draft</span>
});</code></pre>
        <p class="day-one-desc">Returns the full record with auto-generated <code>id</code>, <code>created_at</code>, <code>created_by</code>.</p>
      </div>

      <div class="day-one-card">
        <div class="day-one-header">
          <span class="day-one-title">Keyset Pagination & Filters</span>
          <span class="vs-badge-new">Repository</span>
        </div>
        <pre><code><span class="code-keyword">const</span> records = <span class="code-keyword">await</span> repo.<span class="code-fn">find</span>(
  {
    <span class="code-prop">status</span>: <span class="code-string">'Active'</span>,
    <span class="code-prop">blood_group</span>: <span class="code-string">'O+'</span>
  },
  {
    <span class="code-prop">limit</span>: <span class="code-number">25</span>,
    <span class="code-prop">orderBy</span>: <span class="code-string">'created_at'</span>,
    <span class="code-prop">order</span>: <span class="code-string">'desc'</span>
  }
);</code></pre>
        <p class="day-one-desc">No <code>OFFSET</code>. Cursor-based keyset pagination for consistent performance on large tables.</p>
      </div>

      <div class="day-one-card">
        <div class="day-one-header">
          <span class="day-one-title">Submit a Document</span>
          <span class="vs-badge-new">DocStatus</span>
        </div>
        <pre><code><span class="code-comment">// Move Draft → Submitted (immutable after this)</span>
<span class="code-keyword">await</span> service.<span class="code-fn">submit</span>(donor.id, ctx);

<span class="code-comment">// Amend (creates Amendment child doc)</span>
<span class="code-keyword">await</span> service.<span class="code-fn">amend</span>(donor.id, ctx);

<span class="code-comment">// Cancel (soft-delete, reversible)</span>
<span class="code-keyword">await</span> service.<span class="code-fn">cancel</span>(donor.id, ctx);</code></pre>
        <p class="day-one-desc">DocStatus transitions are atomic, audited, and validated against your Workflow State Machine.</p>
      </div>

      <div class="day-one-card">
        <div class="day-one-header">
          <span class="day-one-title">Protected REST Route</span>
          <span class="vs-badge-new">RBAC</span>
        </div>
        <pre><code><span class="code-keyword">import</span> { requireRole } <span class="code-keyword">from</span> <span class="code-string">'@nandi/auth'</span>;

app.<span class="code-fn">get</span>(<span class="code-string">'/donors'</span>,
  <span class="code-fn">requireRole</span>(<span class="code-string">'User'</span>),
  <span class="code-keyword">async</span> (req, res) => {
    <span class="code-keyword">const</span> data = <span class="code-keyword">await</span> donorRepo.<span class="code-fn">find</span>(
      {}, { <span class="code-prop">limit</span>: <span class="code-number">20</span> }
    );
    res.<span class="code-fn">json</span>(data);
  }
);</code></pre>
        <p class="day-one-desc"><code>requireRole()</code> validates JWT, checks session, and enforces RBAC in one middleware call.</p>
      </div>

      <div class="day-one-card">
        <div class="day-one-header">
          <span class="day-one-title">Publish a Real-time Event</span>
          <span class="vs-badge-new">WebSocket</span>
        </div>
        <pre><code><span class="code-keyword">import</span> { wsHub } <span class="code-keyword">from</span> <span class="code-string">'@nandi/realtime'</span>;

<span class="code-comment">// Broadcast to a room</span>
wsHub.<span class="code-fn">publish</span>(<span class="code-string">'blood-bank'</span>, {
  <span class="code-prop">event</span>: <span class="code-string">'bag.dispatched'</span>,
  <span class="code-prop">bagId</span>: bag.id,
  <span class="code-prop">bloodGroup</span>: <span class="code-string">'B+'</span>
});</code></pre>
        <p class="day-one-desc">Built-in WebSocket pub/sub hub. Clients subscribe to named rooms. No Socket.io needed.</p>
      </div>

      <div class="day-one-card">
        <div class="day-one-header">
          <span class="day-one-title">Full-Text Search</span>
          <span class="vs-badge-new">FTS5</span>
        </div>
        <pre><code><span class="code-keyword">import</span> { search } <span class="code-keyword">from</span> <span class="code-string">'@nandi/search'</span>;

<span class="code-keyword">const</span> hits = <span class="code-keyword">await</span> <span class="code-fn">search</span>({
  <span class="code-prop">query</span>: <span class="code-string">'Rajan O positive donor'</span>,
  <span class="code-prop">entities</span>: [<span class="code-string">'Donor'</span>, <span class="code-string">'BloodBag'</span>],
  <span class="code-prop">limit</span>: <span class="code-number">10</span>
});
<span class="code-comment">// Returns ranked results with snippets</span></code></pre>
        <p class="day-one-desc">SQLite FTS5 powers multi-table ranked search with snippet extraction and BM25 scoring.</p>
      </div>
    </div>
  `)}

  ${section('cli', '3. CLI Reference', '<a href="/">Home</a> › Getting Started › CLI', `
    <p>The <code>nandi</code> CLI is your primary tool for scaffolding, running, and maintaining NANDI projects.</p>

    ${methodTable([
      ['nandi new &lt;name&gt; [--template]', 'name: string, template?: string', 'void', 'Creates a new NANDI project directory with boilerplate config'],
      ['nandi dev [--port]', 'port?: number (default 8090)', 'void', 'Starts development server with hot-reload and Studio enabled'],
      ['nandi make:entity &lt;Name&gt; [--fields]', 'Name: PascalCase, fields: CSV', 'void', 'Scaffolds Entity file, Repository, Service, and REST routes'],
      ['nandi db:migrate', '—', 'void', 'Runs pending schema migrations in order, safely'],
      ['nandi db:seed [--file]', 'file?: path to seed script', 'void', 'Runs seed data scripts against the development database'],
      ['nandi db:backup', '—', 'void', 'Creates a timestamped SQLite backup + exports all tables to CSV'],
      ['nandi build', '—', 'void', 'Compiles TypeScript to dist/, ready for production'],
      ['nandi start', '—', 'void', 'Runs the production build (no hot-reload)'],
      ['nandi make:job &lt;Name&gt;', 'Name: PascalCase', 'void', 'Scaffolds a new async Job handler in core/jobs/'],
      ['nandi make:workflow &lt;Name&gt;', 'Name: PascalCase', 'void', 'Scaffolds a Workflow State Machine definition'],
      ['nandi test', '[--sandbox]', 'void', 'Runs the test suite. --sandbox flag uses isolated in-memory DB'],
    ])}

    ${alert('tip', 'Pro tip: <code>nandi dev</code> auto-opens the Studio console at <code>/studio</code>. From Studio you can browse records, run queries, trigger jobs, and view audit logs — all without writing code.')}
  `)}

  ${section('tutorial', '4. Tutorial — Building a Hospital App', '<a href="/">Home</a> › Getting Started › Tutorial', `
    <p>This tutorial walks you through building a complete Hospital OPD registration system in under 20 minutes. It covers entities, DocStatus, relationships, RBAC, and the Studio UI.</p>

    <h3>Step 1 — Create the Project</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">bash</span><button class="copy-button">Copy</button></div>
      <pre><code>nandi new hospital-opd --template=healthcare
cd hospital-opd</code></pre>
    </div>

    <h3>Step 2 — Define Your Entities</h3>
    <p>Edit <code>app.conf</code> to declare your entities:</p>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">toml</span><button class="copy-button">Copy</button></div>
      <pre><code>[entity.Patient]
fields = [
  { name = "patient_id",  type = "string",    required = true  },
  { name = "full_name",   type = "string",    required = true  },
  { name = "dob",         type = "date",      required = true  },
  { name = "blood_group", type = "BloodGroup" },
  { name = "phone",       type = "string"     },
  { name = "status",      type = "DocStatus", default = "Draft" }
]

[entity.Appointment]
fields = [
  { name = "patient",  type = "Link:Patient",  required = true  },
  { name = "doctor",   type = "string",        required = true  },
  { name = "slot_at",  type = "datetime",      required = true  },
  { name = "notes",    type = "Text" },
  { name = "status",   type = "DocStatus", default = "Draft" }
]</code></pre>
    </div>

    <h3>Step 3 — Run Migration & Seed</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">bash</span><button class="copy-button">Copy</button></div>
      <pre><code>nandi db:migrate
nandi db:seed --file=seeds/sample-patients.ts</code></pre>
    </div>

    <h3>Step 4 — Start Dev Server</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">bash</span><button class="copy-button">Copy</button></div>
      <pre><code>nandi dev
# Open http://localhost:8090/studio
# You will see Patient and Appointment in the sidebar
# Create a Patient record → Submit it → Watch it become immutable</code></pre>
    </div>

    <h3>Step 5 — Add RBAC</h3>
    <p>In <code>app.conf</code>, restrict who can submit Patient records:</p>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">toml</span><button class="copy-button">Copy</button></div>
      <pre><code>[permissions.Patient]
roles_that_can_submit = ["Manager", "System Administrator"]
roles_that_can_cancel = ["System Administrator"]
roles_that_can_delete = ["System Administrator"]</code></pre>
    </div>

    ${alert('note', 'NANDI enforces permissions at every layer: HTTP middleware, Repository method, Studio UI buttons. A User-role account literally cannot see the Submit button for Patient records — it does not require frontend code.')}
  `)}

  ${section('appconf', '5. app.conf — Complete Reference', '<a href="/">Home</a> › Getting Started › app.conf', `
    <p>The <code>app.conf</code> file is the single source of truth for your NANDI application. It is written in TOML format (or JSON — both are supported).</p>

    <h3>Top-Level Keys</h3>
    <div class="table-wrapper">
    <table class="ref-table">
      <thead><tr><th>Key</th><th>Type</th><th>Default</th><th>Description</th></tr></thead>
      <tbody>
        <tr><td><code>app.name</code></td><td>string</td><td>required</td><td>Application name shown in Studio header and audit logs</td></tr>
        <tr><td><code>app.version</code></td><td>string</td><td>"1.0.0"</td><td>Semantic version of the application</td></tr>
        <tr><td><code>app.port</code></td><td>number</td><td>8090</td><td>HTTP server port</td></tr>
        <tr><td><code>app.db_path</code></td><td>string</td><td>"data/app.db"</td><td>Path to the SQLite database file</td></tr>
        <tr><td><code>app.wal_mode</code></td><td>boolean</td><td>true</td><td>Enable SQLite WAL mode for concurrent reads</td></tr>
        <tr><td><code>app.secret</code></td><td>string</td><td>required</td><td>JWT signing secret (min 32 chars in production)</td></tr>
        <tr><td><code>app.timezone</code></td><td>string</td><td>"Asia/Kolkata"</td><td>Default timezone for date/time fields</td></tr>
        <tr><td><code>app.locale</code></td><td>string</td><td>"en-IN"</td><td>Default locale for formatting numbers, dates</td></tr>
        <tr><td><code>app.max_page_size</code></td><td>number</td><td>100</td><td>Maximum records per page for pagination</td></tr>
        <tr><td><code>app.rate_limit</code></td><td>number</td><td>100</td><td>Max API requests per minute per IP</td></tr>
        <tr><td><code>app.licensed_authority</code></td><td>string</td><td>—</td><td>Shown in footer/reports (e.g. "DCGI")</td></tr>
      </tbody>
    </table>
    </div>

    <h3>Field Types Reference</h3>
    <div class="table-wrapper">
    <table class="ref-table">
      <thead><tr><th>Type Name</th><th>SQLite Storage</th><th>Description</th></tr></thead>
      <tbody>
        <tr><td><code>uuid</code></td><td>TEXT</td><td>RFC 4122 UUID v4/v7. Auto-generated if omitted</td></tr>
        <tr><td><code>autoincrement</code></td><td>INTEGER</td><td>Auto-incrementing integer sequence (1, 2, 3...)</td></tr>
        <tr><td><code>string</code></td><td>TEXT</td><td>Short text, max 512 chars by default</td></tr>
        <tr><td><code>Text</code></td><td>TEXT</td><td>Long text, no length limit</td></tr>
        <tr><td><code>integer</code></td><td>INTEGER</td><td>Signed 64-bit integer</td></tr>
        <tr><td><code>NandiDecimal</code></td><td>TEXT (stored as string)</td><td>Fixed-point decimal. Never use float for money/clinical values</td></tr>
        <tr><td><code>date</code></td><td>TEXT (ISO 8601)</td><td>Date without time component</td></tr>
        <tr><td><code>datetime</code></td><td>TEXT (ISO 8601)</td><td>Full timestamp with timezone</td></tr>
        <tr><td><code>boolean</code></td><td>INTEGER (0/1)</td><td>True/false flag</td></tr>
        <tr><td><code>DocStatus</code></td><td>INTEGER</td><td>0=Draft, 1=Submitted, 2=Cancelled. Lifecycle-enforced</td></tr>
        <tr><td><code>BloodGroup</code></td><td>TEXT (enum)</td><td>A+, A−, B+, B−, AB+, AB−, O+, O−</td></tr>
        <tr><td><code>Link:EntityName</code></td><td>TEXT (FK)</td><td>Foreign key reference to another entity</td></tr>
        <tr><td><code>Attach</code></td><td>TEXT (URL/path)</td><td>File attachment — integrates with File Storage</td></tr>
        <tr><td><code>JSON</code></td><td>TEXT</td><td>Arbitrary JSON object. Validated on write</td></tr>
      </tbody>
    </table>
    </div>
  `)}

  <div class="page-nav-footer">
    <span></span>
    <a href="/entities-ui" class="page-nav-link" style="text-align:right">
      <span class="page-nav-dir">Next →</span>
      <span class="page-nav-title">Entities & UI</span>
    </a>
  </div>
</div>`;

  const content = `
<div class="page-hero">
  <div class="page-hero-container">
    <div class="page-hero-content">
      <div class="page-hero-eyebrow">📖 CHAPTERS 01 – 05 · FOUNDATIONS</div>
      <h1 class="page-hero-title">Getting Started</h1>
      <p class="page-hero-subtitle">Minimal core dependencies (zod only), metadata-driven architecture, and instant development. Go from zero to a running business application with SQLite/Postgres/MySQL in under two minutes.</p>
      <div class="page-hero-actions">
        <a href="#quickstart" class="hero-action-btn hero-action-primary">⚡ 2-Minute Quickstart</a>
        <a href="#cli" class="hero-action-btn hero-action-secondary">📖 CLI Reference</a>
        <a href="#tutorial" class="hero-action-btn hero-action-secondary">🏥 Tutorial App</a>
        <a href="http://localhost:8090/studio" target="_blank" class="hero-action-btn hero-action-secondary">🧪 Open Studio ↗</a>
      </div>
    </div>
    <div class="hero-chapter-grid">
      <a href="#philosophy" class="hero-chapter-card">
        <span class="num">01</span>
        <span class="title">Philosophy</span>
        <span class="desc">Design principles, zero-dependency mandate, DocStatus model</span>
      </a>
      <a href="#quickstart" class="hero-chapter-card">
        <span class="num">02</span>
        <span class="title">Quickstart</span>
        <span class="desc">2-minute setup, npm install, project scaffold, Day-1 cheatsheet</span>
      </a>
      <a href="#cli" class="hero-chapter-card">
        <span class="num">03</span>
        <span class="title">CLI Reference</span>
        <span class="desc">make:entity, db:migrate, dev server, test sandbox commands</span>
      </a>
      <a href="#tutorial" class="hero-chapter-card">
        <span class="num">04</span>
        <span class="title">Tutorial</span>
        <span class="desc">Step-by-step Hospital OPD application with relations & RBAC</span>
      </a>
      <a href="#appconf" class="hero-chapter-card">
        <span class="num">05</span>
        <span class="title">app.conf</span>
        <span class="desc">Complete configuration guide, database settings, field types</span>
      </a>
    </div>
  </div>
</div>
<div class="docs-layout">
  ${sidebar}
  ${main}
  ${toc}
</div>`;

  return pageTemplate({
    title: 'Getting Started',
    description: 'NANDI Framework Getting Started — Philosophy, 2-minute quickstart, CLI reference, Hospital App tutorial, and app.conf configuration.',
    activePage: '/getting-started',
    content,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// PAGE 3: ENTITIES & UI (Chapters 6–11)
// ─────────────────────────────────────────────────────────────────────────────
function buildEntitiesUIPage() {
  const sidebar = `
<nav class="docs-sidebar" id="docs-sidebar">
  <div class="sidebar-group">
    <div class="sidebar-title">Entities & UI</div>
    <a href="#metamodels" class="sidebar-link"><span class="sidebar-num">06</span> Entity Metamodels</a>
    <a href="#builder" class="sidebar-link"><span class="sidebar-num">07</span> Visual Builder</a>
    <a href="#studio" class="sidebar-link"><span class="sidebar-num">08</span> Studio Console</a>
    <a href="#docstatus" class="sidebar-link"><span class="sidebar-num">09</span> DocStatus</a>
    <a href="#workflow" class="sidebar-link"><span class="sidebar-num">10</span> Workflow</a>
    <a href="#decimal" class="sidebar-link"><span class="sidebar-num">11</span> NandiDecimal</a>
  </div>
  <div class="sidebar-group">
    <div class="sidebar-title">Navigation</div>
    <a href="/getting-started" class="sidebar-link">← Getting Started</a>
    <a href="/storage-security" class="sidebar-link">Storage & Security →</a>
  </div>
</nav>`;

  const toc = `
<aside class="docs-toc">
  <div class="toc-title">On this page</div>
  <a href="#metamodels" class="toc-link">6. Entity Metamodels</a>
  <a href="#field-types" class="toc-link toc-h3">Field Types</a>
  <a href="#builder" class="toc-link">7. Visual Builder</a>
  <a href="#studio" class="toc-link">8. Studio Console</a>
  <a href="#studio-menus" class="toc-link toc-h3">Studio Menus</a>
  <a href="#docstatus" class="toc-link">9. DocStatus</a>
  <a href="#workflow" class="toc-link">10. Workflow</a>
  <a href="#decimal" class="toc-link">11. NandiDecimal</a>
</aside>`;

  const main = `
<div class="docs-main">
  ${section('metamodels', '6. Entity Metamodels', '<a href="/">Home</a> › Entities & UI › Metamodels', `
    <p>An <strong>Entity Metamodel</strong> in NANDI is a fully self-describing schema definition. It is not just a database table — it carries field types, validation rules, DocStatus lifecycle, RBAC rules, search indexing flags, and UI hints, all in one place.</p>

    <h3>Defining an Entity in TypeScript</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>import { defineEntity, FieldType } from '@nandi/schema';

export const DonorEntity = defineEntity({
  name: 'Donor',
  label: 'Blood Donor',
  module: 'BloodBank',
  icon: '🩸',
  docStatusEnabled: true,
  searchable: true,        // Indexes in FTS5
  auditAll: true,          // Every change logged

  fields: [
    { name: 'donor_id',     type: FieldType.String,       required: true, unique: true },
    { name: 'full_name',    type: FieldType.String,       required: true, searchWeight: 10 },
    { name: 'blood_group',  type: FieldType.BloodGroup,   required: true },
    { name: 'dob',          type: FieldType.Date,         required: true },
    { name: 'weight_kg',    type: FieldType.NandiDecimal, precision: 1 },
    { name: 'hemoglobin',   type: FieldType.NandiDecimal, precision: 1 },
    { name: 'phone',        type: FieldType.String,       pii: true },  // DPDP PII flag
    { name: 'address',      type: FieldType.Text,         pii: true },
    { name: 'status',       type: FieldType.DocStatus,    default: 0 },
    { name: 'notes',        type: FieldType.Text },
  ],

  titleField: 'full_name',
  searchFields: ['full_name', 'donor_id', 'blood_group'],
  defaultSort: { field: 'created_at', order: 'desc' },
});</code></pre>
    </div>

    <h3 id="field-types">Field Type Reference</h3>
    ${methodTable([
      ['FieldType.UUID', '—', 'TEXT (UUID)', 'RFC 4122 UUID v4/v7. Auto-generated via crypto.randomUUID() if omitted'],
      ['FieldType.AutoIncrement', '—', 'INTEGER', 'Monotonically increasing sequence integer (1, 2, 3...)'],
      ['FieldType.String', 'maxLen?: number', 'TEXT', 'Short text. Rendered as &lt;input type="text"&gt; in Studio'],
      ['FieldType.Text', 'rows?: number', 'TEXT', 'Long text. Rendered as &lt;textarea&gt; in Studio'],
      ['FieldType.Integer', 'min?, max?', 'INTEGER', 'Signed 64-bit integer'],
      ['FieldType.NandiDecimal', 'precision: number', 'TEXT', 'Fixed-point decimal stored as string. Use for ALL numeric clinical/financial values'],
      ['FieldType.Date', '—', 'TEXT (ISO 8601)', 'Date without time. Stored as YYYY-MM-DD'],
      ['FieldType.DateTime', 'timezone?', 'TEXT (ISO 8601)', 'Full timestamp with timezone offset'],
      ['FieldType.Boolean', '—', 'INTEGER (0/1)', 'Checkbox in Studio UI'],
      ['FieldType.DocStatus', '—', 'INTEGER', '0=Draft, 1=Submitted, 2=Cancelled'],
      ['FieldType.BloodGroup', '—', 'TEXT (enum)', 'ABO+Rh system. Validated against allowed values'],
      ['FieldType.Link', 'entity: string', 'TEXT (FK)', 'Foreign key. Renders as autocomplete lookup in Studio'],
      ['FieldType.Attach', 'accept?: string', 'TEXT (path)', 'File attachment. Integrates with core/storage'],
      ['FieldType.JSON', 'schema?: object', 'TEXT (JSON)', 'Arbitrary JSON. Schema-validated on write if schema provided'],
      ['FieldType.Password', '—', 'TEXT (hashed)', 'Hashed with Argon2. Never returned in API responses'],
      ['FieldType.Select', 'options: string[]', 'TEXT', 'Dropdown with fixed options list'],
    ])}

    <h3>Primary Key & ID Generation Strategies</h3>
    <p>Every NANDI entity supports configurable primary key strategies declared in <code>settings.id_strategy</code>:</p>
    <div class="table-wrapper">
    <table class="ref-table">
      <thead><tr><th>Strategy</th><th>Example Value</th><th>Description</th></tr></thead>
      <tbody>
        <tr><td><code>'uuid'</code> (Default)</td><td><code>550e8400-e29b-41d4-a716-446655440000</code></td><td>Cryptographically secure RFC 4122 UUID. Non-guessable, distributed-safe.</td></tr>
        <tr><td><code>'autoincrement'</code></td><td><code>1, 2, 3, 4...</code></td><td>Sequential integer generated by database engine (SQLite <code>AUTOINCREMENT</code>).</td></tr>
        <tr><td><code>'sequence'</code></td><td><code>DON-2024-00001</code></td><td>Audited gapless business naming series via <code>DocumentSequenceEngine</code>.</td></tr>
        <tr><td><code>'manual'</code></td><td><code>DL-DL-01-2024</code></td><td>Caller supplies custom business key (e.g., license or barcode). Validated for uniqueness.</td></tr>
      </tbody>
    </table>
    </div>
  `)}

  ${section('builder', '7. Visual Entity Builder (/builder)', '<a href="/">Home</a> › Entities & UI › Visual Builder', `
    <p>The <strong>Visual Builder</strong> at <code>http://localhost:8090/builder</code> is a no-code interface for designing entity schemas. Changes made in the Builder are written to <code>app.conf</code> and trigger automatic migration.</p>

    <h3>Builder Features</h3>
    <ul>
      <li><strong>Drag-and-drop field ordering</strong> — reorder fields visually, changes persist to schema</li>
      <li><strong>Field type picker</strong> — all 14 field types with validation option panels</li>
      <li><strong>Relationship designer</strong> — draw Link relationships between entities visually</li>
      <li><strong>RBAC grid</strong> — set per-role read/write/submit/cancel permissions inline</li>
      <li><strong>Live preview</strong> — see the generated Studio form as you design</li>
      <li><strong>Migration preview</strong> — shows the exact SQL that will be executed before committing</li>
      <li><strong>Export to app.conf</strong> — one-click export of the full schema definition</li>
    </ul>

    ${alert('note', 'The Builder is only available in development mode (<code>nandi dev</code>). In production builds, the Builder endpoint returns 404 to prevent accidental schema changes on live data.')}

    <h3>Builder REST API (for scripting)</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">bash</span><button class="copy-button">Copy</button></div>
      <pre><code># List all entities
GET /api/builder/entities

# Get entity schema
GET /api/builder/entities/Donor

# Create a new entity
POST /api/builder/entities
{"name":"Recipient","fields":[...]}

# Preview migration SQL
GET /api/builder/migration/preview

# Apply pending migrations
POST /api/builder/migration/apply</code></pre>
    </div>
  `)}

  ${section('studio', '8. Studio Console (/studio)', '<a href="/">Home</a> › Entities & UI › Studio', `
    <p>The <strong>Studio Console</strong> at <code>http://localhost:8090/studio</code> is your primary interface for managing application data. Think of it as a custom-built admin panel — automatically generated from your entity metamodels.</p>

    <h3 id="studio-menus">Studio Navigation Menus</h3>
    <div class="table-wrapper">
    <table class="ref-table">
      <thead><tr><th>Menu / Panel</th><th>URL</th><th>Description</th></tr></thead>
      <tbody>
        <tr><td><strong>Dashboard</strong></td><td>/studio</td><td>Key metrics, recent activity, quick actions, and alert banners</td></tr>
        <tr><td><strong>List View</strong></td><td>/studio/{Entity}</td><td>Paginated, filterable, sortable table of all records for an entity</td></tr>
        <tr><td><strong>Detail View</strong></td><td>/studio/{Entity}/{id}</td><td>Full record form with field editing, file attachments, and linked records</td></tr>
        <tr><td><strong>New Record</strong></td><td>/studio/{Entity}/new</td><td>Create a new record with all validation and DocStatus flow</td></tr>
        <tr><td><strong>Audit Trail</strong></td><td>/studio/{Entity}/{id}/history</td><td>Complete change history with diff view for every field change</td></tr>
        <tr><td><strong>Workflow</strong></td><td>/studio/{Entity}/{id}/workflow</td><td>Visual workflow state machine showing current state and available transitions</td></tr>
        <tr><td><strong>Search</strong></td><td>/studio/search</td><td>Global FTS5 search across all entities</td></tr>
        <tr><td><strong>Reports</strong></td><td>/studio/reports</td><td>Analytics, pivot tables, and chart builder</td></tr>
        <tr><td><strong>Print Formats</strong></td><td>/studio/print/{Format}/{id}</td><td>Print/PDF generation using Jinja-style templates</td></tr>
        <tr><td><strong>Jobs Queue</strong></td><td>/studio/jobs</td><td>View pending, running, completed, and failed async jobs</td></tr>
        <tr><td><strong>WebSockets</strong></td><td>/studio/realtime</td><td>Live view of connected clients and room subscriptions</td></tr>
        <tr><td><strong>Settings</strong></td><td>/studio/settings</td><td>App config, SMTP, integrations, and license settings</td></tr>
        <tr><td><strong>Users & Roles</strong></td><td>/studio/users</td><td>User management, role assignment, and permission matrix</td></tr>
        <tr><td><strong>Backup</strong></td><td>/studio/backup</td><td>On-demand backup creation and restore from backup</td></tr>
        <tr><td><strong>Entity Builder</strong></td><td>/builder</td><td>Visual schema designer (dev mode only)</td></tr>
      </tbody>
    </table>
    </div>

    ${alert('tip', 'Studio respects RBAC. A User-role account will see a read-only view. A System Administrator sees all menus including Users & Roles, Backup, and Settings. This is enforced server-side — not just UI hiding.')}
  `)}

  ${section('docstatus', '9. DocStatus Lifecycle', '<a href="/">Home</a> › Entities & UI › DocStatus', `
    <p><strong>DocStatus</strong> is the cornerstone of NANDI data integrity. Every entity that has <code>docStatusEnabled: true</code> follows a strict, enforced lifecycle.</p>

    <h3>The Four States</h3>
    <div class="table-wrapper">
    <table class="ref-table">
      <thead><tr><th>Value</th><th>Integer</th><th>Name</th><th>Description</th></tr></thead>
      <tbody>
        <tr><td><code>DocStatus.Draft</code></td><td>0</td><td>Draft</td><td>Record is editable. All fields can be modified. Default state for new records.</td></tr>
        <tr><td><code>DocStatus.Submitted</code></td><td>1</td><td>Submitted</td><td>Record is <strong>immutable</strong>. No field edits allowed. Can be Amended or Cancelled only.</td></tr>
        <tr><td><code>DocStatus.Cancelled</code></td><td>2</td><td>Cancelled</td><td>Record is soft-deleted. Remains in DB for audit. Cannot be re-submitted.</td></tr>
        <tr><td><code>DocStatus.Amended</code></td><td>—</td><td>Amended</td><td>Parent record is Cancelled. A new Amendment child record is created in Draft state.</td></tr>
      </tbody>
    </table>
    </div>

    <h3>Transition Guards</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>// Service layer enforces ALL these rules automatically:

// Draft → Submitted (ONLY if all required fields are filled)
await donorService.submit(id, ctx);

// Submitted → Cancelled
await donorService.cancel(id, ctx);

// Submitted → Amended (creates child Amendment doc in Draft state)
const amendment = await donorService.amend(id, ctx);

// Draft → Draft (normal edit — allowed)
await donorService.update(id, { phone: '9876543210' }, ctx);

// ✗ THIS WILL THROW: Cannot update a Submitted record
await donorService.update(submittedId, { full_name: 'New Name' }, ctx);
// → Error: DocStatusError: Record is Submitted and cannot be modified directly.</code></pre>
    </div>

    ${alert('important', 'DocStatus is enforced at the <strong>Repository layer</strong>, not just the API layer. Even direct programmatic calls to the Repository will be rejected if they violate DocStatus rules. There is no bypass.')}
  `)}

  ${section('workflow', '10. Workflow State Machine', '<a href="/">Home</a> › Entities & UI › Workflow', `
    <p>The <strong>Workflow State Machine</strong> extends DocStatus with custom states and transitions. You can define multi-step approval workflows, branch conditions, and auto-transitions triggered by events.</p>

    <h3>Defining a Workflow</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>import { defineWorkflow } from '@nandi/workflow';

export const BloodBagWorkflow = defineWorkflow({
  entity: 'BloodBag',
  states: [
    { name: 'Collected',   label: 'Collected',   color: 'blue'   },
    { name: 'Screening',   label: 'In Screening', color: 'amber'  },
    { name: 'Cleared',     label: 'Cleared',      color: 'green'  },
    { name: 'Rejected',    label: 'Rejected',     color: 'red'    },
    { name: 'Dispatched',  label: 'Dispatched',   color: 'purple' },
    { name: 'Transfused',  label: 'Transfused',   color: 'teal'   },
    { name: 'Discarded',   label: 'Discarded',    color: 'gray'   },
  ],
  transitions: [
    {
      from: 'Collected', to: 'Screening',
      label: 'Send to Lab',
      roles: ['User', 'Manager', 'System Administrator'],
      beforeHook: async (bag, ctx) => {
        await notifyLab(bag.blood_group);
      }
    },
    {
      from: 'Screening', to: 'Cleared',
      label: 'Clear for Use',
      roles: ['Manager', 'System Administrator'],
      condition: (bag) => bag.hiv_result === 'Negative' &&
                          bag.hbs_ag_result === 'Negative',
    },
    {
      from: 'Screening', to: 'Rejected',
      label: 'Reject Bag',
      roles: ['Manager', 'System Administrator'],
    },
    {
      from: 'Cleared', to: 'Dispatched',
      label: 'Dispatch to Ward',
      roles: ['User', 'Manager'],
      afterHook: async (bag, ctx) => {
        wsHub.publish('blood-bank', { event: 'bag.dispatched', bagId: bag.id });
      }
    },
  ],
  initialState: 'Collected',
});</code></pre>
    </div>

    ${methodTable([
      ['workflow.transition(id, toState, ctx)', 'id: string, toState: string, ctx: RequestContext', 'Promise&lt;Doc&gt;', 'Executes a named transition, running condition checks, before/after hooks, and audit logging'],
      ['workflow.getAvailableTransitions(id, ctx)', 'id: string, ctx: RequestContext', 'Transition[]', 'Returns transitions the current user can trigger based on role and conditions'],
      ['workflow.getStateHistory(id)', 'id: string', 'StateEvent[]', 'Returns full state transition history for a document'],
    ])}
  `)}

  ${section('decimal', '11. NandiDecimal — Fixed-Point Math', '<a href="/">Home</a> › Entities & UI › NandiDecimal', `
    <p><strong>NandiDecimal</strong> solves the floating-point precision problem for clinical and financial applications. All values are stored as strings internally and computed using integer arithmetic.</p>

    <h3>Why Fixed-Point?</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">javascript</span><button class="copy-button">Copy</button></div>
      <pre><code>// The JavaScript floating-point problem:
0.1 + 0.2 === 0.3  // → FALSE (it's 0.30000000000000004)

// With NandiDecimal:
import { D } from '@nandi/decimal';
D('0.1').add(D('0.2')).eq(D('0.3'))  // → TRUE, always</code></pre>
    </div>

    ${methodTable([
      ['D(value)', 'value: string | number', 'NandiDecimal', 'Creates a new fixed-point decimal instance. Always pass strings for precision'],
      ['d.add(other)', 'other: NandiDecimal', 'NandiDecimal', 'Addition. Returns new instance (immutable)'],
      ['d.sub(other)', 'other: NandiDecimal', 'NandiDecimal', 'Subtraction. Returns new instance'],
      ['d.mul(other)', 'other: NandiDecimal', 'NandiDecimal', 'Multiplication. Returns new instance'],
      ['d.div(other)', 'other: NandiDecimal', 'NandiDecimal', 'Division with configurable precision. Returns new instance'],
      ['d.eq(other)', 'other: NandiDecimal', 'boolean', 'Strict equality comparison (no floating-point drift)'],
      ['d.gt(other)', 'other: NandiDecimal', 'boolean', 'Greater than comparison'],
      ['d.lt(other)', 'other: NandiDecimal', 'boolean', 'Less than comparison'],
      ['d.toFixed(n)', 'n: number', 'string', 'Format to n decimal places. Safe for display and storage'],
      ['d.toNumber()', '—', 'number', 'Convert to JS number. Use only for display, never for further arithmetic'],
    ])}

    <h3>Real-World Usage in Blood Bank</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>import { D } from '@nandi/decimal';

// Blood bag volume calculation
const bagVolume = D('350.00');  // mL
const wastage   = D('12.50');   // mL
const usable    = bagVolume.sub(wastage);
// → NandiDecimal('337.50') — always precise

// Hemoglobin threshold check
const hgb = D(donor.hemoglobin);
const minHgb = D('12.5');  // g/dL
if (hgb.lt(minHgb)) {
  throw new Error('Hemoglobin below minimum donation threshold');
}</code></pre>
    </div>
  `)}

  <div class="page-nav-footer">
    <a href="/getting-started" class="page-nav-link">
      <span class="page-nav-dir">← Previous</span>
      <span class="page-nav-title">Getting Started</span>
    </a>
    <a href="/storage-security" class="page-nav-link" style="text-align:right">
      <span class="page-nav-dir">Next →</span>
      <span class="page-nav-title">Storage & Security</span>
    </a>
  </div>
</div>`;

  const content = `
<div class="page-hero">
  <div class="page-hero-container">
    <div class="page-hero-content">
      <div class="page-hero-eyebrow">🏗️ CHAPTERS 06 – 11 · METAMODELS & UI</div>
      <h1 class="page-hero-title">Entities, UI & Workflows</h1>
      <p class="page-hero-subtitle">Self-describing metamodels, visual schema builder at /builder, admin console at /studio, strict DocStatus immutability, role-gated state machines, and fixed-point arithmetic.</p>
      <div class="page-hero-actions">
        <a href="#metamodels" class="hero-action-btn hero-action-primary">📐 Metamodels</a>
        <a href="#builder" class="hero-action-btn hero-action-secondary">🛠️ Visual Builder</a>
        <a href="#studio" class="hero-action-btn hero-action-secondary">📊 Studio Menus</a>
        <a href="#workflow" class="hero-action-btn hero-action-secondary">🔄 Workflow Engine</a>
        <a href="#decimal" class="hero-action-btn hero-action-secondary">🧮 NandiDecimal</a>
      </div>
    </div>
    <div class="hero-chapter-grid">
      <a href="#metamodels" class="hero-chapter-card">
        <span class="num">06</span>
        <span class="title">Metamodels</span>
        <span class="desc">JSON & TS schema definitions, 20+ field types, UUID, validation</span>
      </a>
      <a href="#builder" class="hero-chapter-card">
        <span class="num">07</span>
        <span class="title">Visual Builder</span>
        <span class="desc">Drag-and-drop entity designer at /builder with live SQL preview</span>
      </a>
      <a href="#studio" class="hero-chapter-card">
        <span class="num">08</span>
        <span class="title">Studio Console</span>
        <span class="desc">Full admin console navigation, data grid, filters, and record views</span>
      </a>
      <a href="#docstatus" class="hero-chapter-card">
        <span class="num">09</span>
        <span class="title">DocStatus</span>
        <span class="desc">Draft → Submitted → Cancelled immutable lifecycle management</span>
      </a>
      <a href="#workflow" class="hero-chapter-card">
        <span class="num">10</span>
        <span class="title">Workflow</span>
        <span class="desc">Role-gated state transitions, conditions, and audit history</span>
      </a>
      <a href="#decimal" class="hero-chapter-card">
        <span class="num">11</span>
        <span class="title">NandiDecimal</span>
        <span class="desc">Fixed-point math preventing float errors in money & clinical data</span>
      </a>
    </div>
  </div>
</div>
<div class="docs-layout">
  ${sidebar}
  ${main}
  ${toc}
</div>`;

  return pageTemplate({
    title: 'Entities & UI',
    description: 'NANDI Framework Entities & UI — Entity Metamodels, Visual Builder, Studio Console, DocStatus lifecycle, Workflow State Machine, NandiDecimal.',
    activePage: '/entities-ui',
    content,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// PAGE 4: STORAGE & SECURITY (Chapters 12–16)
// ─────────────────────────────────────────────────────────────────────────────
function buildStorageSecurityPage() {
  const sidebar = `
<nav class="docs-sidebar" id="docs-sidebar">
  <div class="sidebar-group">
    <div class="sidebar-title">Storage & Security</div>
    <a href="#database" class="sidebar-link"><span class="sidebar-num">12</span> Database & Adapters</a>
    <a href="#appsec" class="sidebar-link"><span class="sidebar-num">13</span> AppSec (SSRF + AST)</a>
    <a href="#auth-rbac" class="sidebar-link"><span class="sidebar-num">14</span> Auth + RBAC</a>
    <a href="#dpdp" class="sidebar-link"><span class="sidebar-num">15</span> Privacy & DPDP</a>
    <a href="#audit" class="sidebar-link"><span class="sidebar-num">16</span> Audit Trail</a>
  </div>
  <div class="sidebar-group">
    <div class="sidebar-title">Navigation</div>
    <a href="/entities-ui" class="sidebar-link">← Entities & UI</a>
    <a href="/async-realtime" class="sidebar-link">Async & Realtime →</a>
  </div>
</nav>`;

  const toc = `
<aside class="docs-toc">
  <div class="toc-title">On this page</div>
  <a href="#database" class="toc-link">12. Database & Adapters</a>
  <a href="#keyset" class="toc-link toc-h3">Keyset Pagination</a>
  <a href="#streaming" class="toc-link toc-h3">Streaming</a>
  <a href="#appsec" class="toc-link">13. AppSec</a>
  <a href="#ssrf" class="toc-link toc-h3">SSRF Guard</a>
  <a href="#ast" class="toc-link toc-h3">Formula AST</a>
  <a href="#auth-rbac" class="toc-link">14. Auth + RBAC</a>
  <a href="#five-tiers" class="toc-link toc-h3">5-Tier Roles</a>
  <a href="#dpdp" class="toc-link">15. Privacy & DPDP</a>
  <a href="#audit" class="toc-link">16. Audit Trail</a>
</aside>`;

  const main = `
<div class="docs-main">
  ${section('database', '12. Database Adapters, Keyset Pagination & Streaming', '<a href="/">Home</a> › Storage & Security › Database', `
    <p>NANDI features a <strong>unified multi-database storage architecture</strong> with first-class production adapters for <strong>SQLite</strong> (WAL mode), <strong>PostgreSQL</strong> (with connection pooling and native JSONB), and <strong>MySQL / MariaDB</strong> (InnoDB utf8mb4). The BaseRepository abstracts all SQL behind a fluent TypeScript API. Keyset pagination and streaming are built in across all adapters — no <code>OFFSET</code> ever.</p>

    <h3>Supported Database Adapters</h3>
    <div class="table-wrapper">
    <table class="ref-table">
      <thead><tr><th>Database</th><th>Adapter Class</th><th>Ideal For</th><th>Configuration in <code>app.conf</code></th></tr></thead>
      <tbody>
        <tr><td><strong>SQLite</strong> (Default)</td><td><code>SQLiteAdapter</code></td><td>Zero-config development, embedded deployments, single-node services (WAL mode)</td><td><code>adapter = "sqlite"<br>path = "data/app.db"<br>wal_mode = true</code></td></tr>
        <tr><td><strong>PostgreSQL</strong></td><td><code>PostgresAdapter</code></td><td>Enterprise multi-node clusters, heavy concurrency, distributed replicas</td><td><code>adapter = "postgres"<br>url = "postgresql://user:pass@host:5432/db"<br>pool_size = 20</code></td></tr>
        <tr><td><strong>MySQL / MariaDB</strong></td><td><code>MySQLAdapter</code></td><td>Existing enterprise MySQL infrastructure, AWS RDS / Aurora MySQL</td><td><code>adapter = "mysql"<br>url = "mysql://user:pass@host:3306/db"<br>pool_size = 20</code></td></tr>
      </tbody>
    </table>
    </div>

    <h3>BaseRepository API</h3>
    ${methodTable([
      ['repo.create(data)', 'data: Partial&lt;T&gt;', 'Promise&lt;T&gt;', 'Insert a new record. Auto-sets id, created_at, created_by from context'],
      ['repo.findById(id)', 'id: string', 'Promise&lt;T | null&gt;', 'Fetch a single record by primary key'],
      ['repo.find(filters, options)', 'filters: Filters&lt;T&gt;, options?: FindOptions', 'Promise&lt;T[]&gt;', 'Fetch many records with filtering, sorting, and keyset pagination'],
      ['repo.update(id, data, ctx)', 'id: string, data: Partial&lt;T&gt;, ctx: RequestContext', 'Promise&lt;T&gt;', 'Update a record. Respects DocStatus — throws if Submitted'],
      ['repo.delete(id, ctx)', 'id: string, ctx: RequestContext', 'Promise&lt;void&gt;', 'Soft-delete a record (sets deleted_at). Hard-delete only for System Administrator'],
      ['repo.count(filters)', 'filters: Filters&lt;T&gt;', 'Promise&lt;number&gt;', 'Count records matching filters. Uses INDEX for efficiency'],
      ['repo.stream(filters, options)', 'filters: Filters&lt;T&gt;, options?: StreamOptions', 'AsyncIterable&lt;T&gt;', 'Stream records one at a time. Does not load all into memory'],
      ['repo.bulkInsert(rows)', 'rows: T[]', 'Promise&lt;void&gt;', 'Batch insert with a single transaction. Much faster than looping repo.create()'],
    ])}

    <h3 id="keyset">Keyset Pagination — How It Works</h3>
    <p>Traditional <code>OFFSET</code> pagination gets slower as offset increases. Keyset pagination uses the last-seen value as a cursor — consistent O(1) performance regardless of page depth.</p>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>// Page 1 — no cursor
const page1 = await donorRepo.find(
  { blood_group: 'O+', status: 1 },
  { limit: 25, orderBy: 'created_at', order: 'desc' }
);

// Page 2 — pass the last record's cursor value
const lastItem = page1[page1.length - 1];
const page2 = await donorRepo.find(
  { blood_group: 'O+', status: 1 },
  {
    limit: 25,
    orderBy: 'created_at',
    order: 'desc',
    cursor: lastItem.created_at,  // ← keyset cursor
  }
);
// SQL generated:
// SELECT * FROM donor
// WHERE blood_group = 'O+' AND status = 1
//   AND created_at < '2024-11-15T09:30:00Z'  ← no OFFSET
// ORDER BY created_at DESC LIMIT 25</code></pre>
    </div>

    <h3 id="streaming">Streaming Large Datasets</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>// Export all 50,000 donors to CSV without loading all into memory
const csvStream = fs.createWriteStream('donors_export.csv');
csvStream.write('id,name,blood_group,status\\n');

for await (const donor of donorRepo.stream({ status: 1 })) {
  csvStream.write(\`\${donor.id},\${donor.full_name},\${donor.blood_group},Submitted\\n\`);
}
csvStream.end();</code></pre>
    </div>
  `)}

  ${section('appsec', '13. AppSec — SSRF Protection & Formula AST Sandbox', '<a href="/">Home</a> › Storage & Security › AppSec', `
    <p>NANDI ships two enterprise-grade security modules that protect against the most common server-side attacks in business applications.</p>

    <h3 id="ssrf">SSRF Guard (core/notifications/ssrf.ts)</h3>
    <p><strong>Server-Side Request Forgery (SSRF)</strong> attacks trick the server into making requests to internal network resources. NANDI's SSRF guard blocks all internal/private IP ranges before any HTTP request is made.</p>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>import { safeFetch } from '@nandi/security/ssrf';

// Safe external HTTP call (SSRF-protected)
const response = await safeFetch('https://api.example.com/data', {
  method: 'POST',
  body: JSON.stringify({ key: 'value' }),
});

// These will all be BLOCKED by SSRF guard:
// await safeFetch('http://169.254.169.254/latest/meta-data/');  // AWS metadata
// await safeFetch('http://10.0.0.1/admin');    // RFC 1918 private range
// await safeFetch('http://localhost:5432');     // Loopback
// await safeFetch('http://[::1]:6379');         // IPv6 loopback
// await safeFetch('http://0x7f000001');         // Hex-encoded 127.0.0.1</code></pre>
    </div>

    <h3>Blocked IP Ranges</h3>
    <ul>
      <li>Loopback: <code>127.0.0.0/8</code>, <code>::1</code></li>
      <li>Private RFC 1918: <code>10.0.0.0/8</code>, <code>172.16.0.0/12</code>, <code>192.168.0.0/16</code></li>
      <li>Link-local: <code>169.254.0.0/16</code> (AWS/GCP metadata endpoint)</li>
      <li>IPv6 ULA: <code>fc00::/7</code></li>
      <li>IPv6-mapped IPv4: <code>::ffff:0:0/96</code></li>
      <li>Hex, octal, and dword-encoded IPs</li>
      <li>DNS rebinding: IP is re-validated <strong>at connection time</strong>, not just at hostname resolution</li>
    </ul>

    <h3 id="ast">Formula AST Sandbox (core/schema/formula.ts)</h3>
    <p>Computed fields can use user-defined formulas. The formula engine parses expressions into an AST and executes them in a sandboxed environment with strict resource limits.</p>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>import { evaluateFormula } from '@nandi/schema/formula';

// Safe formula evaluation
const result = evaluateFormula(
  'weight_kg * 0.55',           // Formula string
  { weight_kg: '65.5' },        // Variables
  { timeoutMs: 100, maxSteps: 1000 }  // Resource limits
);
// → '36.025'

// These formulas are blocked by the AST sandbox:
// 'process.exit(1)'            // No global access
// '__proto__.polluted = true'  // No prototype access
// 'while(true){}'              // Step budget exceeded → timeout
// 'constructor.constructor("return process")()' // Blocked</code></pre>
    </div>
  `)}

  ${section('auth-rbac', '14. Auth + RBAC — 5-Tier Role System', '<a href="/">Home</a> › Storage & Security › Auth', `
    <p>NANDI implements a complete authentication and authorization stack in <code>core/auth/</code> using JWT tokens, Argon2 password hashing, and a 5-tier role-based access control system.</p>

    <h3 id="five-tiers">The 5 RBAC Roles</h3>
    <div class="table-wrapper">
    <table class="ref-table">
      <thead><tr><th>Role</th><th>Level</th><th>What They Can Do</th></tr></thead>
      <tbody>
        <tr><td><strong>System Administrator</strong></td><td>5 (highest)</td><td>Full access: users, roles, settings, backup, delete, all entities. Can bypass workflow checks.</td></tr>
        <tr><td><strong>Manager</strong></td><td>4</td><td>Submit and cancel documents. Approve workflows. View all records. Cannot manage users.</td></tr>
        <tr><td><strong>User</strong></td><td>3</td><td>Create, read, and update Draft documents within their assigned modules.</td></tr>
        <tr><td><strong>Read Only</strong></td><td>2</td><td>View records only. No create/edit/submit/cancel operations.</td></tr>
        <tr><td><strong>Guest</strong></td><td>1 (lowest)</td><td>Public endpoints only. Cannot access Studio or any entity data.</td></tr>
      </tbody>
    </table>
    </div>

    <h3>Auth Service API</h3>
    ${methodTable([
      ['authService.login(email, password)', 'email: string, password: string', 'Promise&lt;{token, user}&gt;', 'Validates credentials using Argon2. Returns JWT + session. Rate-limited to 5 attempts/min.'],
      ['authService.logout(token)', 'token: string', 'Promise&lt;void&gt;', 'Invalidates the JWT and destroys the server-side session'],
      ['authService.createUser(data)', 'data: CreateUserDto', 'Promise&lt;User&gt;', 'Creates a new user. Password is hashed with Argon2id before storage. Plain text never stored.'],
      ['authService.changePassword(userId, old, new)', 'userId, oldPw, newPw: string', 'Promise&lt;void&gt;', 'Changes password. Old password verified first. Timing-safe comparison.'],
      ['authService.verifyToken(token)', 'token: string', 'Promise&lt;JwtPayload&gt;', 'Validates JWT signature, expiry, and checks against revocation list'],
      ['requireRole(role)', 'role: RoleName', 'Middleware', 'Express-compatible middleware. Returns 401 if unauthenticated, 403 if insufficient role'],
      ['requireDocTypePermission(dt, action)', 'doctype: string, action: Permission', 'Middleware', 'Checks per-DocType permission for read/write/submit/cancel'],
    ])}

    <h3>JWT Structure</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">json</span><button class="copy-button">Copy</button></div>
      <pre><code>{
  "sub": "user_01HQZXYZ",
  "email": "admin@hospital.in",
  "role": "System Administrator",
  "roleLevel": 5,
  "sessionId": "sess_01HRB...",
  "iat": 1700000000,
  "exp": 1700086400
}
// Signed with HS256 using your app.secret
// Expiry: 24 hours (configurable in app.conf)</code></pre>
    </div>
  `)}

  ${section('dpdp', '15. Privacy & DPDP Compliance (Outbox + PII)', '<a href="/">Home</a> › Storage & Security › Privacy', `
    <p>NANDI provides tools for compliance with India's <strong>Digital Personal Data Protection Act (DPDP) 2023</strong> and general GDPR-style data privacy requirements.</p>

    <h3>PII Field Marking</h3>
    <p>Mark any field as PII in your entity definition:</p>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>fields: [
  { name: 'phone',   type: FieldType.String, pii: true },  // Masked in logs
  { name: 'address', type: FieldType.Text,   pii: true },  // Redacted on erasure
  { name: 'aadhaar', type: FieldType.String, pii: true, pseudonymize: true },
]</code></pre>
    </div>

    <h3>Right to Erasure (DPDP Section 12)</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>import { eraseSubjectData } from '@nandi/privacy/redaction';

// Pseudonymize/mask all PII for a data subject
await eraseSubjectData({
  subjectId: donor.id,
  entity: 'Donor',
  reason: 'DPDP withdrawal of consent',
  requestedBy: ctx.user.id,
});
// → All PII fields replaced with '[ERASED]' or pseudonym tokens
// → Erasure event logged in outbox_events for audit trail
// → Related records (audit_logs) have PII scrubbed, FK integrity maintained</code></pre>
    </div>

    <h3>Outbox Pattern for Reliable Events</h3>
    <p>The Outbox pattern ensures that domain events (like "donor registered", "bag dispatched") are reliably published even if the downstream system is temporarily unavailable:</p>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>import { outbox } from '@nandi/privacy/outbox';

// Publish an event atomically with the main transaction
await db.transaction(async (trx) => {
  const donor = await donorRepo.create(data, { trx });
  await outbox.publish({
    eventType: 'donor.registered',
    payload: { donorId: donor.id, bloodGroup: donor.blood_group },
    trx,  // Same transaction — guaranteed delivery
  });
});</code></pre>
    </div>
  `)}

  ${section('audit', '16. Audit Trail & Time-Travel Queries', '<a href="/">Home</a> › Storage & Security › Audit', `
    <p>NANDI's audit trail records <strong>every change</strong> to every field of every document, with the before/after values, the user who made the change, and a precise timestamp. The time-travel API lets you query what any record looked like at any point in the past.</p>

    <h3>What Gets Audited</h3>
    <ul>
      <li>Every field-level change (before value, after value)</li>
      <li>DocStatus transitions (Draft → Submitted, etc.)</li>
      <li>Workflow state transitions</li>
      <li>Login / logout events</li>
      <li>Permission changes</li>
      <li>Backup creation and restoration</li>
      <li>DPDP erasure requests</li>
    </ul>

    ${methodTable([
      ['auditTrail.getHistory(entity, id)', 'entity: string, id: string', 'Promise&lt;AuditEvent[]&gt;', 'Returns full change history for a record in reverse chronological order'],
      ['auditTrail.getDiff(entity, id, v1, v2)', 'entity, id, v1: number, v2: number', 'Promise&lt;FieldDiff[]&gt;', 'Computes field-by-field diff between two versions of a record'],
      ['auditTrail.asOf(entity, id, timestamp)', 'entity, id: string, timestamp: Date', 'Promise&lt;T&gt;', 'Time-travel: reconstructs the record as it was at a specific timestamp'],
      ['auditTrail.getByUser(userId, range)', 'userId: string, range: DateRange', 'Promise&lt;AuditEvent[]&gt;', 'All changes made by a specific user in a date range. Useful for compliance audits'],
    ])}

    <h3>Time-Travel Query Example</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>import { auditTrail } from '@nandi/audit';

// What did BloodBag BB-2024-001 look like on 1st November 2024?
const historicBag = await auditTrail.asOf(
  'BloodBag',
  'BB-2024-001',
  new Date('2024-11-01T12:00:00Z')
);
console.log(historicBag.workflow_state);
// → 'Screening' (it was not yet 'Cleared' on that date)</code></pre>
    </div>

    ${alert('important', 'Audit records are <strong>append-only</strong>. Even a System Administrator cannot delete audit log entries. The <code>audit_logs</code> table has a DDL trigger that blocks DELETE statements.')}
  `)}

  <div class="page-nav-footer">
    <a href="/entities-ui" class="page-nav-link">
      <span class="page-nav-dir">← Previous</span>
      <span class="page-nav-title">Entities & UI</span>
    </a>
    <a href="/async-realtime" class="page-nav-link" style="text-align:right">
      <span class="page-nav-dir">Next →</span>
      <span class="page-nav-title">Async & Realtime</span>
    </a>
  </div>
</div>`;

  const content = `
<div class="page-hero">
  <div class="page-hero-container">
    <div class="page-hero-content">
      <div class="page-hero-eyebrow">🔒 CHAPTERS 12 – 16 · STORAGE & APPSEC</div>
      <h1 class="page-hero-title">Storage, Auth & Security</h1>
      <p class="page-hero-subtitle">Multi-database architecture with SQLite, PostgreSQL, and MySQL. Keyset seek pagination, connection-time SSRF protection, Formula AST sandbox, 5-tier RBAC, and immutable audit trail.</p>
      <div class="page-hero-actions">
        <a href="#database" class="hero-action-btn hero-action-primary">🗄️ Database Adapters</a>
        <a href="#keyset" class="hero-action-btn hero-action-secondary">⏩ Keyset Pagination</a>
        <a href="#appsec" class="hero-action-btn hero-action-secondary">🛡️ Anti-SSRF Guard</a>
        <a href="#auth-rbac" class="hero-action-btn hero-action-secondary">👥 5-Tier RBAC</a>
        <a href="#audit" class="hero-action-btn hero-action-secondary">📜 Audit Trail</a>
      </div>
    </div>
    <div class="hero-chapter-grid">
      <a href="#database" class="hero-chapter-card">
        <span class="num">12</span>
        <span class="title">Database Adapters</span>
        <span class="desc">SQLite, PostgreSQL, MySQL adapters, keyset seek, streaming</span>
      </a>
      <a href="#appsec" class="hero-chapter-card">
        <span class="num">13</span>
        <span class="title">AppSec & Sandbox</span>
        <span class="desc">Connection-time IP pinning SSRF guard, formula AST limits</span>
      </a>
      <a href="#auth-rbac" class="hero-chapter-card">
        <span class="num">14</span>
        <span class="title">Auth & 5-Tier RBAC</span>
        <span class="desc">Argon2, JWT tokens, DocType & field permissions</span>
      </a>
      <a href="#dpdp" class="hero-chapter-card">
        <span class="num">15</span>
        <span class="title">Privacy & DPDP</span>
        <span class="desc">PII marking, pseudonymization, and transactional outbox</span>
      </a>
      <a href="#audit" class="hero-chapter-card">
        <span class="num">16</span>
        <span class="title">Audit Trail</span>
        <span class="desc">Append-only change history and time-travel asOf queries</span>
      </a>
    </div>
  </div>
</div>
<div class="docs-layout">
  ${sidebar}
  ${main}
  ${toc}
</div>`;

  return pageTemplate({
    title: 'Storage & Security',
    description: 'NANDI Framework Storage & Security — Database adapters, keyset pagination, SSRF guard, Auth+RBAC, DPDP compliance, audit trail with time-travel.',
    activePage: '/storage-security',
    content,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// PAGE 5: ASYNC & REALTIME (Chapters 17–19)
// ─────────────────────────────────────────────────────────────────────────────
function buildAsyncRealtimePage() {
  const sidebar = `
<nav class="docs-sidebar" id="docs-sidebar">
  <div class="sidebar-group">
    <div class="sidebar-title">Async & Realtime</div>
    <a href="#jobs" class="sidebar-link"><span class="sidebar-num">17</span> Jobs & Cron</a>
    <a href="#websockets" class="sidebar-link"><span class="sidebar-num">18</span> WebSockets & PubSub</a>
    <a href="#search" class="sidebar-link"><span class="sidebar-num">19</span> Universal Search</a>
  </div>
  <div class="sidebar-group">
    <div class="sidebar-title">Navigation</div>
    <a href="/storage-security" class="sidebar-link">← Storage & Security</a>
    <a href="/data-tools" class="sidebar-link">Data & Tools →</a>
  </div>
</nav>`;

  const toc = `
<aside class="docs-toc">
  <div class="toc-title">On this page</div>
  <a href="#jobs" class="toc-link">17. Jobs & Cron</a>
  <a href="#job-define" class="toc-link toc-h3">Defining a Job</a>
  <a href="#cron" class="toc-link toc-h3">Cron Scheduler</a>
  <a href="#websockets" class="toc-link">18. WebSockets</a>
  <a href="#ws-rooms" class="toc-link toc-h3">Rooms & PubSub</a>
  <a href="#ws-client" class="toc-link toc-h3">Client API</a>
  <a href="#search" class="toc-link">19. Universal Search</a>
  <a href="#fts5" class="toc-link toc-h3">FTS5 Index</a>
  <a href="#search-api" class="toc-link toc-h3">Search API</a>
</aside>`;

  const main = `
<div class="docs-main">
  ${section('jobs', '17. Async Jobs & Cron Scheduler', '<a href="/">Home</a> › Async & Realtime › Jobs', `
    <p>NANDI includes a <strong>persistent async job queue</strong> backed by SQLite and a <strong>cron scheduler</strong> for recurring tasks. No Redis or external message broker required.</p>

    <h3 id="job-define">Defining a Job</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>import { defineJob, jobQueue } from '@nandi/jobs';

// 1. Define the job handler
const SendDonorReport = defineJob({
  name: 'SendDonorReport',
  concurrency: 2,     // Max 2 parallel executions
  retries: 3,         // Retry up to 3 times on failure
  retryDelay: 60_000, // 1 minute between retries

  async execute(payload: { donorId: string; reportType: string }) {
    const donor = await donorRepo.findById(payload.donorId);
    const pdf = await pdfGenerator.render('DonorCard', { donor });
    await emailService.send({
      to: donor.email,
      subject: 'Your Donation Report',
      attachments: [{ filename: 'report.pdf', content: pdf }],
    });
  },
});

// 2. Enqueue the job
await jobQueue.enqueue('SendDonorReport', {
  donorId: 'donor_01HQ...',
  reportType: 'full',
  delay: 5000,          // Start after 5 seconds (optional)
  priority: 10,         // Higher number = higher priority
});</code></pre>
    </div>

    <h3>Job Queue API</h3>
    ${methodTable([
      ['jobQueue.enqueue(name, payload)', 'name: string, payload: object, options?: EnqueueOptions', 'Promise&lt;Job&gt;', 'Add a job to the queue. Returns the job record immediately'],
      ['jobQueue.getById(jobId)', 'jobId: string', 'Promise&lt;Job&gt;', 'Fetch the current status of a job'],
      ['jobQueue.cancel(jobId)', 'jobId: string', 'Promise&lt;void&gt;', 'Cancel a pending (not yet started) job'],
      ['jobQueue.retry(jobId)', 'jobId: string', 'Promise&lt;void&gt;', 'Manually retry a failed job immediately'],
      ['jobQueue.list(filters)', 'filters: JobFilters', 'Promise&lt;Job[]&gt;', 'List jobs by status (pending/running/done/failed), date, and job type'],
      ['jobQueue.flush()', '—', 'Promise&lt;void&gt;', 'Clear all completed and failed jobs older than 7 days (maintenance)'],
    ])}

    <h3 id="cron">Cron Scheduler</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>import { cron } from '@nandi/jobs/cron';

// Run every day at 6:00 AM IST
cron.schedule('0 6 * * *', 'DailyBloodInventoryReport', async () => {
  const inventory = await bloodBagRepo.find({ status: 1, workflow_state: 'Cleared' });
  await reportService.generateInventoryReport(inventory);
  console.log(\`[CRON] Inventory report generated: \${inventory.length} bags\`);
});

// Run every hour
cron.schedule('0 * * * *', 'HourlyExpiryCheck', async () => {
  const expiringSoon = await bloodBagRepo.find({
    expiry_before: new Date(Date.now() + 24 * 60 * 60 * 1000),
    workflow_state: 'Cleared',
  });
  if (expiringSoon.length > 0) {
    await wsHub.publish('alerts', { event: 'bags.expiring', count: expiringSoon.length });
  }
});

// Start all scheduled cron jobs
await cron.start();</code></pre>
    </div>

    ${alert('tip', 'Cron jobs are fault-tolerant. If the server restarts mid-run, NANDI detects the interrupted job on startup and re-queues it. You can view cron job history in Studio at <code>/studio/jobs</code>.')}
  `)}

  ${section('websockets', '18. WebSockets & PubSub Hub', '<a href="/">Home</a> › Async & Realtime › WebSockets', `
    <p>NANDI's <strong>WebSocket Hub</strong> (<code>core/realtime/</code>) provides a built-in pub/sub messaging layer using Node.js native <code>ws</code> module. No Socket.io required.</p>

    <h3 id="ws-rooms">Rooms & Publishing (Server Side)</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>import { wsHub } from '@nandi/realtime';

// Publish to all clients in a room
wsHub.publish('blood-bank', {
  event: 'bag.dispatched',
  bagId: 'BB-2024-001',
  bloodGroup: 'O+',
  ward: 'ICU-3',
});

// Publish to a specific user's socket
wsHub.publishToUser('user_01HQ...', {
  event: 'notification',
  message: 'Your donation report is ready',
  link: '/studio/Donor/donor_01HQ.../report',
});

// Broadcast system-wide alert
wsHub.broadcast({
  event: 'system.maintenance',
  message: 'Server will restart in 5 minutes',
  level: 'warning',
});</code></pre>
    </div>

    <h3 id="ws-client">Client-Side Connection</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">javascript</span><button class="copy-button">Copy</button></div>
      <pre><code>// Client-side WebSocket connection (browser)
const ws = new WebSocket('ws://localhost:8090/ws');

ws.addEventListener('open', () => {
  // Authenticate with JWT token
  ws.send(JSON.stringify({
    type: 'auth',
    token: localStorage.getItem('nandi_token'),
  }));

  // Subscribe to a room
  ws.send(JSON.stringify({
    type: 'subscribe',
    room: 'blood-bank',
  }));
});

ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);

  if (msg.event === 'bag.dispatched') {
    showNotification(\`Blood bag \${msg.bagId} dispatched to \${msg.ward}\`);
    refreshInventoryTable();
  }
});</code></pre>
    </div>

    <h3>WebSocket Hub API (Server)</h3>
    ${methodTable([
      ['wsHub.publish(room, payload)', 'room: string, payload: object', 'void', 'Send message to all authenticated clients subscribed to a room'],
      ['wsHub.publishToUser(userId, payload)', 'userId: string, payload: object', 'void', 'Send message to a specific user (all their connected sockets)'],
      ['wsHub.broadcast(payload)', 'payload: object', 'void', 'Send to all connected, authenticated clients'],
      ['wsHub.getRoom(name)', 'name: string', 'Room', 'Get room info (subscriber count, last activity)'],
      ['wsHub.getRooms()', '—', 'Room[]', 'List all active rooms'],
      ['wsHub.getConnectedUsers()', '—', 'ConnectedUser[]', 'List all currently connected authenticated users'],
      ['wsHub.kick(userId)', 'userId: string', 'void', 'Forcefully disconnect all sockets for a user (for bans/security incidents)'],
    ])}
  `)}

  ${section('search', '19. Universal Search & FTS5', '<a href="/">Home</a> › Async & Realtime › Search', `
    <p>NANDI's <strong>Universal Search</strong> uses SQLite FTS5 (Full-Text Search 5) to provide instant, ranked, snippet-enabled search across all entities simultaneously. No Elasticsearch, no Meilisearch — just SQLite.</p>

    <h3 id="fts5">Setting Up FTS5 Index</h3>
    <p>Enable full-text search for an entity by setting <code>searchable: true</code> in the entity definition and specifying which fields to index:</p>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>export const DonorEntity = defineEntity({
  name: 'Donor',
  searchable: true,       // Enable FTS5 index
  searchFields: [
    { field: 'full_name',  weight: 10 },   // Higher weight = more relevant
    { field: 'donor_id',   weight: 8  },
    { field: 'blood_group', weight: 5 },
    { field: 'notes',      weight: 1  },
  ],
  // ...
});</code></pre>
    </div>

    <h3 id="search-api">Search API</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>import { search } from '@nandi/search';

// Multi-entity search
const results = await search({
  query: 'Rajan O positive',
  entities: ['Donor', 'Recipient', 'BloodBag'],
  limit: 10,
  includeSnippets: true,   // Return highlighted snippets
});

// results[0]:
// {
//   entity: 'Donor',
//   id: 'donor_01HQ...',
//   score: 0.94,
//   titleField: 'Rajan Mehta',
//   snippet: '...Blood group: &lt;mark&gt;O+&lt;/mark&gt; — &lt;mark&gt;positive&lt;/mark&gt; donor...',
//   link: '/studio/Donor/donor_01HQ...',
// }

// Single-entity search with filters
const donorResults = await search({
  query: 'thalassemia carrier',
  entities: ['Donor'],
  filters: { status: 1, blood_group: 'O+' },
  limit: 20,
});</code></pre>
    </div>

    ${methodTable([
      ['search(options)', 'options: SearchOptions', 'Promise&lt;SearchResult[]&gt;', 'Multi-entity ranked FTS5 search with BM25 scoring'],
      ['searchIndex.rebuild(entity)', 'entity: string', 'Promise&lt;void&gt;', 'Rebuild the FTS5 index for an entity (after bulk imports)'],
      ['searchIndex.add(entity, record)', 'entity: string, record: T', 'void', 'Add a single record to the search index (called automatically on create/update)'],
      ['searchIndex.remove(entity, id)', 'entity: string, id: string', 'void', 'Remove a record from the search index (called automatically on delete)'],
      ['searchIndex.getStats()', '—', 'IndexStats', 'Returns index size, last rebuild time, and entity coverage'],
    ])}

    <h3>REST Endpoint</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">bash</span><button class="copy-button">Copy</button></div>
      <pre><code>GET /api/v1/search?q=Rajan+O+positive&entities=Donor,Recipient&limit=10

# Response:
{
  "query": "Rajan O positive",
  "took_ms": 3,
  "total": 4,
  "results": [
    {
      "entity": "Donor",
      "id": "donor_01HQ...",
      "score": 0.94,
      "title": "Rajan Mehta",
      "snippet": "...Blood group: &lt;mark&gt;O+&lt;/mark&gt;..."
    }
  ]
}</code></pre>
    </div>
  `)}

  <div class="page-nav-footer">
    <a href="/storage-security" class="page-nav-link">
      <span class="page-nav-dir">← Previous</span>
      <span class="page-nav-title">Storage & Security</span>
    </a>
    <a href="/data-tools" class="page-nav-link" style="text-align:right">
      <span class="page-nav-dir">Next →</span>
      <span class="page-nav-title">Data & Tools</span>
    </a>
  </div>
</div>`;

  const content = `
<div class="page-hero">
  <div class="page-hero-container">
    <div class="page-hero-content">
      <div class="page-hero-eyebrow">⚡ CHAPTERS 17 – 19 · ASYNC & REALTIME</div>
      <h1 class="page-hero-title">Async Jobs & Real-Time Engine</h1>
      <p class="page-hero-subtitle">Persistent in-database task queue with concurrency control, fault-tolerant cron scheduler, low-latency WebSocket pub/sub hub, and SQLite FTS5 universal search with BM25 ranking.</p>
      <div class="page-hero-actions">
        <a href="#jobs" class="hero-action-btn hero-action-primary">⚡ Task Queue & Cron</a>
        <a href="#websockets" class="hero-action-btn hero-action-secondary">📡 WebSocket Hub</a>
        <a href="#search" class="hero-action-btn hero-action-secondary">🔍 FTS5 Universal Search</a>
        <a href="http://localhost:8090/studio" target="_blank" class="hero-action-btn hero-action-secondary">🧪 View Jobs in Studio ↗</a>
      </div>
    </div>
    <div class="hero-chapter-grid">
      <a href="#jobs" class="hero-chapter-card">
        <span class="num">17</span>
        <span class="title">Jobs & Cron</span>
        <span class="desc">Persistent task queue, concurrency control, cron scheduler</span>
      </a>
      <a href="#websockets" class="hero-chapter-card">
        <span class="num">18</span>
        <span class="title">WebSockets & PubSub</span>
        <span class="desc">Low-latency live messaging, room isolation, user channels</span>
      </a>
      <a href="#search" class="hero-chapter-card">
        <span class="num">19</span>
        <span class="title">Universal Search</span>
        <span class="desc">SQLite FTS5 multi-table search, BM25 scoring, snippets</span>
      </a>
    </div>
  </div>
</div>
<div class="docs-layout">
  ${sidebar}
  ${main}
  ${toc}
</div>`;

  return pageTemplate({
    title: 'Async & Realtime',
    description: 'NANDI Framework Async & Realtime — Job queue, cron scheduler, WebSocket pub/sub, Universal Search with SQLite FTS5.',
    activePage: '/async-realtime',
    content,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// PAGE 6: DATA & TOOLS (Chapters 20–23)
// ─────────────────────────────────────────────────────────────────────────────
function buildDataToolsPage() {
  const sidebar = `
<nav class="docs-sidebar" id="docs-sidebar">
  <div class="sidebar-group">
    <div class="sidebar-title">Data & Tools</div>
    <a href="#tenancy" class="sidebar-link"><span class="sidebar-num">20</span> Multi-Tenancy & i18n</a>
    <a href="#backup" class="sidebar-link"><span class="sidebar-num">21</span> Backup & Restore</a>
    <a href="#testing" class="sidebar-link"><span class="sidebar-num">22</span> Testing Sandbox</a>
    <a href="#filestorage" class="sidebar-link"><span class="sidebar-num">23</span> File Storage</a>
  </div>
  <div class="sidebar-group">
    <div class="sidebar-title">Navigation</div>
    <a href="/async-realtime" class="sidebar-link">← Async & Realtime</a>
    <a href="/reports-ai" class="sidebar-link">Reports & AI →</a>
  </div>
</nav>`;

  const toc = `
<aside class="docs-toc">
  <div class="toc-title">On this page</div>
  <a href="#tenancy" class="toc-link">20. Multi-Tenancy</a>
  <a href="#row-isolation" class="toc-link toc-h3">Row-Level Isolation</a>
  <a href="#i18n" class="toc-link toc-h3">i18n Translations</a>
  <a href="#backup" class="toc-link">21. Backup & Restore</a>
  <a href="#testing" class="toc-link">22. Testing Sandbox</a>
  <a href="#filestorage" class="toc-link">23. File Storage</a>
</aside>`;

  const main = `
<div class="docs-main">
  ${section('tenancy', '20. Multi-Tenancy & i18n', '<a href="/">Home</a> › Data & Tools › Multi-Tenancy', `
    <p>NANDI supports <strong>multi-tenancy</strong> using row-level isolation — all tenants share one database but every query is automatically scoped to the current tenant. No separate databases, no complex schema duplication.</p>

    <h3 id="row-isolation">Row-Level Isolation</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>// In app.conf, enable multi-tenancy:
// [app]
// multi_tenant = true

// In your entity definition:
export const BloodBagEntity = defineEntity({
  name: 'BloodBag',
  multiTenantEnabled: true,  // Adds tenant_id column automatically
  // ...
});

// In your middleware, set the tenant context:
app.use((req, res, next) => {
  const tenant = req.hostname.split('.')[0]; // e.g., 'hospital-a'
  req.tenantId = tenant;
  next();
});

// In your routes — tenant is scoped AUTOMATICALLY:
const bags = await bloodBagRepo.find(
  { status: 1 },
  { tenantId: req.tenantId }
);
// SQL: SELECT * FROM blood_bag WHERE tenant_id = 'hospital-a' AND status = 1
// The tenant_id filter is NEVER forgettable — it is injected by BaseRepository</code></pre>
    </div>

    <h3 id="i18n">Internationalization (i18n)</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>import { t } from '@nandi/i18n';

// In route handler
const label = t('donor.blood_group', req.locale);
// → 'Blood Group' (en) | 'रक्त समूह' (hi) | 'రక్త సమూహం' (te)

// Translation files (JSON, per locale):
// locales/en.json: { "donor.blood_group": "Blood Group" }
// locales/hi.json: { "donor.blood_group": "..." }

// Studio UI auto-translates labels using the user's browser locale.</code></pre>
    </div>

    <h3>Multi-Tenant API</h3>
    ${methodTable([
      ['tenancy.createTenant(data)', 'data: TenantConfig', 'Promise&lt;Tenant&gt;', 'Provision a new tenant. Sets up row-level isolation for all entities'],
      ['tenancy.getTenant(id)', 'id: string', 'Promise&lt;Tenant&gt;', 'Fetch tenant configuration'],
      ['tenancy.listTenants()', '—', 'Promise&lt;Tenant[]&gt;', 'List all tenants (System Administrator only)'],
      ['tenancy.suspendTenant(id)', 'id: string', 'Promise&lt;void&gt;', 'Suspend a tenant (blocks all logins for that tenant)'],
      ['tenancy.exportTenantData(id)', 'id: string', 'Promise&lt;Buffer&gt;', 'Export all data for a tenant as a ZIP of CSVs (for DPDP data portability)'],
    ])}
  `)}

  ${section('backup', '21. Backup, Restore & CSV Export', '<a href="/">Home</a> › Data & Tools › Backup', `
    <p>NANDI provides one-click backup to a timestamped SQLite file plus CSV export of all entity tables. Restores are atomic — the current database is replaced only after verifying the backup is valid.</p>

    <h3>Backup via CLI</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">bash</span><button class="copy-button">Copy</button></div>
      <pre><code># Create a full backup (SQLite + CSV of all tables)
nandi db:backup
# → Backup created: backups/2024-11-15T09-30-00_bloodbank.db
# → CSV exports:    backups/2024-11-15T09-30-00_csv/

# Restore from a backup
nandi db:restore backups/2024-11-15T09-30-00_bloodbank.db

# List available backups
nandi db:backup:list</code></pre>
    </div>

    <h3>Backup via API (Studio)</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>import { backup } from '@nandi/backup';

// Trigger backup programmatically (e.g., from a cron job)
const result = await backup.create({
  label: 'Pre-deployment backup',
  includeCSV: true,
  compress: true,        // gzip the backup file
});
console.log(result.path);
// → 'backups/2024-11-15T09-30-00_bloodbank.db.gz'

// Verify a backup is not corrupted
const isValid = await backup.verify(result.path);
// → true (runs SQLite PRAGMA integrity_check)

// Schedule automatic daily backups
cron.schedule('0 2 * * *', 'DailyBackup', async () => {
  await backup.create({ label: 'Automatic daily backup', compress: true });
});</code></pre>
    </div>

    ${methodTable([
      ['backup.create(options)', 'options: BackupOptions', 'Promise&lt;BackupResult&gt;', 'Creates a full SQLite backup + optional CSV export'],
      ['backup.restore(path)', 'path: string', 'Promise&lt;void&gt;', 'Restores from a backup file. Verifies integrity before replacing live DB'],
      ['backup.verify(path)', 'path: string', 'Promise&lt;boolean&gt;', 'Runs PRAGMA integrity_check on the backup without restoring it'],
      ['backup.list()', '—', 'Promise&lt;BackupMeta[]&gt;', 'List all available backups with metadata (size, date, label)'],
      ['backup.exportCSV(entity, options)', 'entity: string, options?: ExportOptions', 'Promise&lt;string&gt;', 'Export a single entity table as CSV. Returns file path.'],
      ['backup.importCSV(entity, file)', 'entity: string, file: string', 'Promise&lt;ImportResult&gt;', 'Bulk import records from a CSV file with validation and duplicate detection'],
    ])}
  `)}

  ${section('testing', '22. Testing Sandbox', '<a href="/">Home</a> › Data & Tools › Testing', `
    <p>The <strong>Testing Sandbox</strong> provides an isolated, in-memory SQLite database for running tests without affecting your development or production data.</p>

    <h3>Setting Up Tests</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>import { createTestSandbox, seedFakeData } from '@nandi/testing';

// Create an isolated sandbox for a test suite
const sandbox = await createTestSandbox({
  entities: ['Donor', 'BloodBag', 'Recipient'],
  seedCount: 50,    // Auto-generate 50 fake records per entity
});

// Get pre-seeded repositories
const { donorRepo, bloodBagRepo } = sandbox.repos;

// Run your tests
const donors = await donorRepo.find({ blood_group: 'O+' }, { limit: 10 });
expect(donors.length).toBeLessThanOrEqual(10);

// Clean up after tests
await sandbox.destroy();</code></pre>
    </div>

    <h3>Fake Data Generation</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>import { fake } from '@nandi/testing/fake';

// Generate fake data conforming to field types
const fakeDonor = fake('Donor', {
  blood_group: 'O+',   // Override specific fields
  status: 0,           // All others auto-generated
});
// fakeDonor.full_name → 'Ananya Sharma' (realistic Indian name)
// fakeDonor.dob → '1990-03-15' (valid date, age 18–65)
// fakeDonor.hemoglobin → '13.5' (valid clinical range)
// fakeDonor.weight_kg → '68.0'</code></pre>
    </div>

    ${methodTable([
      ['createTestSandbox(config)', 'config: SandboxConfig', 'Promise&lt;Sandbox&gt;', 'Creates an isolated in-memory SQLite database with all entities migrated and seeded'],
      ['sandbox.repos', '—', 'Record&lt;string, BaseRepository&gt;', 'Pre-configured repositories connected to the sandbox database'],
      ['sandbox.db', '—', 'Database', 'Direct access to the raw SQLite connection for complex test setup'],
      ['sandbox.destroy()', '—', 'Promise&lt;void&gt;', 'Tears down the in-memory database and releases all resources'],
      ['fake(entity, overrides?)', 'entity: string, overrides?: Partial&lt;T&gt;', 'T', 'Generate a single fake record conforming to entity field types and constraints'],
      ['seedFakeData(sandbox, entity, count)', 'sandbox, entity: string, count: number', 'Promise&lt;T[]&gt;', 'Insert n fake records into the sandbox and return them'],
    ])}

    ${alert('tip', 'Run tests with <code>nandi test --sandbox</code> to automatically use an isolated in-memory database. No test data ever touches your development database.')}
  `)}

  ${section('filestorage', '23. File Storage (S3-Compatible)', '<a href="/">Home</a> › Data & Tools › File Storage', `
    <p>NANDI's file storage module provides S3-compatible file upload, storage, and serving with security validation, MIME type checking, and virus scan hooks.</p>

    <h3>File Upload</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>import { storage } from '@nandi/storage';

// Upload a file (multipart from browser, or Buffer from server)
const file = await storage.upload({
  file: req.file.buffer,
  filename: 'consent-form.pdf',
  mimeType: 'application/pdf',
  entity: 'Donor',
  entityId: donor.id,
  field: 'consent_document',
  uploadedBy: ctx.user.id,
  public: false,          // Private file — requires auth to download
});
// file.path → 'uploads/Donor/donor_01HQ/consent-form_1700000000.pdf'
// file.url  → '/api/v1/files/f_01HQX...' (signed URL with expiry)</code></pre>
    </div>

    ${methodTable([
      ['storage.upload(options)', 'options: UploadOptions', 'Promise&lt;FileRecord&gt;', 'Upload a file. Validates MIME type, size limit, and entity attachment policy'],
      ['storage.download(fileId, ctx)', 'fileId: string, ctx: RequestContext', 'Promise&lt;Buffer&gt;', 'Download a file. Enforces access control based on entity permissions'],
      ['storage.delete(fileId, ctx)', 'fileId: string, ctx: RequestContext', 'Promise&lt;void&gt;', 'Delete a file and its entity attachment record'],
      ['storage.getSignedUrl(fileId)', 'fileId: string, expiresIn?: number', 'string', 'Generate a time-limited signed download URL (default: 1 hour)'],
      ['storage.list(entity, entityId)', 'entity: string, entityId: string', 'Promise&lt;FileRecord[]&gt;', 'List all files attached to a specific entity record'],
      ['storage.setAdapter(adapter)', 'adapter: StorageAdapter', 'void', 'Switch storage backend: local disk (default), S3, GCS, or Azure Blob'],
    ])}

    <h3>Storage Adapters</h3>
    <div class="table-wrapper">
    <table class="ref-table">
      <thead><tr><th>Adapter</th><th>Configuration</th><th>When to Use</th></tr></thead>
      <tbody>
        <tr><td><code>LocalDiskAdapter</code></td><td>path: string (local directory)</td><td>Development, single-server production</td></tr>
        <tr><td><code>S3Adapter</code></td><td>bucket, region, access key, secret</td><td>AWS production deployments</td></tr>
        <tr><td><code>GCSAdapter</code></td><td>bucket, project ID, service account</td><td>Google Cloud deployments</td></tr>
        <tr><td><code>AzureBlobAdapter</code></td><td>account name, container, key</td><td>Azure deployments</td></tr>
      </tbody>
    </table>
    </div>
  `)}

  <div class="page-nav-footer">
    <a href="/async-realtime" class="page-nav-link">
      <span class="page-nav-dir">← Previous</span>
      <span class="page-nav-title">Async & Realtime</span>
    </a>
    <a href="/reports-ai" class="page-nav-link" style="text-align:right">
      <span class="page-nav-dir">Next →</span>
      <span class="page-nav-title">Reports & AI</span>
    </a>
  </div>
</div>`;

  const content = `
<div class="page-hero">
  <div class="page-hero-container">
    <div class="page-hero-content">
      <div class="page-hero-eyebrow">🗄️ CHAPTERS 20 – 23 · DATA & DEVOPS</div>
      <h1 class="page-hero-title">Data Management & Tools</h1>
      <p class="page-hero-subtitle">Row-level multi-tenancy, internationalization (i18n), atomic database backup and restore, CSV bulk tools, test sandboxing with realistic data, and S3-compatible storage.</p>
      <div class="page-hero-actions">
        <a href="#tenancy" class="hero-action-btn hero-action-primary">🏢 Multi-Tenancy</a>
        <a href="#backup" class="hero-action-btn hero-action-secondary">💾 Backup & Restore</a>
        <a href="#testing" class="hero-action-btn hero-action-secondary">🧪 Testing Sandbox</a>
        <a href="#filestorage" class="hero-action-btn hero-action-secondary">📁 File Storage</a>
      </div>
    </div>
    <div class="hero-chapter-grid">
      <a href="#tenancy" class="hero-chapter-card">
        <span class="num">20</span>
        <span class="title">Multi-Tenancy & i18n</span>
        <span class="desc">Row isolation, tenant query scoping, multilingual labels</span>
      </a>
      <a href="#backup" class="hero-chapter-card">
        <span class="num">21</span>
        <span class="title">Backup & Restore</span>
        <span class="desc">Atomic SQLite backups, CSV dumps, integrity checks</span>
      </a>
      <a href="#testing" class="hero-chapter-card">
        <span class="num">22</span>
        <span class="title">Testing Sandbox</span>
        <span class="desc">In-memory isolated DB with realistic fake data generators</span>
      </a>
      <a href="#filestorage" class="hero-chapter-card">
        <span class="num">23</span>
        <span class="title">File Storage</span>
        <span class="desc">Multipart uploads, signed URLs, S3/GCS/local adapters</span>
      </a>
    </div>
  </div>
</div>
<div class="docs-layout">
  ${sidebar}
  ${main}
  ${toc}
</div>`;

  return pageTemplate({
    title: 'Data & Tools',
    description: 'NANDI Framework Data & Tools — Multi-tenancy, i18n, backup/restore, CSV export, Testing Sandbox, S3-compatible file storage.',
    activePage: '/data-tools',
    content,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// PAGE 7: REPORTS & AI (Chapters 24–28)
// ─────────────────────────────────────────────────────────────────────────────
function buildReportsAIPage() {
  const sidebar = `
<nav class="docs-sidebar" id="docs-sidebar">
  <div class="sidebar-group">
    <div class="sidebar-title">Reports & AI</div>
    <a href="#print" class="sidebar-link"><span class="sidebar-num">24</span> Print Formats</a>
    <a href="#reports" class="sidebar-link"><span class="sidebar-num">25</span> Reports & Analytics</a>
    <a href="#mcp" class="sidebar-link"><span class="sidebar-num">26</span> MCP AI Server</a>
    <a href="#bloodbank" class="sidebar-link"><span class="sidebar-num">27</span> Blood Bank Case Study</a>
    <a href="#api-ref" class="sidebar-link"><span class="sidebar-num">28</span> REST API Reference</a>
  </div>
  <div class="sidebar-group">
    <div class="sidebar-title">Navigation</div>
    <a href="/data-tools" class="sidebar-link">← Data & Tools</a>
    <a href="/" class="sidebar-link">↑ Home</a>
  </div>
</nav>`;

  const toc = `
<aside class="docs-toc">
  <div class="toc-title">On this page</div>
  <a href="#print" class="toc-link">24. Print Formats</a>
  <a href="#print-template" class="toc-link toc-h3">Template Syntax</a>
  <a href="#reports" class="toc-link">25. Reports & Analytics</a>
  <a href="#pivot" class="toc-link toc-h3">Pivot Tables</a>
  <a href="#mcp" class="toc-link">26. MCP AI Server</a>
  <a href="#mcp-tools" class="toc-link toc-h3">Available Tools</a>
  <a href="#bloodbank" class="toc-link">27. Blood Bank Case Study</a>
  <a href="#bb-entities" class="toc-link toc-h3">Entities</a>
  <a href="#api-ref" class="toc-link">28. REST API Reference</a>
</aside>`;

  const main = `
<div class="docs-main">
  ${section('print', '24. Print Formats', '<a href="/">Home</a> › Reports & AI › Print Formats', `
    <p>NANDI's <strong>Print Format</strong> system lets you create PDF and HTML output templates for any entity. Templates use a Jinja2-inspired syntax with NANDI's built-in helpers.</p>

    <h3 id="print-template">Template Syntax</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">html</span><button class="copy-button">Copy</button></div>
      <pre><code>&lt;!-- templates/DonorCard.html --&gt;
&lt;html&gt;
&lt;body&gt;
  &lt;div class="card"&gt;
    &lt;h1&gt;{{ doc.full_name }}&lt;/h1&gt;
    &lt;p&gt;Donor ID: {{ doc.donor_id }}&lt;/p&gt;
    &lt;p&gt;Blood Group: &lt;strong&gt;{{ doc.blood_group }}&lt;/strong&gt;&lt;/p&gt;
    &lt;p&gt;Date of Birth: {{ doc.dob | date('DD MMM YYYY') }}&lt;/p&gt;
    &lt;p&gt;Last Donation: {{ doc.last_donation_at | date('DD MMM YYYY') | default('Never') }}&lt;/p&gt;

    &lt;!-- Loop over linked records --&gt;
    {% for bag in doc.blood_bags %}
    &lt;div class="bag-row"&gt;
      Bag {{ bag.bag_number }} — {{ bag.collected_on | date }} — {{ bag.workflow_state }}
    &lt;/div&gt;
    {% endfor %}

    &lt;p&gt;Licensed Authority: {{ settings.licensed_authority }}&lt;/p&gt;
    &lt;p class="print-date"&gt;Printed: {{ now | date('DD MMM YYYY HH:mm') }}&lt;/p&gt;
  &lt;/div&gt;
&lt;/body&gt;
&lt;/html&gt;</code></pre>
    </div>

    <h3>Print Format API</h3>
    ${methodTable([
      ['printFormat.render(template, docId)', 'template: string, docId: string', 'Promise&lt;string&gt;', 'Render a print format template as an HTML string'],
      ['printFormat.toPDF(template, docId)', 'template: string, docId: string', 'Promise&lt;Buffer&gt;', 'Render and convert to PDF (uses Chromium headless via Puppeteer if available, else wkhtmltopdf)'],
      ['printFormat.list()', '—', 'PrintFormat[]', 'List all available print format templates'],
    ])}

    <h3>REST Endpoint</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">bash</span><button class="copy-button">Copy</button></div>
      <pre><code># Get HTML print output
GET /api/v1/print/DonorCard/donor_01HQ...

# Get PDF binary
GET /api/v1/print/DonorCard/donor_01HQ...?format=pdf

# Studio shortcut
GET /studio/print/DonorCard/donor_01HQ...</code></pre>
    </div>
  `)}

  ${section('reports', '25. Reports & Analytics', '<a href="/">Home</a> › Reports & AI › Reports', `
    <p>NANDI's <strong>Reports</strong> module provides SQL-backed analytics with pivot table support, chart data, and CSV/Excel export. No BI tool required for most use cases.</p>

    <h3>Defining a Report</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>import { defineReport } from '@nandi/reports';

export const BloodInventoryReport = defineReport({
  name: 'Blood Inventory by Group',
  description: 'Current stock levels grouped by ABO+Rh blood group',
  entity: 'BloodBag',

  // Raw SQL (with parameterized filters)
  sql: \`
    SELECT
      blood_group,
      COUNT(*) as total_bags,
      SUM(CASE WHEN workflow_state = 'Cleared' THEN 1 ELSE 0 END) as available,
      SUM(CASE WHEN workflow_state = 'Dispatched' THEN 1 ELSE 0 END) as in_use,
      SUM(CASE WHEN expiry_date < date('now') THEN 1 ELSE 0 END) as expired
    FROM blood_bag
    WHERE status = 1
      AND (:from_date IS NULL OR collected_on >= :from_date)
      AND (:to_date IS NULL OR collected_on <= :to_date)
    GROUP BY blood_group
    ORDER BY blood_group
  \`,

  parameters: [
    { name: 'from_date', type: 'date', label: 'From Date' },
    { name: 'to_date',   type: 'date', label: 'To Date'   },
  ],

  // Chart configuration
  chart: {
    type: 'bar',
    x: 'blood_group',
    y: ['available', 'in_use', 'expired'],
    colors: ['#10b981', '#f59e0b', '#ef4444'],
  },
});</code></pre>
    </div>

    <h3 id="pivot">Pivot Table Support</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">typescript</span><button class="copy-button">Copy</button></div>
      <pre><code>const pivotData = await report.pivot({
  rows: ['blood_group'],
  columns: ['workflow_state'],
  values: 'count(*)',
  aggregation: 'SUM',
});
// Returns a matrix:
// blood_group | Collected | Screening | Cleared | Dispatched | Transfused
// O+          |    12     |     3     |   45    |     8      |    120
// O-          |     2     |     1     |    8    |     2      |     34
// ...</code></pre>
    </div>
  `)}

  ${section('mcp', '26. MCP AI Server', '<a href="/">Home</a> › Reports & AI › MCP', `
    <p>NANDI includes a built-in <strong>Model Context Protocol (MCP) Server</strong> that exposes your application data as AI-callable tools. This lets Gemini, Claude, GPT-4, or any MCP-compatible AI assistant query and interact with your data using natural language.</p>

    <h3>Enabling the MCP Server</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">toml</span><button class="copy-button">Copy</button></div>
      <pre><code># In app.conf
[mcp]
enabled = true
port = 9000
auth_required = true   # Require API key for MCP connections</code></pre>
    </div>

    <h3 id="mcp-tools">Auto-Generated MCP Tools</h3>
    <p>For each entity, NANDI auto-generates the following MCP tools that AI assistants can call:</p>
    <div class="table-wrapper">
    <table class="ref-table">
      <thead><tr><th>Tool Name Pattern</th><th>Description</th><th>Example AI Prompt</th></tr></thead>
      <tbody>
        <tr><td><code>list_{entity}</code></td><td>Search and list records with filters</td><td>"Show me all O+ donors registered this month"</td></tr>
        <tr><td><code>get_{entity}</code></td><td>Get a single record by ID</td><td>"Fetch details for donor ID DON-2024-001"</td></tr>
        <tr><td><code>create_{entity}</code></td><td>Create a new record</td><td>"Register a new donor: Rahul Sharma, O+, born 1990-05-10"</td></tr>
        <tr><td><code>run_report</code></td><td>Execute a named report with parameters</td><td>"Run Blood Inventory Report for November 2024"</td></tr>
        <tr><td><code>search</code></td><td>Full-text search across all entities</td><td>"Find everything related to 'thalassemia B negative'"</td></tr>
        <tr><td><code>get_workflow_state</code></td><td>Get current workflow state of a document</td><td>"What is the current status of blood bag BB-2024-001?"</td></tr>
        <tr><td><code>transition_workflow</code></td><td>Trigger a workflow transition (with RBAC)</td><td>"Clear blood bag BB-2024-001 for use"</td></tr>
      </tbody>
    </table>
    </div>

    <h3>Connecting Claude Desktop to NANDI</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">json</span><button class="copy-button">Copy</button></div>
      <pre><code>// Claude Desktop config (~/.config/claude/claude_desktop_config.json)
{
  "mcpServers": {
    "nandi-blood-bank": {
      "url": "http://localhost:9000/mcp",
      "apiKey": "your-mcp-api-key"
    }
  }
}</code></pre>
    </div>
  `)}

  ${section('bloodbank', '27. Blood Bank Case Study', '<a href="/">Home</a> › Reports & AI › Case Study', `
    <p>The <strong>NANDI Blood Bank</strong> application is the reference implementation of NANDI for healthcare. It is a fully functional blood bank management system running on port 8090.</p>

    <h3 id="bb-entities">12 Clinical Entities</h3>
    <div class="table-wrapper">
    <table class="ref-table">
      <thead><tr><th>Entity</th><th>Purpose</th><th>Key Fields</th></tr></thead>
      <tbody>
        <tr><td><strong>Donor</strong></td><td>Blood donor registration and eligibility</td><td>blood_group, hemoglobin, weight_kg, dob, DocStatus</td></tr>
        <tr><td><strong>DonationSession</strong></td><td>Scheduled donation camp or walk-in session</td><td>session_date, camp_name, target_units, DocStatus</td></tr>
        <tr><td><strong>BloodBag</strong></td><td>Each unit of donated blood</td><td>bag_number, donor, blood_group, volume_ml, collected_on, expiry_date, workflow_state</td></tr>
        <tr><td><strong>ScreeningTest</strong></td><td>Mandatory infectious disease tests (HIV, HBsAg, HCV, Malaria, VDRL)</td><td>blood_bag, hiv_result, hbs_ag_result, hcv_result, overall_result</td></tr>
        <tr><td><strong>ComponentSeparation</strong></td><td>Splits whole blood into packed RBC, FFP, Platelets</td><td>blood_bag, components, separation_at</td></tr>
        <tr><td><strong>Recipient</strong></td><td>Patient receiving blood transfusion</td><td>patient_id, blood_group, hospital, ward, DocStatus</td></tr>
        <tr><td><strong>CrossMatchTest</strong></td><td>Compatibility test between donor blood and recipient</td><td>blood_bag, recipient, result, tested_by</td></tr>
        <tr><td><strong>BloodIssue</strong></td><td>Formal issue/dispatch record for a blood bag</td><td>blood_bag, recipient, issued_at, issued_by, ward</td></tr>
        <tr><td><strong>Transfusion</strong></td><td>Actual transfusion event at bedside</td><td>blood_issue, transfused_at, transfused_by, adverse_reaction</td></tr>
        <tr><td><strong>AdverseReactionReport</strong></td><td>Post-transfusion adverse event reporting</td><td>transfusion, reaction_type, severity, action_taken</td></tr>
        <tr><td><strong>EmptyBagReturn</strong></td><td>Return of empty blood bag for regulatory compliance</td><td>blood_issue, returned_at, bag_condition</td></tr>
        <tr><td><strong>InventoryAlert</strong></td><td>Auto-generated alerts for low stock by blood group</td><td>blood_group, current_units, threshold, alert_level, resolved_at</td></tr>
      </tbody>
    </table>
    </div>

    <h3>Running the Blood Bank App</h3>
    <div class="code-wrapper">
      <div class="code-header"><span class="code-lang">bash</span><button class="copy-button">Copy</button></div>
      <pre><code>cd /Users/anoop/Documents/bloodbank
npx tsx src/index.ts

# → Application Server:  http://localhost:8090
# → Studio Console:      http://localhost:8090/studio
# → OpenAPI 3.0 Docs:    http://localhost:8090/api/v1/openapi.json
# → SQLite Database:     data/bloodbank.db (WAL mode active)
# → Licensed Authority:  Drugs Controller General of India (DCGI)</code></pre>
    </div>

    ${alert('important', 'This is a production-grade reference implementation. It demonstrates every NANDI feature: DocStatus on all 12 entities, the BloodBag Workflow State Machine (Collected → Screening → Cleared → Dispatched → Transfused), FTS5 search, WebSocket alerts for low inventory, DPDP PII marking on donor data, and the MCP AI server.')}
  `)}

  ${section('api-ref', '28. REST API Reference', '<a href="/">Home</a> › Reports & AI › REST API', `
    <p>Every NANDI entity gets a complete REST API automatically. The API follows OpenAPI 3.0 conventions and is documented at <code>/api/v1/openapi.json</code>.</p>

    <h3>Standard Endpoints (per entity)</h3>
    <div class="table-wrapper">
    <table class="ref-table">
      <thead><tr><th>Method</th><th>Path</th><th>Description</th><th>Auth Required</th></tr></thead>
      <tbody>
        <tr><td><code>GET</code></td><td>/api/v1/{entity}</td><td>List records with filters, pagination, sorting</td><td>User+</td></tr>
        <tr><td><code>POST</code></td><td>/api/v1/{entity}</td><td>Create a new record (DocStatus=Draft)</td><td>User+</td></tr>
        <tr><td><code>GET</code></td><td>/api/v1/{entity}/{id}</td><td>Fetch a single record</td><td>Read Only+</td></tr>
        <tr><td><code>PUT</code></td><td>/api/v1/{entity}/{id}</td><td>Update a Draft record</td><td>User+</td></tr>
        <tr><td><code>DELETE</code></td><td>/api/v1/{entity}/{id}</td><td>Soft-delete (Manager+)</td><td>Manager+</td></tr>
        <tr><td><code>POST</code></td><td>/api/v1/{entity}/{id}/submit</td><td>Submit (Draft → Submitted)</td><td>Manager+</td></tr>
        <tr><td><code>POST</code></td><td>/api/v1/{entity}/{id}/cancel</td><td>Cancel (Submitted → Cancelled)</td><td>Manager+</td></tr>
        <tr><td><code>POST</code></td><td>/api/v1/{entity}/{id}/amend</td><td>Create amendment of Submitted record</td><td>Manager+</td></tr>
        <tr><td><code>GET</code></td><td>/api/v1/{entity}/{id}/history</td><td>Audit trail for a record</td><td>Read Only+</td></tr>
        <tr><td><code>GET</code></td><td>/api/v1/{entity}/{id}/workflow</td><td>Workflow state & available transitions</td><td>Read Only+</td></tr>
        <tr><td><code>POST</code></td><td>/api/v1/{entity}/{id}/transition</td><td>Trigger a workflow transition</td><td>User+</td></tr>
      </tbody>
    </table>
    </div>

    <h3>System Endpoints</h3>
    <div class="table-wrapper">
    <table class="ref-table">
      <thead><tr><th>Method</th><th>Path</th><th>Description</th></tr></thead>
      <tbody>
        <tr><td><code>POST</code></td><td>/api/v1/auth/login</td><td>Login with email + password → returns JWT</td></tr>
        <tr><td><code>POST</code></td><td>/api/v1/auth/logout</td><td>Invalidate current JWT session</td></tr>
        <tr><td><code>GET</code></td><td>/api/v1/auth/me</td><td>Current user profile and permissions</td></tr>
        <tr><td><code>GET</code></td><td>/api/v1/search?q=...</td><td>Universal FTS5 search across all entities</td></tr>
        <tr><td><code>GET</code></td><td>/api/v1/openapi.json</td><td>Full OpenAPI 3.0 specification</td></tr>
        <tr><td><code>GET</code></td><td>/api/v1/health</td><td>Health check: DB status, version, uptime</td></tr>
        <tr><td><code>GET</code></td><td>/api/v1/reports/{name}</td><td>Run a named report with query parameters</td></tr>
        <tr><td><code>GET</code></td><td>/api/v1/print/{format}/{id}</td><td>Render a print format (HTML or PDF)</td></tr>
      </tbody>
    </table>
    </div>

    <h3>Query Parameters (List Endpoints)</h3>
    <div class="table-wrapper">
    <table class="ref-table">
      <thead><tr><th>Parameter</th><th>Type</th><th>Example</th><th>Description</th></tr></thead>
      <tbody>
        <tr><td><code>limit</code></td><td>integer</td><td>?limit=25</td><td>Records per page (max: app.max_page_size)</td></tr>
        <tr><td><code>cursor</code></td><td>string</td><td>?cursor=2024-11-01T09:00:00Z</td><td>Keyset cursor from last record (for pagination)</td></tr>
        <tr><td><code>order_by</code></td><td>string</td><td>?order_by=created_at</td><td>Sort field name</td></tr>
        <tr><td><code>order</code></td><td>asc|desc</td><td>?order=desc</td><td>Sort direction</td></tr>
        <tr><td><code>fields</code></td><td>CSV</td><td>?fields=id,name,blood_group</td><td>Field projection — only return specified fields</td></tr>
        <tr><td><code>{field}</code></td><td>any</td><td>?blood_group=O%2B&status=1</td><td>Filter by field value (exact match)</td></tr>
        <tr><td><code>{field}__like</code></td><td>string</td><td>?full_name__like=Rajan</td><td>LIKE filter (substring match)</td></tr>
        <tr><td><code>{field}__gte</code></td><td>date/number</td><td>?dob__gte=1980-01-01</td><td>Greater than or equal filter</td></tr>
        <tr><td><code>{field}__lte</code></td><td>date/number</td><td>?dob__lte=2005-12-31</td><td>Less than or equal filter</td></tr>
      </tbody>
    </table>
    </div>

    ${alert('tip', 'The full OpenAPI 3.0 specification is always available at <code>/api/v1/openapi.json</code>. Import it into Postman, Insomnia, or any OpenAPI-compatible tool for a complete interactive API explorer.')}
  `)}

  <div class="page-nav-footer">
    <a href="/data-tools" class="page-nav-link">
      <span class="page-nav-dir">← Previous</span>
      <span class="page-nav-title">Data & Tools</span>
    </a>
    <a href="/" class="page-nav-link" style="text-align:right">
      <span class="page-nav-dir">↑ Back to</span>
      <span class="page-nav-title">Home</span>
    </a>
  </div>
</div>`;

  const content = `
<div class="page-hero">
  <div class="page-hero-container">
    <div class="page-hero-content">
      <div class="page-hero-eyebrow">📊 CHAPTERS 24 – 28 · REPORTS & AI</div>
      <h1 class="page-hero-title">Analytics, AI & Integrations</h1>
      <p class="page-hero-subtitle">Jinja-style Print Formats with PDF generation, SQL analytics with pivot tables, Model Context Protocol (MCP) AI server for Claude/Gemini, Blood Bank case study, and OpenAPI 3.0.</p>
      <div class="page-hero-actions">
        <a href="#print" class="hero-action-btn hero-action-primary">🖨️ Print Formats</a>
        <a href="#reports" class="hero-action-btn hero-action-secondary">📈 Analytics & Pivots</a>
        <a href="#mcp" class="hero-action-btn hero-action-secondary">🤖 MCP AI Server</a>
        <a href="#bloodbank" class="hero-action-btn hero-action-secondary">🏥 Blood Bank Case Study</a>
        <a href="#api-ref" class="hero-action-btn hero-action-secondary">📖 REST API</a>
      </div>
    </div>
    <div class="hero-chapter-grid">
      <a href="#print" class="hero-chapter-card">
        <span class="num">24</span>
        <span class="title">Print Formats</span>
        <span class="desc">Jinja-inspired HTML and PDF document templates</span>
      </a>
      <a href="#reports" class="hero-chapter-card">
        <span class="num">25</span>
        <span class="title">Reports & Analytics</span>
        <span class="desc">SQL queries, interactive charts, and pivot tables</span>
      </a>
      <a href="#mcp" class="hero-chapter-card">
        <span class="num">26</span>
        <span class="title">MCP AI Server</span>
        <span class="desc">Native AI tool call protocol for Claude, Gemini, GPT</span>
      </a>
      <a href="#bloodbank" class="hero-chapter-card">
        <span class="num">27</span>
        <span class="title">Case Study</span>
        <span class="desc">12 clinical entities & regulatory compliance showcase</span>
      </a>
      <a href="#api-ref" class="hero-chapter-card">
        <span class="num">28</span>
        <span class="title">REST API</span>
        <span class="desc">Auto-generated CRUD, filters, and OpenAPI 3.0 docs</span>
      </a>
    </div>
  </div>
</div>
<div class="docs-layout">
  ${sidebar}
  ${main}
  ${toc}
</div>`;

  return pageTemplate({
    title: 'Reports & AI',
    description: 'NANDI Framework Reports & AI — Print formats, analytics, MCP AI server, Blood Bank case study, REST API reference, OpenAPI 3.0.',
    activePage: '/reports-ai',
    content,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// WRITE ALL PAGES
// ─────────────────────────────────────────────────────────────────────────────
const pages = [
  { filename: 'index.html',          builder: buildHomePage },
  { filename: 'getting-started.html', builder: buildGettingStartedPage },
  { filename: 'entities-ui.html',    builder: buildEntitiesUIPage },
  { filename: 'storage-security.html', builder: buildStorageSecurityPage },
  { filename: 'async-realtime.html', builder: buildAsyncRealtimePage },
  { filename: 'data-tools.html',     builder: buildDataToolsPage },
  { filename: 'reports-ai.html',     builder: buildReportsAIPage },
];

console.log('\n🏗️  NANDI Multi-Page Documentation Builder\n' + '='.repeat(50));

for (const page of pages) {
  const outPath = path.join(PUBLIC_DIR, page.filename);
  const html = page.builder();
  fs.writeFileSync(outPath, html, 'utf8');
  const kb = Math.round(html.length / 1024);
  console.log(`✅  ${page.filename.padEnd(28)} ${kb} KB`);
}

console.log('\n' + '='.repeat(50));
console.log('✨  All pages generated successfully!');
console.log('📖  Visit: http://localhost:3000\n');
