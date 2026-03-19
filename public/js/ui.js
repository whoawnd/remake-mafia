/* ============================================================
   Shadow Land — ui.js  v3.0
   새 UI 구조:
   - updateZoneImmersive : 몰입형 지역 패널 전체 업데이트
   - updateCharacterStrip : 상단 캐릭터 스트립
   - updateHUD : 타이머 SVG 기반
   - startTimer : SVG 원형 타이머 (stroke-dashoffset)
   ============================================================ */
'use strict';

const ui = (() => {
  let currentChatTab = 'public';
  let pingTimer      = null;
  let playersOpen    = false;

  // ──────────────────────────────────────────
  // 지형 정보 (클라이언트 복사)
  // ──────────────────────────────────────────
  const TERRAIN_INFO = {
    plains:    { icon:'🌾', atkMod:1.0, defMod:0.9,  desc:'탁 트인 평원 — 방어 불리' },
    forest:    { icon:'🌲', atkMod:0.9, defMod:1.2,  desc:'울창한 숲 — 방어 유리' },
    hills:     { icon:'⛰️', atkMod:1.1, defMod:1.1,  desc:'높은 언덕 — 균형 유리' },
    cave:      { icon:'🦇', atkMod:0.8, defMod:1.3,  desc:'어두운 동굴 — 수비 특화' },
    swamp:     { icon:'🌿', atkMod:0.8, defMod:0.8,  desc:'독 늪지 — 모든 능력 저하' },
    village:   { icon:'🏚️', atkMod:1.0, defMod:1.0,  desc:'폐허 마을 — 표준' },
    lava:      { icon:'🌋', atkMod:1.4, defMod:0.7,  desc:'용암 지대 — 공격 특화' },
    temple:    { icon:'🏛️', atkMod:1.2, defMod:1.2,  desc:'고대 신전 — 전반 강화' },
    mine:      { icon:'⛏️', atkMod:0.9, defMod:1.1,  desc:'광산 갱도 — 수비 소폭 유리' },
    tundra:    { icon:'❄️', atkMod:0.9, defMod:0.9,  desc:'얼음 설원 — 소폭 저하' },
    desert:    { icon:'🏜️', atkMod:1.1, defMod:0.8,  desc:'사막 — 공격 소폭 유리' },
    fortress:  { icon:'🏰', atkMod:1.3, defMod:1.3,  desc:'어둠의 요새 — 마피아 홈그라운드' },
    graveyard: { icon:'⚰️', atkMod:1.1, defMod:0.9,  desc:'묘지 — 공격 소폭 유리' },
    coast:     { icon:'🌊', atkMod:1.0, defMod:1.0,  desc:'절벽 해안 — 표준' },
    mountain:  { icon:'🗻', atkMod:1.2, defMod:1.0,  desc:'산 정상 — 공격 유리' }
  };

  // ──────────────────────────────────────────
  // 토스트
  // ──────────────────────────────────────────
  function showToast(msg, type = 'info', duration = 3000) {
    const c = document.getElementById('toastContainer');
    if (!c) return;
    const t = document.createElement('div');
    t.className   = `toast ${type}`;
    t.textContent = msg;
    c.appendChild(t);
    setTimeout(() => t.remove(), duration + 100);
  }

  // ──────────────────────────────────────────
  // 이벤트 로그
  // ──────────────────────────────────────────
  function addLogEntry(message, type = 'system') {
    const log = document.getElementById('eventLog');
    if (!log) return;
    const el = document.createElement('div');
    el.className = `log-entry ${type}`;
    const t = new Date().toLocaleTimeString('ko-KR', { hour:'2-digit', minute:'2-digit' });
    el.innerHTML = `<span style="color:var(--text-dim);font-size:.62rem">[${t}]</span> ${message}`;
    log.appendChild(el);
    log.scrollTop = log.scrollHeight;
    while (log.children.length > 100) log.removeChild(log.firstChild);
  }

  function clearLog() {
    const log = document.getElementById('eventLog');
    if (log) log.innerHTML = '';
  }

  // ──────────────────────────────────────────
  // 채팅
  // ──────────────────────────────────────────
  function appendChatMsg(payload, myId) {
    const c = document.getElementById('gameChatMessages');
    if (!c) return;
    const el   = document.createElement('div');
    const isMe = payload.playerId === myId;
    el.className = `chat-msg ${payload.type === 'team' ? 'team-msg' : ''}`;
    el.innerHTML = `<span class="msg-name${isMe ? ' me' : ''}">${escapeHtml(payload.playerName)}</span><span class="msg-sep">: </span><span class="msg-text">${escapeHtml(payload.message)}</span>`;
    c.appendChild(el);
    c.scrollTop = c.scrollHeight;
    if (payload.type === 'team' && currentChatTab !== 'team')
      document.getElementById('tabTeam')?.classList.add('has-notification');
    else if (payload.type !== 'team' && currentChatTab !== 'public')
      document.getElementById('tabPublic')?.classList.add('has-notification');
  }

  function switchChatTab(tab) {
    currentChatTab = tab;
    document.getElementById('tabPublic')?.classList.toggle('active', tab === 'public');
    document.getElementById('tabTeam')?.classList.toggle('active', tab === 'team');
    if (tab === 'public') document.getElementById('tabPublic')?.classList.remove('has-notification');
    else                  document.getElementById('tabTeam')?.classList.remove('has-notification');
  }

  function getCurrentChatTab() { return currentChatTab; }

  // ──────────────────────────────────────────
  // 핑 팝업
  // ──────────────────────────────────────────
  function showPingPopup(payload) {
    const popup   = document.getElementById('pingPopup');
    const fromEl  = document.getElementById('pingFrom');
    const msgEl   = document.getElementById('pingMessageDisplay');
    if (!popup) return;
    if (fromEl) fromEl.textContent = `📍 ${payload.from} → ${payload.targetZone}`;
    if (msgEl)  msgEl.textContent  = payload.message || '(핑!)';
    popup.classList.remove('hidden');
    if (pingTimer) clearTimeout(pingTimer);
    pingTimer = setTimeout(() => popup.classList.add('hidden'), 5000);
    addLogEntry(`📍 ${escapeHtml(payload.from)}의 핑: ${escapeHtml(payload.targetZone)} — "${escapeHtml(payload.message || '')}"`, 'ping');
  }

  function closePingPopup() {
    document.getElementById('pingPopup')?.classList.add('hidden');
    if (pingTimer) clearTimeout(pingTimer);
  }

  // ──────────────────────────────────────────
  // 플레이어 오버레이
  // ──────────────────────────────────────────
  function togglePlayersOverlay() {
    playersOpen = !playersOpen;
    document.getElementById('playersListPopup')?.classList.toggle('hidden', !playersOpen);
  }

  function updatePlayersOverlay(allPlayers, myId) {
    const c     = document.getElementById('playersList');
    const count = document.getElementById('aliveCount');
    if (!c) return;
    const alive = allPlayers.filter(p => p.alive).length;
    if (count) count.textContent = alive;
    c.innerHTML = '';
    allPlayers.forEach(p => {
      const el  = document.createElement('div');
      el.className = 'player-entry';
      const roleColors = { citizen:'#4a9eff', tanker:'#00e5cc', healer:'#2dc653', mafia:'#e63946', spy:'#9b5de5' };
      const color = p.id === myId ? '#4a9eff' : (p.alive ? (roleColors[p.role] || '#c4a35a') : '#444');
      el.innerHTML = `
        <span class="player-entry-dot" style="background:${color}"></span>
        <span class="player-entry-name">${escapeHtml(p.name)}${p.id === myId ? ' (나)' : ''}</span>
        <span class="player-entry-status ${p.alive ? 'alive' : 'dead'}">${p.alive ? '생존' : '💀'}</span>
      `;
      c.appendChild(el);
    });
  }

  // ──────────────────────────────────────────
  // HUD
  // ──────────────────────────────────────────
  function updateHUD(gameState, myPlayer) {
    const turnEl = document.getElementById('hudTurn');
    if (turnEl) turnEl.textContent = gameState.turn;

    const roleEl  = document.getElementById('myRoleName');
    const roleDot = document.getElementById('myRoleDot');
    if (roleEl && myPlayer) {
      const rNames  = { citizen:'시민', tanker:'탱커', healer:'힐러', mafia:'마피아', spy:'스파이' };
      const rColors = { citizen:'#4a9eff', tanker:'#00e5cc', healer:'#2dc653', mafia:'#e63946', spy:'#9b5de5' };
      roleEl.textContent = rNames[myPlayer.role] || '-';
      if (roleDot) roleDot.style.background = rColors[myPlayer.role] || '#c4a35a';
    }

    if (myPlayer) {
      const atkEl = document.getElementById('hudAtk');
      const defEl = document.getElementById('hudDef');
      if (atkEl) atkEl.textContent = myPlayer.stats?.attack  ?? 10;
      if (defEl) defEl.textContent = myPlayer.stats?.defense ?? 10;
    }

    const prog = document.getElementById('turnProgressText');
    if (prog) prog.textContent = `${gameState.turnCompletedCount}/${gameState.totalAlive} 완료`;
  }

  // ──────────────────────────────────────────
  // SVG 원형 타이머
  // ──────────────────────────────────────────
  let timerInterval = null;
  let timerTotal    = 120;
  const CIRC = 113.1; // 2π × 18

  function startTimer(sec) {
    timerTotal = sec;
    if (timerInterval) clearInterval(timerInterval);

    const fill = document.getElementById('timerCircle');
    const text = document.getElementById('timerText');
    let remaining = sec;

    function tick() {
      if (text) text.textContent = remaining;
      if (fill) {
        const pct     = Math.max(0, remaining / timerTotal);
        const offset  = CIRC * (1 - pct);
        fill.style.strokeDashoffset = offset;
        if (remaining <= 20) {
          fill.classList.add('warning');
          if (remaining <= 10 && remaining > 0) showToast(`⏰ ${remaining}초!`, 'warning', 900);
        } else {
          fill.classList.remove('warning');
        }
      }
    }

    tick();
    timerInterval = setInterval(() => {
      remaining--;
      tick();
      if (remaining <= 0) { clearInterval(timerInterval); timerInterval = null; }
    }, 1000);
  }

  function stopTimer() {
    if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
  }

  // ──────────────────────────────────────────
  // 캐릭터 스트립
  // ──────────────────────────────────────────
  function updateCharacterStrip(myPlayer) {
    if (!myPlayer) return;
    const img = document.getElementById('charAvatarImg');
    if (img) { img.src = getRoleImage(myPlayer.role); img.alt = myPlayer.role || ''; }

    const nameEl = document.getElementById('charStripName');
    if (nameEl) {
      const rNames = { citizen:'시민', tanker:'탱커', healer:'힐러', mafia:'마피아', spy:'스파이' };
      nameEl.textContent = rNames[myPlayer.role] || myPlayer.role || '-';
    }

    const atk = myPlayer.stats?.attack  ?? 10;
    const def = myPlayer.stats?.defense ?? 10;
    const atkEl = document.getElementById('statAtkVal');
    const defEl = document.getElementById('statDefVal');
    if (atkEl) atkEl.textContent = atk;
    if (defEl) defEl.textContent = def;

    const boost = document.getElementById('boostBadge');
    if (boost) boost.classList.toggle('hidden', !(myPlayer.defenseBoost > 0));
  }

  // ──────────────────────────────────────────
  // 몰입형 지역 정보 패널 전체 업데이트
  // ──────────────────────────────────────────
  function updateZoneImmersive(zone, myPlayer, onMonsterClick, onGimmickClick, onDuelTargetClick) {
    if (!zone) return;

    const terrain = TERRAIN_INFO[zone.type] || { icon:'🗺️', atkMod:1.0, defMod:1.0, desc:zone.type };

    // 구역 이름 & 설명
    _setText('zoneMainName', zone.name);
    _setText('zoneSubDesc',  terrain.desc);
    _setText('zoneTypeIcon', terrain.icon);

    // 지형 보정 칩
    const chipEl = document.getElementById('zoneCombatChips');
    if (chipEl) {
      chipEl.innerHTML = '';
      chipEl.appendChild(_makeChip('공격', terrain.atkMod));
      chipEl.appendChild(_makeChip('방어', terrain.defMod));
    }

    // ── 몬스터 ──
    const monsters = zone.monsters?.filter(m => m.alive && !m.hidden) || [];
    const monList  = document.getElementById('zoneMonsterList');
    const monCount = document.getElementById('monsterCount');
    if (monCount) monCount.textContent = monsters.length;
    if (monList) {
      monList.innerHTML = '';
      if (!monsters.length) {
        monList.innerHTML = '<div class="zone-empty-hint">몬스터 없음</div>';
      } else {
        monsters.forEach(m => {
          const el = document.createElement('div');
          el.className = 'monster-item';
          el.innerHTML = `
            <span class="monster-icon">${m.icon}</span>
            <div class="monster-info">
              <div class="monster-name">${m.name}</div>
              <div class="monster-stats">공격력 ${m.atkPow} · 턴 소모 ${m.turnCost} · 보상 +${m.statReward}</div>
            </div>
            ${m.isBoss ? '<span class="monster-boss-badge">BOSS</span>' : ''}
          `;
          el.onclick = () => onMonsterClick && onMonsterClick(m);
          monList.appendChild(el);
        });
      }
    }

    // ── 기믹 ──
    const gimmicks = zone.gimmicks?.filter(g => !g.hidden) || [];
    const gimmList  = document.getElementById('zoneGimmickList');
    const gimmCount = document.getElementById('gimmickCount');
    if (gimmCount) gimmCount.textContent = gimmicks.filter(g => !g.used).length;
    if (gimmList) {
      gimmList.innerHTML = '';
      if (!gimmicks.length) {
        gimmList.innerHTML = '<div class="zone-empty-hint">기믹 없음</div>';
      } else {
        gimmicks.forEach(g => {
          const el = document.createElement('div');
          const canUse = !g.used && !(g.type === 'passage' && myPlayer?.role !== 'citizen');
          el.className = `gimmick-item${canUse ? ' clickable' : ''}${g.used ? ' used' : ''}`;
          el.innerHTML = `
            <span class="gimmick-icon">${g.icon}</span>
            <div class="gimmick-info">
              <div class="gimmick-name">${g.name}</div>
              <div class="gimmick-desc" title="${escapeHtml(g.desc)}">${g.desc}</div>
            </div>
            ${g.used ? '<span class="gimmick-used-badge">사용됨</span>' : ''}
            ${g.type === 'passage' && myPlayer?.role !== 'citizen' ? '<span class="gimmick-used-badge">시민 전용</span>' : ''}
          `;
          if (canUse) el.onclick = () => onGimmickClick && onGimmickClick(g);
          gimmList.appendChild(el);
        });
      }
    }

    // ── 플레이어 ──
    const players = zone.playersInZone || [];
    const corpses  = zone.corpses || [];
    const playList  = document.getElementById('zonePlayerList');
    const playCount = document.getElementById('playersCount');
    if (playCount) playCount.textContent = players.length;
    if (playList) {
      playList.innerHTML = '';
      if (!players.length) {
        playList.innerHTML = '<div class="zone-empty-hint">혼자</div>';
      } else {
        const roleColors = { citizen:'#4a9eff', tanker:'#00e5cc', healer:'#2dc653', mafia:'#e63946', spy:'#9b5de5' };
        const rNames     = { citizen:'시민', tanker:'탱커', healer:'힐러', mafia:'마피아', spy:'스파이' };
        players.forEach(p => {
          const el = document.createElement('div');
          el.className = `player-zone-item${p.isMe ? ' me' : ''}`;
          const color = p.role ? (roleColors[p.role] || '#c4a35a') : '#c4a35a';
          const roleLbl = p.role ? (rNames[p.role] || '???') : '???';
          el.innerHTML = `
            <div class="player-zone-avatar" style="background:${color}">${(p.name||'?').charAt(0).toUpperCase()}</div>
            <div>
              <div class="player-zone-name">${escapeHtml(p.name)}</div>
              <div style="font-size:.65rem;color:var(--text-dim)">${p.isMe ? '나' : roleLbl}</div>
            </div>
            ${p.isMe ? '<span class="player-zone-me-badge">나</span>' : ''}
          `;
          // 결투 버튼 (상대 플레이어에게만, 스펙테이터 아닐 때)
          if (!p.isMe && onDuelTargetClick && myPlayer) {
            const duelBtn = document.createElement('button');
            duelBtn.title = '결투 신청';
            duelBtn.style.cssText = 'background:rgba(230,57,70,.2);border:1px solid rgba(230,57,70,.4);color:var(--red);padding:3px 9px;border-radius:8px;cursor:pointer;font-size:.68rem;margin-left:auto;transition:all .2s;flex-shrink:0;font-family:var(--ff-body);';
            duelBtn.innerHTML = '⚔️ 결투';
            duelBtn.onmouseenter = () => { duelBtn.style.background = 'rgba(230,57,70,.4)'; };
            duelBtn.onmouseleave = () => { duelBtn.style.background = 'rgba(230,57,70,.2)'; };
            duelBtn.onclick = (e) => { e.stopPropagation(); onDuelTargetClick(p); };
            el.appendChild(duelBtn);
          }
          playList.appendChild(el);
        });
      }
    }

    // ── 시체 ──
    const corpseCard  = document.getElementById('corpseCard');
    const corpseList  = document.getElementById('zoneCorpseList');
    const corpseCount = document.getElementById('corpseCount');
    if (corpses.length > 0) {
      corpseCard?.classList.remove('hidden');
      if (corpseCount) corpseCount.textContent = corpses.length;
      if (corpseList) {
        corpseList.innerHTML = '';
        corpses.forEach(c => {
          const el = document.createElement('div');
          el.className = 'corpse-item';
          el.innerHTML = `
            <span class="corpse-item-icon">💀</span>
            <span class="corpse-item-name">${escapeHtml(c.name)}</span>
            <span class="corpse-item-turn">턴 ${c.turn}</span>
          `;
          corpseList.appendChild(el);
        });
      }
    } else {
      corpseCard?.classList.add('hidden');
    }

    // 플레이어 카드 없으면 전체 너비 유지
    // (CSS grid-column:1/-1 으로 처리)
  }

  function _setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  }

  function _makeChip(label, mod) {
    const chip = document.createElement('span');
    let cls = '';
    if (label === '공격') cls = mod > 1.0 ? 'atk-up' : (mod < 1.0 ? 'atk-down' : '');
    else                  cls = mod > 1.0 ? 'def-up' : (mod < 1.0 ? 'def-down' : '');
    chip.className = `terrain-chip ${cls}`.trim();
    const arrow = mod > 1.0 ? '▲' : (mod < 1.0 ? '▼' : '=');
    chip.textContent = `${label} ${arrow}×${mod.toFixed(1)}`;
    return chip;
  }

  // ──────────────────────────────────────────
  // 행동 선택 표시
  // ──────────────────────────────────────────
  function updateActionDisplay(action, detail) {
    const el = document.getElementById('actionSelectedDisplay');
    if (!el) return;
    if (!action) {
      el.className = 'action-selected-display';
      el.innerHTML = '<i class="fas fa-hourglass-half"></i> 행동을 선택하세요';
      return;
    }
    el.className = 'action-selected-display has-action';
    const icons = { move:'🚶', fight:'⚔️', duel:'🗡️', gimmick:'✨', ping:'📍', camera:'📷' };
    const names = { move:'이동', fight:'몬스터 전투', duel:'결투', gimmick:'기믹 사용', ping:'핑 전송', camera:'카메라 설치' };
    el.innerHTML = `${icons[action] || '✓'} <strong>${names[action] || action}</strong>${detail ? ` — ${detail}` : ''}`;
  }

  // ──────────────────────────────────────────
  // 역할 이미지
  // ──────────────────────────────────────────
  function getRoleImage(role) {
    return ({
      citizen: 'images/char_citizen.png',
      tanker:  'images/char_tanker.png',
      healer:  'images/char_healer.png',
      mafia:   'images/char_mafia.png',
      spy:     'images/char_spy.png'
    })[role] || '';
  }

  // ──────────────────────────────────────────
  // 게임 오버
  // ──────────────────────────────────────────
  function showGameOver(winner, events) {
    const ov    = document.getElementById('gameOverOverlay');
    const icon  = document.getElementById('gameOverIcon');
    const title = document.getElementById('gameOverTitle');
    const res   = document.getElementById('gameOverResult');
    const evEl  = document.getElementById('gameOverEvents');
    if (!ov) return;
    if (winner === 'citizen') {
      icon.textContent  = '🏆';
      title.textContent = '시민 팀 승리!';
      res.textContent   = '마피아가 전멸했습니다. 정의가 승리했습니다!';
      title.style.color = '#4a9eff';
    } else {
      icon.textContent  = '💀';
      title.textContent = '마피아 팀 승리!';
      res.textContent   = '시민 팀이 전멸했습니다. 어둠이 땅을 지배합니다...';
      title.style.color = '#e63946';
    }
    if (evEl && events) {
      evEl.innerHTML = '';
      events.filter(e => e.message).forEach(e => {
        const item = document.createElement('div');
        item.className = 'game-over-event-item';
        item.textContent = e.message;
        evEl.appendChild(item);
      });
    }
    ov.classList.remove('hidden');
  }

  // ──────────────────────────────────────────
  // 유틸
  // ──────────────────────────────────────────
  function escapeHtml(str) {
    if (!str) return '';
    const d = document.createElement('div');
    d.textContent = String(str);
    return d.innerHTML;
  }

  // ── 하위 호환 (구버전 game.js 호출 대비) ──
  function updateCharacterPanel(myPlayer, zones) { updateCharacterStrip(myPlayer); }
  function updateZonePanel(zone, myPlayer, onMonsterClick, onGimmickClick) {
    updateZoneImmersive(zone, myPlayer, onMonsterClick, onGimmickClick, null);
  }

  return {
    showToast, addLogEntry, clearLog,
    appendChatMsg, switchChatTab, getCurrentChatTab,
    showPingPopup, closePingPopup,
    togglePlayersOverlay, updatePlayersOverlay,
    updateHUD, startTimer, stopTimer,
    updateCharacterStrip, updateCharacterPanel,
    updateZoneImmersive, updateZonePanel,
    updateActionDisplay, getRoleImage,
    showGameOver, escapeHtml
  };
})();
