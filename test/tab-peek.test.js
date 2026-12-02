const test = require('node:test');
const assert = require('node:assert/strict');
const { peekCard, peekPosition, HOVER_MS } = require('../renderer/tab-peek');

const tab = (o = {}) => ({ title: 'Visa photo rules', url: 'https://www.gov.example/visa/photos?x=1', pending: null, crashed: false, ...o });
const PIC = 'data:image/jpeg;base64,AAAA';

test('peekCard: title, the address without https:// or www., and the picture of a tab not shown', () => {
  assert.deepEqual(peekCard(tab(), { active: false, thumb: PIC }), {
    title: 'Visa photo rules', address: 'gov.example/visa/photos?x=1', image: PIC, note: '',
  });
});

test('peekCard: no picture for the tab on screen, or when none was taken yet', () => {
  assert.equal(peekCard(tab(), { active: true, thumb: PIC }).image, null);
  assert.equal(peekCard(tab(), { active: false, thumb: null }).image, null);
});

test('peekCard: a restored tab not loaded yet, a crashed one, and a new tab', () => {
  assert.equal(peekCard(tab({ pending: 'https://a.test/' }), { active: false, thumb: null }).note, 'Not loaded yet: it loads when you open it');
  assert.equal(peekCard(tab({ crashed: true }), { active: false, thumb: PIC }).note, 'This page crashed');
  assert.equal(peekCard(tab({ crashed: true }), { active: false, thumb: PIC }).image, null);
  assert.deepEqual(peekCard(tab({ title: '', url: 'about:blank' }), { active: false, thumb: null }), { title: 'New tab', address: '', image: null, note: '' });
  assert.equal(peekCard(tab({ title: '' }), { active: false }).title, 'gov.example/visa/photos?x=1');
});

test('peekPosition: under the tab, kept inside the window', () => {
  const view = { width: 1000, height: 700 };
  const card = { width: 260, height: 200 };
  assert.deepEqual(peekPosition({ left: 100, bottom: 80 }, card, view), { left: 100, top: 86 });
  assert.deepEqual(peekPosition({ left: 900, bottom: 80 }, card, view), { left: 732, top: 86 });
  assert.deepEqual(peekPosition({ left: -20, bottom: 80 }, card, view), { left: 8, top: 86 });
  assert.equal(HOVER_MS, 500);
});
