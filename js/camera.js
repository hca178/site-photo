// 拍照：手機相機或即時鏡頭，拍完確認再存
{
const { $, el, data: D, day, dirText, toast, shrink, canvasBlob, api } = SP;
let point = null, owner = null, shot = null, stream = null, turn = 0;
const liveOn = () => api.keep.get('live') === '1';
const native = () => { $('cam').value = ''; $('cam').click(); };
const C = { liveOn, shoot(p) { if (!p || !D.can(['field', 'admin'])) return; point = p.id; owner = D.me().id; liveOn() ? openLive(p) : native(); }, stop: closeLive,
  /** 登入突然失效時，把確認到一半的照片先存進手機，重新登入後會上傳。 */
  async rescue() { const s = shot; shot = null; if (s) await D.enqueue({ ...s, note: $('rNote').value.trim() }); },
  get open() { return !$('live').hidden; } };

$('cam').onchange = () => { const f = $('cam').files[0]; if (f) { closeLive(); got(f); } };
async function got(file) {
  const at = Date.now(); let made;
  try { made = { pid: point, uid: owner, at, blob: await shrink(file, 2560, .86), thumb: await shrink(file, 320, .75) }; } catch { return toast('這張照片讀不出來，請重拍。'); }
  const p = api.session?.user.id === made.uid && D.point(made.pid);
  if (!p) { await D.enqueue(made); return toast('照片已先存在這支手機，用原來的帳號登入後會上傳。'); }
  shot = made;
  $('rNum').textContent = `${D.code(p)} ${p.name}`;
  URL.revokeObjectURL($('rNew').src); $('rNew').src = URL.createObjectURL(shot.blob);
  const o = D.shots(p.id)[0]; $('rOldF').hidden = !o; $('rOld').removeAttribute('src');
  if (o) { D.paint($('rOld'), navigator.onLine ? 'full' : 'thumb', o); $('rOldF').lastElementChild.textContent = '上次 ' + day(o.at) + (o.status === '需重拍' ? '，需重拍：' + o.comment : ''); }
  $('rNote').value = ''; if (!$('review').open) $('review').showModal();
}
$('rRe').onclick = () => { if (!liveOn()) return native(); $('review').close(); shot = null; openLive(D.point(point)); };
$('rNo').onclick = () => { shot = null; $('review').close(); };
$('review').addEventListener('cancel', e => e.preventDefault());
$('rOk').onclick = () => { const s = shot; if (!s) return; shot = null; $('review').close(); D.enqueue({ ...s, note: $('rNote').value.trim() }); };

async function openLive(p) {
  const n = ++turn, v = $('vid'), l = D.plan(p.plan), o = D.shots(p.id)[0], k = 300 / l.w * (l.w > 3000 ? 1.3 : 1);
  $('live').hidden = false; $('lNum').textContent = `${D.code(p)} ${p.name}`; $('lDir').textContent = '朝' + dirText(p.dir); $('lErr').textContent = ''; $('lGo').disabled = true;
  D.image('plan', l).then(u => Object.assign($('mini').style, { backgroundImage: `url("${u}")`, backgroundSize: `${l.w * k}px ${l.h * k}px`, backgroundPosition: `${60 - p.x * l.w * k}px ${60 - p.y * l.h * k}px` }), () => {});
  $('mArrow').setAttribute('transform', `rotate(${p.dir} 50 50)`);
  $('ghost').hidden = true; $('ghost').removeAttribute('src'); $('lGhost').hidden = !o; $('lGhost').setAttribute('aria-pressed', 'false'); if (o) D.paint($('ghost'), 'full', o);
  try {
    const m = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1440 } } });
    if (n !== turn) return m.getTracks().forEach(t => t.stop());
    stream = m; v.srcObject = m; await v.play(); $('lGo').disabled = false;
  } catch { if (n === turn) $('lErr').textContent = '這裡打不開即時鏡頭，請按「手機相機」拍照。'; }
}
function closeLive() { turn++; stream?.getTracks().forEach(t => t.stop()); stream = null; $('vid').srcObject = null; $('live').hidden = true; }
$('lX').onclick = closeLive; $('lCam').onclick = native;
$('lGhost').onclick = () => { const h = $('ghost').hidden = !$('ghost').hidden; $('lGhost').setAttribute('aria-pressed', !h); };
$('lGo').onclick = async () => {
  const v = $('vid'); if (!v.videoWidth) return;
  const c = el('canvas', { width: v.videoWidth, height: v.videoHeight }); c.getContext('2d').drawImage(v, 0, 0);
  try { const b = await canvasBlob(c, 'image/jpeg', .95); closeLive(); got(b); } catch { toast('沒有拍成功，請重拍。'); }
};
document.addEventListener('visibilitychange', () => { if (document.hidden && stream) closeLive(); });
SP.camera = C;
}
