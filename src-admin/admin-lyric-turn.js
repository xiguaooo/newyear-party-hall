'use strict';

/* 歌词转身曲库：导入歌曲、配置转身字眼与可选歌词时间点（秒） */
(function () {
  const Admin = window.Admin;
  if (!Admin) return;

  let selectedId = null;

  function uid(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function ensureSongs() {
    const s = Admin.ensureDraftSettings();
    if (!Array.isArray(s.lyric_turn_songs)) s.lyric_turn_songs = [];
    s.lyric_turn_songs.forEach((sg) => {
      if (!sg.id) sg.id = uid('song');
      if (!Array.isArray(sg.triggers)) sg.triggers = [];
      if (sg.enabled === undefined) sg.enabled = true;
    });
    return s.lyric_turn_songs;
  }

  function formatSec(sec) {
    if (sec === null || sec === undefined || Number(sec) < 0 || !Number.isFinite(Number(sec))) return '';
    const n = Number(sec);
    const m = Math.floor(n / 60);
    const r = (n - m * 60).toFixed(1).padStart(4, '0');
    return `${m}:${r}`;
  }

  function parseTimeInput(raw) {
    const t = String(raw || '').trim();
    if (!t) return -1;
    if (t.includes(':')) {
      const [m, s] = t.split(':');
      const mm = Number(m);
      const ss = Number(s);
      if (Number.isFinite(mm) && Number.isFinite(ss)) return Math.round((mm * 60 + ss) * 10) / 10;
      return NaN;
    }
    const v = Number(t);
    return Number.isFinite(v) ? v : NaN;
  }

  async function importSongAudio(song, stemHint) {
    if (!Admin.bridge.isTauri()) {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'audio/*';
      input.onchange = () => {
        const f = input.files && input.files[0];
        if (!f) return;
        song.audio_path = URL.createObjectURL(f);
        if (!song.title || /^未命名歌曲/.test(song.title)) song.title = f.name.replace(/\.[^.]+$/, '');
        Admin.markDirty('settings');
        Admin.renderCurrentPage();
        Admin.showToast('info', '浏览器预览模式使用临时音频地址；请在桌面配置端导入以写入 media/audio');
      };
      input.click();
      return;
    }
    try {
      const sourcePath = await Admin.invoke('pick_media_file', { kind: 'audio' });
      if (!sourcePath) return;
      const stem = stemHint || String(song.title || 'lyric_song').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 32);
      const imported = await Admin.invoke('import_media', { sourcePath, kind: 'audio', stem });
      song.audio_path = imported.media_path;
      if (!song.title || /^未命名歌曲/.test(song.title)) {
        const base = String(sourcePath).split(/[\\/]/).pop() || '';
        song.title = base.replace(/\.[^.]+$/, '') || song.title;
      }
      Admin.markDirty('settings');
      Admin.renderCurrentPage();
      Admin.showToast('success', `歌曲已导入：${imported.media_path}（${Admin.formatBytes(imported.size_bytes)}）`);
    } catch (err) {
      Admin.handleError('导入歌曲失败', err);
    }
  }

  async function saveSongs(btn) {
    const st = Admin.ensureDraftSettings();
    const errs = Admin.validateSettingsLocal(st);
    if (errs.length) { Admin.rejectLocalErrors(errs, '曲库配置还有需要修正的地方'); return; }
    const oldText = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '正在保存…'; }
    try {
      const payload = await Admin.invoke('save_settings', { settings: Admin.cloneData(st) });
      Admin.applyPayload(payload, { resetSections: ['settings'] });
      await Admin.refreshValidation(true);
      await Admin.refreshSignature(true);
      Admin.renderAll();
      Admin.showToast('success', '歌词转身曲库已保存并热同步到大屏！');
    } catch (err) {
      Admin.handleError('保存失败', err);
    } finally {
      if (btn && document.body.contains(btn)) { btn.disabled = false; btn.textContent = oldText || '保存曲库并同步大屏'; }
    }
  }

  Admin.pages['lyric-turn'] = {
    render(root) {
      const songs = ensureSongs();
      if (!selectedId || !songs.some((sg) => sg.id === selectedId)) selectedId = songs.length ? songs[0].id : null;
      const current = songs.find((sg) => sg.id === selectedId) || null;

      const listHtml = songs.map((sg, idx) => {
        const active = sg.id === selectedId;
        const timedCount = sg.triggers.filter((t) => Number(t.time_sec) >= 0).length;
        return `<button type="button" class="lyric-song-item${active ? ' active' : ''}" data-select-song="${Admin.esc(sg.id)}">
          <div class="lyric-song-item-top">
            <span class="lyric-song-seq">${String(idx + 1).padStart(2, '0')}</span>
            <strong>${Admin.esc(sg.title || '未命名歌曲')}</strong>
            ${sg.enabled ? '' : '<span class="badge badge-soft">已停用</span>'}
          </div>
          <div class="lyric-song-item-meta">
            <span>${sg.audio_path ? '🎵 已配音频' : '⚠ 未导入音频'}</span>
            <span>${sg.triggers.length} 个字眼 · ${timedCount} 个定时</span>
          </div>
        </button>`;
      }).join('');

      let detailHtml = `<div class="card"><div class="empty-state"><h3>还没有歌曲</h3><p>点击「添加歌曲」或「导入本地音乐」，再为每首歌添加转身字眼。</p><button class="btn btn-primary" type="button" id="lt-add-empty">+ 添加第一首歌曲</button></div></div>`;
      if (current) {
        const triggersHtml = current.triggers.map((tr, ti) => `<tr>
          <td class="tabular" style="width:44px;text-align:center;color:var(--ink-faint);">${ti + 1}</td>
          <td><input type="text" class="input lt-word" data-tidx="${ti}" value="${Admin.esc(tr.word)}" placeholder="例如：留下来 / 天青色等烟雨" maxlength="40" style="width:100%;font-weight:700;" /></td>
          <td style="width:175px;">
            <input type="text" class="input mono lt-time" data-tidx="${ti}" value="${tr.time_sec >= 0 ? Admin.esc(String(tr.time_sec)) : ''}" placeholder="留空=不定时" style="width:112px;" title="填秒数（如 38.5 或 01:15.5），唱到这一句时大屏自动弹出转身提示；留空则由主持人手动点词触发" />
            <small class="hint lt-time-hint" data-thint="${ti}" style="margin:0 0 0 6px;">${Number(tr.time_sec) >= 0 ? formatSec(tr.time_sec) : '手动'}</small>
          </td>
          <td style="width:130px;white-space:nowrap;">
            <button class="btn btn-xs" type="button" data-preview-word="${ti}" title="在下方播放器跳到该秒数试听（需已填写秒数并导入音频）">试听</button>
            <button class="btn btn-xs btn-danger" type="button" data-del-trigger="${ti}">删除</button>
          </td>
        </tr>`).join('');

        detailHtml = `
          <div class="card lyric-edit-card">
            <div class="lyric-edit-head">
              <div>
                <h3 class="card-title" style="margin:0;">歌曲与触发规则</h3>
                <p class="hint" style="margin:4px 0 0;">导入音频后写入 <span class="mono">media/audio/</span>，随部署包一起拷贝到大屏电脑。</p>
              </div>
              <div class="toolbar" style="margin:0;gap:6px;">
                <button class="btn btn-sm" type="button" id="lt-replace-audio">${current.audio_path ? '更换音频' : '导入歌曲音频'}</button>
                <button class="btn btn-sm btn-danger" type="button" id="lt-del-song">删除此歌</button>
              </div>
            </div>

            <div class="form-grid" style="margin-top:12px;">
              <label class="field"><span>歌曲名称 *</span><input type="text" id="lt-title" class="input" value="${Admin.esc(current.title)}" placeholder="例如：最炫民族风" /></label>
              <label class="field"><span>歌手 / 版本</span><input type="text" id="lt-artist" class="input" value="${Admin.esc(current.artist)}" placeholder="例如：凤凰传奇" /></label>
              <label class="field span-2"><span>音频路径（media/... 或 https://）</span><input type="text" id="lt-audio-path" class="input mono" value="${Admin.esc(current.audio_path)}" placeholder="点击上方「导入歌曲音频」自动填入，或手动输入 media/audio/xxx.mp3" /></label>
              <label class="field span-2" style="display:flex;flex-direction:row;align-items:center;gap:18px;">
                <span style="display:flex;align-items:center;gap:6px;"><input type="checkbox" id="lt-enabled" ${current.enabled ? 'checked' : ''} /> 在大屏游戏中启用这首歌</span>
              </label>
            </div>

            <div class="lt-audio-preview" style="margin:10px 0 14px;padding:10px 12px;border-radius:10px;background:var(--paper-3);border:1px solid var(--line);display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
              <audio id="lt-preview-player" controls preload="metadata" src="${Admin.resolveMediaUrl(current.audio_path)}" style="flex:1;min-width:260px;height:38px;"></audio>
              <span class="hint" style="margin:0;">在输入框填「分:秒」（如 0:38.5）后点「试听」可直接跳转核对歌词时间点</span>
            </div>

            <div class="lt-triggers-head">
              <h4 style="margin:0;">转身字眼列表（共 ${current.triggers.length} 个）</h4>
              <div class="toolbar" style="margin:0;gap:6px;">
                <button class="btn btn-sm btn-primary" type="button" id="lt-add-word">+ 添加字眼</button>
                <button class="btn btn-sm" type="button" id="lt-batch-words">批量粘贴多行</button>
              </div>
            </div>
            <p class="hint">玩法提示：大屏播放歌曲时，只要唱到以上任意字眼，选手就要立刻转身！<br>· <b>只填字眼、不填秒数</b>：主持人听到歌词时点击大屏上的该词（或按空格/回车），立即全场提示转身。<br>· <b>同时填秒数</b>：歌曲播放到该时间点时大屏自动弹出「转身！」大字并播放提示音（还可自动短暂停乐给选手转身时间）。</p>
            <table class="data-table" style="margin-top:8px;">
              <thead><tr><th>#</th><th>歌词字眼 / 关键词</th><th>出现时间点（秒）</th><th>操作</th></tr></thead>
              <tbody>${triggersHtml || '<tr><td colspan="4" style="text-align:center;color:var(--ink-faint);padding:18px;">尚未添加触发字眼，点击上方「+ 添加字眼」</td></tr>'}</tbody>
            </table>

            <label class="field" style="margin-top:12px;"><span>备注（可选，大屏主持人可见）</span><input type="text" id="lt-notes" class="input" value="${Admin.esc(current.notes || '')}" placeholder="例如：副歌部分连续出现 4 次，建议前两次做慢动作版" /></label>
          </div>
        `;
      }

      root.innerHTML = `
        ${Admin.pageHead('歌词转身曲库', '配置端导入歌曲并设置「唱到哪些字眼时转身」。保存后大屏「听词转身」游戏自动同步歌单与字眼。', `
          <button class="btn" type="button" id="lt-add-song">+ 新建空白歌曲</button>
          <button class="btn" type="button" id="lt-import-new">导入本地音乐并新建</button>
          <button class="btn btn-primary" type="button" id="lt-save">保存曲库并同步大屏</button>
        `)}
        <div class="lyric-turn-layout">
          <div class="card lyric-song-list-card">
            <div class="lyric-song-list-head"><h3 class="card-title" style="margin:0;">我的歌曲（${songs.length}）</h3></div>
            <div class="lyric-song-list">${listHtml || '<p class="hint" style="padding:10px;">暂无歌曲</p>'}</div>
          </div>
          <div>${detailHtml}</div>
        </div>
      `;

      const patch = (fn) => { fn(current); Admin.markDirty('settings'); };
      const bindText = (id, field) => {
        root.querySelector(id)?.addEventListener('input', (e) => patch((sg) => { sg[field] = e.target.value; }));
      };
      bindText('#lt-title', 'title');
      bindText('#lt-artist', 'artist');
      bindText('#lt-audio-path', 'audio_path');
      bindText('#lt-notes', 'notes');
      root.querySelector('#lt-enabled')?.addEventListener('change', (e) => patch((sg) => { sg.enabled = e.target.checked; }));

      root.querySelectorAll('.lt-word').forEach((el) => {
        el.addEventListener('input', (e) => {
          const idx = Number(el.dataset.tidx);
          if (current && current.triggers[idx]) {
            current.triggers[idx].word = e.target.value;
            Admin.markDirty('settings');
          }
        });
      });
      root.querySelectorAll('.lt-time').forEach((el) => {
        el.addEventListener('change', (e) => {
          const idx = Number(el.dataset.tidx);
          if (!current || !current.triggers[idx]) return;
          const v = parseTimeInput(e.target.value);
          const hint = root.querySelector(`[data-thint="${idx}"]`);
          if (!Number.isFinite(v) || v < -1 || v > 86400) {
            e.target.value = current.triggers[idx].time_sec >= 0 ? String(current.triggers[idx].time_sec) : '';
            if (hint) hint.textContent = '输入无效，已还原';
            Admin.showToast('warning', '时间点格式无效：请填秒数（如 38.5）或 分:秒（如 1:05），留空表示不定时');
            return;
          }
          current.triggers[idx].time_sec = v === -1 ? -1 : Math.round(v * 10) / 10;
          e.target.value = current.triggers[idx].time_sec >= 0 ? String(current.triggers[idx].time_sec) : '';
          if (hint) hint.textContent = current.triggers[idx].time_sec >= 0 ? formatSec(current.triggers[idx].time_sec) : '手动';
          Admin.markDirty('settings');
        });
      });
      root.querySelectorAll('[data-preview-word]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.previewWord);
          const tr = current && current.triggers[idx];
          const player = root.querySelector('#lt-preview-player');
          if (!player) return;
          if (!player.getAttribute('src')) { Admin.showToast('warning', '请先导入歌曲音频再试听'); return; }
          if (!tr || Number(tr.time_sec) < 0) { Admin.showToast('warning', '请先在「出现时间点」填入秒数，再点击试听'); return; }
          player.currentTime = Math.max(0, Number(tr.time_sec) - 1.5);
          player.play().catch(() => {});
        });
      });
      root.querySelectorAll('[data-del-trigger]').forEach((btn) => {
        btn.addEventListener('click', () => {
          patch((sg) => { sg.triggers.splice(Number(btn.dataset.delTrigger), 1); });
          Admin.renderCurrentPage();
        });
      });
      root.querySelectorAll('[data-select-song]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedId = btn.dataset.selectSong;
          Admin.renderCurrentPage();
        });
      });

      const addNewSong = () => {
        const sg = { id: uid('lyric_song'), title: '未命名歌曲', artist: '', audio_path: '', enabled: true, triggers: [], notes: '' };
        songs.push(sg);
        selectedId = sg.id;
        Admin.markDirty('settings');
        Admin.renderCurrentPage();
        return sg;
      };

      root.querySelector('#lt-add-song')?.addEventListener('click', addNewSong);
      root.querySelector('#lt-add-empty')?.addEventListener('click', addNewSong);
      root.querySelector('#lt-import-new')?.addEventListener('click', async () => {
        const sg = addNewSong();
        await importSongAudio(sg, `lyric_${songs.length}`);
      });
      root.querySelector('#lt-replace-audio')?.addEventListener('click', () => { if (current) importSongAudio(current); });
      root.querySelector('#lt-del-song')?.addEventListener('click', () => {
        if (!current) return;
        Admin.confirmModal({
          title: '删除歌曲',
          message: `确定从曲库中删除《${current.title || '未命名歌曲'}》吗？（不会删除已导入到 media/audio 的文件）`,
          confirmLabel: '删除',
          danger: true,
          onConfirm: () => {
            const idx = songs.findIndex((sg) => sg.id === current.id);
            if (idx >= 0) songs.splice(idx, 1);
            selectedId = songs.length ? songs[Math.max(0, idx - 1)].id : null;
            Admin.markDirty('settings');
            Admin.renderCurrentPage();
          },
        });
      });
      root.querySelector('#lt-add-word')?.addEventListener('click', () => {
        patch((sg) => { sg.triggers.push({ word: '', time_sec: -1 }); });
        Admin.renderCurrentPage();
        const inputs = root.querySelectorAll('.lt-word');
        inputs[inputs.length - 1]?.focus();
      });
      root.querySelector('#lt-batch-words')?.addEventListener('click', () => {
        Admin.openModal({
          title: '批量粘贴触发字眼',
          bodyHtml: `<p class="hint">每行一个词或一句歌词；也可在词后空格加秒数，例如：<br><span class="mono">留下来 38.5</span><br><span class="mono">天青色等烟雨 1:12</span></p>
            <textarea id="lt-batch-text" class="input" rows="8" style="width:100%;margin-top:8px;" placeholder="留下来 38.5&#10;苍茫的天涯是我的爱 52&#10;最炫民族风"></textarea>`,
          footerHtml: '<button class="btn" type="button" data-modal-close>取消</button><button class="btn btn-primary" type="button" id="lt-batch-ok">批量添加</button>',
          onMount(wrap, close) {
            wrap.querySelectorAll('[data-modal-close]').forEach((b) => b.addEventListener('click', close));
            wrap.querySelector('#lt-batch-ok')?.addEventListener('click', () => {
              const text = wrap.querySelector('#lt-batch-text').value || '';
              const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
              let added = 0;
              patch((sg) => {
                lines.forEach((line) => {
                  const m = line.match(/^(.*?)[\s,，]+([0-9]+(?:\.[0-9]+)?|[0-9]+:[0-9]+(?:\.[0-9]+)?)$/);
                  let word = line;
                  let ts = -1;
                  if (m) {
                    word = m[1].trim();
                    ts = parseTimeInput(m[2]);
                    if (!Number.isFinite(ts)) ts = -1;
                  }
                  if (word) { sg.triggers.push({ word, time_sec: ts }); added++; }
                });
              });
              close();
              Admin.renderCurrentPage();
              Admin.showToast('success', `已批量添加 ${added} 个触发字眼`);
            });
          },
        });
      });
      root.querySelector('#lt-save')?.addEventListener('click', (e) => saveSongs(e.currentTarget));
    },
  };
})();
