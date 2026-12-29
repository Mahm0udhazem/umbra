#!/bin/bash
set -u
cd /downloads
rm -f umbra-source.zip
zip -q -r umbra-source.zip umbra \
  -x 'umbra/node_modules/*' -x 'umbra/models/*' -x 'umbra/umbra-win/*' -x 'umbra/.git/*' \
  -x 'umbra/asr*.mjs' -x 'umbra/check-audio.cjs' -x 'umbra/package-lock.json' -x 'umbra/shots/*'
ls -lh umbra-source.zip
unzip -l umbra-source.zip | tail -5
