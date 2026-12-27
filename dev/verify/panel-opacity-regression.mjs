import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createAppearanceBookmark } from '../../appearance-bookmark.js';

const source = fs.readFileSync(new URL('../../index.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const resolver = source.match(/function panelOpacityPercent\(\) \{[^]*?\n\}/)[0];
const bookmark = createAppearanceBookmark({panelOpacity: null, panelRead: true});
for (const platform of [undefined, 'ios', 'android']) {
    for (const lightBg of [true, false]) {
        const context = {window: {__TAURITAVERN_HOST__: platform && {platform}}, lightBg, S: {}};
        const resolve = vm.runInNewContext(resolver + ';panelOpacityPercent', context);
        const automatic = platform === 'android' ? 97 : lightBg ? 76 : 74;
        assert.equal(resolve(), automatic);
        for (const panelOpacity of [0, 42, 100, null]) {
            const saved = bookmark.capture({panelRead: false, panelOpacity});
            context.S = bookmark.read(saved);
            assert.equal(context.S.panelOpacity, panelOpacity);
            assert.equal(resolve(), panelOpacity ?? automatic);
        }
    }
}
const legacy = bookmark.capture({panelRead: true});
delete legacy.values.panelOpacity;
assert.deepEqual(bookmark.read(legacy), {panelRead: true});
for (const invalid of ['97', -1, 12.5, 101, NaN, false]) {
    assert.equal(bookmark.read({...legacy, values: {panelOpacity: invalid}}), null);
}
console.log('PASS panel opacity defaults and appearance bookmarks');
