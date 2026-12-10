const m = chrome.runtime.getManifest();
document.getElementById('version')!.textContent = m.version_name ?? m.version;
