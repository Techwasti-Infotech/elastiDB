(function () {
  const savedTheme = localStorage.getItem('elastidb-docs-theme');
  if (savedTheme === 'light') {
    document.documentElement.classList.add('light');
  }

  const toggleBtn = document.getElementById('theme-toggle');
  if (toggleBtn) {
    const syncLabel = () => {
      const isLight = document.documentElement.classList.contains('light');
      toggleBtn.textContent = isLight ? 'Dark Mode' : 'Light Mode';
    };
    syncLabel();
    toggleBtn.addEventListener('click', () => {
      document.documentElement.classList.toggle('light');
      localStorage.setItem(
        'elastidb-docs-theme',
        document.documentElement.classList.contains('light') ? 'light' : 'dark'
      );
      syncLabel();
    });
  }

  // Add copy buttons to all <pre> code blocks
  document.querySelectorAll('pre').forEach((pre) => {
    const btn = document.createElement('button');
    btn.className = 'copy-btn';
    btn.type = 'button';
    btn.textContent = 'Copy';
    btn.addEventListener('click', async () => {
      const code = pre.querySelector('code')?.textContent || pre.textContent || '';
      try {
        await navigator.clipboard.writeText(code.replace(/Copy$/, '').trim());
        btn.textContent = 'Copied!';
        setTimeout(() => (btn.textContent = 'Copy'), 1500);
      } catch {
        btn.textContent = 'Failed';
      }
    });
    pre.appendChild(btn);
  });

  // Lightbox for screenshots
  const lightbox = document.createElement('div');
  lightbox.className = 'lightbox';
  const lbImg = document.createElement('img');
  lightbox.appendChild(lbImg);
  lightbox.addEventListener('click', () => lightbox.classList.remove('open'));
  document.body.appendChild(lightbox);

  document.querySelectorAll('img.screenshot').forEach((img) => {
    img.addEventListener('click', () => {
      lbImg.src = img.src;
      lbImg.alt = img.alt;
      lightbox.classList.add('open');
    });
  });
})();
