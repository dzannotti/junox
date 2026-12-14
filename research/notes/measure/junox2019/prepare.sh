#!/bin/sh
set -eu
cd "$(dirname "$0")"
root=$(git rev-parse --show-toplevel 2>/dev/null || (cd ../../../.. && pwd))
work=$root/out/junox2019
mkdir -p "$work/vendor"
git clone -q https://github.com/dzannotti/junox "$work/repo"
git clone -q https://github.com/pendragon-andyh/junox "$work/fork"
cp -r "$work/repo/src/junox" "$work/repo/src/utils.js" "$work/"
cp "$work/repo/src/vendor/FTrig.js" "$work/vendor/"
rm "$work/junox/index.js"
sed -i -E "s#from '(\.[^']*)'#from '\1.js'#" "$work"/junox/*.js
sed -i "s#import { set } from 'lodash'#const set = () => { throw new Error('unused') }#" "$work/junox/junox.js"
sed -i '1i const window = {}' "$work/vendor/FTrig.js"
echo 'export default window.FTrig' >> "$work/vendor/FTrig.js"
echo '{"type":"module"}' > "$work/package.json"
cp fixes.mjs render.mjs tones.mjs "$work/"
