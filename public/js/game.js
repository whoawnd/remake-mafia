/* ============================================================
   Shadow Land — game.js  v3.0
   새 기능:
   - openMapModal / closeMapModal : 지도 모달로 이동
   - openPingModal / closePingModal : 핑 구역 선택 모달
   - openCameraModal / closeCameraModal : 카메라 설치 모달
   - useRandomGimmick : 기믹 즉시 랜덤 적용
   - cancelTurn : 턴 완료 취소
   - 지형 배경 자동 전환 (내 구역 바뀔 때)
   - 결투 대상 모달 분리
   ============================================================ */
'use strict';

const game = (() => {
  let ws   = null;
  let duelTimerInterval = null;

  let state = {
    playerId:    null,
    playerName:  null,
    roomId:      null,
    role:        null,
    gameState:   null,
    myPlayer:    null,
    currentAction:       null,
    currentActionDetail: null,
    selectedTarget:      null,
    turnDone:    false,
    cameraCount: 0,
    isSpectator: false,
    pendingDuelId: null,
    mapModalOpen:  false,
    pingModalOpen: false,
    cameraModalOpen: false
  };

  // ──────────────────────────────────────────
  // 초기화
  // ──────────────────────────────────────────
  function init() {
    state.roomId     = sessionStorage.getItem('sl_room');
    state.playerId   = sessionStorage.getItem('sl_player');
    state.playerName = sessionStorage.getItem('sl_name');
    const roleRaw    = sessionStorage.getItem('sl_role');

    state.isSpectator = sessionStorage.getItem('sl_spectator') === 'true';

    if (!state.roomId || !state.playerName) {
      showFallback('게임 정보가 없습니다. 로비로 이동합니다.');
      setTimeout(() => window.location.href = '/', 2500);
      return;
    }
    if (roleRaw) {
      try { state.role = JSON.parse(roleRaw).role; } catch (e) {}
    }

    const hudRoom = document.getElementById('hudRoomId');
    if (hudRoom) hudRoom.textContent = state.roomId;

    if (state.isSpectator) activateSpectatorUI();
    connect();
  }

  // ──────────────────────────────────────────
  // WebSocket
  // ──────────────────────────────────────────
  function connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}`);

    ws.onopen = () => {
      if (state.isSpectator) {
        send('joinSpectator', { name: state.playerName, roomId: state.roomId });
      } else {
        send('reconnect', { name: state.playerName, roomId: state.roomId });
      }
    };
    ws.onmessage = (e) => {
      try { handleMessage(JSON.parse(e.data)); } catch (err) { console.error(err); }
    };
    ws.onclose = () => {
      ui.showToast('연결 끊김, 재연결 중...', 'error');
      setTimeout(connect, 3000);
    };
    ws.onerror = (e) => console.error('WS err:', e);
  }

  function send(type, payload = {}) {
    if (ws && ws.readyState === WebSocket.OPEN)
      ws.send(JSON.stringify({ type, payload }));
  }

  // ──────────────────────────────────────────
  // 메시지 라우팅
  // ──────────────────────────────────────────
  function handleMessage(msg) {
    switch (msg.type) {
      case 'connected':          break;
      case 'reconnectSuccess':   onReconnectSuccess(msg.payload);  break;
      case 'reconnectFailed':    onReconnectFailed(msg.payload);   break;
      case 'spectatorJoined':    onSpectatorJoined(msg.payload);   break;
      case 'joinedRoom':         break;
      case 'gameState':          onGameState(msg.payload);         break;
      case 'gameStarted':        onGameStarted(msg.payload);       break;
      case 'roleAssigned':       onRoleAssigned(msg.payload);      break;
      case 'newTurn':            onNewTurn(msg.payload);           break;
      case 'turnStatus':         onTurnStatus(msg.payload);        break;
      case 'turnTimeout':        onTurnTimeout(msg.payload);       break;
      case 'turnEvents':         onTurnEvents(msg.payload);        break;
      case 'pingReceived':       onPingReceived(msg.payload);      break;
      case 'cameraPlaced':       onCameraPlaced(msg.payload);      break;
      case 'actionConfirmed':    onActionConfirmed(msg.payload);   break;
      case 'duelProposal':       onDuelProposal(msg.payload);      break;
      case 'duelIncoming':       onDuelIncoming(msg.payload);      break;
      case 'duelResolved':       onDuelResolved(msg.payload);      break;
      case 'duelExpired':        onDuelExpired(msg.payload);       break;
      case 'chat':               onChat(msg.payload);              break;
      case 'teamChat':           onTeamChat(msg.payload);          break;
      case 'playerDisconnected': onPlayerDisconnected(msg.payload); break;
      case 'gameOver':           onGameOver(msg.payload);          break;
      case 'turnCancelled':      onTurnCancelled(msg.payload);     break;
      case 'lobbyUpdate':        break;
      case 'error':
        ui.showToast(msg.payload?.msg || '오류', 'error');
        console.warn('Server error:', msg.payload?.msg);
        break;
    }
  }

  // ──────────────────────────────────────────
  // 재접속 / 관전
  // ──────────────────────────────────────────
  function onReconnectSuccess(p) {
    state.playerId = p.playerId;
    state.role     = p.role;
    sessionStorage.setItem('sl_player', p.playerId);
    if (p.role) sessionStorage.setItem('sl_role', JSON.stringify({ role: p.role, roleName: p.roleName, roleColor: p.roleColor, team: p.team }));

    if (!p.alive) {
      state.isSpectator = true;
      activateSpectatorUI();
    }

    ui.addLogEntry('🔗 게임에 복귀했습니다.', 'system');
    ui.showToast('복귀 성공!', 'success');
  }

  function onReconnectFailed(p) {
    ui.showToast(p?.reason || '재접속 실패', 'error');
    setTimeout(() => window.location.href = '/', 3000);
  }

  function onSpectatorJoined(p) {
    state.isSpectator = true;
    activateSpectatorUI();
    ui.addLogEntry('👁️ 관전 모드로 입장했습니다.', 'system');
  }

  function activateSpectatorUI() {
    document.getElementById('spectatorBadge')?.classList.remove('hidden');
    document.getElementById('spectatorOverlay')?.classList.remove('hidden');
    // 행동 버튼, 턴 완료 숨김
    document.querySelector('.action-bar')?.classList.add('hidden');
    document.querySelector('.turn-area')?.style && (document.querySelector('.turn-area').style.display = 'none');
    document.getElementById('myCharStrip')?.classList.add('hidden');
  }

  // ──────────────────────────────────────────
  // 게임 상태 처리
  // ──────────────────────────────────────────
  function onGameState(p) {
    const prevZoneId = state.myPlayer?.zoneId;
    state.gameState = p;
    state.myPlayer  = p.myPlayer;

    if (!state.role && state.myPlayer?.role) {
      state.role = state.myPlayer.role;
      sessionStorage.setItem('sl_role', JSON.stringify({ role: state.role }));
    }

    // 사망 감지 → 관전 전환
    if (state.myPlayer && !state.myPlayer.alive && !state.isSpectator) {
      state.isSpectator = true;
      activateSpectatorUI();
      ui.showToast('💀 사망했습니다. 관전 모드로 전환됩니다.', 'error', 6000);
      ui.addLogEntry('💀 사망 — 관전 모드로 전환', 'death');
    }

    // 관전 턴 표시
    const specTurn = document.getElementById('spectatorTurn');
    if (specTurn) specTurn.textContent = `턴 ${p.turn}`;

    // 지형 배경 업데이트 (구역 변경 시)
    const newZoneId = state.myPlayer?.zoneId ?? 0;
    if (prevZoneId !== newZoneId || !document.getElementById('zoneBgLayer').style.backgroundImage) {
      updateZoneBackground(p.zones?.[newZoneId]);
    }

    ui.updateHUD(p, state.myPlayer);
    ui.updatePlayersOverlay(p.allPlayers || [], state.playerId);

    if (!state.isSpectator && state.myPlayer) {
      ui.updateCharacterStrip(state.myPlayer);
      const zone = p.zones?.[state.myPlayer.zoneId];
      if (zone) {
        ui.updateZoneImmersive(zone, state.myPlayer, onMonsterClick, onGimmickClick, onDuelTargetClick);
        updateActionButtonsForRole();
      }
      if (state.myPlayer.role === 'mafia') {
        document.getElementById('btnCamera')?.classList.remove('hidden');
        state.cameraCount = (state.myPlayer.cameras || []).length;
        updateCameraCountDisplay();
      }
    }

    // 지도 모달이 열려 있으면 실시간 업데이트
    if (state.mapModalOpen) renderMapModal();
    if (state.pingModalOpen) renderPingModal();
    if (state.cameraModalOpen) renderCameraModal();
  }

  // 지형 배경 교체
  function updateZoneBackground(zone) {
    const bg = document.getElementById('zoneBgLayer');
    if (!bg || !zone) return;
    const imgMap = {
      plains:'images/terrain_plains.png', forest:'images/terrain_forest.png',
      hills:'images/terrain_hills.png',   cave:'images/terrain_cave.png',
      swamp:'images/terrain_swamp.png',   village:'images/terrain_village.png',
      lava:'images/terrain_lava.png',     temple:'images/terrain_temple.png',
      mine:'images/terrain_mine.png',     tundra:'images/terrain_tundra.png',
      desert:'images/terrain_desert.png', fortress:'images/terrain_fortress.png',
      graveyard:'images/terrain_graveyard.png', coast:'images/terrain_coast.png',
      mountain:'images/terrain_mountain.png'
    };
    bg.style.backgroundImage = `url(${imgMap[zone.type] || imgMap.plains})`;
    bg.style.backgroundSize  = 'cover';
    bg.style.backgroundPosition = 'center';
  }

  function onGameStarted(p) {
    ui.addLogEntry('⚔️ 게임이 시작되었습니다!', 'system');
    ui.startTimer(120);
  }

  function onRoleAssigned(p) {
    state.role = p.role;
    sessionStorage.setItem('sl_role', JSON.stringify(p));
    ui.addLogEntry(`🎭 역할: ${p.roleName}`, 'system');
  }

  function onNewTurn(p) {
    state.turnDone          = false;
    state.currentAction     = null;
    state.currentActionDetail = null;
    state.selectedTarget    = null;

    if (!state.isSpectator) {
      const btnC = document.getElementById('btnTurnComplete');
      const btnX = document.getElementById('btnTurnCancel');
      if (btnC) { btnC.disabled = false; btnC.classList.remove('done'); btnC.innerHTML = '<i class="fas fa-check-double"></i><span>턴 완료</span>'; }
      if (btnX) btnX.classList.add('hidden');
      cancelAction();
      ui.updateActionDisplay(null);
    }
    ui.startTimer(p.timeLimit || 120);
    ui.addLogEntry(`🔄 턴 ${p.turn} 시작 (${p.timeLimit}초)`, 'system');
    if (!state.isSpectator) ui.showToast(`턴 ${p.turn} 시작!`, 'info');
  }

  function onTurnStatus(p) {
    const el = document.getElementById('turnProgressText');
    if (el) el.textContent = `${p.completedCount}/${p.totalAlive} 완료`;
  }

  function onTurnTimeout(p) {
    ui.stopTimer();
    ui.showToast('⏰ 시간 초과!', 'warning');
    ui.addLogEntry('⏰ 시간 초과 — 자동 진행', 'system');
  }

  function onTurnEvents(p) {
    ui.stopTimer();
    if (!p.events) return;
    p.events.forEach(ev => {
      if (!ev.message) return;
      let t = 'system';
      if (ev.type === 'playerDeath' || ev.type === 'mafiaExecuted') t = 'death';
      else if (ev.type === 'monsterDefeated' || ev.type === 'duelResult' || ev.type === 'fightFailed') t = 'combat';
      else if (ev.type === 'gimmick') t = 'gimmick';
      else if (ev.type === 'move')    t = 'move';
      else if (ev.type === 'zoneShrinkWarning' || ev.type === 'zoneClosed' || ev.type === 'forcedMove') t = 'shrink';
      ui.addLogEntry(ev.message, t);
      if (t === 'death')  ui.showToast(ev.message, 'error', 5000);
      else if (t === 'shrink') ui.showToast(ev.message, 'warning', 5000);
    });
  }

  function onPingReceived(p) { ui.showPingPopup(p); }

  function onCameraPlaced(p) {
    state.cameraCount = (p.cameras || []).length;
    updateCameraCountDisplay();
    ui.showToast(`📷 카메라 설치 (${state.cameraCount}/3)`, 'success');
    closeCameraModal();
    cancelAction();
  }

  function onActionConfirmed(p) {
    const names = { move:'이동', fight:'몬스터 전투', gimmick:'기믹 사용', ping:'핑', camera:'카메라', duel:'결투 신청' };
    ui.addLogEntry(`✓ ${names[p.actionType] || p.actionType}`, 'system');
  }

  // ──────────────────────────────────────────
  // 결투 이벤트
  // ──────────────────────────────────────────
  function onDuelProposal(p) {
    state.pendingDuelId = p.duelId;

    document.getElementById('duelZoneName').textContent    = p.zoneName;
    document.getElementById('duelTerrainDesc').textContent = `🗺️ ${p.terrainDesc}`;
    const atkModEl = document.getElementById('duelAtkMod');
    const defModEl = document.getElementById('duelDefMod');
    if (atkModEl) atkModEl.textContent = `×${p.atkMod.toFixed(1)}`;
    if (defModEl) defModEl.textContent = `×${p.defMod.toFixed(1)}`;

    document.getElementById('myDuelAtk').textContent     = p.myStats.attack;
    document.getElementById('myDuelDef').textContent     = p.myStats.defense;
    document.getElementById('duelEnemyName').textContent = `${p.enemyName} (보정 후)`;
    document.getElementById('enemyDuelAtk').textContent  = p.enemyStats.attack;
    document.getElementById('enemyDuelDef').textContent  = p.enemyStats.defense;

    const predictEl = document.getElementById('duelPredict');
    const myWin  = p.myStats.attack  > p.enemyStats.defense;
    const enyWin = p.enemyStats.attack > p.myStats.defense;
    if (myWin && !enyWin) {
      predictEl.className = 'duel-predict win';
      predictEl.textContent = '✅ 예측: 승리 — 상대를 처치할 수 있습니다!';
    } else if (enyWin && !myWin) {
      predictEl.className = 'duel-predict lose';
      predictEl.textContent = '⚠️ 예측: 패배 위험 — 반격으로 사망할 수 있습니다!';
    } else if (myWin && enyWin) {
      predictEl.className = 'duel-predict lose';
      predictEl.textContent = '⚔️ 예측: 상호 공격 — 양쪽 모두 위험!';
    } else {
      predictEl.className = 'duel-predict draw';
      predictEl.textContent = '🤝 예측: 무승부 — 서로를 이기지 못합니다.';
    }

    startDuelTimer(p.timeLimit || 20);
    document.getElementById('duelModal')?.classList.remove('hidden');
    ui.addLogEntry(`⚔️ 결투 신청: ${p.enemyName}과(와)의 전투`, 'combat');
  }

  function startDuelTimer(sec) {
    stopDuelTimer();
    let remaining = sec;
    const countEl = document.getElementById('duelTimerCount');
    const fill    = document.getElementById('duelTimerFill');

    if (countEl) countEl.textContent = remaining;
    if (fill) {
      fill.style.transition = 'none';
      fill.style.width      = '100%';
      setTimeout(() => {
        fill.style.transition = `width ${sec}s linear`;
        fill.style.width      = '0%';
      }, 50);
    }

    duelTimerInterval = setInterval(() => {
      remaining--;
      if (countEl) {
        countEl.textContent = remaining;
        if (remaining <= 5) countEl.style.color = 'var(--red)';
      }
      if (remaining <= 0) {
        stopDuelTimer();
        decideDuel('spare');
      }
    }, 1000);
  }

  function stopDuelTimer() {
    if (duelTimerInterval) { clearInterval(duelTimerInterval); duelTimerInterval = null; }
    const countEl = document.getElementById('duelTimerCount');
    if (countEl) countEl.style.color = '';
  }

  function onDuelIncoming(p) {
    const popup = document.getElementById('duelIncomingPopup');
    const text  = document.getElementById('duelIncomingText');
    if (text) text.textContent = `⚔️ ${p.attackerName}이(가) 결투를 신청했습니다! (${p.zoneName})`;
    popup?.classList.remove('hidden');
    setTimeout(() => popup?.classList.add('hidden'), 6000);
    ui.addLogEntry(`⚔️ ${p.attackerName}에게 결투 신청을 받았습니다!`, 'combat');
    ui.showToast(`${p.attackerName}이(가) 결투를 신청했습니다!`, 'warning', 6000);
  }

  function onDuelResolved(p) {
    document.getElementById('duelModal')?.classList.add('hidden');
    document.getElementById('duelIncomingPopup')?.classList.add('hidden');
    stopDuelTimer();
    state.pendingDuelId = null;
  }

  function onDuelExpired(p) {
    document.getElementById('duelModal')?.classList.add('hidden');
    stopDuelTimer();
    state.pendingDuelId = null;
    ui.showToast('결투 시간이 초과되었습니다.', 'warning');
  }

  function decideDuel(decision) {
    if (!state.pendingDuelId) return;
    send('duelDecision', { duelId: state.pendingDuelId, decision });
    document.getElementById('duelModal')?.classList.add('hidden');
    stopDuelTimer();
    state.pendingDuelId = null;
    if (decision === 'kill') {
      state.turnDone = true;
      const btn = document.getElementById('btnTurnComplete');
      if (btn) { btn.disabled = true; btn.classList.add('done'); btn.innerHTML = '<i class="fas fa-check-double"></i><span>대기 중...</span>'; }
      document.getElementById('btnTurnCancel')?.classList.add('hidden');
    }
  }

  // ──────────────────────────────────────────
  // 채팅
  // ──────────────────────────────────────────
  function onChat(p) { ui.appendChatMsg(p, state.playerId); }
  function onTeamChat(p) { ui.appendChatMsg({ ...p, type: 'team' }, state.playerId); }
  function onPlayerDisconnected(p) {
    ui.addLogEntry(`⚠️ ${ui.escapeHtml(p.playerName)} 연결 끊김`, 'system');
    ui.showToast(`${p.playerName} 연결 끊김`, 'warning');
  }

  function onGameOver(p) {
    ui.stopTimer();
    stopDuelTimer();
    ui.showGameOver(p.winner, p.events);
    ui.addLogEntry(p.winner === 'citizen' ? '🏆 시민 팀 승리! 마피아 전멸!' : '💀 마피아 팀 승리!',
      p.winner === 'citizen' ? 'system' : 'death');
  }

  function onTurnCancelled(p) {
    state.turnDone = false;
    const btn  = document.getElementById('btnTurnComplete');
    const btnX = document.getElementById('btnTurnCancel');
    if (btn)  { btn.disabled = false; btn.classList.remove('done'); btn.innerHTML = '<i class="fas fa-check-double"></i><span>턴 완료</span>'; }
    if (btnX) btnX.classList.add('hidden');
    ui.showToast('턴 완료가 취소되었습니다.', 'warning');
    ui.addLogEntry('↩️ 턴 취소 확인', 'system');
  }

  // ══════════════════════════════════════════
  // 지도 모달 (이동)
  // ══════════════════════════════════════════
  function openMapModal() {
    if (state.isSpectator) { ui.showToast('관전 중에는 이동할 수 없습니다.', 'info'); return; }
    if (state.turnDone)    { ui.showToast('이미 턴을 완료했습니다.', 'info'); return; }
    state.mapModalOpen = true;
    state.currentAction = 'move';
    renderMapModal();
    document.getElementById('mapModal')?.classList.remove('hidden');
  }

  function closeMapModal() {
    state.mapModalOpen = false;
    document.getElementById('mapModal')?.classList.add('hidden');
    if (state.currentAction === 'move') cancelAction();
  }

  function renderMapModal() {
    const grid = document.getElementById('mapModalGrid');
    if (!grid || !state.gameState) return;
    mapRenderer.renderModal(grid, state.gameState, state, (zoneId) => {
      const zone = state.gameState.zones?.[zoneId];
      if (!zone) return;
      if (zone.closed) { ui.showToast('붕괴된 구역!', 'error'); return; }
      if (zoneId === state.myPlayer?.zoneId) { ui.showToast('이미 이 구역에 있습니다.', 'info'); return; }
      send('playerAction', { actionType: 'move', targetZoneId: zoneId });
      ui.updateActionDisplay('move', zone.name);
      ui.showToast(`🚶 ${zone.name} 이동 준비`, 'info');
      closeMapModal();
    });
  }

  // ══════════════════════════════════════════
  // 핑 모달
  // ══════════════════════════════════════════
  function openPingModal() {
    if (state.isSpectator) return;
    if (state.turnDone)    { ui.showToast('이미 턴을 완료했습니다.', 'info'); return; }
    const role = state.myPlayer?.role;
    if (role !== 'citizen') { ui.showToast('핑은 시민만 가능합니다!', 'error'); return; }
    state.pingModalOpen = true;
    state.currentAction = 'ping';
    renderPingModal();
    document.getElementById('pingModal')?.classList.remove('hidden');
  }

  function closePingModal() {
    state.pingModalOpen = false;
    document.getElementById('pingModal')?.classList.add('hidden');
    if (state.currentAction === 'ping') cancelAction();
  }

  function renderPingModal() {
    const grid = document.getElementById('pingModalGrid');
    if (!grid || !state.gameState) return;
    mapRenderer.renderModal(grid, state.gameState, state, (zoneId) => {
      const zone = state.gameState.zones?.[zoneId];
      if (!zone || zone.closed) { ui.showToast('붕괴된 구역에 핑 불가!', 'error'); return; }
      const msg = document.getElementById('pingMessage2')?.value || '';
      send('sendPing', { targetZoneId: zoneId, message: msg });
      ui.showToast(`📍 ${zone.name} 핑 전송!`, 'success');
      closePingModal();
    }, true); // ping mode — highlight all
  }

  // ══════════════════════════════════════════
  // 카메라 모달
  // ══════════════════════════════════════════
  function openCameraModal() {
    if (state.myPlayer?.role !== 'mafia') { ui.showToast('카메라는 마피아만 사용 가능합니다!', 'error'); return; }
    if (state.cameraCount >= 3) { ui.showToast('카메라는 최대 3개입니다.', 'error'); return; }
    state.cameraModalOpen = true;
    state.currentAction = 'camera';
    renderCameraModal();
    document.getElementById('cameraModal')?.classList.remove('hidden');
  }

  function closeCameraModal() {
    state.cameraModalOpen = false;
    document.getElementById('cameraModal')?.classList.add('hidden');
    if (state.currentAction === 'camera') cancelAction();
  }

  function renderCameraModal() {
    const grid = document.getElementById('cameraModalGrid');
    const countEl = document.getElementById('cameraModalLeft');
    if (countEl) countEl.textContent = 3 - state.cameraCount;
    if (!grid || !state.gameState) return;
    mapRenderer.renderModal(grid, state.gameState, state, (zoneId) => {
      const zone = state.gameState.zones?.[zoneId];
      if (!zone || zone.closed) { ui.showToast('붕괴된 구역에 카메라 불가!', 'error'); return; }
      send('placeCamera', { zoneId });
      ui.updateActionDisplay('camera', zone.name);
    }, false, true); // camera mode
  }

  // ══════════════════════════════════════════
  // 결투 대상 모달
  // ══════════════════════════════════════════
  function openDuelTargetModal() {
    const zone   = state.gameState?.zones?.[state.myPlayer?.zoneId];
    const others = (zone?.playersInZone || []).filter(p => p.id !== state.playerId);
    const list   = document.getElementById('duelTargetList');
    if (!list) return;

    list.innerHTML = '';
    if (!others.length) {
      list.innerHTML = '<div class="zone-empty-hint" style="padding:16px;text-align:center">같은 구역에 결투 가능한 플레이어가 없습니다.</div>';
    } else {
      others.forEach(p => {
        const el = document.createElement('div');
        el.className = 'duel-target-item';
        el.innerHTML = `
          <div class="duel-target-avatar">${(p.name||'?').charAt(0).toUpperCase()}</div>
          <div>
            <div class="duel-target-name">👤 ${ui.escapeHtml(p.name)}</div>
            <div class="duel-target-hint">역할 불명 — 상성을 확인할 수 없습니다</div>
          </div>
        `;
        el.onclick = () => {
          send('requestDuel', { targetPlayerId: p.id });
          ui.updateActionDisplay('duel', p.name);
          ui.showToast(`⚔️ ${p.name}에게 결투 신청 중...`, 'info');
          closeDuelTargetModal();
          cancelAction();
        };
        list.appendChild(el);
      });
    }
    document.getElementById('duelTargetModal')?.classList.remove('hidden');
  }

  function closeDuelTargetModal() {
    document.getElementById('duelTargetModal')?.classList.add('hidden');
  }

  function onDuelTargetClick(player) {
    // 존에 있는 플레이어 클릭 시 직접 결투 신청
    const role = state.myPlayer?.role;
    if (role === 'citizen' || role === 'spy') { ui.showToast('이 역할은 결투 불가!', 'error'); return; }
    send('requestDuel', { targetPlayerId: player.id });
    ui.updateActionDisplay('duel', player.name);
    ui.showToast(`⚔️ ${player.name}에게 결투 신청 중...`, 'info');
  }

  // ══════════════════════════════════════════
  // 기믹 랜덤 즉시 사용
  // ══════════════════════════════════════════
  function useRandomGimmick() {
    if (state.isSpectator) { ui.showToast('관전 중에는 행동할 수 없습니다.', 'info'); return; }
    if (state.turnDone)    { ui.showToast('이미 턴을 완료했습니다.', 'info'); return; }

    const zone     = state.gameState?.zones?.[state.myPlayer?.zoneId];
    let gimmicks   = (zone?.gimmicks || []).filter(g => !g.used && !g.hidden);

    // 비밀 통로는 시민만
    if (state.myPlayer?.role !== 'citizen') {
      gimmicks = gimmicks.filter(g => g.type !== 'passage');
    }

    if (!gimmicks.length) {
      ui.showToast('이 구역에 사용 가능한 기믹이 없습니다.', 'error');
      return;
    }

    // 랜덤 선택
    const chosen = gimmicks[Math.floor(Math.random() * gimmicks.length)];
    send('playerAction', { actionType: 'gimmick', targetGimmickId: chosen.id });
    ui.updateActionDisplay('gimmick', chosen.name);
    ui.showToast(`✨ ${chosen.icon} ${chosen.name} 발동!`, 'success');
    ui.addLogEntry(`✨ 기믹 발동: ${chosen.name} (${chosen.desc})`, 'gimmick');
  }

  // ──────────────────────────────────────────
  // 행동 선택
  // ──────────────────────────────────────────
  function selectAction(actionType) {
    if (state.isSpectator) { ui.showToast('관전 중에는 행동할 수 없습니다.', 'info'); return; }
    if (state.turnDone)    { ui.showToast('이미 턴을 완료했습니다.', 'info'); return; }

    const role = state.myPlayer?.role;

    if (actionType === 'fight' && (role === 'citizen' || role === 'spy')) {
      ui.showToast('이 역할은 몬스터 전투 불가!', 'error'); return;
    }
    if (actionType === 'duel') {
      if (role === 'citizen' || role === 'spy') { ui.showToast('시민과 스파이는 결투 불가!', 'error'); return; }
      openDuelTargetModal(); return;
    }
    if (actionType === 'ping') { openPingModal(); return; }
    if (actionType === 'camera') { openCameraModal(); return; }

    cancelAction();
    state.currentAction = actionType;

    if (actionType === 'fight') {
      showFightTargets();
    }

    ui.updateActionDisplay(actionType);
  }

  function cancelAction() {
    state.currentAction       = null;
    state.currentActionDetail = null;
    state.selectedTarget      = null;
    document.getElementById('targetPanel')?.classList.add('hidden');
    ui.updateActionDisplay(null);
  }

  // 전투 대상 패널 표시 (구역 내 몬스터)
  function showFightTargets() {
    const zone     = state.gameState?.zones?.[state.myPlayer?.zoneId];
    const monsters = zone?.monsters?.filter(m => m.alive && !m.hidden) || [];
    const panel    = document.getElementById('targetPanel');
    const list     = document.getElementById('targetList');
    const title    = document.getElementById('targetPanelTitle');
    if (!panel || !list) return;

    if (title) title.innerHTML = '<i class="fas fa-dragon"></i> 전투 대상 선택';
    list.innerHTML = '';
    if (!monsters.length) {
      list.innerHTML = '<div style="font-size:.78rem;color:var(--text-dim);padding:4px">현재 구역에 몬스터 없음</div>';
    } else {
      monsters.forEach(m => {
        const el = document.createElement('div');
        el.className = 'target-item';
        el.innerHTML = `${m.icon} <strong>${m.name}</strong> <span style="color:var(--text-dim);font-size:.7rem">공격력:${m.atkPow}</span>${m.isBoss ? ' <span style="color:var(--gold);font-size:.65rem">[BOSS]</span>' : ''}`;
        el.onclick = () => {
          document.querySelectorAll('.target-item').forEach(i => i.classList.remove('selected'));
          el.classList.add('selected');
          state.selectedTarget = m;
          send('playerAction', { actionType: 'fight', targetMonsterId: m.id });
          ui.updateActionDisplay('fight', m.name);
          ui.showToast(`${m.icon} ${m.name} 전투 준비`, 'info');
        };
        list.appendChild(el);
      });
    }
    panel.classList.remove('hidden');
  }

  function onMonsterClick(monster) {
    if (state.turnDone || !monster) return;
    if (state.myPlayer?.role === 'citizen' || state.myPlayer?.role === 'spy') {
      ui.showToast('이 역할은 전투 불가!', 'error'); return;
    }
    send('playerAction', { actionType: 'fight', targetMonsterId: monster.id });
    ui.updateActionDisplay('fight', monster.name);
    ui.showToast(`${monster.icon} ${monster.name} 전투 선택!`, 'info');
    state.currentAction = 'fight';
  }

  function onGimmickClick(gimmick) {
    if (state.turnDone || !gimmick || gimmick.used) return;
    // 즉시 사용
    if (gimmick.type === 'passage' && state.myPlayer?.role !== 'citizen') {
      ui.showToast('비밀 통로는 시민만 사용 가능합니다.', 'error'); return;
    }
    send('playerAction', { actionType: 'gimmick', targetGimmickId: gimmick.id });
    ui.updateActionDisplay('gimmick', gimmick.name);
    ui.showToast(`✨ ${gimmick.name} 사용 선택!`, 'success');
    state.currentAction = 'gimmick';
  }

  // ──────────────────────────────────────────
  // 턴 완료 & 취소
  // ──────────────────────────────────────────
  function completeTurn() {
    if (state.isSpectator) return;
    if (state.turnDone) { ui.showToast('이미 완료했습니다.', 'info'); return; }
    send('turnComplete', {});
    state.turnDone = true;
    const btn  = document.getElementById('btnTurnComplete');
    const btnX = document.getElementById('btnTurnCancel');
    if (btn)  { btn.disabled = true; btn.classList.add('done'); btn.innerHTML = '<i class="fas fa-check-double"></i><span>대기 중...</span>'; }
    if (btnX) btnX.classList.remove('hidden');
    ui.addLogEntry('✅ 턴 완료 — 대기 중', 'system');
    ui.showToast('턴 완료!', 'success');
  }

  function cancelTurn() {
    if (!state.turnDone || state.isSpectator) return;
    send('turnCancel', {});
    state.turnDone = false;
    const btn  = document.getElementById('btnTurnComplete');
    const btnX = document.getElementById('btnTurnCancel');
    if (btn)  { btn.disabled = false; btn.classList.remove('done'); btn.innerHTML = '<i class="fas fa-check-double"></i><span>턴 완료</span>'; }
    if (btnX) btnX.classList.add('hidden');
    ui.addLogEntry('↩️ 턴 취소 — 행동 재선택 가능', 'system');
    ui.showToast('턴 완료가 취소되었습니다.', 'warning');
  }

  // ──────────────────────────────────────────
  // 채팅 전송
  // ──────────────────────────────────────────
  function sendChat() {
    const input = document.getElementById('gameChatInput');
    const msg   = input?.value.trim();
    if (!msg) return;
    if (ui.getCurrentChatTab() === 'team' && !state.isSpectator) {
      send('teamChat', { message: msg });
    } else {
      send('chat', { message: msg });
    }
    if (input) input.value = '';
  }

  // ──────────────────────────────────────────
  // 역할별 버튼 업데이트
  // ──────────────────────────────────────────
  function updateActionButtonsForRole() {
    const role = state.myPlayer?.role;
    if (!role) return;
    const btnFight  = document.getElementById('btnFight');
    const btnDuel   = document.getElementById('btnDuel');
    const btnPing   = document.getElementById('btnPing');
    const btnCamera = document.getElementById('btnCamera');

    // 시민, 스파이 → 전투/결투 불가
    if (role === 'citizen' || role === 'spy') {
      btnFight?.classList.add('disabled-action');
      btnDuel?.classList.add('disabled-action');
    } else {
      btnFight?.classList.remove('disabled-action');
      btnDuel?.classList.remove('disabled-action');
    }
    // 시민 → 핑 표시
    if (role === 'citizen') btnPing?.classList.remove('hidden');
    else                     btnPing?.classList.add('hidden');
    // 마피아 → 카메라 표시
    if (role === 'mafia') btnCamera?.classList.remove('hidden');
    else                   btnCamera?.classList.add('hidden');
  }

  function updateCameraCountDisplay() {
    const el  = document.getElementById('cameraCountLeft');
    const el2 = document.getElementById('cameraModalLeft');
    if (el)  el.textContent  = 3 - state.cameraCount;
    if (el2) el2.textContent = 3 - state.cameraCount;
  }

  // ──────────────────────────────────────────
  // 폴백
  // ──────────────────────────────────────────
  function showFallback(msg) {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;inset:0;background:rgba(10,10,26,.96);display:flex;flex-direction:column;align-items:center;justify-content:center;z-index:9999;font-family:Rajdhani,sans-serif;color:#c4a35a;';
    d.innerHTML = `<div style="font-size:3rem">⚠️</div><h2 style="font-family:Cinzel,serif;margin:.5rem 0">접속 오류</h2><p style="color:#aaa">${msg}</p>`;
    document.body.appendChild(d);
  }

  // ──────────────────────────────────────────
  // 초기화 실행
  // ──────────────────────────────────────────
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  return {
    selectAction, cancelAction, completeTurn, cancelTurn, sendChat,
    decideDuel, useRandomGimmick,
    openMapModal, closeMapModal,
    openPingModal, closePingModal,
    openCameraModal, closeCameraModal,
    closeDuelTargetModal,
    getState: () => state
  };
})();
