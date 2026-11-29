/**
 * NANDI DOCUMENTATION PORTAL — CLIENT INTERACTIVITY ENGINE
 */

document.addEventListener('DOMContentLoaded', () => {
  // 1. Theme Management (Light / Dark / System)
  const themeToggleBtn = document.getElementById('theme-toggle');
  const brandLogos = document.querySelectorAll('.brand-logo-img, .hero-logo-img');

  function getStoredTheme() {
    return localStorage.getItem('nandi_docs_theme') || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('nandi_docs_theme', theme);
    const isDark = theme === 'dark';
    
    // Update logo imagery based on mode
    brandLogos.forEach(img => {
      img.src = isDark ? '/assets/logo-dark.jpg' : '/assets/logo-light.jpg';
    });

    if (themeToggleBtn) {
      themeToggleBtn.innerHTML = isDark 
        ? '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>'
        : '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
    }
  }

  const currentTheme = getStoredTheme();
  applyTheme(currentTheme);

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', () => {
      const active = document.documentElement.getAttribute('data-theme') || 'light';
      applyTheme(active === 'dark' ? 'light' : 'dark');
    });
  }

  // 2. Mobile Navigation Drawer
  const menuToggle = document.getElementById('menu-toggle');
  const sidebar = document.getElementById('docs-sidebar');

  if (menuToggle && sidebar) {
    menuToggle.addEventListener('click', () => {
      sidebar.classList.toggle('open');
    });

    document.addEventListener('click', (e) => {
      if (!sidebar.contains(e.target) && !menuToggle.contains(e.target) && sidebar.classList.contains('open')) {
        sidebar.classList.remove('open');
      }
    });
  }

  // 3. Copy Code Blocks to Clipboard
  document.querySelectorAll('.copy-button').forEach(btn => {
    btn.addEventListener('click', () => {
      const wrapper = btn.closest('.code-wrapper');
      const code = wrapper ? wrapper.querySelector('pre code') : null;
      if (!code) return;

      navigator.clipboard.writeText(code.innerText).then(() => {
        const originalText = btn.innerText;
        btn.innerText = 'Copied!';
        btn.style.background = 'rgba(16, 185, 129, 0.4)';
        setTimeout(() => {
          btn.innerText = originalText;
          btn.style.background = '';
        }, 1800);
      });
    });
  });

  // 4. Table of Contents Scroll Spy
  const observerHeadings = document.querySelectorAll('.docs-main h2, .docs-main h3');
  const tocLinks = document.querySelectorAll('.toc-link');

  if (observerHeadings.length > 0 && tocLinks.length > 0) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const id = entry.target.getAttribute('id');
          if (!id) return;
          tocLinks.forEach(link => {
            if (link.getAttribute('href') === `#${id}`) {
              link.classList.add('active');
            } else {
              link.classList.remove('active');
            }
          });
        }
      });
    }, { rootMargin: '-80px 0px -60% 0px' });

    observerHeadings.forEach(h => observer.observe(h));
  }

  // 5. Global Search Index & Modal (Cmd + K)
  const searchBtn = document.getElementById('search-btn');
  const searchModal = document.getElementById('search-modal');
  const searchInput = document.getElementById('search-input');
  const searchResults = document.getElementById('search-results');

  // Build live search index from DOM
  const searchIndex = [];
  document.querySelectorAll('section[id]').forEach(sec => {
    const titleEl = sec.querySelector('h2, h3');
    const title = titleEl ? titleEl.innerText.replace('#', '').trim() : sec.id;
    const categoryEl = sec.closest('.sidebar-group');
    const category = categoryEl ? categoryEl.querySelector('.sidebar-title')?.innerText || 'DOCUMENTATION' : 'CORE';
    const textSnippet = sec.innerText.slice(0, 300).replace(/\s+/g, ' ');

    searchIndex.push({
      id: sec.id,
      title,
      category,
      snippet: textSnippet
    });
  });

  function openSearch() {
    if (!searchModal) return;
    searchModal.classList.add('active');
    setTimeout(() => searchInput?.focus(), 50);
  }

  function closeSearch() {
    if (!searchModal) return;
    searchModal.classList.remove('active');
    if (searchInput) searchInput.value = '';
    renderSearchResults([]);
  }

  function renderSearchResults(results) {
    if (!searchResults) return;
    if (results.length === 0) {
      searchResults.innerHTML = '<li style="padding: 1rem; color: var(--text-muted); text-align: center;">No matching topics found.</li>';
      return;
    }

    searchResults.innerHTML = results.map(r => `
      <li>
        <a href="#${r.id}" class="search-item" onclick="document.getElementById('search-modal').classList.remove('active')">
          <span class="search-item-category">${r.category}</span>
          <span class="search-item-title">${r.title}</span>
        </a>
      </li>
    `).join('');
  }

  if (searchBtn) {
    searchBtn.addEventListener('click', openSearch);
  }

  if (searchModal) {
    searchModal.addEventListener('click', (e) => {
      if (e.target === searchModal) closeSearch();
    });
  }

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
      e.preventDefault();
      openSearch();
    }
    if (e.key === 'Escape' && searchModal?.classList.contains('active')) {
      closeSearch();
    }
  });

  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      const query = (e.target.value || '').trim().toLowerCase();
      if (!query) {
        renderSearchResults([]);
        return;
      }
      const matches = searchIndex.filter(item => 
        item.title.toLowerCase().includes(query) ||
        item.snippet.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query)
      ).slice(0, 8);
      renderSearchResults(matches);
    });
  }
});
