// 看照片、檢查、刪除
{
const { $, el, data: D, day, time, during, ask, toast, saveFile } = SP;
let cur = null, list = [];
const mark = x => x.wait ? (x.err ? '沒有上傳' : '待上傳') : x.status || '待檢查';
const V = {
  mark,
  /** 縮圖按鈕。around 是左右切換時的範圍。 */
  tile(x, around, sub) {
    const p = D.point(x.pid), m = mark(x);
    return el('button', { className: 'tile', onclick: () => V.open(x, around) }, D.paint(el('img', { alt: `${D.code(p)} ${day(x.at)}` }), 'thumb', x), el('b', { className: 'mark', textContent: m, data: { m } }), el('span', { textContent: sub || `${day(x.at)} ${time(x.at)}` }));
  },
  open(x, around = [x]) { list = around.map(y => y.id); show(x); if (!$('view').open) $('view').showModal(); },
};
const find = id => D.allShots().find(x => x.id === id);
function mayDelete(x) { return x.wait || D.can(['admin']) || D.can(['field']) && x.uid === D.me().id && !x.status && Date.now() - x.upAt < 24 * 36e5; }
function show(x) {
  cur = x; const p = D.point(x.pid), i = list.indexOf(x.id);
  $('wNum').textContent = p ? `${D.code(p)} ${p.name}` : '定位點已不存在'; $('wPos').textContent = list.length > 1 ? `${i + 1}／${list.length}` : '';
  $('wPrev').hidden = $('wNext').hidden = list.length < 2; $('wPrev').disabled = i <= 0; $('wNext').disabled = i >= list.length - 1;
  $('wTxt').textContent = [`${day(x.at)} ${time(x.at)}`, x.by, p?.item, x.note].filter(Boolean).join('，');
  const m = mark(x); $('wMark').textContent = m; $('wMark').dataset.m = m;
  $('wSay').textContent = x.err || (x.status ? [x.comment, `${x.reviewer}，${day(x.reviewAt)} ${time(x.reviewAt)}`].filter(Boolean).join('　') : '');
  const big = $('big'); big.removeAttribute('src'); big.alt = `${D.code(p)} ${day(x.at)}`;
  // 先放縮圖，大圖到了再換
  D.image('thumb', x).then(u => { if (cur.id === x.id && !big.src) big.src = u; }, () => {});
  D.image('full', x).then(u => { if (cur.id === x.id) big.src = u; }, () => { if (cur.id === x.id) toast('大圖讀不到，請檢查網路。'); });
  $('judge').hidden = x.wait || !D.can(['inspector', 'admin']); $('jTxt').value = x.comment || ''; $('jErr').textContent = ''; $('jClear').hidden = !x.status;
  $('wDel').hidden = !mayDelete(x);
}
const step = n => { const x = find(list[list.indexOf(cur.id) + n]); if (x) show(x); return !!x; };
$('wPrev').onclick = () => step(-1); $('wNext').onclick = () => step(1);
$('view').addEventListener('keydown', e => { if (/INPUT|TEXTAREA/.test(e.target.tagName)) return; if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); });
$('wX').onclick = () => $('view').close();
$('wSave').onclick = () => during($('wSave'), null, async () => { const x = cur; await saveFile(`${D.code(D.point(x.pid)) || '照片'}_${day(x.at).replaceAll('-', '')}_${time(x.at).replace(':', '')}.jpg`, await D.blob('full', x)); });
$('wDel').onclick = async () => {
  const x = cur; if (!await ask(x.wait ? '這張還沒上傳，刪除後無法救回。確定刪除？' : '確定刪除這張照片？檔案會移到雲端硬碟垃圾桶，30 天內可以救回。', '刪除')) return;
  during($('wDel'), null, async () => { if (x.wait) await D.dropQueued(x.id); else { await D.write('photoDelete', { id: x.id }); D.photos = D.photos.filter(y => y.id !== x.id); } $('view').close(); D.onChange(); toast('已刪除'); });
};
function judge(btn, status) {
  const comment = $('jTxt').value.trim(), x = cur;
  if (status === '需重拍' && !comment) { $('jErr').textContent = '請寫明哪裡需要重拍，現場才知道怎麼補。'; $('jTxt').focus(); return; }
  during(btn, $('jErr'), async () => {
    await D.write('photoReview', { id: x.id, status, comment });
    const p = D.photos.find(y => y.id === x.id); if (p) Object.assign(p, { status, comment: status ? comment : '', reviewer: status ? D.me().name : '', reviewAt: status ? Date.now() : 0 });
    D.onChange(); if (cur.id !== x.id) return;
    toast(status ? `已判定${status}` : '已改回待檢查'); if (!status || !step(1)) $('view').close();
  });
}
$('jOk').onclick = () => judge($('jOk'), '合格'); $('jNo').onclick = () => judge($('jNo'), '需重拍'); $('jClear').onclick = () => judge($('jClear'), '');
SP.viewer = V;
}
