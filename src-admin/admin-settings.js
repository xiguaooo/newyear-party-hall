'use strict';

(function () {
  const Admin = window.Admin;
  if (!Admin) return;

  Admin.pages.settings = {
    render(root) {
      const s = Admin.ensureDraftSettings();
      const g = s.games || {};
      const l = s.llm || (s.llm = { enabled: false, base_url: 'https://api.deepseek.com/v1', api_key: '', model: 'deepseek-chat', timeout_sec: 25, temperature: 0.75, asr_url: 'https://api.siliconflow.cn/v1/audio/transcriptions', asr_model: 'FunAudioLLM/SenseVoiceSmall', asr_key: '' });
      const backups = Admin.state.backups || [];
      const volPct = Math.round(Math.max(0, Math.min(1, Number(s.default_volume) || 0.82)) * 100);
      const backupRows = backups.map((b) => `<tr>
        <td class="tabular" style="font-size:12px;white-space:nowrap;">${Admin.esc(b.created_at || b.name)}</td>
        <td><span class="badge badge-soft">${Admin.esc(b.tag || 'manual')}</span></td>
        <td class="mono" style="font-size:11.5px;">${Admin.esc(b.name)}</td>
        <td class="tabular">${Admin.formatBytes(b.size_bytes)}</td>
        <td class="tabular">${Number(b.file_count) || 0}</td>
        <td><button class="btn btn-xs btn-danger" type="button" data-backup-restore="${Admin.esc(b.name)}">恢复此快照</button></td>
      </tr>`).join('');

      const gameFieldsHtml = Admin.GAME_FIELDS.map((f) => `<label class="field">
        <span>${Admin.esc(f.label)}</span>
        <input class="input input-num" type="number" min="0" step="1" data-game-field="${f.key}" value="${Number(g[f.key]) || 0}" />
      </label>`).join('');

      root.innerHTML = `
        ${Admin.pageHead('全局设置与备份恢复', '修改晚会文案、音量、管理 PIN，以及折叠在下方的高级游戏参数与备份快照。', `
          <button id="settings-save" class="btn btn-primary" type="button">保存生效</button>
        `)}
        <div class="card">
          <h3 class="card-title">基础设置</h3>
          <div class="form-grid">
            <label class="field span-2"><span>活动标题 *</span><input id="set-title" class="input" maxlength="40" value="${Admin.esc(s.event_title || '')}" /></label>
            <label class="field span-2"><span>活动副标题</span><input id="set-subtitle" class="input" maxlength="80" value="${Admin.esc(s.event_subtitle || '')}" /></label>
            <div class="field span-2">
              <span>默认音量</span>
              <div class="form-row">
                <input id="set-volume" type="range" min="0" max="100" step="1" value="${volPct}" style="flex:1;accent-color:var(--crimson);" />
                <span id="set-volume-val" class="badge badge-soft tabular">${volPct}%</span>
              </div>
            </div>
            <label class="check-row span-2"><input id="set-muted" type="checkbox" ${s.default_muted ? 'checked' : ''} /> 大屏默认静音</label>
            <label class="field span-2"><span>管理 PIN（留空表示不锁屏）</span>
              <input id="set-pin" class="input mono" type="text" maxlength="32" value="${Admin.esc(s.admin_pin || '')}" placeholder="留空则不启用锁屏" />
              <span class="field-hint">PIN 仅保存在 config/settings.json；大屏端已脱敏，不会拿到 PIN。</span>
            </label>
          </div>
        </div>

        <div class="card" id="llm-card">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
            <h3 class="card-title" style="margin:0;">AI 大模型（可选扩展 · 离线也能正常开晚会）</h3>
            <span class="badge ${l.enabled ? 'badge-soft' : ''}" style="${l.enabled ? 'background:var(--ok-soft);color:var(--ok);' : ''}">${l.enabled ? '已启用' : '未启用'}</span>
          </div>
          <p class="hint">兼容 OpenAI 接口格式。默认推荐 <b>DeepSeek（deepseek-chat）</b>，负责：成语飞花令「AI 裁判判定 + 成语锦囊」、PPT 草稿生成、主持人串词、AI 脑洞剧场。API Key 仅保存在 <span class="mono">config/settings.json</span>，大屏端脱敏，由 Rust 后端代发请求。未配置时所有游戏自动使用内置离线词库。</p>
          <div class="toolbar" style="margin-top:10px;margin-bottom:4px;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-sm btn-primary" id="llm-preset-deepseek" type="button">⚡ 一键填入 DeepSeek 配置</button>
            <button class="btn btn-sm" id="llm-preset-kimi" type="button">填入 Kimi（Moonshot）</button>
            <button class="btn btn-sm" id="llm-preset-ollama" type="button">填入本机 Ollama（免 Key）</button>
            <span class="hint" style="margin:0;">点预设后填入 Key → 点「保存并测试连接」即可生效</span>
          </div>
          <div class="form-grid" style="margin-top:10px;">
            <label class="check-row span-2"><input id="llm-enabled" type="checkbox" ${l.enabled ? 'checked' : ''} /> 启用 LLM 在线能力（关闭时所有 AI 功能自动走离线词库）</label>
            <label class="field span-2"><span>Base URL（OpenAI 兼容接口根地址）*</span><input id="llm-base" class="input mono" value="${Admin.esc(l.base_url || '')}" placeholder="https://api.openai.com/v1 或 https://api.deepseek.com/v1" /></label>
            <label class="field"><span>API Key</span>
              <div class="form-row">
                <input id="llm-key" class="input mono" type="password" autocomplete="off" value="${Admin.esc(l.api_key || '')}" placeholder="sk-..." />
                <button class="btn btn-xs" id="llm-key-toggle" type="button">显示</button>
              </div>
            </label>
            <label class="field"><span>模型名称 *</span><input id="llm-model" class="input mono" value="${Admin.esc(l.model || '')}" placeholder="如 deepseek-chat / gpt-4o-mini" /></label>
            <label class="field"><span>超时时间（秒，5-120）</span><input id="llm-timeout" type="number" class="input" min="5" max="120" step="1" value="${Number(l.timeout_sec) || 25}" /></label>
            <label class="field"><span>创意温度（0-2）</span><input id="llm-temp" type="number" class="input" min="0" max="2" step="0.05" value="${Number(l.temperature ?? 0.75)}" /></label>
          </div>
          <div class="toolbar" style="margin-top:12px;">
            <div class="toolbar-left" style="gap:8px;">
              <button class="btn btn-primary btn-sm" id="llm-save-test" type="button">保存并测试连接</button>
              <span id="llm-test-status" class="hint" style="margin:0;">${l.api_key ? '已配置 Key（大屏端不可见）' : '尚未填写 Key；使用 DeepSeek 请在 platform.deepseek.com 获取 sk- 开头的密钥'}</span>
            </div>
          </div>

          <div style="margin-top:18px;padding-top:14px;border-top:1px dashed rgba(190,150,80,0.35);">
            <h4 style="margin:0 0 6px;">🎙 语音识别 ASR（DeepSeek 官方 /v1/tools/asr · 与上方共用一把 Key）</h4>
            <p class="hint" style="margin-top:0;">DeepSeek 官方现已提供语音识别接口 <span class="mono">POST /v1/tools/asr</span>（音频要求 <b>16 位 PCM WAV</b> 或 Ogg Opus，Bearer 认证）。本系统录音已直接生成 <b>16kHz 16-bit WAV</b> 自动上传，且只向 DeepSeek 发送 <span class="mono">file</span> 字段。<b>默认填好后，ASR 密钥留空即自动复用上方 DeepSeek API Key</b>——一把 Key 搞定飞花令语音与 AI 裁判！也兼容硅基流动 SenseVoice / OpenAI Whisper。</p>
            <div class="toolbar" style="margin-top:6px;gap:8px;flex-wrap:wrap;">
              <button class="btn btn-xs btn-primary" id="asr-preset-deepseek" type="button">推荐：DeepSeek 官方 ASR（复用上方 Key）</button>
              <button class="btn btn-xs" id="asr-preset-silicon" type="button">备选：硅基流动 SenseVoice</button>
              <button class="btn btn-xs" id="asr-preset-whisper" type="button">备选：OpenAI Whisper</button>
            </div>
            <div class="form-grid" style="margin-top:8px;">
              <label class="field span-2"><span>ASR 接口地址（/audio/transcriptions）</span><input id="asr-url" class="input mono" value="${Admin.esc(l.asr_url || '')}" placeholder="https://api.deepseek.com/v1/tools/asr" /></label>
              <label class="field"><span>ASR 模型名称（DeepSeek 官方留空即可）</span><input id="asr-model" class="input mono" value="${Admin.esc(l.asr_model || '')}" placeholder="DeepSeek 官方接口留空（不发送 model 参数）" /></label>
              <label class="field"><span>ASR 专用密钥（留空复用上方 API Key）</span>
                <div class="form-row">
                  <input id="asr-key" class="input mono" type="password" autocomplete="off" value="${Admin.esc(l.asr_key || '')}" placeholder="sk-...（可独立填硅基流动 Key）" />
                  <button class="btn btn-xs" id="asr-key-toggle" type="button">显示</button>
                </div>
              </label>
            </div>
            <div class="toolbar" style="margin-top:10px;gap:8px;flex-wrap:wrap;">
              <button class="btn btn-sm" id="asr-test-btn" type="button">🎙 录音 3 秒测试语音识别</button>
              <span id="asr-test-status" class="hint" style="margin:0;">测试时会先把当前 AI 设置保存到磁盘，再请求麦克风录音</span>
            </div>
          </div>
        </div>

        <details class="collapse">
          <summary>高级：互动游戏参数（默认数字范围与回合时长）</summary>
          <div class="collapse-body">
            <div class="form-grid" style="grid-template-columns:repeat(3,minmax(0,1fr));">${gameFieldsHtml}</div>
            <p class="hint" style="margin-top:8px;">数字雷最小值需小于最大值；击鼓传福最短不少于 5 秒且需小于最长；其余回合时长需大于 0。</p>
          </div>
        </details>

        <details class="collapse" ${backups.length ? '' : ''}>
          <summary>备份与恢复（${backups.length} 个快照）</summary>
          <div class="collapse-body">
            <div class="toolbar">
              <div class="toolbar-left">
                <label class="field" style="flex-direction:row;align-items:center;gap:6px;">
                  <span>备份标签</span>
                  <input id="backup-tag-input" class="input input-sm" type="text" maxlength="24" value="manual" style="width:150px;" />
                </label>
                <button id="backup-create-btn" class="btn btn-primary btn-sm" type="button">立即创建备份</button>
              </div>
              <div class="toolbar-right">
                <button id="backup-refresh-btn" class="btn btn-sm" type="button">刷新快照列表</button>
              </div>
            </div>
            ${Admin.state.backupsLoading ? '<p class="hint">正在读取备份列表…</p>' : ''}
            ${Admin.state.backupsError ? `<p class="inline-error">读取备份失败：${Admin.esc(Admin.state.backupsError)}</p>` : ''}
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>创建时间</th><th>标签</th><th>快照目录</th><th>大小</th><th>文件数</th><th>操作</th></tr></thead>
                <tbody>${backupRows || '<tr><td colspan="6"><div class="empty-state"><h3>还没有备份快照</h3><p>点击“立即创建备份”可保存当前全部配置。</p></div></td></tr>'}</tbody>
              </table>
            </div>
            <p class="hint" style="margin-top:8px;">恢复快照前会自动生成一份 <span class="mono">pre_restore</span> 保护快照，恢复全部 8 个配置文件（含节目单）。</p>
          </div>
        </details>
      `;

      root.querySelector('#set-title')?.addEventListener('input', (e) => {
        Admin.ensureDraftSettings().event_title = e.target.value;
        Admin.markDirty('settings');
      });
      root.querySelector('#set-subtitle')?.addEventListener('input', (e) => {
        Admin.ensureDraftSettings().event_subtitle = e.target.value;
        Admin.markDirty('settings');
      });
      root.querySelector('#set-pin')?.addEventListener('input', (e) => {
        Admin.ensureDraftSettings().admin_pin = e.target.value;
        Admin.markDirty('settings');
      });
      root.querySelector('#set-volume')?.addEventListener('input', (e) => {
        const pct = Number(e.target.value);
        Admin.ensureDraftSettings().default_volume = Math.max(0, Math.min(1, pct / 100));
        const label = root.querySelector('#set-volume-val');
        if (label) label.textContent = `${pct}%`;
        Admin.markDirty('settings');
      });
      root.querySelector('#set-muted')?.addEventListener('change', (e) => {
        Admin.ensureDraftSettings().default_muted = !!e.target.checked;
        Admin.markDirty('settings');
      });
      root.querySelectorAll('[data-game-field]').forEach((input) => {
        input.addEventListener('change', () => {
          const draft = Admin.ensureDraftSettings();
          const key = input.dataset.gameField;
          const parsed = Admin.parseNonNegInt(input.value);
          if (parsed === null) {
            input.value = String(Number(draft.games[key]) || 0);
            Admin.showToast('error', '游戏参数必须是非负整数');
            return;
          }
          draft.games[key] = parsed;
          Admin.markDirty('settings');
        });
      });


      // LLM 配置绑定
      const draftLlm = () => {
        const st = Admin.ensureDraftSettings();
        if (!st.llm) st.llm = {};
        return st.llm;
      };
      root.querySelector('#llm-enabled')?.addEventListener('change', (e) => { draftLlm().enabled = !!e.target.checked; Admin.markDirty('settings'); Admin.renderCurrentPage(); });
      root.querySelector('#llm-base')?.addEventListener('input', (e) => { draftLlm().base_url = e.target.value.trim(); Admin.markDirty('settings'); });
      root.querySelector('#llm-key')?.addEventListener('input', (e) => { draftLlm().api_key = e.target.value.trim(); Admin.markDirty('settings'); });
      root.querySelector('#llm-model')?.addEventListener('input', (e) => { draftLlm().model = e.target.value.trim(); Admin.markDirty('settings'); });
      root.querySelector('#llm-timeout')?.addEventListener('change', (e) => { draftLlm().timeout_sec = Number(e.target.value) || 25; Admin.markDirty('settings'); });
      root.querySelector('#llm-temp')?.addEventListener('change', (e) => { draftLlm().temperature = Number(e.target.value); Admin.markDirty('settings'); });
      root.querySelector('#asr-url')?.addEventListener('input', (e) => { draftLlm().asr_url = e.target.value.trim(); Admin.markDirty('settings'); });
      root.querySelector('#asr-model')?.addEventListener('input', (e) => { draftLlm().asr_model = e.target.value.trim(); Admin.markDirty('settings'); });
      root.querySelector('#asr-key')?.addEventListener('input', (e) => { draftLlm().asr_key = e.target.value.trim(); Admin.markDirty('settings'); });
      root.querySelector('#asr-key-toggle')?.addEventListener('click', (e) => {
        const inp = root.querySelector('#asr-key');
        const show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        e.currentTarget.textContent = show ? '隐藏' : '显示';
      });
      root.querySelector('#llm-preset-deepseek')?.addEventListener('click', () => {
        const d = draftLlm();
        d.enabled = true; d.base_url = 'https://api.deepseek.com/v1'; d.model = 'deepseek-chat';
        Admin.markDirty('settings'); Admin.renderCurrentPage();
        Admin.showToast('success', '已填入 DeepSeek 配置，请填入 API Key 后点击「保存并测试连接」');
      });
      root.querySelector('#llm-preset-kimi')?.addEventListener('click', () => {
        const d = draftLlm();
        d.enabled = true; d.base_url = 'https://api.moonshot.cn/v1'; d.model = 'moonshot-v1-8k';
        Admin.markDirty('settings'); Admin.renderCurrentPage();
      });
      root.querySelector('#llm-preset-ollama')?.addEventListener('click', () => {
        const d = draftLlm();
        d.enabled = true; d.base_url = 'http://127.0.0.1:11434/v1'; d.model = 'qwen2.5:7b';
        if (!d.api_key) d.api_key = 'ollama';
        Admin.markDirty('settings'); Admin.renderCurrentPage();
      });
      root.querySelector('#asr-preset-deepseek')?.addEventListener('click', () => {
        const d = draftLlm();
        d.enabled = true;
        d.asr_url = 'https://api.deepseek.com/v1/tools/asr'; d.asr_model = ''; d.asr_key = '';
        Admin.markDirty('settings'); Admin.renderCurrentPage();
        Admin.showToast('success', '已设为 DeepSeek 官方 ASR：只需上方填入 DeepSeek API Key 并保存即可用语音接龙');
      });
      root.querySelector('#asr-preset-silicon')?.addEventListener('click', () => {
        const d = draftLlm();
        d.asr_url = 'https://api.siliconflow.cn/v1/audio/transcriptions'; d.asr_model = 'FunAudioLLM/SenseVoiceSmall';
        Admin.markDirty('settings'); Admin.renderCurrentPage();
        Admin.showToast('success', '已填入硅基流动 SenseVoice 接口，请在「ASR 专用密钥」填入硅基流动 Key');
      });
      root.querySelector('#asr-preset-whisper')?.addEventListener('click', () => {
        const d = draftLlm();
        d.asr_url = 'https://api.openai.com/v1/audio/transcriptions'; d.asr_model = 'whisper-1';
        Admin.markDirty('settings'); Admin.renderCurrentPage();
      });
      root.querySelector('#asr-test-btn')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        const statusEl = root.querySelector('#asr-test-status');
        const st = Admin.ensureDraftSettings();
        if (!st.llm.enabled) { Admin.showToast('warning', '请先勾选「启用 LLM 在线能力」并点击保存'); return; }
        const errs = Admin.validateSettingsLocal(st);
        if (errs.length) { Admin.rejectLocalErrors(errs, '请先修正 AI 设置'); return; }
        try {
          const payload = await Admin.invoke('save_settings', { settings: Admin.cloneData(st) });
          Admin.applyPayload(payload, { resetSections: ['settings'] });
          await Admin.refreshSignature(true);
        } catch (err) { Admin.handleError('保存设置失败', err); return; }
        btn.disabled = true;
        let session;
        try {
          session = await window.LLMHelper.startWavRecording({ maxDurationMs: 3600, silenceAutoStopMs: 0, targetSampleRate: 16000 });
        } catch (err) {
          btn.disabled = false;
          statusEl.textContent = '❌ 无法访问麦克风：请允许系统麦克风权限后重试';
          Admin.handleError('无法访问麦克风', err);
          return;
        }
        for (let left = 3; left >= 1; left -= 1) {
          statusEl.textContent = `🎙 正在录制 16-bit WAV（剩 ${left} 秒）……请清晰念出一个四字成语，如「一帆风顺」`;
          await new Promise((r) => setTimeout(r, 1000));
        }
        session.stop();
        const wavRes = await session.done;
        if (!wavRes || !wavRes.base64) {
          btn.disabled = false;
          statusEl.textContent = '❌ 录音为空，请重试';
          return;
        }
        statusEl.textContent = '正在上传语音识别接口解析…';
        try {
          const res = await Admin.invoke('asr_transcribe', { audioBase64: wavRes.base64, mimeType: 'audio/wav' });
          statusEl.textContent = `✅ 识别成功：「${res.text}」（大屏飞花令将使用同一配置）`;
          Admin.showToast('success', `语音识别成功：${res.text}`);
        } catch (err) {
          statusEl.textContent = `❌ 识别未通过：${err && err.message ? err.message : err}`;
          Admin.handleError('语音识别测试失败', err);
        } finally {
          btn.disabled = false;
        }
      });
      root.querySelector('#llm-key-toggle')?.addEventListener('click', (e) => {
        const inp = root.querySelector('#llm-key');
        const show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        e.currentTarget.textContent = show ? '隐藏' : '显示';
      });
      root.querySelector('#llm-save-test')?.addEventListener('click', async (e) => {
        const st = Admin.ensureDraftSettings();
        const errs = Admin.validateSettingsLocal(st);
        if (errs.length) { Admin.rejectLocalErrors(errs, '请先修正全局设置中的错误'); return; }
        const btn = e.currentTarget;
        const statusEl = root.querySelector('#llm-test-status');
        btn.disabled = true;
        statusEl.textContent = '正在保存设置并发送测试请求…';
        try {
          const payload = await Admin.invoke('save_settings', { settings: Admin.cloneData(st) });
          Admin.applyPayload(payload, { resetSections: ['settings'] });
          await Admin.refreshValidation(true);
          await Admin.refreshSignature(true);
          if (!st.llm.enabled) {
            Admin.showToast('success', '全局设置与 LLM 配置已保存（当前处于关闭状态）');
            statusEl.textContent = '已保存（LLM 当前关闭，所有 AI 功能走离线词库）';
            btn.disabled = false;
            Admin.renderAll();
            return;
          }
          const res = await Admin.invoke('llm_chat', {
            systemPrompt: '你是测试助手，用极简中文回复。',
            prompt: '请只回复一句话：“连接成功，我是晚会 AI 助手”。',
            jsonMode: false,
          });
          statusEl.textContent = `✅ 连接成功（模型 ${res.model || st.llm.model}）：${String(res.content || '').slice(0, 80)}`;
          Admin.showToast('success', 'LLM 连接测试成功！大屏端现在可使用 AI 脑洞、串词与提示');
          Admin.renderAll();
        } catch (err) {
          btn.disabled = false;
          statusEl.textContent = `❌ 测试未通过：${err && err.message ? err.message : err}`;
          Admin.handleError('LLM 连接测试失败', err);
        }
      });

      root.querySelector('#settings-save')?.addEventListener('click', async (e) => {
        const draft = Admin.ensureDraftSettings();
        const errors = Admin.validateSettingsLocal(draft);
        if (errors.length) { Admin.rejectLocalErrors(errors); return; }
        e.currentTarget.disabled = true;
        try {
          const payload = await Admin.invoke('save_settings', { settings: Admin.cloneData(draft) });
          Admin.applyPayload(payload, { resetSections: ['settings'] });
          await Admin.refreshValidation(true);
          await Admin.refreshSignature(true);
          Admin.renderAll();
          Admin.showToast('success', '全局设置已保存');
        } catch (err) {
          e.currentTarget.disabled = false;
          Admin.handleError('保存设置失败', err);
        }
      });

      root.querySelector('#backup-create-btn')?.addEventListener('click', async () => {
        const tag = String(root.querySelector('#backup-tag-input')?.value || '').trim() || 'manual';
        try {
          const info = await Admin.invoke('create_backup', { tag });
          Admin.showToast('success', `已创建备份：${info.name}`);
          await Admin.refreshBackups({ quiet: true });
          Admin.renderCurrentPage();
        } catch (err) { Admin.handleError('创建备份失败', err); }
      });
      root.querySelector('#backup-refresh-btn')?.addEventListener('click', async () => {
        await Admin.refreshBackups({ quiet: false });
        Admin.renderCurrentPage();
      });
      root.querySelectorAll('[data-backup-restore]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const name = btn.dataset.backupRestore;
          Admin.confirmModal({
            title: '恢复备份快照',
            message: `确定将全部配置恢复为快照 ${name} 吗？\n恢复前会自动生成一份 pre_restore 保护快照，当前所有未保存草稿将被丢弃。`,
            confirmLabel: '恢复此快照',
            danger: true,
            onConfirm: async () => {
              const payload = await Admin.invoke('restore_backup', { name });
              Admin.applyPayload(payload, { resetAll: true });
              await Admin.refreshSignature(true);
              await Admin.refreshValidation(true);
              await Admin.refreshBackups({ quiet: true });
              Admin.renderAll();
              Admin.showToast('success', '备份已恢复，大屏将自动同步');
            },
          });
        });
      });
    },
  };
})();
