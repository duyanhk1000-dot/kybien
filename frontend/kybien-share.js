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
// --- Cờ tướng: đấu bot hiện chat chung, đấu PvP ẩn chat chung (chỉ chat ván) ---
(function () {
  if (location.pathname.indexOf('/p/arena.html') === -1) return;
  setInterval(function () {
    var g = document.getElementById('kb-gchat');
    if (!g) return;
    var pvp = false;
    try { pvp = typeof online !== 'undefined' && online && online.on; } catch (e) {}
    g.style.display = pvp ? 'none' : '';
  }, 1000);
})();
// --- Huyền Sử: chat riêng trong ván (đấu người + đấu bot), bot chat như người thật ---
(function () {
  if (location.pathname.indexOf('/p/co-huyen-su.html') === -1) return;
  var LINES = {
    start: ['Vào ván rồi, chúc mọi người may mắn!', 'Ván này tui quyết tâm top 1', 'Ai chơi hệ gì khai luôn đi', 'Chào cả nhà, nhẹ tay với tui nha', 'Đội hình này nhìn ổn đấy'],
    round: ['Đội hình bắt đầu ra dáng rồi', 'Đang tích tiền lên cấp, đừng đánh tui', 'Shop hôm nay hên quá', 'Cần thêm 1 con nữa là lên sao', 'Vòng này căng thật', 'Ai giữ chuỗi thắng vậy?'],
    win: ['Thắng vòng này ngon', 'Đội tui đang vào phom', 'Chuỗi thắng tiếp tục nào'],
    lose: ['Thua vòng này đau quá', 'Phải đổi đội hình thôi', 'Đối thủ mạnh thật'],
    low: ['Sắp hết máu rồi, liều thôi', 'Còn ít máu, phải bung tiền', 'Đừng loại tui sớm vậy chứ'],
    reply: ['Ừ đúng rồi', 'Haha chuẩn', 'Để xem vòng này thế nào', 'Tui cũng đang nghĩ vậy', 'Cẩn thận đội tui nha', 'Chơi đẹp nhé mọi người', 'Nghe hợp lý đấy']
  };
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  var FALLBACK_BOTS = ['Bạch Y Thư Sinh', 'Lôi Thần Trấn', 'Hàn Băng Quyết', 'Bảo Bảo 2k', 'Bất Bại Kỳ Vương', 'Hùng Bá Thiên Hạ', 'Trực Chỉ Kinh Kỳ', 'Quốc Bảo 98', 'Long Vương 9x', 'Tiểu Long Nữ'];
  function bots() {
    try {
      var list = (typeof G !== 'undefined' && G && G.players ? G.players : []).filter(function (p) { return (p.isBot || p.human === false) && p.alive !== false; });
      if (list.length) return list;
    } catch (e) {}
    return FALLBACK_BOTS.map(function (n) { return { name: n }; });
  }
  function myName() {
    try { return localStorage.getItem('kybien_username') || 'Bạn'; } catch (e) { return 'Bạn'; }
  }
  var box, msgs, badge, unread = 0, open = false;
  function addMsg(name, text, mine) {
    if (!msgs) return;
    var p = document.createElement('p');
    p.style.cssText = 'margin:0 0 6px;word-break:break-word;font-size:13px;color:#f5e6c8';
    var b = document.createElement('b');
    b.style.color = mine ? '#7ee787' : '#f1c40f'; b.textContent = name + ': ';
    p.appendChild(b); p.appendChild(document.createTextNode(text));
    msgs.appendChild(p);
    while (msgs.children.length > 80) msgs.removeChild(msgs.firstChild);
    msgs.scrollTop = msgs.scrollHeight;
    if (!open) { unread++; if (badge) { badge.textContent = unread; badge.style.display = ''; } }
  }
  function botSay(kind) {
    var bs = bots(); if (!bs.length) return;
    var bot = pick(bs);
    addMsg(bot.name || 'Kỳ thủ', pick(LINES[kind] || LINES.round), false);
  }
  function isPvp() {
    try { return typeof CHS_ONLINE !== 'undefined' && CHS_ONLINE.isPvpActive && CHS_ONLINE.socket && CHS_ONLINE.socket.connected; }
    catch (e) { return false; }
  }
  function send(text) {
    if (isPvp()) { CHS_ONLINE.socket.emit('chs:chat_send', { text: text }); return; }
    addMsg(myName(), text, true);
    if (Math.random() < 0.75) setTimeout(function () { botSay('reply'); }, 1500 + Math.random() * 3000);
  }
  function build() {
    box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:9997;width:56px;height:56px;background:#1a110a;border:1px solid #f1c40f;border-radius:50%;color:#f5e6c8;font:14px/1.45 sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.55)';
    box.innerHTML = '<div id="kb-mchat-head" style="display:flex;justify-content:center;align-items:center;height:100%;cursor:pointer;font-size:24px;position:relative">⚔️<span id="kb-mchat-badge" style="position:absolute;top:-4px;right:-4px;background:#c0392b;color:#fff;border-radius:9px;padding:0 7px;font-size:12px;display:none"></span></div>' +
      '<div id="kb-mchat-body" style="display:none">' +
      '<div style="padding:9px 12px;background:#2a1a0c;color:#f1c40f;font-weight:700;border-radius:10px 10px 0 0">⚔️ Chat ván đấu</div>' +
      '<div id="kb-mchat-msgs" style="height:min(40vh,280px);overflow-y:auto;padding:8px 10px"></div>' +
      '<div style="display:flex;gap:6px;padding:8px"><input id="kb-mchat-input" maxlength="300" placeholder="Nhắn trong ván..." style="flex:1;min-width:0;background:#0d0906;border:1px solid #5a3d22;color:#fff;padding:8px;border-radius:6px">' +
      '<button id="kb-mchat-send" style="background:#f1c40f;border:none;border-radius:6px;padding:8px 12px;font-weight:700;cursor:pointer">Gửi</button></div></div>';
    document.body.appendChild(box);
    msgs = box.querySelector('#kb-mchat-msgs');
    badge = box.querySelector('#kb-mchat-badge');
    var head = box.querySelector('#kb-mchat-head'), body = box.querySelector('#kb-mchat-body');
    head.onclick = function () {
      open = !open;
      if (open) {
        box.style.width = 'min(92vw,340px)'; box.style.height = 'auto'; box.style.borderRadius = '10px';
        head.style.height = 'auto'; head.style.padding = '4px'; head.style.fontSize = '14px';
        body.style.display = 'block'; unread = 0; badge.style.display = 'none';
        msgs.scrollTop = msgs.scrollHeight;
      } else {
        box.style.width = '56px'; box.style.height = '56px'; box.style.borderRadius = '50%';
        head.style.height = '100%'; head.style.padding = '0'; head.style.fontSize = '24px';
        body.style.display = 'none';
      }
    };
    var inp = box.querySelector('#kb-mchat-input');
    function doSend() { var t = inp.value.trim(); if (!t) return; inp.value = ''; send(t); }
    box.querySelector('#kb-mchat-send').onclick = doSend;
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') doSend(); });
    // Nhận chat PvP từ máy chủ
    setInterval(function () {
      try {
        var s = typeof CHS_ONLINE !== 'undefined' && CHS_ONLINE.socket;
        if (s && !s._kbMChatBound) {
          s._kbMChatBound = true;
          s.on('chs:chat_message', function (m) { addMsg(m.username || 'Kỳ thủ', m.text || '', m.username === myName()); });
        }
      } catch (e) {}
    }, 1000);
    // Bot chat theo diễn biến ván (đấu bot tại chỗ)
    var lastRound = 0, greeted = false, lastHp = null;
    setInterval(function () {
      try {
        if (isPvp()) return;
        if (typeof G === 'undefined' || !G || !G.players) {
          if (!greeted) { greeted = true; setTimeout(function () { botSay('start'); }, 3000); }
          return;
        }
        if (!greeted && G.round >= 1) { greeted = true; setTimeout(function () { botSay('start'); }, 2500); }
        if (G.round !== lastRound) {
          var first = lastRound === 0; lastRound = G.round;
          if (!first && Math.random() < 0.5) setTimeout(function () { botSay('round'); }, 3000 + Math.random() * 6000);
        }
        var me = G.players[0];
        if (me && typeof me.hp === 'number') {
          if (lastHp !== null && me.hp < lastHp && me.hp <= 30 && Math.random() < 0.6) setTimeout(function () { botSay('low'); }, 2000);
          lastHp = me.hp;
        }
      } catch (e) {}
    }, 2000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();
// --- Thách đấu hẹn giờ v1 (Sàn Đấu): tạo link, nhận thách, điểm danh, tới giờ tự vào phòng ---
// Cược Danh Vọng chỉ ghi nhận/hiển thị, chưa trừ/cộng điểm. Bỏ cuộc chỉ ghi trạng thái.
(function () {
  if (location.pathname.indexOf('/p/arena.html') === -1) return;
  var API = 'https://kybien-backend.onrender.com/api/challenges';
  var VARS = { kb: 'Kỳ Biến', n: 'Chuẩn Mực', t: 'Cờ Úp', g: 'Gián Điệp' };
  var ST = { open: 'Đang chờ người nhận', accepted: 'Đã nhận thách', room_created: 'Phòng đã tạo', playing: 'Đang đấu', forfeit: 'Bỏ cuộc', expired: 'Hết hạn', cancelled: 'Đã hủy' };
  var detail = null, acted = {};
  function token() { try { return localStorage.getItem('kybien_jwt_token'); } catch (e) { return null; } }
  function myId() {
    try {
      var p = JSON.parse(atob(token().split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      return p.userId || p.id || null;
    } catch (e) { return null; }
  }
  function api(path, method, body) {
    return fetch(API + path, {
      method: method || 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || 'Lỗi máy chủ'); return d; }); });
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmtTime(iso) {
    return new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }
  function countdown(iso) {
    var ms = new Date(iso).getTime() - Date.now();
    if (ms <= 0) return 'đã tới giờ đấu';
    var s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
    return 'còn ' + (d ? d + ' ngày ' : '') + (h ? h + ' giờ ' : '') + m + ' phút ' + ss + ' giây';
  }
  function link(id) { return 'https://kybien.blogspot.com/p/arena.html?challenge=' + id; }

  var btn = document.createElement('button');
  btn.textContent = '⚔️ Hẹn đấu';
  btn.style.cssText = 'position:fixed;left:14px;bottom:84px;z-index:99998;background:rgba(32,18,8,.95);color:#ffd36a;border:1px solid #d6a335;border-radius:999px;padding:10px 16px;font-weight:bold;font-size:14px;cursor:pointer;box-shadow:0 6px 24px rgba(0,0,0,.5)';
  var modal = document.createElement('div'); modal.id = 'kb-ch-modal';
  modal.style.cssText = 'display:none;position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.65);overflow:auto;padding:18px 10px;box-sizing:border-box';
  modal.innerHTML =
    '<div style="max-width:460px;margin:0 auto;background:#1d1208;color:#f3e2b8;border:1px solid #d6a335;border-radius:14px;padding:18px;font-family:inherit">' +
    '<div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:18px;color:#ffd36a">⚔️ Thách đấu hẹn giờ</b>' +
    '<button id="kb-ch-close" style="background:none;border:none;color:#ffd36a;font-size:22px;cursor:pointer">×</button></div>' +
    '<div id="kb-ch-detail" style="display:none"></div>' +
    '<div id="kb-ch-create-view">' +
    '<b>Tạo thách đấu mới</b>' +
    '<label style="display:block;margin:10px 0 4px">Thể loại</label>' +
    '<select id="kb-ch-var" style="width:100%;padding:9px;border-radius:8px"><option value="kb">Kỳ Biến</option><option value="n">Chuẩn Mực</option><option value="t">Cờ Úp</option><option value="g">Gián Điệp</option></select>' +
    '<label style="display:block;margin:10px 0 4px">Giờ đấu</label>' +
    '<select id="kb-ch-when" style="width:100%;padding:9px;border-radius:8px"><option value="15">Sau 15 phút</option><option value="60">Sau 1 giờ</option><option value="tonight">Tối nay 20:00</option><option value="custom">Tự chọn giờ</option></select>' +
    '<input id="kb-ch-custom" type="datetime-local" style="display:none;width:100%;padding:9px;border-radius:8px;margin-top:6px;box-sizing:border-box">' +
    '<label style="display:block;margin:10px 0 4px">Cược Danh Vọng (chỉ ghi nhận, chưa trừ điểm)</label>' +
    '<select id="kb-ch-stake" style="width:100%;padding:9px;border-radius:8px"><option value="0">Không cược</option><option value="50">50</option><option value="100">100</option></select>' +
    '<button id="kb-ch-create" style="width:100%;margin-top:14px;padding:12px;border:none;border-radius:10px;background:#d6a335;color:#241505;font-weight:bold;font-size:15px;cursor:pointer">Tạo link thách đấu</button>' +
    '<div id="kb-ch-msg" style="margin-top:10px;font-size:14px"></div>' +
    '<hr style="border-color:#5a3d16"><b>Thách đấu của tôi</b><div id="kb-ch-list" style="margin-top:8px;font-size:14px">Đang tải…</div></div>' +
    '</div>';
  function mount() { document.body.appendChild(btn); document.body.appendChild(modal); wire(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();

  function msg(t, ok) {
    var dv = document.getElementById('kb-ch-detail');
    var el = (dv && dv.style.display !== 'none' && document.getElementById('kb-ch-dmsg')) || document.getElementById('kb-ch-msg');
    if (el) { el.textContent = t; el.style.color = ok ? '#8be28b' : '#ff9a8a'; }
  }
  function showView(detailView) {
    var dv = document.getElementById('kb-ch-detail'), cv = document.getElementById('kb-ch-create-view');
    if (dv) dv.style.display = detailView ? 'block' : 'none';
    if (cv) cv.style.display = detailView ? 'none' : 'block';
  }
  function openModal(detailView) {
    if (!token()) { alert('Đăng nhập để dùng thách đấu hẹn giờ.'); return; }
    modal.style.display = 'block';
    showView(!!detailView);
    if (detailView) { if (detail) renderDetail(); } else loadMine();
  }
  function wire() {
    btn.onclick = function () { openModal(false); };
    document.getElementById('kb-ch-close').onclick = function () { modal.style.display = 'none'; };
    modal.addEventListener('click', function (e) { if (e.target === modal) modal.style.display = 'none'; });
    document.getElementById('kb-ch-when').onchange = function () {
      document.getElementById('kb-ch-custom').style.display = this.value === 'custom' ? 'block' : 'none';
    };
    document.getElementById('kb-ch-create').onclick = create;
    var q = new URLSearchParams(location.search).get('challenge');
    if (q && token()) { openModal(true); loadDetail(Number(q)); }
    setInterval(tick, 1000);
    setInterval(function () { if (detail) loadDetail(detail.id, true); }, 10000);
    setInterval(pollMineAuto, 8000); pollMineAuto();
  }
  function pickTime() {
    var v = document.getElementById('kb-ch-when').value;
    if (v === 'custom') {
      var c = document.getElementById('kb-ch-custom').value;
      return c ? new Date(c).toISOString() : null;
    }
    if (v === 'tonight') {
      var d = new Date(); d.setHours(20, 0, 0, 0);
      if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
      return d.toISOString();
    }
    return new Date(Date.now() + Number(v) * 60000).toISOString();
  }
  function create() {
    var when = pickTime();
    if (!when) { msg('Chọn giờ đấu trước đã.'); return; }
    api('', 'POST', {
      variant: document.getElementById('kb-ch-var').value,
      stake: Number(document.getElementById('kb-ch-stake').value),
      scheduledAt: when
    }).then(function (d) {
      detail = d; showView(true); renderDetail();
      var url = link(d.id);
      var text = 'Thách đấu ' + (VARS[d.variant] || d.variant) + ' lúc ' + fmtTime(d.scheduledAt) +
        (d.stake ? ', cược ' + d.stake + ' Danh Vọng' : '') + '. Nhận thách tại: ' + url;
      if (navigator.share) navigator.share({ text: text }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(text).catch(function () {});
      msg('Đã tạo! Link thách đấu: ' + url + ' (đã sao chép/chia sẻ)', true);
    }).catch(function (e) { msg(e.message); });
  }
  function loadMine() {
    if (!token()) return;
    api('/mine').then(function (d) {
      var el = document.getElementById('kb-ch-list'); if (!el) return;
      if (!d.challenges.length) { el.textContent = 'Chưa có thách đấu nào.'; return; }
      el.innerHTML = d.challenges.map(function (c) {
        return '<div data-ch="' + c.id + '" style="padding:8px;border:1px solid #5a3d16;border-radius:8px;margin-bottom:6px;cursor:pointer">' +
          '<b>' + esc(c.challengerName) + '</b> vs <b>' + esc(c.opponentName || '…') + '</b> · ' + esc(VARS[c.variant] || c.variant) +
          (c.stake ? ' · cược ' + c.stake : '') + '<br>' + fmtTime(c.scheduledAt) + ' · ' + esc(ST[c.status] || c.status) + '</div>';
      }).join('');
      Array.prototype.forEach.call(el.querySelectorAll('[data-ch]'), function (n) {
        n.onclick = function () { modal.style.display = 'block'; showView(true); loadDetail(Number(n.getAttribute('data-ch'))); };
      });
    }).catch(function () {});
  }
  function loadDetail(id, quiet) {
    if (!id || !token()) return;
    api('/' + id).then(function (d) { detail = d; renderDetail(); maybeStart(); })
      .catch(function (e) { if (!quiet) msg(e.message); });
  }
  function renderDetail() {
    var el = document.getElementById('kb-ch-detail'); if (!el || !detail) return;
    var c = detail, me = myId();
    var mine = me === c.challengerId, opp = me === c.opponentId;
    var html = '<div style="background:#2a1a0b;border:1px solid #5a3d16;border-radius:10px;padding:12px;margin:12px 0">' +
      '<b style="color:#ffd36a">' + esc(c.challengerName) + '</b> thách <b style="color:#ffd36a">' + esc(c.opponentName || 'kỳ thủ nào nhận link') + '</b><br>' +
      esc(VARS[c.variant] || c.variant) + (c.stake ? ' · cược ' + c.stake + ' Danh Vọng (ghi nhận)' : ' · không cược') + '<br>' +
      'Giờ đấu: <b>' + fmtTime(c.scheduledAt) + '</b> · <span id="kb-ch-count">' + countdown(c.scheduledAt) + '</span><br>' +
      'Trạng thái: ' + esc(ST[c.status] || c.status) +
      (c.status === 'accepted' || c.status === 'room_created'
        ? '<br>Điểm danh: ' + esc(c.challengerName) + ' ' + (c.challengerReady ? '✅' : '⏳') +
          ' · ' + esc(c.opponentName || '') + ' ' + (c.opponentReady ? '✅' : '⏳') : '') +
      (c.roomCode
        ? '<div style="margin-top:12px;padding:14px;border:2px solid #2e9e5b;border-radius:10px;background:#12351f;text-align:center">' +
          '<div style="font-size:20px;font-weight:bold;color:#8dffb0">🏟️ Phòng đã tạo: ' + esc(c.roomCode) + '</div>' +
          (opp
            ? '<button id="kb-ch-joinroom" style="width:100%;margin-top:10px;padding:14px;border:none;border-radius:9px;background:#2e9e5b;color:#fff;font-weight:bold;font-size:17px;cursor:pointer">Vào phòng ngay</button>' +
              '<div style="font-size:12px;opacity:.85;margin-top:6px">Hệ thống đang tự đưa bạn vào phòng; nếu chưa vào được, bấm nút trên.</div>'
            : mine
              ? '<div style="font-size:14px;margin-top:6px">Đang chờ đối thủ vào phòng ' + esc(c.roomCode) + '…</div>'
              : '') +
          '</div>'
        : '') +
      (c.status === 'forfeit' ? '<br>Người thắng danh nghĩa: ' + esc(c.winnerId === c.challengerId ? c.challengerName : c.opponentName) + ' (chưa tính Elo/cược)' : '') +
      '<div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">';
    if (c.status === 'open' && !mine) html += '<button id="kb-ch-accept" style="flex:1;padding:11px;border:none;border-radius:9px;background:#2e9e5b;color:#fff;font-weight:bold;cursor:pointer">Nhận thách</button>';
    if ((c.status === 'accepted' || c.status === 'room_created') && (mine || opp)) {
      var ready = mine ? c.challengerReady : c.opponentReady;
      html += '<button id="kb-ch-ready" ' + (ready ? 'disabled' : '') + ' style="flex:1;padding:11px;border:none;border-radius:9px;background:' + (ready ? '#555' : '#d6a335') + ';color:#241505;font-weight:bold;cursor:pointer">' + (ready ? 'Đã sẵn sàng ✅' : 'Sẵn sàng (điểm danh)') + '</button>';
    }
    var bothReady = c.challengerReady && c.opponentReady;
    if (c.status === 'accepted' && (mine || opp) && bothReady && Date.now() < new Date(c.scheduledAt).getTime())
      html += '<button id="kb-ch-startnow" style="flex:1 1 100%;padding:12px;border:none;border-radius:9px;background:#2e9e5b;color:#fff;font-weight:bold;font-size:15px;cursor:pointer">⚔️ Đấu ngay (cả hai đã sẵn sàng)</button>';
    if (mine && (c.status === 'open' || c.status === 'accepted')) html += '<button id="kb-ch-cancel" style="padding:11px;border:1px solid #a33;border-radius:9px;background:none;color:#ff9a8a;cursor:pointer">Hủy</button>';
    html += '<button id="kb-ch-copy" style="padding:11px;border:1px solid #d6a335;border-radius:9px;background:none;color:#ffd36a;cursor:pointer">Sao chép link</button></div>' +
      (c.status === 'accepted' && !bothReady ? '<div style="font-size:12px;opacity:.85;margin-top:8px">Cả hai cùng bấm Sẵn sàng là hệ thống tự đưa vào bàn cờ ngay, khỏi chờ tới giờ hẹn.</div>' : '') +
      '<div style="font-size:12px;opacity:.75;margin-top:8px">Giữ trang Sàn Đấu mở: cả hai sẵn sàng (hoặc tới giờ hẹn) hệ thống tự tạo phòng và đưa hai bên vào bàn cờ.</div>' +
      '<div id="kb-ch-dmsg" style="margin-top:8px;font-size:14px"></div></div>' +
      '<button id="kb-ch-back" style="background:none;border:none;color:#ffd36a;cursor:pointer;padding:4px 0;font-size:14px">← Tạo thách đấu mới / danh sách của tôi</button>';
    el.innerHTML = html;
    var a = document.getElementById('kb-ch-accept');
    if (a) a.onclick = function () { api('/' + c.id + '/accept', 'POST').then(function (d) { detail = d; renderDetail(); loadMine(); }).catch(function (e) { msg(e.message); }); };
    var r = document.getElementById('kb-ch-ready');
    if (r) r.onclick = function () { api('/' + c.id + '/ready', 'POST').then(function (d) { detail = d; renderDetail(); maybeStart(); }).catch(function (e) { msg(e.message); }); };
    var x = document.getElementById('kb-ch-cancel');
    if (x) x.onclick = function () { api('/' + c.id + '/cancel', 'POST').then(function (d) { detail = d; renderDetail(); loadMine(); }).catch(function (e) { msg(e.message); }); };
    var sn = document.getElementById('kb-ch-startnow');
    if (sn) sn.onclick = function () {
      sn.disabled = true; sn.textContent = 'Đang bắt đầu…';
      api('/' + c.id + '/start-now', 'POST').then(function (d) { detail = d; renderDetail(); maybeStart(); })
        .catch(function (e) { msg(e.message); renderDetail(); });
    };
    var jr = document.getElementById('kb-ch-joinroom');
    if (jr) jr.onclick = function () { joinChallengeRoom(c); };
    var bk = document.getElementById('kb-ch-back');
    if (bk) bk.onclick = function () { showView(false); loadMine(); };
    var cp = document.getElementById('kb-ch-copy');
    if (cp) cp.onclick = function () { if (navigator.clipboard) navigator.clipboard.writeText(link(c.id)); msg('Đã sao chép link thách đấu.', true); };
  }
  function tick() {
    var el = document.getElementById('kb-ch-count');
    if (el && detail) el.textContent = countdown(detail.scheduledAt);
    if (isOnlineOn()) modal.style.display = 'none';
    maybeStart();
  }
  // Tự dò thách đấu của tôi mỗi 8s kể cả khi cửa sổ đóng: tới giờ / cả hai sẵn sàng
  // thì tự nạp chi tiết để tạo phòng + vào phòng, không cần mở lại cửa sổ hay copy link.
  function pollMineAuto() {
    if (!token() || isOnlineOn()) return;
    api('/mine').then(function (d) {
      var now = Date.now();
      var c = (d.challenges || []).filter(function (x) {
        var at = new Date(x.scheduledAt).getTime();
        // Chỉ tự bắt đầu thách còn "tươi": giờ đấu trong 15 phút qua (cả hai
        // sẵn sàng thì máy chủ kéo giờ đấu về lúc điểm danh) hoặc sắp tới mà
        // cả hai đã sẵn sàng. Thách cũ bỏ dở (cả hai từng sẵn sàng nhưng
        // không đấu) phải không tự tạo phòng lại mỗi lần mở trang Sàn Đấu.
        // Mở link thách cũ bằng tay vẫn xem/đấu được qua cửa sổ chi tiết.
        return (x.status === 'accepted' || x.status === 'room_created') &&
          at > now - 15 * 60 * 1000 &&
          (at <= now || (x.challengerReady && x.opponentReady));
      })[0];
      if (!c) return;
      if (modal.style.display !== 'none' && detail && detail.id !== c.id) return;
      if (c.status === 'accepted' && c.challengerReady && c.opponentReady &&
          new Date(c.scheduledAt).getTime() > now) {
        api('/' + c.id + '/start-now', 'POST').then(function (dd) {
          detail = dd; renderDetail(); maybeStart();
        }).catch(function () { loadDetail(c.id, true); });
      } else loadDetail(c.id, true);
    }).catch(function () {});
  }
  function isOnlineOn() {
    try {
      // Biến `online` nằm trong IIFE của trang Sàn Đấu, KHÔNG phải biến toàn
      // cục; trang chỉ lộ ra ngoài qua window.__kb.s.online. Trước đây hàm
      // này dò window.online / biến online nên luôn false, dự phòng DOM lại
      // bị chính bong bóng Luận Chiến vô hiệu (card chat bị chuyển vào panel
      // đang ẩn nên offsetParent luôn null) -> cửa sổ thách đấu không tự
      // đóng, bong bóng chat không hiện, và poll thách đấu vẫn chạy giữa ván
      // gây tạo phòng lặp + thông báo lỗi liên tục.
      if (window.__kb && window.__kb.s && window.__kb.s.online && window.__kb.s.online.on) return true;
      if (window.online && window.online.on) return true;
    } catch (e) {}
    var t = document.body ? document.body.innerText : '';
    return /Bạn cầm quân (ĐỎ|ĐEN)/.test(t) && /Kết nối trận thành công|khôi phục phòng đấu/.test(t);
  }
  function joinChallengeRoom(c) {
    try {
      var vs = document.getElementById('mode_variant'); if (vs) vs.value = c.variant;
      var md = document.getElementById('mode');
      if (md && md.value !== '2p_online') { md.value = '2p_online'; if (typeof onModeChange === 'function') onModeChange(); }
      if (typeof joinRoomByCode === 'function') joinRoomByCode(c.roomCode);
    } catch (e) {}
  }
  // Tới giờ: người thách tạo phòng riêng rồi lưu mã; đối thủ thấy mã thì tự vào.
  function maybeStart() {
    if (!detail || !token()) return;
    // Đang trong một ván online thì tuyệt đối không tạo/vào phòng thách đấu
    // nữa (trước đây thiếu chốt này nên giữa ván vẫn tạo phòng lặp, máy chủ
    // trả lỗi "đang ở trong một trận đấu chưa kết thúc" liên tục).
    if (isOnlineOn()) { modal.style.display = 'none'; return; }
    var c = detail, me = myId();
    if (Date.now() < new Date(c.scheduledAt).getTime()) return;
    // Tạo phòng: thử lại sau 20s nếu vẫn 'accepted' (lần trước rớt kết nối /
    // phòng chết được máy chủ trả về 'accepted') thay vì chỉ thử đúng 1 lần
    // mỗi lần tải trang rồi kẹt luôn.
    if (me === c.challengerId && c.status === 'accepted' &&
        Date.now() - (acted['create' + c.id] || 0) > 20000) {
      acted['create' + c.id] = Date.now();
      try {
        var vs = document.getElementById('mode_variant'); if (vs) vs.value = c.variant;
        var md = document.getElementById('mode');
        if (md && md.value !== '2p_online') { md.value = '2p_online'; if (typeof onModeChange === 'function') onModeChange(); }
        var pv = document.getElementById('chk-private-room'); if (pv) pv.checked = true;
        // Xóa mã phòng cũ trên dòng trạng thái trước khi tạo, tránh vớ phải
        // mã của phòng trước (đã chết) rồi lưu mã chết lên thách đấu.
        var st0 = document.getElementById('st'); if (st0) st0.textContent = 'Đang tạo phòng thách đấu…';
        if (typeof createRoom === 'function') createRoom();
      } catch (e) {}
      var tries = 0;
      var iv = setInterval(function () {
        tries++;
        var st = document.getElementById('st');
        var m = st && st.textContent.match(/KB-[A-Z0-9]{3,8}/i);
        if (m) {
          clearInterval(iv);
          api('/' + c.id + '/room', 'POST', { roomCode: m[0].toUpperCase() })
            .then(function (d) { detail = d; renderDetail(); }).catch(function () {});
        } else if (tries > 30) clearInterval(iv);
      }, 1000);
    }
    // Vào phòng: mỗi mã phòng chỉ tự vào 1 lần. Mã chết (máy chủ khởi động
    // lại) sẽ được máy chủ xóa và người thách tạo mã mới; mã mới hiện qua
    // lần dò chi tiết kế tiếp là tự vào tiếp. Không thử lại mù cùng một mã
    // chết 5 lần như trước — vừa không vào được, vừa chạm khóa nhập sai mã
    // 5 lần/phút của máy chủ. Nút "Vào phòng ngay" vẫn bấm tay được.
    if (me === c.opponentId && c.roomCode && acted['join' + c.id] !== c.roomCode && !isOnlineOn()) {
      acted['join' + c.id] = c.roomCode;
      joinChallengeRoom(c);
      // Đóng modal ngay khi vào được phòng.
      var watch = setInterval(function () {
        if (isOnlineOn()) { modal.style.display = 'none'; clearInterval(watch); }
      }, 1000);
      setTimeout(function () { clearInterval(watch); }, 60000);
    }
  }
})();

// Luận Chiến thành bong bóng dưới nút Hẹn đấu: chỉ người chơi trong ván
// (online.on) mới thấy bong bóng và mở được; khán giả/ngoài ván không thấy.
(function () {
  if (!/\/p\/arena\.html/.test(location.pathname)) return;
  var bubble, panel, open = false;
  function onlineOn() {
    try {
      // Xem ghi chú ở isOnlineOn: trạng thái ván online lộ qua window.__kb.
      if (window.__kb && window.__kb.s && window.__kb.s.online && window.__kb.s.online.on) return true;
      if (window.online && window.online.on) return true;
    } catch (e) {}
    var t = document.body ? document.body.innerText : '';
    return /Bạn cầm quân (ĐỎ|ĐEN)/.test(t) && /Kết nối trận thành công|khôi phục phòng đấu/.test(t);
  }
  function build() {
    var card = document.getElementById('room-chat-card');
    if (!card || bubble) return;
    bubble = document.createElement('button');
    bubble.type = 'button';
    bubble.textContent = '⚔️ Luận Chiến';
    bubble.style.cssText = 'position:fixed;left:14px;bottom:14px;z-index:9998;background:#3a2410;color:#ffd54f;border:1px solid #ffd54f;border-radius:999px;padding:10px 16px;font-weight:700;display:none;cursor:pointer';
    panel = document.createElement('div');
    panel.style.cssText = 'position:fixed;left:14px;bottom:64px;z-index:9998;width:min(92vw,360px);max-height:60vh;overflow:auto;display:none;background:#241708;border:1px solid #ffd54f;border-radius:14px;padding:10px';
    document.body.appendChild(bubble);
    document.body.appendChild(panel);
    panel.appendChild(card);
    card.style.display = '';
    bubble.onclick = function () {
      open = !open;
      panel.style.display = open ? 'block' : 'none';
    };
  }
  setInterval(function () {
    build();
    if (!bubble) return;
    var on = onlineOn();
    bubble.style.display = on ? 'block' : 'none';
    if (!on) { open = false; panel.style.display = 'none'; }
    // Vào được ván thì tự đóng cửa sổ thách đấu.
    if (on) {
      var m = document.getElementById('kb-ch-modal');
      if (m) m.style.display = 'none';
    }
  }, 1000);
})();

// Bong bóng cảnh báo thách đấu: đối thủ đã vào phòng / cả hai sẵn sàng thì
// hiện bong bóng nhấp nháy, bấm vào là tới bàn, khỏi mở lại link thách đấu.
(function () {
  var API = 'https://kybien-backend.onrender.com/api/challenges';
  function tok() { try { return localStorage.getItem('kybien_jwt_token') || ''; } catch (e) { return ''; } }
  function myId() {
    try {
      var u = JSON.parse(localStorage.getItem('kybien_user') || '{}');
      return u.id || u.userId || null;
    } catch (e) { return null; }
  }
  function alertFor(x, me, now) {
    if (!x || !me) return null;
    var at = new Date(x.scheduledAt).getTime();
    if (!(at > now - 60 * 60 * 1000)) return null;
    if (me === x.opponentId && x.status === 'room_created' && x.roomCode)
      return '⚔️ Đối thủ đã vào phòng — Bấm để vào bàn!';
    if (me === x.challengerId && x.status === 'playing')
      return '⚔️ Đối thủ đã vào phòng — Bấm để vào bàn!';
    if (x.status === 'accepted' && x.challengerReady && x.opponentReady && at <= now)
      return '⚔️ Cả hai đã sẵn sàng — Bấm để vào bàn!';
    return null;
  }
  var bubble = null;
  function show(c, text) {
    if (!bubble) {
      bubble = document.createElement('button');
      bubble.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:96px;z-index:99999;background:#b3281d;color:#fff;border:2px solid #ffd36a;border-radius:999px;padding:12px 20px;font-weight:bold;font-size:15px;box-shadow:0 4px 18px rgba(0,0,0,.5);cursor:pointer;animation:kbPulse 1s infinite alternate';
      var st = document.createElement('style');
      st.textContent = '@keyframes kbPulse{from{scale:1}to{scale:1.07}}';
      document.head.appendChild(st);
      document.body.appendChild(bubble);
    }
    bubble.textContent = text;
    bubble.onclick = function () { location.href = '/p/arena.html?challenge=' + c.id; };
    bubble.style.display = 'block';
  }
  function poll() {
    if (!tok()) return;
    fetch(API + '/mine', { headers: { Authorization: 'Bearer ' + tok() } })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var now = Date.now(), me = myId(), found = null, text = null;
        (d.challenges || []).forEach(function (x) {
          if (!found) { var t = alertFor(x, me, now); if (t) { found = x; text = t; } }
        });
        if (found && !/challenge=\d+/.test(location.search)) show(found, text);
        else if (bubble) bubble.style.display = 'none';
      }).catch(function () {});
  }
  setInterval(poll, 15000); poll();
})();
