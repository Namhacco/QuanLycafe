#!/usr/bin/env node
/**
 * POS browser test (Playwright) on a disposable, freshly seeded database.
 * Covers: held orders per table, double tap on "Xác nhận" (one invoice only), demo orders kept out of revenue,
 * transfer reconciliation (leader only, reference + amount) and the receipt.
 *
 *   BASE=http://127.0.0.1:8788/CafeFlow_AI CASHIER=thungan LEADER=leader PASSWORD=... SHOTS=../docs/images node tests/pos_ui_e2e.mjs
 *
 * SHOTS (optional) saves the screenshots used in docs/POS.md.
 */
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
// require() so a globally installed Playwright is found too.
const {chromium} = createRequire(import.meta.url)('playwright');

const BASE = process.env.BASE || 'http://127.0.0.1:8788/CafeFlow_AI';
const PASSWORD = process.env.PASSWORD;
const CASHIER = process.env.CASHIER || 'thungan';
const LEADER = process.env.LEADER || 'leader';
const SHOTS = process.env.SHOTS || '';
if (!PASSWORD) throw new Error('Set PASSWORD for the disposable test accounts');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(BASE)) throw new Error('Run against a local, disposable server only');
if (SHOTS) mkdirSync(SHOTS, {recursive: true});

const results = [];
const check = (ok, msg) => { if (!ok) throw new Error(msg); };
async function step(name, fn) {
  try { await fn(); results.push([name, 'PASS']); console.log('PASS', name); }
  catch (e) { results.push([name, 'FAIL']); console.log('FAIL', name, '-', e.message.split('\n')[0]); }
}

const browser = await chromium.launch();
const tablet = {viewport: {width: 1280, height: 860}, deviceScaleFactor: 2, locale: 'vi-VN'};

async function login(context, user) {
  const page = await context.newPage();
  await page.goto(`${BASE}/web/`);
  await page.locator('input[autocomplete="username"]').fill(user);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.locator('form button[type="submit"], form button').last().click();
  await page.waitForLoadState('networkidle');
  await page.goto(`${BASE}/web/pos`);
  await page.getByText('Khách ngồi').waitFor();
  return page;
}
const api = (page, action) => page.evaluate(async a => (await fetch(`api.php?action=${a}`.replace(/^/, '/CafeFlow_AI/'), {credentials: 'same-origin'})).json(), action);
const shot = async (page, name) => { if (SHOTS) await page.screenshot({path: join(SHOTS, name)}); };
const product = (page, name) => page.locator('.product-card', {has: page.locator('h4', {hasText: new RegExp(`^${name}$`)})});
const table = (page, name) => page.locator('.table-chip', {has: page.locator('strong', {hasText: new RegExp(`^${name}$`)})});

const cashierCtx = await browser.newContext(tablet);
const cashier = await login(cashierCtx, CASHIER);
const [first, second] = await cashier.locator('.table-chip strong').allTextContents();

await step('POS-UI-01 seat picker lists tables and take away', async () => {
  check(first && second, 'demo tables missing');
  await shot(cashier, 'pos-1-chon-ban.png');
});

await step('POS-UI-02 held order survives switching tables', async () => {
  await table(cashier, first).click();
  await product(cashier, 'Cà phê sữa').click();
  await product(cashier, 'Cà phê sữa').click();
  await product(cashier, 'Bạc xỉu').click();
  await cashier.locator('.cart-panel .cart-line').first().waitFor();
  await shot(cashier, 'pos-2-chon-mon.png');
  await cashier.getByRole('button', {name: /Giữ đơn, đổi bàn/}).click();
  const pin = table(cashier, first).locator('.held-pin');
  await pin.waitFor();
  check((await pin.textContent()).trim() === '3', `held badge shows "${await pin.textContent()}", expected 3`);
  await shot(cashier, 'pos-3-giu-don.png');
  await table(cashier, first).click();
  check(await cashier.locator('.cart-panel .cart-counter').textContent() === '3', 'held cart not restored');
});

await step('POS-UI-03 cashier sees no transfer option; double tap creates one invoice', async () => {
  const before = (await api(cashier, 'orders')).items.length;
  await cashier.locator('.cart-panel').getByRole('button', {name: /Thanh toán/}).click();
  const sheet = cashier.locator('[role="dialog"]').last();
  await sheet.getByText('Phương thức thanh toán').waitFor();
  check(await sheet.getByRole('button', {name: 'Chuyển khoản'}).count() === 0, 'cashier can pick transfer');
  await sheet.getByRole('button', {name: 'Đủ tiền'}).click();
  await shot(cashier, 'pos-4-thanh-toan.png');
  const confirm = sheet.getByRole('button', {name: /Xác nhận/});
  await Promise.all([confirm.click(), confirm.click({force: true}).catch(() => {}), confirm.dispatchEvent('click').catch(() => {})]);
  await cashier.getByText(/Hóa đơn CF\w+ đã được lưu/).waitFor();
  await cashier.waitForTimeout(800);
  const after = (await api(cashier, 'orders')).items.length;
  check(after - before === 1, `expected 1 new invoice, got ${after - before}`);
  await shot(cashier, 'pos-5-hoa-don.png');
  await cashier.getByRole('button', {name: /Đơn mới/}).click();
  check(await table(cashier, first).locator('.held-pin').count() === 0, 'paid table still shows a held order');
});

await step('POS-UI-04 demo order has an invoice but no revenue', async () => {
  const revenue = async () => Number((await api(cashier, 'overview')).stats.revenue);
  const before = await revenue();
  await cashier.locator('.takeaway-card').click();
  await product(cashier, 'Latte').click();
  await cashier.locator('.cart-panel').getByRole('button', {name: /Thanh toán/}).click();
  const sheet = cashier.locator('[role="dialog"]').last();
  await sheet.getByRole('button', {name: 'Demo'}).click();
  await sheet.getByText(/không trừ kho, không tính doanh thu/).waitFor();
  await sheet.getByRole('button', {name: /Xác nhận/}).click();
  await cashier.getByText('ĐƠN DEMO · KHÔNG TÍNH DOANH THU').waitFor();
  check(await revenue() === before, 'demo order changed revenue');
  await cashier.getByRole('button', {name: /Đơn mới/}).click();
});

const leaderCtx = await browser.newContext(tablet);
const leader = await login(leaderCtx, LEADER);
await step('POS-UI-05 leader confirms a bank transfer with reference and matching amount', async () => {
  await table(leader, second).click();
  await product(leader, 'Trà đào').click();
  await product(leader, 'Bánh croissant').click();
  await leader.locator('.cart-panel').getByRole('button', {name: /Thanh toán/}).click();
  const sheet = leader.locator('[role="dialog"]').last();
  await sheet.getByRole('button', {name: 'Chuyển khoản'}).click();
  const confirm = sheet.getByRole('button', {name: /Nhập mã giao dịch|Xác nhận|Số tiền/});
  check(await confirm.isDisabled(), 'transfer can be confirmed without a reference');
  await sheet.getByLabel('Mã giao dịch ngân hàng').fill('ft24357abc12');
  await sheet.getByLabel('Số tiền đã nhận').fill('77000');
  check((await confirm.textContent()).includes('Số tiền nhận chưa khớp'), 'wrong amount not flagged');
  await sheet.getByLabel('Số tiền đã nhận').fill('');
  await shot(leader, 'pos-6-doi-soat-chuyen-khoan.png');
  await sheet.getByRole('button', {name: /Xác nhận/}).click();
  await leader.getByText('FT24357ABC12').waitFor();
  await shot(leader, 'pos-7-hoa-don-chuyen-khoan.png');
  await leader.getByRole('button', {name: /Đơn mới/}).click();
});

await step('POS-UI-06 bank reference cannot settle a second invoice', async () => {
  await leader.locator('.takeaway-card').click();
  await product(leader, 'Espresso').click();
  await leader.locator('.cart-panel').getByRole('button', {name: /Thanh toán/}).click();
  const sheet = leader.locator('[role="dialog"]').last();
  await sheet.getByRole('button', {name: 'Chuyển khoản'}).click();
  await sheet.getByLabel('Mã giao dịch ngân hàng').fill('FT24357ABC12');
  await sheet.getByRole('button', {name: /Xác nhận/}).click();
  await leader.getByText(/đã dùng cho hóa đơn/).first().waitFor();
});

const phoneCtx = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'vi-VN'});
const phone = await login(phoneCtx, CASHIER);
await step('POS-UI-07 phone layout: floating cart bar', async () => {
  await phone.locator('.takeaway-card').click();
  await product(phone, 'Cà phê sữa').click();
  await product(phone, 'Cacao nóng').click();
  await phone.locator('.cart-fab').waitFor();
  await shot(phone, 'pos-8-dien-thoai.png');
});

await browser.close();
const failed = results.filter(r => r[1] === 'FAIL').length;
console.log(JSON.stringify({total: results.length, pass: results.length - failed, fail: failed}));
process.exit(failed ? 1 : 0);
