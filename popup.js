document.addEventListener('DOMContentLoaded', () => {
  const keywordInput = document.getElementById('keywordInput');
  const btnStart = document.getElementById('btnStart');
  const btnStop = document.getElementById('btnStop');
  const status = document.getElementById('status');

  // Update UI based on storage
  chrome.storage.local.get('isAutoSweep', (result) => {
    const isActive = result.isAutoSweep;
    keywordInput.disabled = isActive;
    btnStart.disabled = isActive;
    btnStop.disabled = !isActive;
    status.textContent = isActive ? 'Status: Sweeping...' : 'Status: Idle';
  });

  // Listen to storage changes
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.isAutoSweep) {
      const isActive = changes.isAutoSweep.newValue;
      keywordInput.disabled = isActive;
      btnStart.disabled = isActive;
      btnStop.disabled = !isActive;
      status.textContent = isActive ? 'Status: Sweeping...' : 'Status: Idle';
    }
  });

  btnStart.addEventListener('click', () => {
    const keyword = keywordInput.value.trim();
    if (!keyword) {
      alert('Please enter a keyword.');
      return;
    }
    chrome.runtime.sendMessage({ action: 'START_SWEEP', keyword });
  });

  btnStop.addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'STOP_SWEEP' });
  });
});