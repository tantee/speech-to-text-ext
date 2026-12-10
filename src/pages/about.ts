const m = chrome.runtime.getManifest();
document.getElementById('version')!.textContent = m.version_name ?? m.version;

const read = async (path: string) => (await fetch(chrome.runtime.getURL(path))).text();

for (const d of document.querySelectorAll<HTMLDetailsElement>('details[data-file]')) {
  d.addEventListener('toggle', async () => {
    const pre = d.querySelector('pre')!;
    if (d.open && !pre.textContent) pre.textContent = await read(`models/paxa-poopeyasr-50m/${d.dataset.file}`);
  });
}
for (const a of document.querySelectorAll<HTMLAnchorElement>('a[data-show]')) {
  a.addEventListener('click', async (e) => {
    e.preventDefault();
    const pre = document.getElementById('shown')!;
    pre.textContent = await read(a.dataset.show!.replace('../', ''));
    pre.hidden = false; pre.scrollIntoView({ behavior: 'smooth' });
  });
}
