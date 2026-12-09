import { chromium } from 'playwright';
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 1100 } });
for (const id of process.argv.slice(2)) {
  await p.goto(`http://127.0.0.1:6013/?path=/story/${id}`);
  await p.waitForFunction(() => [...document.querySelectorAll('th,[role=columnheader]')].some(e => e.textContent.trim() === 'Control'), null, { timeout: 30000 }).catch(() => {});
  await p.waitForTimeout(2500);
  const rows = await p.evaluate(() => {
    const h = [...document.querySelectorAll('th,[role=columnheader]')].find(e => e.textContent.trim() === 'Control');
    const table = h?.closest('table');
    if (!table) return 'no table';
    return [...table.querySelectorAll('tbody tr')].map(tr => tr.firstElementChild?.textContent?.trim().slice(0, 25)).slice(0, 12).join(' | ');
  });
  const head = await p.evaluate(() => [...document.querySelectorAll('th,[role=columnheader]')].find(e => e.textContent.trim() === 'Control')?.parentElement?.firstElementChild?.textContent);
  console.log(id, '::', head, '::', rows);
}
await b.close();
