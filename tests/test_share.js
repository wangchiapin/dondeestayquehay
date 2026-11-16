// 方位轉轉轉：分享成績鈕＋ ?ref=share 記號測試（假 Firebase 記錄 visits／plays 寫入）
// 執行：node tests/test_share.js（需要 playwright）
const { chromium } = require('playwright');
const path = require('path'), http = require('http'), fs = require('fs');
const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html;charset=utf-8'); r.end(fs.readFileSync(path.resolve(__dirname, '..', 'index.html'))); });
const SHARE_URL = 'https://wangchiapin.github.io/dondeestayquehay/?ref=share';
let fails = 0, url, browser;
const ok = (c, msg) => { if (!c) { fails++; console.log('✗ ' + msg); } else console.log('✓ ' + msg); };

const APP = 'export function initializeApp(c,n){return {c,n}}';
const FS = `const op=(k,p,d)=>(window.__ops=window.__ops||[]).push({k,p,d});
export function getFirestore(app){return {app}}
export const collection=(db,...p)=>({db,path:p.join('/')});
export const doc=(db,...p)=>({db,path:p.join('/')});
export const serverTimestamp=()=>'SERVER_TS';
export async function setDoc(r,d){op('set',r.path,d)}
export async function addDoc(c,d){op('add',c.path,d);return {id:'P'+(window.__ops.length)}}
export async function updateDoc(r,d){op('update',r.path,d)}`;
const AUTH = `const a={currentUser:null,authStateReady:async()=>{}};
export const getAuth=()=>a;
export const signInAnonymously=async()=>{a.currentUser={uid:'UID1'};return {user:a.currentUser}};`;

function stubs(share, clip) {
  let s = 'window.__shared=[];window.__copied=[];';
  if (share === 'none') s += "try{Object.defineProperty(navigator,'share',{value:undefined,configurable:true});}catch(e){}";
  else {
    let body = 'window.__shared.push(d);';
    if (share === 'abort') body += "const e=new Error('x');e.name='AbortError';throw e;";
    if (share === 'hang') body += 'await new Promise(r=>setTimeout(r,600));';
    s += `navigator.share=async d=>{${body}};`;
  }
  s += `document.execCommand=()=>${clip === 'fail' ? 'false' : 'true'};`;
  s += `try{Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{${clip === 'fail' ? "throw new Error('no')" : 'window.__copied.push(t)'}}},configurable:true});}catch(e){}`;
  return s;
}
const errors = [];
async function open(share = 'ok', clip = 'ok', query = '') {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(stubs(share, clip));
  await ctx.route(/gstatic\.com\/firebasejs/, r => {
    const u = r.request().url();
    r.fulfill({ status: 200, contentType: 'application/javascript', body: u.includes('firebase-app') ? APP : u.includes('firestore') ? FS : AUTH });
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(url + query);
  await page.waitForTimeout(500);
  return page;
}
async function toEnd(page, { lang = 'es', script = 'trad', score = 7 } = {}) {
  await page.click('#startEasy');
  await page.evaluate(([l, s, sc]) => { SETTINGS.lang = l; SETTINGS.script = s; st.score = sc; showEnd(); }, [lang, script, score]);
  await page.waitForTimeout(200);
}
const shared = p => p.evaluate(() => window.__shared);
const shown = p => p.$eval('#shareBtn', e => !e.hidden && getComputedStyle(e).display !== 'none');
const txt = async (p, sel) => (await p.$eval(sel, e => e.textContent)).replace(/\s+/g, ' ').trim();

(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  url = 'http://127.0.0.1:' + srv.address().port + '/';
  browser = await chromium.launch();

  console.log('== 結算畫面的分享鈕 ==');
  let page = await open();
  await toEnd(page);
  ok(await shown(page), '有分數：顯示分享鈕');
  ok((await txt(page, '#shareBtn')).includes('Compartir resultado'), '西文介面文字：' + await txt(page, '#shareBtn'));
  const pos = await page.evaluate(() => { const a = document.querySelector('#shareBtn').getBoundingClientRect(), b = document.querySelector('#again').getBoundingClientRect(); return [a.bottom <= b.top + 1, Math.abs(a.width - document.querySelector('#end .btns2').getBoundingClientRect().width) < 2]; });
  ok(pos[0] && pos[1], '分享鈕在「主選單｜再玩一次」那排的正上方、同寬 ' + pos);
  const st1 = await page.$eval('#shareBtn', e => { const c = getComputedStyle(e); return [c.backgroundColor, parseFloat(c.borderTopWidth)]; });
  ok(st1[1] >= 2 && st1[0] === 'rgb(255, 255, 255)', '空心外框樣式 ' + st1);
  await page.click('#shareBtn'); await page.waitForTimeout(200);
  let s = await shared(page);
  ok(s.length === 1, '呼叫系統分享選單一次');
  ok(s[0] && s[0].url === SHARE_URL, '連結＝公開頁＋?ref=share：' + (s[0] && s[0].url));
  ok(s[0] && s[0].text.includes('7 de 10') && s[0].text.includes('¡Gira y ubica!'), '西文句子含答對數、題數、遊戲名：' + (s[0] && s[0].text));
  await page.context().close();

  console.log('== 語言／字體 ==');
  page = await open(); await toEnd(page, { lang: 'en' });
  ok((await txt(page, '#shareBtn')).includes('Share result'), '英文介面：Share result');
  await page.click('#shareBtn'); await page.waitForTimeout(200); s = await shared(page);
  ok(s[0] && s[0].text === 'I got 7 of 10 right in "Spin and Locate"! Try it too', '英文句子：' + (s[0] && s[0].text));
  await page.context().close();
  page = await open(); await toEnd(page, { lang: 'zh' });
  ok((await txt(page, '#shareBtn')) === '分享成績', '繁體純中文：分享成績');
  await page.click('#shareBtn'); await page.waitForTimeout(200); s = await shared(page);
  ok(s[0] && s[0].text === '我在「方位轉轉轉」10 題答對了 7 題！你也來試試' && s[0].title.startsWith('方位轉轉轉'), '繁體句子：' + (s[0] && s[0].text));
  await page.context().close();
  page = await open(); await toEnd(page, { lang: 'zh', script: 'simp' });
  ok((await txt(page, '#shareBtn')) === '分享成绩', '简体：分享成绩');
  await page.click('#shareBtn'); await page.waitForTimeout(200); s = await shared(page);
  ok(s[0] && s[0].text === '我在「方位转转转」10 题答对了 7 题！你也来试试' && s[0].title.startsWith('方位转转转'), '简体句子：' + (s[0] && s[0].text));
  await page.context().close();
  page = await open(); await toEnd(page, { lang: 'es', script: 'simp' });
  await page.click('#shareBtn'); await page.waitForTimeout(200); s = await shared(page);
  ok(s[0] && s[0].title.startsWith('方位转转转'), '西文＋简体：標題中文名用简体：' + (s[0] && s[0].title));
  await page.context().close();

  console.log('== 分享選單的各種結果 ==');
  page = await open('abort'); await toEnd(page);
  let before = await txt(page, '#shareBtn');
  await page.click('#shareBtn'); await page.waitForTimeout(200);
  ok(await txt(page, '#shareBtn') === before && (await page.evaluate(() => window.__copied)).length === 0, '玩家關掉選單：文字不變、不複製');
  await page.context().close();
  page = await open('none'); await toEnd(page);
  await page.click('#shareBtn'); await page.waitForTimeout(250);
  const cp = await page.evaluate(() => window.__copied);
  ok(cp.length === 1 && cp[0].endsWith('\n' + SHARE_URL), '不支援分享選單：複製「句子＋連結」');
  ok((await txt(page, '#shareBtn')).includes('Copiado'), '按鈕顯示已複製');
  await page.waitForTimeout(2500);
  ok((await txt(page, '#shareBtn')).includes('Compartir resultado'), '約 2 秒後文字恢復');
  await page.context().close();
  page = await open('none', 'fail'); await toEnd(page);
  await page.click('#shareBtn'); await page.waitForTimeout(250);
  ok((await txt(page, '#shareBtn')).includes('No se pudo'), '連複製也失敗：顯示複製失敗');
  await page.context().close();
  page = await open('hang'); await toEnd(page);
  await page.evaluate(() => { const b = document.getElementById('shareBtn'); b.click(); b.click(); });
  await page.waitForTimeout(900);
  ok((await shared(page)).length === 1, '連點兩下只分享一次');
  await page.context().close();

  console.log('== 0 分／再玩一次 ==');
  page = await open(); await toEnd(page, { score: 0 });
  ok(!(await shown(page)), '0 分沒有分享鈕');
  await page.evaluate(() => { st.score = 4; showEnd(); });
  ok(await shown(page), '再顯示結算、有分數：又出現');
  await page.evaluate(() => { st.score = 0; showEnd(); });
  ok(!(await shown(page)), '再顯示結算、0 分：又藏起來');
  await page.context().close();

  console.log('== ?ref=share 記號 ==');
  async function refcase(query, label, expect) {
    const p = await open('ok', 'ok', query);
    await p.waitForTimeout(3000);
    await p.click('#startEasy'); await p.waitForTimeout(600);
    const o = (await p.evaluate(() => window.__ops || [])).filter(x => x.p.startsWith('visits/') || (x.k === 'add' && x.p === 'plays'));
    ok(o.length >= 2 && o.every(x => expect ? x.d.ref === expect : !('ref' in x.d)), label + ' ' + JSON.stringify(o.map(x => x.d.ref || null)));
    if (expect) ok(await p.evaluate(() => sessionStorage.getItem('hg.ref')) === expect, '記號暫存在 sessionStorage');
    await p.context().close();
  }
  await refcase('?ref=share', '帶 ?ref=share：visits／plays 都有 ref=share', 'share');
  await refcase('?ref=SHARE', '大小寫轉小寫', 'share');
  await refcase('', '沒帶：不寫 ref', null);
  await refcase('?ref=%3Cscript%3E', '不合規的記號不寫入', null);

  ok(errors.length === 0, '沒有 JS 錯誤' + (errors.length ? '：' + errors.join('; ') : ''));
  await browser.close(); srv.close();
  console.log(fails === 0 ? '\n全部通過' : `\n${fails} 項失敗`);
  process.exit(fails === 0 ? 0 : 1);
})();
