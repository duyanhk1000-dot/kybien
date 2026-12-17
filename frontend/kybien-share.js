// Kỳ Biến — Chia sẻ kết quả (2026-12-17)
// Tạo thẻ chiến tích 1080x1350, chia sẻ qua bảng chia sẻ của điện thoại,
// máy tính thì tải ảnh + sao chép link thách đấu.
(function () {
  function wrap(ctx, text, x, y, maxW, lh) {
    var words = String(text || '').split(' '), line = '', yy = y;
    for (var i = 0; i < words.length; i++) {
      var t = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(t).width > maxW && line) { ctx.fillText(line, x, yy); line = words[i]; yy += lh; }
      else line = t;
    }
    if (line) ctx.fillText(line, x, yy);
    return yy;
  }
  function drawCard(o) {
    var c = document.createElement('canvas'); c.width = 1080; c.height = 1350;
    var x = c.getContext('2d');
    var g = x.createLinearGradient(0, 0, 0, 1350);
    g.addColorStop(0, '#2a1a0e'); g.addColorStop(1, '#140c06');
    x.fillStyle = g; x.fillRect(0, 0, 1080, 1350);
    x.strokeStyle = '#d6a335'; x.lineWidth = 6; x.strokeRect(36, 36, 1008, 1278);
    x.strokeStyle = 'rgba(214,163,53,.35)'; x.lineWidth = 2; x.strokeRect(58, 58, 964, 1234);
    // Quân cờ đỏ
    x.beginPath(); x.arc(540, 300, 150, 0, Math.PI * 2);
    x.fillStyle = '#f3e2c2'; x.fill();
    x.lineWidth = 10; x.strokeStyle = '#b3281d'; x.stroke();
    x.beginPath(); x.arc(540, 300, 122, 0, Math.PI * 2);
    x.lineWidth = 4; x.stroke();
    x.fillStyle = '#b3281d'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = 'bold 150px serif'; x.fillText(o.piece || '棋', 540, 308);
    x.fillStyle = '#ffd36a'; x.font = 'bold 64px serif';
    x.fillText('KỲ BIẾN', 540, 540);
    x.fillStyle = '#e8dcc6'; x.font = '36px sans-serif';
    x.fillText(o.game || '', 540, 605);
    x.fillStyle = '#f1c40f'; x.font = 'bold 92px sans-serif';
    wrap(x, o.title || '', 540, 730, 920, 105);
    x.fillStyle = '#e8dcc6'; x.font = '44px sans-serif';
    wrap(x, o.line || '', 540, 920, 900, 58);
    if (o.sub) { x.fillStyle = '#c9b896'; x.font = '38px sans-serif'; wrap(x, o.sub, 540, 1030, 900, 50); }
    x.fillStyle = '#ffd36a'; x.font = 'bold 42px sans-serif';
    x.fillText('Bạn có phá được không?', 540, 1160);
    x.fillStyle = '#c9b896'; x.font = '36px sans-serif';
    x.fillText('kybien.blogspot.com', 540, 1230);
    return c;
  }
  window.kbShareResult = function (o) {
    o = o || {};
    var url = o.url || location.href;
    var text = (o.title || 'Chiến tích Kỳ Biến') + ' — ' + (o.line || '') + ' Bạn có phá được không?';
    var canvas = drawCard(o);
    function fallback() {
      var a = document.createElement('a');
      a.download = 'ky-bien-chien-tich.png'; a.href = canvas.toDataURL('image/png'); a.click();
      if (navigator.clipboard) navigator.clipboard.writeText(text + ' ' + url).catch(function () {});
      alert('Đã tải ảnh chiến tích và sao chép link. Dán lên Facebook/Zalo để thách đấu bạn bè nhé!');
    }
    if (canvas.toBlob && navigator.share) {
      canvas.toBlob(function (blob) {
        var file = new File([blob], 'ky-bien-chien-tich.png', { type: 'image/png' });
        var data = { title: 'Kỳ Biến', text: text, url: url };
        if (navigator.canShare && navigator.canShare({ files: [file] })) data.files = [file];
        navigator.share(data).catch(function (e) { if (!e || e.name !== 'AbortError') fallback(); });
      }, 'image/png');
    } else fallback();
  };
  // Nút dùng chung: gắn vào modal kết quả của từng game
  window.kbShareBtnHtml = '<button type="button" class="kb-share-btn" style="display:block;width:100%;margin-top:10px;padding:12px;border:none;border-radius:8px;background:linear-gradient(180deg,#d6a335,#8a6528);color:#140c06;font-weight:bold;font-size:1rem;cursor:pointer">📤 Chia sẻ kết quả</button>';
})();
// --- Gắn theo từng game ---
window.kbShareArena = function () {
  var names = { kb: 'Cờ Kỳ Biến (Bí Pháp)', n: 'Cờ Tướng Chuẩn Mực', t: 'Cờ Úp Truyền Thống', g: 'Cờ Úp Gián Điệp' };
  var v = (typeof VAR !== 'undefined' && VAR) || 'kb';
  var r = window.__lastMatchResult || {};
  var moves = (typeof rec !== 'undefined' && rec) ? rec.filter(function (m) { return typeof m === 'string' && /^\d+,\d+-\d+,\d+$/.test(m); }).length : 0;
  var title = r.kind === 'draw' ? 'HÒA CỜ!' : (document.getElementById('go-modal-title') || {}).textContent || 'KẾT QUẢ VÁN ĐẤU';
  var sub = (document.getElementById('go-modal-sub') || {}).textContent || '';
  kbShareResult({
    game: names[v] || 'Cờ Tướng', title: title,
    line: sub + (moves ? ' Ván đấu ' + moves + ' nước.' : ''),
    sub: 'Chơi miễn phí, không cần cài đặt',
    url: 'https://kybien.blogspot.com/p/arena.html?variant=' + v
  });
};
window.kbShareHuyen = function () {
  var rank = (document.getElementById('pvpEndRank') || {}).textContent || '';
  var ttl = (document.getElementById('pvpEndTitle') || {}).textContent || '';
  var dv = (document.getElementById('pvpRewardDv') || {}).textContent || '';
  kbShareResult({
    game: 'Cờ Huyền Sử', title: rank, piece: '帥',
    line: ttl + (dv ? ' Nhận ' + dv + ' Danh Vọng.' : ''),
    sub: 'Dàn trận anh hùng Việt, chơi miễn phí',
    url: 'https://kybien.blogspot.com/p/co-huyen-su.html'
  });
};
window.kbSharePuzzle = function () {
  var exp = (document.getElementById('vic-exp-reward') || {}).textContent || '';
  kbShareResult({
    game: 'Cờ Thế Hằng Ngày', title: 'PHÁ GIẢI THÀNH CÔNG!',
    line: 'Sát cục đại thắng kỳ trận hôm nay.' + (exp ? ' ' + exp + '.' : ''),
    sub: 'Mỗi ngày 3 kỳ trận mới, chơi miễn phí',
    url: 'https://kybien.blogspot.com/p/co-the.html'
  });
};
// --- Chuỗi ngày chơi: ghi khi modal kết quả hiện, hiện huy hiệu lửa ---
(function () {
  var touched = false;
  function toastStreak(d) {
    var el = document.createElement('div');
    el.textContent = '🔥 Chuỗi ' + d.streak + ' ngày' + (d.expGained ? ' · +' + d.expGained + ' EXP' : '') + (d.freezeUsed ? ' · đã dùng thẻ giữ chuỗi' : '');
    el.style.cssText = 'position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:99999;background:rgba(20,12,6,.94);color:#ffd36a;border:1px solid #d6a335;border-radius:999px;padding:10px 18px;font-weight:bold;font-size:15px;box-shadow:0 6px 24px rgba(0,0,0,.5)';
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 5000);
  }
  window.kbStreakTouch = function () {
    if (touched) return; touched = true;
    var tk = null;
    try { tk = localStorage.getItem('kybien_jwt_token'); } catch (e) {}
    if (!tk) return;
    fetch('https://kybien-backend.onrender.com/api/streak/touch', {
      method: 'POST', headers: { Authorization: 'Bearer ' + tk }
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (d && d.streak) toastStreak(d);
    }).catch(function () {});
  };
  function watch(id, isOpen) {
    var el = document.getElementById(id);
    if (!el) return;
    new MutationObserver(function () { if (isOpen(el)) kbStreakTouch(); })
      .observe(el, { attributes: true, attributeFilter: ['style', 'class'] });
  }
  function init() {
    watch('game-over-modal', function (el) { return el.style.display && el.style.display !== 'none' || el.classList.contains('show') || el.classList.contains('open'); });
    watch('pvpEndModal', function (el) { return el.classList.contains('show'); });
    watch('puzzle-victory-modal', function (el) { return el.style.display === 'flex'; });
    // Dự phòng: kiểm tra mỗi giây, phòng khi observer không bắt được thay đổi
    var iv = setInterval(function () {
      if (touched) { clearInterval(iv); return; }
      var a = document.getElementById('game-over-modal');
      var b = document.getElementById('pvpEndModal');
      var c = document.getElementById('puzzle-victory-modal');
      if ((a && a.style.display === 'flex') || (b && b.classList.contains('show')) || (c && c.style.display === 'flex')) {
        kbStreakTouch(); clearInterval(iv);
      }
    }, 1000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
