import React from 'react';
import { Picker } from './picker.jsx';

export function UpdatePanel({ updater, update, dirty, saving }) {
  const { current, versions, selected, busy, pending, message, error } = update;
  const locked = Boolean(busy || pending);
  const options = versions.map(version => ({
    value: version, label: 'v' + version + (version === current ? ' · 当前版本' : ''),
  }));
  return <section className="dar-mode-setting dar-updates" aria-label="插件更新">
    <div className="dar-mode-setting-row">
      <div><h2>插件更新</h2><p>当前版本 v{current}</p></div>
      <button type="button" className="dar-button" disabled={locked} onClick={updater.check}>检查更新</button>
    </div>
    {versions.length > 0 && <div className="dar-mode-setting-row">
      <Picker label="选择插件版本" value={selected || undefined} options={options} disabled={locked} onChange={updater.select} />
      <button type="button" className="dar-button" disabled={locked || !selected || dirty || saving} onClick={updater.install}>
        {selected === current ? '重新安装' : '安装所选版本'}
      </button>
    </div>}
    {busy && <progress aria-label={message} />}
    {(message || error) && <p className={error ? 'dar-inline-error' : 'dar-mode-help'} role={error ? 'alert' : 'status'}>{error || message}</p>}
    {versions.length > 0 && !locked && <p className="dar-mode-help">{dirty
      ? '请先保存或放弃模型配置的修改，再安装插件。'
      : '由 DSH 检查兼容性并安装。回退到旧版后，可从插件管理页更新。'}</p>}
  </section>;
}
