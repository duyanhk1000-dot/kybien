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
