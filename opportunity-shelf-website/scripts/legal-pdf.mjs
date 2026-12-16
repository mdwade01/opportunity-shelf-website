// Prints public/legal.html to public/opportunity-shelf-terms-and-privacy.pdf. Run with the dev server up: npm run legal-pdf
import { chromium } from '@playwright/test';
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto('http://localhost:5173/legal.html', { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
await page.pdf({
  path: 'public/opportunity-shelf-terms-and-privacy.pdf', format: 'Letter', printBackground: false,
  margin: { top: '0.8in', bottom: '0.8in', left: '0.85in', right: '0.85in' },
  displayHeaderFooter: true, headerTemplate: '<span></span>',
  footerTemplate: '<div style="font:9px Archivo,sans-serif;width:100%;text-align:center;color:#6b5a48">Opportunity Shelf Terms and Privacy, page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
});
await browser.close();
console.log('Wrote public/opportunity-shelf-terms-and-privacy.pdf');
