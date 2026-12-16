import { el, icon } from './util.js';

export function toast(text) {
  const t = el('div', { class: 'toast', role: 'status', text });
  document.body.append(t); setTimeout(() => t.remove(), 2200);
}
function open(dlg) {
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close('cancel'); });
  dlg.showModal(); return dlg;
}
export function confirmDialog(title, body, action = 'Delete', danger = true) {
  return new Promise((res) => {
    const d = el('dialog', {}, el('div', { class: 'dlg-h', text: title }), el('div', { class: 'dlg-b', text: body }),
      el('div', { class: 'dlg-f' }, el('button', { class: 'btn sec', onclick: () => d.close('cancel'), text: 'Cancel' }),
        el('button', { class: 'btn ' + (danger ? 'danger' : ''), onclick: () => d.close('ok'), text: action })));
    d.addEventListener('close', () => res(d.returnValue === 'ok')); open(d);
  });
}
export function promptDialog(title, body, value = '', type = 'text', multiline = false) {
  return new Promise((res) => {
    const input = el(multiline ? 'textarea' : 'input', { type: multiline ? null : type, rows: multiline ? 4 : null, autocomplete: 'off', value });
    const d = el('dialog', {}, el('div', { class: 'dlg-h', text: title }), el('div', { class: 'dlg-b' }, body ? el('p', { text: body }) : null, input),
      el('div', { class: 'dlg-f' }, el('button', { class: 'btn sec', onclick: () => d.close('cancel'), text: 'Cancel' }),
        el('button', { class: 'btn', onclick: () => d.close('ok'), text: 'Save' })));
    d.addEventListener('close', () => res(d.returnValue === 'ok' ? input.value.trim() : null)); open(d); input.focus();
  });
}
/** Action sheet / menu. items: [{label, icon, onClick, danger}] */
export function menu(title, items) {
  const d = el('dialog', { class: 'sheet' }, title ? el('div', { class: 'dlg-h', text: title }) : null,
    el('div', { class: 'menu' }, items.map((it) => el('button', { class: it.danger ? 'bad' : '', onclick: () => { d.close(); it.onClick(); } }, it.icon ? icon(it.icon) : null, el('span', { text: it.label })))));
  open(d);
}
/** Pick one of options: [{value,label,sub}] */
export function picker(title, options, current) {
  return new Promise((res) => {
    const d = el('dialog', { class: 'sheet' }, el('div', { class: 'dlg-h', text: title }),
      el('div', { class: 'menu' }, options.map((o) => el('button', { onclick: () => d.close(o.value) },
        el('span', { text: o.label }), o.value === current ? icon('check', 'sm') : null))));
    d.addEventListener('close', () => res(d.returnValue && d.returnValue !== 'cancel' ? d.returnValue : null)); open(d);
  });
}
/** Choice dialog: options [{value,label,cls}] -> value or null */
export function choiceDialog(title, body, options) {
  return new Promise((res) => {
    const d = el('dialog', {}, el('div', { class: 'dlg-h', text: title }), el('div', { class: 'dlg-b', text: body }),
      el('div', { class: 'dlg-f', style: null }, options.map((o) => el('button', { class: o.cls || 'btn sec', onclick: () => d.close(o.value), text: o.label }))));
    d.addEventListener('close', () => res(d.returnValue && d.returnValue !== 'cancel' ? d.returnValue : null)); open(d);
  });
}
